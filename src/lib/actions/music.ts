"use server";

import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import { sanitizeHexColor } from "@/lib/gallery-core";
import {
  listMusicFolders,
  listMusicTracks,
  refreshFolderTrackCount,
  scanLocalMusicFolder,
  type MusicFolderRow,
  type MusicTrackRow,
} from "@/lib/music";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

function unlinkUploadedAudio(relPath: string): void {
  const clean = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/music/")) return;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "music")) + path.sep;
  if (!abs.startsWith(root)) return;
  try {
    fs.rmSync(abs, { force: true });
  } catch {
    /* ignore */
  }
}

export async function toggleTrackFavorite(input: {
  id: string;
  favorite: boolean;
}): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), favorite: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const res = getDb()
    .prepare("UPDATE music_tracks SET favorite = ? WHERE id = ?")
    .run(parsed.data.favorite ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "曲目不存在" };
  refresh();
  return { ok: true };
}

export async function recordTrackPlay(input: {
  id: string;
  duration?: number | null;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      duration: z.number().positive().max(86400).nullish(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const now = nowIso();
  if (parsed.data.duration) {
    getDb()
      .prepare(
        `UPDATE music_tracks
         SET play_count = play_count + 1, last_played_at = ?, duration = COALESCE(duration, ?)
         WHERE id = ?`,
      )
      .run(now, Math.round(parsed.data.duration * 10) / 10, parsed.data.id);
  } else {
    getDb()
      .prepare("UPDATE music_tracks SET play_count = play_count + 1, last_played_at = ? WHERE id = ?")
      .run(now, parsed.data.id);
  }
  return { ok: true };
}

export async function saveTrackVisuals(input: {
  id: string;
  duration?: number | null;
  dominantColor?: string | null;
  palette?: string[];
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      duration: z.number().positive().max(86400).nullish(),
      dominantColor: z.string().max(16).nullish(),
      palette: z.array(z.string()).max(6).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };

  const sets: string[] = [];
  const params: unknown[] = [];

  if (parsed.data.duration) {
    sets.push("duration = ?");
    params.push(Math.round(parsed.data.duration * 10) / 10);
  }
  if (parsed.data.dominantColor !== undefined) {
    sets.push("dominant_color = ?");
    params.push(sanitizeHexColor(parsed.data.dominantColor));
  }
  if (parsed.data.palette !== undefined) {
    const clean = parsed.data.palette
      .map((c) => sanitizeHexColor(c))
      .filter((c): c is string => Boolean(c));
    sets.push("palette = ?");
    params.push(JSON.stringify(clean));
  }

  if (sets.length === 0) return { ok: true };
  params.push(parsed.data.id);
  getDb().prepare(`UPDATE music_tracks SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return { ok: true };
}

export async function updateMusicTrack(input: {
  id: string;
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string | null;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1, "歌名不能为空").max(180).optional(),
      artist: z.string().trim().max(120).optional(),
      album: z.string().trim().max(140).optional(),
      lyrics: z.string().max(60000).nullish(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  const sets: string[] = [];
  const params: unknown[] = [];

  if (parsed.data.title !== undefined) {
    sets.push("title = ?");
    params.push(parsed.data.title);
  }
  if (parsed.data.artist !== undefined) {
    sets.push("artist = ?");
    params.push(parsed.data.artist);
  }
  if (parsed.data.album !== undefined) {
    sets.push("album = ?");
    params.push(parsed.data.album);
  }
  if (parsed.data.lyrics !== undefined) {
    sets.push("lyrics = ?");
    params.push(parsed.data.lyrics?.trim() || null);
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE music_tracks SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "曲目不存在" };
  refresh();
  return { ok: true };
}

export async function deleteMusicTrack(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const db = getDb();
  const row = db
    .prepare("SELECT folder_id, file_path, source_type FROM music_tracks WHERE id = ?")
    .get(parsed.data.id) as { folder_id: string | null; file_path: string; source_type: string } | undefined;
  if (!row) return { ok: true };

  db.prepare("DELETE FROM music_tracks WHERE id = ?").run(parsed.data.id);
  if (row.source_type === "upload") {
    unlinkUploadedAudio(row.file_path);
  }
  refreshFolderTrackCount(row.folder_id);
  refresh();
  return { ok: true };
}

export async function rescanMusicFolderAction(input: {
  folderId: string;
}): Promise<
  ActionResult<{
    added: number;
    updated: number;
    removed: number;
    total: number;
    folders: MusicFolderRow[];
    tracks: MusicTrackRow[];
  }>
> {
  const parsed = z.object({ folderId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };

  const folder = getDb()
    .prepare("SELECT id, name, dir_path, source_type FROM music_folders WHERE id = ?")
    .get(parsed.data.folderId) as { id: string; name: string; dir_path: string; source_type: string } | undefined;
  if (!folder) return { ok: false, error: "文件夹不存在" };
  if (folder.source_type !== "local") {
    return { ok: false, error: "上传曲库无需重新扫描本地路径" };
  }

  try {
    const res = scanLocalMusicFolder(folder.dir_path, folder.name);
    refresh();
    return {
      ok: true,
      data: {
        added: res.added,
        updated: res.updated,
        removed: res.removed,
        total: res.total,
        folders: listMusicFolders(),
        tracks: listMusicTracks(),
      },
    };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "重新扫描失败" };
  }
}

export async function deleteMusicFolderAction(input: {
  folderId: string;
}): Promise<ActionResult<{ folders: MusicFolderRow[]; tracks: MusicTrackRow[] }>> {
  const parsed = z.object({ folderId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const db = getDb();
  const folder = db
    .prepare("SELECT id, source_type FROM music_folders WHERE id = ?")
    .get(parsed.data.folderId) as { id: string; source_type: string } | undefined;
  if (!folder) return { ok: false, error: "文件夹不存在" };

  const uploadedPaths =
    folder.source_type === "upload"
      ? (db
          .prepare("SELECT file_path FROM music_tracks WHERE folder_id = ? AND source_type = 'upload'")
          .all(folder.id) as Array<{ file_path: string }>)
      : [];

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM music_tracks WHERE folder_id = ?").run(folder.id);
    db.prepare("DELETE FROM music_folders WHERE id = ?").run(folder.id);
  });
  tx();

  for (const r of uploadedPaths) unlinkUploadedAudio(r.file_path);
  refresh();
  return {
    ok: true,
    data: {
      folders: listMusicFolders(),
      tracks: listMusicTracks(),
    },
  };
}

export async function fetchMusicLibraryAction(): Promise<
  ActionResult<{ folders: MusicFolderRow[]; tracks: MusicTrackRow[] }>
> {
  return {
    ok: true,
    data: {
      folders: listMusicFolders(),
      tracks: listMusicTracks(),
    },
  };
}
