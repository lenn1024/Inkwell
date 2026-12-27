import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import { getMusicTrackById, isPathInsideRegisteredMusicFolder } from "@/lib/music";
import { fetchOnlineLyrics } from "@/lib/lyrics-fetch";

export const dynamic = "force-dynamic";

/**
 * 自动联网同步并下载歌词：
 * POST { trackId: string, force?: boolean }
 * - 若数据库已有歌词且非强制刷新，直接返回缓存
 * - 多源检索同步歌词（LRCLIB / 网易云音乐 / 酷狗音乐）
 * - 命中后同步写入 SQLite 与音频同目录同名 `.lrc` 文件（本地关联文件不覆盖已有 .lrc，除非 force=true）
 */
export async function POST(req: Request) {
  let body: { trackId?: string; force?: boolean; title?: string; artist?: string; album?: string };
  try {
    body = (await req.json()) as {
      trackId?: string;
      force?: boolean;
      title?: string;
      artist?: string;
      album?: string;
    };
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const trackId = (body.trackId ?? "").trim();
  if (!trackId) {
    return Response.json({ ok: false, error: "缺少曲目 ID" }, { status: 400 });
  }

  const track = getMusicTrackById(trackId);
  if (!track) {
    return Response.json({ ok: false, error: "曲目不存在" }, { status: 404 });
  }

  const force = Boolean(body.force);
  if (!force && track.lyrics && track.lyrics.trim().length > 0) {
    return Response.json({
      ok: true,
      found: true,
      cached: true,
      lyrics: track.lyrics,
    });
  }

  const result = await fetchOnlineLyrics({
    title: body.title?.trim() || track.title,
    artist: body.artist !== undefined ? body.artist.trim() : track.artist,
    album: body.album !== undefined ? body.album.trim() : track.album,
    duration: track.duration,
  });

  if (!result) {
    return Response.json({
      ok: true,
      found: false,
    });
  }

  // 1) 持久化到 SQLite
  getDb()
    .prepare("UPDATE music_tracks SET lyrics = ?, updated_at = ? WHERE id = ?")
    .run(result.lyrics, nowIso(), track.id);

  // 2) 同步下载 .lrc 文件到音频同目录（若无权限或只读盘，静默跳过不影响入库）
  const savedFile = writeCompanionLrcFile(track, result.lyrics, force);

  return Response.json({
    ok: true,
    found: true,
    cached: false,
    lyrics: result.lyrics,
    synced: result.synced,
    source: result.source,
    sourceLabel: result.sourceLabel,
    savedFile,
  });
}

function writeCompanionLrcFile(
  track: { file_path: string; source_type: string },
  lyrics: string,
  overwrite: boolean,
): boolean {
  try {
    let audioAbs: string;
    if (track.source_type === "upload") {
      const clean = track.file_path.replace(/\\/g, "/").replace(/^\/+/, "");
      if (!clean.startsWith("uploads/music/")) return false;
      const sub = clean.slice("uploads/".length);
      audioAbs = path.normalize(path.join(UPLOADS_DIR, sub));
      const root = path.normalize(path.join(UPLOADS_DIR, "music")) + path.sep;
      if (!audioAbs.startsWith(root)) return false;
    } else {
      audioAbs = path.normalize(track.file_path);
      if (!isPathInsideRegisteredMusicFolder(audioAbs)) return false;
    }

    if (!fs.existsSync(audioAbs)) return false;
    const lrcPath = audioAbs.replace(/\.[^.]+$/, ".lrc");
    if (lrcPath === audioAbs) return false;
    if (!overwrite && fs.existsSync(lrcPath)) return false;

    fs.writeFileSync(lrcPath, lyrics, "utf8");
    return true;
  } catch {
    return false;
  }
}
