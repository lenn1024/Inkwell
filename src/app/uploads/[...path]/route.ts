import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "@/lib/paths";

/**
 * 服务 data/uploads/ 下的静态文件（favicon / 粘贴图片）。
 * data/ 不在 public/ 下（本地优先原则），由本路由按需读盘。
 */

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  // 防目录穿越：拒绝 . / .. / 反斜杠 / 盘符
  const joined = segments.join("/");
  if (
    segments.length === 0 ||
    segments.some((s) => s === "." || s === ".." || s.includes("\\") || s.includes(":") || s.startsWith("."))
  ) {
    return new Response("Not Found", { status: 404 });
  }

  const abs = path.join(UPLOADS_DIR, ...segments);
  // 双保险：规范化后必须仍在 UPLOADS_DIR 内
  const normalized = path.normalize(abs);
  if (!normalized.startsWith(path.normalize(UPLOADS_DIR) + path.sep)) {
    return new Response("Not Found", { status: 404 });
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(normalized);
  } catch {
    return new Response("Not Found", { status: 404 });
  }
  if (!stat.isFile()) return new Response("Not Found", { status: 404 });

  const ext = path.extname(normalized).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  const buf = fs.readFileSync(normalized);
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=86400",
      "content-length": String(buf.length),
    },
  });
}
