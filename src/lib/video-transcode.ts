import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { UPLOADS_DIR } from "./paths";
import { isPathInsideRegisteredVideoFolder, type VideoRow } from "./videos";

const execFileAsync = promisify(execFile);

const FFMPEG_CANDIDATES = [
  process.env.FFMPEG_PATH,
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
  "ffmpeg",
].filter((p): p is string => Boolean(p));

const FFPROBE_CANDIDATES = [
  process.env.FFPROBE_PATH,
  "/opt/homebrew/bin/ffprobe",
  "/usr/local/bin/ffprobe",
  "/usr/bin/ffprobe",
  "ffprobe",
].filter((p): p is string => Boolean(p));

let cachedFfmpeg: string | null | undefined;
let cachedFfprobe: string | null | undefined;

function resolveBinary(candidates: string[]): string | null {
  for (const bin of candidates) {
    if (bin.includes("/") || bin.includes("\\")) {
      try {
        if (fs.existsSync(bin)) return bin;
      } catch {
        /* continue */
      }
    } else {
      return bin;
    }
  }
  return null;
}

export function getFfmpegBin(): string | null {
  if (cachedFfmpeg === undefined) {
    cachedFfmpeg = resolveBinary(FFMPEG_CANDIDATES);
  }
  return cachedFfmpeg;
}

export function getFfprobeBin(): string | null {
  if (cachedFfprobe === undefined) {
    cachedFfprobe = resolveBinary(FFPROBE_CANDIDATES);
  }
  return cachedFfprobe;
}

/** 解析并校验视频绝对路径（复用在流媒体与服务端截帧接口） */
export function resolveAuthorizedVideoPath(video: VideoRow): string | null {
  if (video.source_type === "upload") {
    const clean = video.file_path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean.startsWith("uploads/videos/")) return null;
    const sub = clean.slice("uploads/".length);
    const abs = path.normalize(path.join(UPLOADS_DIR, sub));
    const allowedRoot = path.normalize(path.join(UPLOADS_DIR, "videos")) + path.sep;
    return abs.startsWith(allowedRoot) ? abs : null;
  }
  const abs = path.normalize(video.file_path);
  return isPathInsideRegisteredVideoFolder(abs) ? abs : null;
}

export interface ProbedVideoMeta {
  duration: number | null;
  width: number | null;
  height: number | null;
}

/** 使用 ffprobe 快速探测视频精确时长与分辨率（支持 RMVB / RM / MKV / AVI / WMV / FLV 等） */
export async function probeVideoMetaWithFfprobe(absPath: string): Promise<ProbedVideoMeta | null> {
  const ffprobe = getFfprobeBin();
  if (!ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        absPath,
      ],
      { timeout: 12_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_type?: string;
        width?: number;
        height?: number;
        duration?: string;
      }>;
    };
    const vStream = parsed.streams?.find((s) => s.codec_type === "video");
    const rawDur = Number(parsed.format?.duration ?? vStream?.duration ?? 0);
    const duration =
      Number.isFinite(rawDur) && rawDur > 0 && rawDur < 86400 * 7
        ? Math.round(rawDur * 10) / 10
        : null;
    const width =
      vStream?.width && Number.isFinite(vStream.width) && vStream.width > 0
        ? Math.round(vStream.width)
        : null;
    const height =
      vStream?.height && Number.isFinite(vStream.height) && vStream.height > 0
        ? Math.round(vStream.height)
        : null;
    return { duration, width, height };
  } catch {
    return null;
  }
}

/** 使用 ffmpeg 从任意格式视频（如 RMVB）抽取一张 640px 宽 JPEG 海报帧 */
export async function extractVideoPosterWithFfmpeg(
  absPath: string,
  duration?: number | null,
): Promise<Uint8Array | null> {
  const ffmpeg = getFfmpegBin();
  if (!ffmpeg) return null;

  const targetSec =
    duration && duration > 10
      ? Math.min(Math.max(3, duration * 0.12), 20)
      : duration && duration > 1
        ? duration * 0.25
        : 2;

  const runCapture = (seekSec: number): Promise<Uint8Array | null> =>
    new Promise((resolve) => {
      const args = [
        "-hide_banner",
        "-loglevel",
        "error",
        ...(seekSec > 0 ? ["-ss", String(Math.round(seekSec * 10) / 10)] : []),
        "-i",
        absPath,
        "-frames:v",
        "1",
        "-vf",
        "scale='min(640,iw)':-2",
        "-q:v",
        "4",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "pipe:1",
      ];

      const child = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "ignore"] });
      const chunks: Buffer[] = [];
      let done = false;

      const finish = (result: Uint8Array | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          /* ignore */
        }
        finish(null);
      }, 15_000);

      child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
      child.on("error", () => finish(null));
      child.on("close", (code) => {
        if (code === 0 && chunks.length > 0) {
          finish(new Uint8Array(Buffer.concat(chunks)));
        } else {
          finish(null);
        }
      });
    });

  // 优先跳转至片头后截帧；若部分 RMVB 索引损坏导致 -ss 失败，降级从 0 秒抓取
  const frame = await runCapture(targetSec);
  if (frame && frame.length > 256) return frame;
  return runCapture(0);
}

/**
 * 实时转码为浏览器原生可播的 fragmented MP4 (H.264 + AAC) 流。
 * 支持 startSec 毫秒级快速定位（`-ss` 置于 `-i` 之前），并在连接中断时立即清理 ffmpeg 子进程。
 */
export function createTranscodedMp4WebStream(
  absPath: string,
  startSec = 0,
  signal?: AbortSignal,
): ReadableStream<Uint8Array> | null {
  const ffmpeg = getFfmpegBin();
  if (!ffmpeg) return null;

  const safeStart = Number.isFinite(startSec) && startSec > 0 ? Math.round(startSec * 10) / 10 : 0;

  const useVt = process.platform === "darwin";
  const videoCodecArgs = useVt
    ? ["-c:v", "h264_videotoolbox", "-q:v", "62", "-pix_fmt", "yuv420p"]
    : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"];

  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    ...(safeStart > 0 ? ["-ss", String(safeStart)] : []),
    "-i",
    absPath,
    "-map",
    "0:v:0?",
    "-map",
    "0:a:0?",
    // 保证偶数宽高，防止老式 RMVB 奇数分辨率导致 H.264 编码器报错
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    ...videoCodecArgs,
    "-g",
    "48",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ac",
    "2",
    "-ar",
    "44100",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "-f",
    "mp4",
    "pipe:1",
  ];

  const child = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "ignore"] });

  let killed = false;
  const killChild = () => {
    if (killed) return;
    killed = true;
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
  };

  if (signal) {
    if (signal.aborted) {
      killChild();
    } else {
      signal.addEventListener("abort", killChild, { once: true });
    }
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };

      child.stdout.on("data", (chunk: Buffer) => {
        if (closed) return;
        try {
          controller.enqueue(new Uint8Array(chunk));
        } catch {
          killChild();
        }
      });

      child.stdout.on("end", safeClose);
      child.on("error", () => {
        killChild();
        safeClose();
      });
      child.on("close", () => {
        if (signal) signal.removeEventListener("abort", killChild);
        safeClose();
      });
    },
    cancel() {
      killChild();
    },
  });
}
