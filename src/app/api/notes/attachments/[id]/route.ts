import fs from "node:fs";
import { Readable } from "node:stream";
import {
  getAttachmentById,
  getAttachmentPreviewMode,
  inferAttachmentMime,
  resolveAttachmentAbsPath,
} from "@/lib/attachments";

export const dynamic = "force-dynamic";

function buildContentDisposition(disposition: "inline" | "attachment", filename: string): string {
  const asciiFallback = filename
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\;]/g, "_")
    .slice(0, 120) || "attachment";
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * 笔记附件下载与安全在线预览接口：
 * - 默认 Content-Disposition: attachment（保留原始中文/Unicode 文件名）
 * - ?inline=1 时仅对安全可预览类型（PDF / 图片 / 音视频 / 纯文本代码）返回 inline
 * - 支持 HTTP Range（方便音视频附件拖动进度条）
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const attachment = getAttachmentById(id);
  if (!attachment) {
    return new Response("Not Found", { status: 404 });
  }

  const abs = resolveAttachmentAbsPath(attachment.stored_path);
  if (!abs) {
    return new Response("Forbidden", { status: 403 });
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    return new Response("File Not Found", { status: 404 });
  }
  if (!stat.isFile()) {
    return new Response("Not Found", { status: 404 });
  }

  const url = new URL(req.url);
  const wantInline = url.searchParams.get("inline") === "1";
  const previewMode = getAttachmentPreviewMode(attachment.filename, attachment.mime_type);
  const useInline = wantInline && previewMode !== null;

  // 若是文本类预览（含 .html/.xml/.js 等源码），强制 text/plain 防 XSS
  const contentType =
    useInline && previewMode === "text"
      ? "text/plain; charset=utf-8"
      : inferAttachmentMime(attachment.filename, attachment.mime_type);

  const disposition = buildContentDisposition(useInline ? "inline" : "attachment", attachment.filename);
  const total = stat.size;
  const rangeHeader = req.headers.get("range");

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
      if (!match[1] && match[2]) {
        const suffix = Number.parseInt(match[2], 10);
        start = Math.max(0, total - suffix);
        end = total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        return new Response("Range Not Satisfiable", {
          status: 416,
          headers: { "content-range": `bytes */${total}` },
        });
      }
      end = Math.min(end, total - 1);
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(abs, { start, end });
      const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
      return new Response(webStream, {
        status: 206,
        headers: {
          "content-type": contentType,
          "content-disposition": disposition,
          "content-length": String(chunkSize),
          "content-range": `bytes ${start}-${end}/${total}`,
          "accept-ranges": "bytes",
          "x-content-type-options": "nosniff",
          "cache-control": "private, max-age=3600",
        },
      });
    }
  }

  const stream = fs.createReadStream(abs);
  const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
  return new Response(webStream, {
    status: 200,
    headers: {
      "content-type": contentType,
      "content-disposition": disposition,
      "content-length": String(total),
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=3600",
    },
  });
}
