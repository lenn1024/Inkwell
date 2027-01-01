import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "@/lib/paths";
import { getVideoById, isPathInsideRegisteredVideoFolder } from "@/lib/videos";
import { srtToWebVtt } from "@/lib/videos-core";

export const dynamic = "force-dynamic";

/** 读取视频伴生外挂字幕（自动将 .srt 实时转换为浏览器原生支持的 WebVTT） */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const video = getVideoById(id);
  if (!video || !video.subtitle_path) return new Response("Not Found", { status: 404 });

  let absPath: string;
  if (video.subtitle_path.startsWith("uploads/videos/")) {
    const sub = video.subtitle_path.slice("uploads/".length);
    absPath = path.normalize(path.join(UPLOADS_DIR, sub));
    const root = path.normalize(path.join(UPLOADS_DIR, "videos")) + path.sep;
    if (!absPath.startsWith(root)) return new Response("Forbidden", { status: 403 });
  } else {
    absPath = path.normalize(video.subtitle_path);
    if (!isPathInsideRegisteredVideoFolder(absPath)) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) {
      return new Response("Not Found", { status: 404 });
    }
    const raw = fs.readFileSync(absPath, "utf8");
    const vtt = srtToWebVtt(raw);
    return new Response(vtt, {
      headers: {
        "content-type": "text/vtt; charset=utf-8",
        "cache-control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
