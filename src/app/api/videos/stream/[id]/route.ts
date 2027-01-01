import fs from "node:fs";
import { Readable } from "node:stream";
import { getVideoById } from "@/lib/videos";
import { getVideoExtInfo, needsServerTranscode } from "@/lib/videos-core";
import {
  createTranscodedMp4WebStream,
  resolveAuthorizedVideoPath,
} from "@/lib/video-transcode";

export const dynamic = "force-dynamic";

/**
 * 本地视频流式传输接口：
 * - 浏览器原生格式（MP4 / MOV / WebM / M4V / OGV / 标准 MKV）：完整 HTTP Range (206 Partial Content)，支持 GB 级 4K 视频秒拖动。
 * - 非原生格式（RMVB / RM / WMV / FLV / AVI 或显式 ?transcode=1 降级）：通过本机 FFmpeg 实时转码为 fragmented MP4 (H.264+AAC)，并支持 ?start=<秒> 任意时间点秒跳转。
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const video = getVideoById(id);
  if (!video) return new Response("Not Found", { status: 404 });

  const absPath = resolveAuthorizedVideoPath(video);
  if (!absPath) return new Response("Forbidden", { status: 403 });

  const extInfo = getVideoExtInfo(absPath);
  if (!extInfo) return new Response("Unsupported Media Type", { status: 415 });

  let stat: fs.Stats;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return new Response("Video file missing on disk", { status: 404 });
  }
  if (!stat.isFile()) return new Response("Not Found", { status: 404 });

  const url = new URL(req.url);
  const wantTranscode =
    url.searchParams.get("transcode") === "1" || needsServerTranscode(absPath);

  if (wantTranscode) {
    const rawStart = Number(url.searchParams.get("start") ?? 0);
    const startSec = Number.isFinite(rawStart) && rawStart > 0 ? rawStart : 0;
    const stream = createTranscodedMp4WebStream(absPath, startSec, req.signal);
    if (!stream) {
      return new Response("FFmpeg is not installed on the server for RMVB/transcode playback", {
        status: 501,
      });
    }
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "video/mp4",
        "cache-control": "no-store",
        "x-inkwell-transcoded": "1",
      },
    });
  }

  const fileSize = stat.size;
  const contentType = video.mime_type || extInfo.mime;
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) {
      return new Response("Invalid Range", {
        status: 416,
        headers: { "content-range": `bytes */${fileSize}` },
      });
    }

    let start = match[1] ? Number.parseInt(match[1], 10) : 0;
    let end = match[2] ? Number.parseInt(match[2], 10) : fileSize - 1;

    if (!match[1] && match[2]) {
      const suffix = Number.parseInt(match[2], 10);
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    }

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start ||
      start >= fileSize
    ) {
      return new Response("Range Not Satisfiable", {
        status: 416,
        headers: { "content-range": `bytes */${fileSize}` },
      });
    }

    // 限制单块最大 4MB（浏览器按需续拉，拖拽进度条响应更迅捷）
    const MAX_CHUNK = 4 * 1024 * 1024;
    end = Math.min(end, start + MAX_CHUNK - 1, fileSize - 1);
    const chunkSize = end - start + 1;

    const nodeStream = fs.createReadStream(absPath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 206,
      headers: {
        "content-type": contentType,
        "content-length": String(chunkSize),
        "content-range": `bytes ${start}-${end}/${fileSize}`,
        "accept-ranges": "bytes",
        "cache-control": "private, max-age=3600",
      },
    });
  }

  const nodeStream = fs.createReadStream(absPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new Response(webStream, {
    status: 200,
    headers: {
      "content-type": contentType,
      "content-length": String(fileSize),
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=3600",
    },
  });
}
