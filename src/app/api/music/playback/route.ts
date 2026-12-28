import { z } from "zod";
import { getMusicTrackById, getSavedMusicPlayback, saveMusicPlayback } from "@/lib/music";

export const dynamic = "force-dynamic";

const payloadSchema = z.union([
  z.object({
    clear: z.literal(true),
  }),
  z.object({
    trackId: z.string().trim().min(1).max(120),
    currentTime: z.number().finite().min(0).max(86400),
    duration: z.number().finite().min(0).max(86400).optional().default(0),
    updatedAt: z.number().finite().min(0).optional(),
  }),
]);

/** 读取持久化在 SQLite 中的上次播放歌曲与进度 */
export async function GET() {
  return Response.json({ ok: true, data: getSavedMusicPlayback() });
}

/** 保存当前播放歌曲与进度（同时兼容普通 fetch 与页面关闭/重启时的 navigator.sendBeacon） */
export async function POST(req: Request) {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : null;
  } catch {
    return Response.json({ ok: false, error: "请求体不是有效 JSON" }, { status: 400 });
  }

  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ ok: false, error: "参数不合法" }, { status: 400 });
  }

  if ("clear" in parsed.data) {
    saveMusicPlayback(null);
    return Response.json({ ok: true });
  }

  const track = getMusicTrackById(parsed.data.trackId);
  if (!track) {
    return Response.json({ ok: true, skipped: true });
  }

  saveMusicPlayback({
    trackId: track.id,
    currentTime: parsed.data.currentTime,
    duration: parsed.data.duration || track.duration || 0,
    updatedAt: parsed.data.updatedAt ?? Date.now(),
  });

  return Response.json({ ok: true });
}
