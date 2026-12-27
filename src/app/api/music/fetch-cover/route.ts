import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { getMusicTrackById, persistCoverBytes } from "@/lib/music";
import { fetchOnlineAlbumCover, isMeaningfulAlbumName } from "@/lib/cover-fetch";

export const dynamic = "force-dynamic";

/**
 * 自动联网检索并下载真实高清专辑封面：
 * POST { trackId?: string, album?: string, artist?: string, title?: string, force?: boolean }
 *
 * - 命中后按内容哈希去重写入 data/uploads/music-covers/<sha1>.<ext>
 * - 若该专辑为有效真实专辑名，一次下载自动同步更新该专辑下所有尚无封面的曲目（force=true 时全部更新）
 * - 同时清空旧 dominant_color / palette，让客户端自动基于真实封面重新采样氛围光色板
 */
export async function POST(req: Request) {
  let body: {
    trackId?: string;
    album?: string;
    artist?: string;
    title?: string;
    force?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const db = getDb();
  const force = Boolean(body.force);
  const track = body.trackId ? getMusicTrackById(body.trackId.trim()) : undefined;

  const targetAlbum = (body.album !== undefined ? body.album : track?.album ?? "").trim();
  const targetArtist = (body.artist !== undefined ? body.artist : track?.artist ?? "").trim();
  const targetTitle = (body.title !== undefined ? body.title : track?.title ?? "").trim();

  if (!targetAlbum && !targetTitle) {
    return Response.json({ ok: false, error: "缺少专辑名或曲目名" }, { status: 400 });
  }

  // 若已有封面且非强制刷新，直接返回缓存
  if (!force && track?.cover_path) {
    return Response.json({
      ok: true,
      found: true,
      cached: true,
      coverPath: track.cover_path,
      updatedTrackIds: [track.id],
    });
  }

  // 同专辑下若已有其他曲目带封面，非强制时直接复用（零网络请求）
  if (!force && isMeaningfulAlbumName(targetAlbum)) {
    const existing = db
      .prepare(
        `SELECT cover_path FROM music_tracks
         WHERE album = ? AND cover_path IS NOT NULL AND cover_path != ''
         LIMIT 1`,
      )
      .get(targetAlbum) as { cover_path: string } | undefined;
    if (existing?.cover_path) {
      const updatedTrackIds = applyCoverToTracks(db, {
        coverPath: existing.cover_path,
        trackId: track?.id,
        album: targetAlbum,
        force: false,
      });
      return Response.json({
        ok: true,
        found: true,
        cached: true,
        coverPath: existing.cover_path,
        updatedTrackIds,
      });
    }
  }

  const result = await fetchOnlineAlbumCover({
    title: targetTitle,
    artist: targetArtist,
    album: targetAlbum,
  });

  if (!result) {
    return Response.json({ ok: true, found: false });
  }

  const coverPath = persistCoverBytes(result.bytes, result.ext);
  const updatedTrackIds = applyCoverToTracks(db, {
    coverPath,
    trackId: track?.id,
    album: targetAlbum,
    force,
  });

  return Response.json({
    ok: true,
    found: true,
    cached: false,
    coverPath,
    updatedTrackIds,
    source: result.source,
    sourceLabel: result.sourceLabel,
  });
}

function applyCoverToTracks(
  db: ReturnType<typeof getDb>,
  opts: { coverPath: string; trackId?: string; album: string; force: boolean },
): string[] {
  const now = nowIso();
  const updated = new Set<string>();

  if (isMeaningfulAlbumName(opts.album)) {
    const rows = (
      opts.force
        ? db.prepare("SELECT id FROM music_tracks WHERE album = ?").all(opts.album)
        : db
            .prepare("SELECT id FROM music_tracks WHERE album = ? AND (cover_path IS NULL OR cover_path = '')")
            .all(opts.album)
    ) as Array<{ id: string }>;

    const stmt = db.prepare(
      "UPDATE music_tracks SET cover_path = ?, dominant_color = NULL, palette = '[]', updated_at = ? WHERE id = ?",
    );
    const tx = db.transaction(() => {
      for (const r of rows) {
        stmt.run(opts.coverPath, now, r.id);
        updated.add(r.id);
      }
    });
    tx();
  }

  if (opts.trackId && !updated.has(opts.trackId)) {
    db.prepare(
      "UPDATE music_tracks SET cover_path = ?, dominant_color = NULL, palette = '[]', updated_at = ? WHERE id = ?",
    ).run(opts.coverPath, now, opts.trackId);
    updated.add(opts.trackId);
  }

  return [...updated];
}
