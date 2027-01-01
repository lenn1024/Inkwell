"use server";

import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import {
  ensureVideoTables,
  listVideoFolders,
  listVideos,
  refreshVideoFolderCount,
  scanLocalVideoFolder,
  type VideoFolderRow,
  type VideoRow,
} from "@/lib/videos";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

function unlinkUploadedVideo(relPath: string | null): void {
  if (!relPath) return;
  const clean = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/videos/")) return;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "videos")) + path.sep;
  if (!abs.startsWith(root)) return;
  try {
    fs.rmSync(abs, { force: true });
  } catch {
    /* ignore */
  }
}

export async function toggleVideoFavorite(input: {
  id: string;
  favorite: boolean;
}): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), favorite: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensureVideoTables();
  const res = getDb()
    .prepare("UPDATE videos SET favorite = ? WHERE id = ?")
    .run(parsed.data.favorite ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "视频不存在" };
  refresh();
  return { ok: true };
}

export async function saveVideoProgress(input: {
  id: string;
  position: number;
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  incrementPlay?: boolean;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      position: z.number().min(0).max(86400 * 7),
      duration: z.number().positive().max(86400 * 7).nullish(),
      width: z.number().int().positive().max(16384).nullish(),
      height: z.number().int().positive().max(16384).nullish(),
      incrementPlay: z.boolean().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };

  ensureVideoTables();
  const now = nowIso();
  const pos = Math.round(parsed.data.position * 10) / 10;
  const dur = parsed.data.duration ? Math.round(parsed.data.duration * 10) / 10 : null;

  getDb()
    .prepare(
      `UPDATE videos SET
         last_position = ?,
         last_watched_at = ?,
         duration = COALESCE(?, duration),
         width = COALESCE(?, width),
         height = COALESCE(?, height),
         play_count = play_count + ?
       WHERE id = ?`,
    )
    .run(
      pos,
      now,
      dur,
      parsed.data.width ?? null,
      parsed.data.height ?? null,
      parsed.data.incrementPlay ? 1 : 0,
      parsed.data.id,
    );

  return { ok: true };
}

export async function updateVideoMeta(input: {
  id: string;
  title?: string;
  tags?: string;
  notes?: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1, "标题不能为空").max(180).optional(),
      tags: z.string().max(300).optional(),
      notes: z.string().max(20000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  ensureVideoTables();
  const sets: string[] = [];
  const params: unknown[] = [];

  if (parsed.data.title !== undefined) {
    sets.push("title = ?");
    params.push(parsed.data.title);
  }
  if (parsed.data.tags !== undefined) {
    sets.push("tags = ?");
    params.push(tagsToString(tagsFromString(parsed.data.tags)));
  }
  if (parsed.data.notes !== undefined) {
    sets.push("notes = ?");
    params.push(parsed.data.notes.trim());
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE videos SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "视频不存在" };
  refresh();
  return { ok: true };
}

export async function deleteVideoAction(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensureVideoTables();
  const db = getDb();
  const row = db
    .prepare("SELECT folder_id, file_path, subtitle_path, source_type FROM videos WHERE id = ?")
    .get(parsed.data.id) as
    | { folder_id: string | null; file_path: string; subtitle_path: string | null; source_type: string }
    | undefined;
  if (!row) return { ok: true };

  db.prepare("DELETE FROM videos WHERE id = ?").run(parsed.data.id);
  if (row.source_type === "upload") {
    unlinkUploadedVideo(row.file_path);
    unlinkUploadedVideo(row.subtitle_path);
  }
  refreshVideoFolderCount(row.folder_id);
  refresh();
  return { ok: true };
}

export async function rescanVideoFolderAction(input: {
  folderId: string;
}): Promise<
  ActionResult<{
    added: number;
    updated: number;
    removed: number;
    total: number;
    folders: VideoFolderRow[];
    videos: VideoRow[];
  }>
> {
  const parsed = z.object({ folderId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensureVideoTables();

  const folder = getDb()
    .prepare("SELECT id, name, dir_path, source_type FROM video_folders WHERE id = ?")
    .get(parsed.data.folderId) as { id: string; name: string; dir_path: string; source_type: string } | undefined;
  if (!folder) return { ok: false, error: "文件夹不存在" };
  if (folder.source_type !== "local") {
    return { ok: false, error: "上传目录无需重新扫描本地路径" };
  }

  try {
    const res = scanLocalVideoFolder(folder.dir_path, folder.name);
    refresh();
    return {
      ok: true,
      data: {
        added: res.added,
        updated: res.updated,
        removed: res.removed,
        total: res.total,
        folders: listVideoFolders(),
        videos: listVideos(),
      },
    };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : "重新扫描失败" };
  }
}

export async function deleteVideoFolderAction(input: {
  folderId: string;
}): Promise<ActionResult<{ folders: VideoFolderRow[]; videos: VideoRow[] }>> {
  const parsed = z.object({ folderId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensureVideoTables();
  const db = getDb();
  const folder = db
    .prepare("SELECT id, source_type FROM video_folders WHERE id = ?")
    .get(parsed.data.folderId) as { id: string; source_type: string } | undefined;
  if (!folder) return { ok: false, error: "文件夹不存在" };

  const uploaded =
    folder.source_type === "upload"
      ? (db
          .prepare("SELECT file_path, subtitle_path FROM videos WHERE folder_id = ? AND source_type = 'upload'")
          .all(folder.id) as Array<{ file_path: string; subtitle_path: string | null }>)
      : [];

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM videos WHERE folder_id = ?").run(folder.id);
    db.prepare("DELETE FROM video_folders WHERE id = ?").run(folder.id);
  });
  tx();

  for (const r of uploaded) {
    unlinkUploadedVideo(r.file_path);
    unlinkUploadedVideo(r.subtitle_path);
  }
  refresh();
  return {
    ok: true,
    data: {
      folders: listVideoFolders(),
      videos: listVideos(),
    },
  };
}

export async function fetchVideoLibraryAction(): Promise<
  ActionResult<{ folders: VideoFolderRow[]; videos: VideoRow[] }>
> {
  return {
    ok: true,
    data: {
      folders: listVideoFolders(),
      videos: listVideos(),
    },
  };
}
