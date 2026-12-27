import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { UPLOADS_DIR } from "@/lib/paths";
import { getMusicTrackById, isPathInsideRegisteredMusicFolder } from "@/lib/music";
import { getAudioExtInfo } from "@/lib/music-core";

export const dynamic = "force-dynamic";

/**
 * 音频流式传输接口（完整支持 HTTP Range / 206 Partial Content）。
 * - 本地关联曲目：校验文件仍在已注册的 music_folders 目录内且为受支持的音频扩展名
 * - 上传曲目：校验文件仍在 data/uploads/music/ 目录内
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const track = getMusicTrackById(id);
  if (!track) return new Response("Not Found", { status: 404 });

  let absPath: string;
  if (track.source_type === "upload") {
    const clean = track.file_path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean.startsWith("uploads/music/")) return new Response("Forbidden", { status: 403 });
    const sub = clean.slice("uploads/".length);
    absPath = path.normalize(path.join(UPLOADS_DIR, sub));
    const allowedRoot = path.normalize(path.join(UPLOADS_DIR, "music")) + path.sep;
    if (!absPath.startsWith(allowedRoot)) return new Response("Forbidden", { status: 403 });
  } else {
    absPath = path.normalize(track.file_path);
    if (!isPathInsideRegisteredMusicFolder(absPath)) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  const extInfo = getAudioExtInfo(absPath);
  if (!extInfo) return new Response("Unsupported Media Type", { status: 415 });

  let stat: fs.Stats;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return new Response("Audio file missing on disk", { status: 404 });
  }
  if (!stat.isFile()) return new Response("Not Found", { status: 404 });

  const fileSize = stat.size;
  const contentType = track.mime_type || extInfo.mime;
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
      // suffix range: bytes=-500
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
    end = Math.min(end, fileSize - 1);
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
