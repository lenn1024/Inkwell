import fs from "node:fs";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { sniffGalleryExt } from "@/lib/gallery-core";
import { ensureVideoTables, getVideoById, persistVideoPosterBytes } from "@/lib/videos";
import {
  extractVideoPosterWithFfmpeg,
  probeVideoMetaWithFfprobe,
  resolveAuthorizedVideoPath,
} from "@/lib/video-transcode";

export const dynamic = "force-dynamic";

/**
 * 持久化视频封面帧 + 精确时长与分辨率：
 * - 客户端上传模式：multipart/form-data (file?, duration?, width?, height?)
 * - 服务端 FFmpeg 提取模式（mode=server 或 RMVB/HEVC 等客户端无法直接解码格式）：
 *   自动调用 ffprobe 探测精确时长与分辨率，并用 ffmpeg 抽取真实海报帧。
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const video = getVideoById(id);
  if (!video) return Response.json({ ok: false, error: "视频不存在" }, { status: 404 });

  let form: FormData | null = null;
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    try {
      form = await req.formData();
    } catch {
      return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
    }
  }

  let posterPath = video.poster_path;
  let duration = video.duration;
  let width = video.width;
  let height = video.height;

  const wantServerProbe =
    !form || form.get("mode") === "server" || (!form.get("file") && (!duration || !posterPath));

  if (form) {
    const file = form.get("file");
    if (file instanceof File && file.size > 0 && file.size <= 4 * 1024 * 1024) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const ext = sniffGalleryExt(bytes);
      if (ext) {
        posterPath = persistVideoPosterBytes(bytes, ext);
      }
    }

    const durRaw = Number(form.get("duration") ?? 0);
    const wRaw = Number(form.get("width") ?? 0);
    const hRaw = Number(form.get("height") ?? 0);

    if (Number.isFinite(durRaw) && durRaw > 0 && durRaw < 86400 * 7) {
      duration = Math.round(durRaw * 10) / 10;
    }
    if (Number.isFinite(wRaw) && wRaw > 0 && wRaw <= 16384) {
      width = Math.round(wRaw);
    }
    if (Number.isFinite(hRaw) && hRaw > 0 && hRaw <= 16384) {
      height = Math.round(hRaw);
    }
  }

  if (wantServerProbe && (!posterPath || !duration || !width || !height)) {
    const absPath = resolveAuthorizedVideoPath(video);
    if (absPath && fs.existsSync(absPath)) {
      if (!duration || !width || !height) {
        const meta = await probeVideoMetaWithFfprobe(absPath);
        if (meta) {
          if (!duration && meta.duration) duration = meta.duration;
          if (!width && meta.width) width = meta.width;
          if (!height && meta.height) height = meta.height;
        }
      }
      if (!posterPath) {
        const jpeg = await extractVideoPosterWithFfmpeg(absPath, duration);
        if (jpeg && jpeg.length > 0) {
          posterPath = persistVideoPosterBytes(jpeg, ".jpg");
        }
      }
    }
  }

  ensureVideoTables();
  getDb()
    .prepare(
      `UPDATE videos
       SET poster_path = ?, duration = ?, width = ?, height = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(posterPath, duration, width, height, nowIso(), video.id);

  return Response.json({
    ok: true,
    data: { posterPath, duration, width, height },
  });
}
