import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { getFfmpegBin } from "./video-transcode";

/**
 * 零依赖按需 VOD HLS 实时转码引擎（供局域网 DLNA 电视投屏 RMVB / WMV / FLV / 兼容转码使用）。
 *
 * 为什么用预声明完整时长的 VOD HLS（#EXT-X-PLAYLIST-TYPE:VOD + #EXT-X-ENDLIST）？
 * - 实时流式 fMP4 没有 Content-Length，电视会误判为“直播流”，隐藏总时长并禁用快进/快退。
 * - 预声明所有 6 秒分片的 VOD `.m3u8` 让电视在 5ms 内拿到精确总时长（如 02:09:45），
 *   并立即可在电视遥控器或网页端自由快进、快退、任意拖动进度条。
 * - 后台仅维护 1 个滚动硬件加速转码进程（macOS h264_videotoolbox ~15x 实时速度）：
 *   顺播时提前生成后续分片实现零等待无缝切换；一旦用户拖拽跳转到远端分片，
 *   立即在目标时间点重启转码进程，约 0.5 秒内即可输出对应分片。
 */

export const HLS_SEGMENT_SECONDS = 6;

const HLS_CACHE_ROOT = path.join(os.tmpdir(), "inkwell-dlna-hls");
const SESSION_IDLE_MS = 10 * 60 * 1000; // 10 分钟无访问自动清理临时分片

interface HlsSession {
  videoId: string;
  absPath: string;
  duration: number;
  totalSegments: number;
  cacheDir: string;
  proc: ChildProcess | null;
  procStartSeg: number;
  lastAccessAt: number;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

declare global {
  var __inkwell_hls_sessions: Map<string, HlsSession> | undefined;
}

function getSessionMap(): Map<string, HlsSession> {
  if (!globalThis.__inkwell_hls_sessions) {
    globalThis.__inkwell_hls_sessions = new Map();
  }
  return globalThis.__inkwell_hls_sessions;
}

export function buildVodM3u8Playlist(durationSec: number, segSec = HLS_SEGMENT_SECONDS): string {
  const safeDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : 60);
  const count = Math.max(1, Math.ceil(safeDur / segSec));
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    `#EXT-X-TARGETDURATION:${Math.ceil(segSec) + 1}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
  ];
  for (let i = 0; i < count; i++) {
    const remaining = safeDur - i * segSec;
    const d = i === count - 1 ? Math.max(0.5, Math.min(segSec, remaining)) : segSec;
    lines.push(`#EXTINF:${d.toFixed(3)},`);
    lines.push(`seg-${String(i).padStart(5, "0")}.ts`);
  }
  lines.push("#EXT-X-ENDLIST");
  return lines.join("\n") + "\n";
}

function killSessionProc(session: HlsSession): void {
  if (!session.proc) return;
  const p = session.proc;
  session.proc = null;
  session.procStartSeg = -1;
  try {
    p.kill("SIGKILL");
  } catch {
    /* ignore */
  }
}

export function destroyHlsSession(videoId: string): void {
  const map = getSessionMap();
  const s = map.get(videoId);
  if (!s) return;
  if (s.cleanupTimer) clearTimeout(s.cleanupTimer);
  killSessionProc(s);
  map.delete(videoId);
  try {
    fs.rmSync(s.cacheDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function touchSession(session: HlsSession): void {
  session.lastAccessAt = Date.now();
  if (session.cleanupTimer) clearTimeout(session.cleanupTimer);
  session.cleanupTimer = setTimeout(() => {
    destroyHlsSession(session.videoId);
  }, SESSION_IDLE_MS);
}

export function ensureHlsSession(videoId: string, absPath: string, durationSec: number): HlsSession {
  const map = getSessionMap();
  const existing = map.get(videoId);
  if (existing && existing.absPath === absPath) {
    if (durationSec > 0 && Math.abs(existing.duration - durationSec) > 2) {
      existing.duration = durationSec;
      existing.totalSegments = Math.max(1, Math.ceil(durationSec / HLS_SEGMENT_SECONDS));
    }
    touchSession(existing);
    return existing;
  }

  if (existing) destroyHlsSession(videoId);

  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const cacheDir = path.join(HLS_CACHE_ROOT, safeId);
  fs.mkdirSync(cacheDir, { recursive: true });

  const safeDur = Math.max(1, Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 3600);
  const session: HlsSession = {
    videoId,
    absPath,
    duration: safeDur,
    totalSegments: Math.max(1, Math.ceil(safeDur / HLS_SEGMENT_SECONDS)),
    cacheDir,
    proc: null,
    procStartSeg: -1,
    lastAccessAt: Date.now(),
    cleanupTimer: null,
  };
  map.set(videoId, session);
  touchSession(session);
  return session;
}

function segmentPath(session: HlsSession, segIndex: number): string {
  return path.join(session.cacheDir, `seg-${String(segIndex).padStart(5, "0")}.ts`);
}

function highestReadySegmentNear(session: HlsSession, startSeg: number): number {
  let highest = startSeg - 1;
  for (let i = startSeg; i < Math.min(session.totalSegments, startSeg + 300); i++) {
    if (fs.existsSync(segmentPath(session, i))) {
      highest = i;
    } else if (i > startSeg + 2) {
      break;
    }
  }
  return highest;
}

function startRollingTranscodeFrom(session: HlsSession, startSeg: number): void {
  const ffmpeg = getFfmpegBin();
  if (!ffmpeg) return;

  killSessionProc(session);

  const startSec = startSeg * HLS_SEGMENT_SECONDS;
  const outPattern = path.join(session.cacheDir, "seg-%05d.ts");
  const dummyList = path.join(session.cacheDir, `.rolling-${startSeg}.m3u8`);

  const useVt = process.platform === "darwin";
  const videoCodecArgs = useVt
    ? ["-c:v", "h264_videotoolbox", "-q:v", "62", "-pix_fmt", "yuv420p"]
    : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"];

  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    ...(startSec > 0 ? ["-ss", String(startSec)] : []),
    "-i",
    session.absPath,
    "-map",
    "0:v:0?",
    "-map",
    "0:a:0?",
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    ...videoCodecArgs,
    "-g",
    "144",
    "-force_key_frames",
    `expr:gte(t,n_forced*${HLS_SEGMENT_SECONDS})`,
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ac",
    "2",
    "-ar",
    "44100",
    "-f",
    "hls",
    "-hls_time",
    String(HLS_SEGMENT_SECONDS),
    "-hls_list_size",
    "0",
    "-hls_flags",
    "independent_segments+temp_file",
    "-start_number",
    String(startSeg),
    ...(startSec > 0 ? ["-output_ts_offset", String(startSec)] : []),
    "-hls_segment_filename",
    outPattern,
    dummyList,
  ];

  const proc = spawn(ffmpeg, args, { stdio: ["ignore", "ignore", "ignore"] });
  session.proc = proc;
  session.procStartSeg = startSeg;

  proc.on("close", () => {
    if (session.proc === proc) {
      session.proc = null;
    }
    try {
      fs.rmSync(dummyList, { force: true });
    } catch {
      /* ignore */
    }
  });
}

/** 预热首个或断点处的 HLS 分片（投屏发起时同步触发，缩短电视起播等待） */
export function prewarmHlsSegment(
  videoId: string,
  absPath: string,
  durationSec: number,
  startSec = 0,
): void {
  const session = ensureHlsSession(videoId, absPath, durationSec);
  const segIndex = Math.max(
    0,
    Math.min(session.totalSegments - 1, Math.floor(Math.max(0, startSec) / HLS_SEGMENT_SECONDS)),
  );
  if (fs.existsSync(segmentPath(session, segIndex))) return;
  if (!session.proc || segIndex < session.procStartSeg || segIndex > session.procStartSeg + 12) {
    startRollingTranscodeFrom(session, segIndex);
  }
}

/**
 * 获取指定序号的 HLS 分片路径：
 * - 命中磁盘缓存直接返回（<1ms）
 * - 处于当前滚动转码前方 10 个分片内时顺延等待（无接缝）
 * - 电视遥控器快进/快退跳转到远处分片时，立即重启滚动转码并等待目标分片落盘（约 0.5s）
 */
export async function getOrProduceHlsSegment(
  videoId: string,
  absPath: string,
  durationSec: number,
  segIndex: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const session = ensureHlsSession(videoId, absPath, durationSec);
  if (segIndex < 0 || segIndex >= session.totalSegments) return null;

  const target = segmentPath(session, segIndex);
  if (fs.existsSync(target)) {
    return target;
  }

  const running = Boolean(session.proc);
  const frontier = running ? highestReadySegmentNear(session, session.procStartSeg) : -1;
  const withinRollingWindow =
    running && segIndex >= session.procStartSeg && segIndex <= Math.max(session.procStartSeg, frontier) + 8;

  if (!withinRollingWindow) {
    startRollingTranscodeFrom(session, segIndex);
  }

  const deadline = Date.now() + 18_000;
  while (Date.now() < deadline) {
    if (signal?.aborted) return null;
    if (fs.existsSync(target)) {
      try {
        if (fs.statSync(target).size > 0) return target;
      } catch {
        /* continue */
      }
    }
    // 若进程已自然结束但目标分片仍未出现，尝试以最后几秒单段补救或退出
    if (!session.proc && !fs.existsSync(target)) {
      break;
    }
    await new Promise((r) => setTimeout(r, 90));
  }

  return fs.existsSync(target) ? target : null;
}

/** 解析 DLNA TimeSeekRange.dlna.org 请求头（如 `npt=123.500-` 或 `npt=00:21:35-`） */
export function parseTimeSeekRangeHeader(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = /npt\s*=\s*([0-9:.]+)/i.exec(raw);
  if (!m?.[1]) return null;
  const token = m[1].trim();
  if (token.includes(":")) {
    const parts = token.split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
    return null;
  }
  const secs = Number(token);
  return Number.isFinite(secs) && secs >= 0 ? secs : null;
}
