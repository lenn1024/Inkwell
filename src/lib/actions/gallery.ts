"use server";

import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import { normalizeGalleryUrl, sanitizeHexColor } from "@/lib/gallery-core";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

function unlinkGalleryFile(relPath: string): void {
  const clean = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/gallery/")) return;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "gallery")) + path.sep;
  if (!abs.startsWith(root)) return;
  try {
    fs.rmSync(abs, { force: true });
  } catch {
    /* 文件已不存在则忽略 */
  }
}

export async function updateGalleryImage(input: {
  id: string;
  title?: string;
  sourceUrl?: string | null;
  tags?: string;
  notes?: string | null;
  dominantColor?: string | null;
  palette?: string[];
  width?: number | null;
  height?: number | null;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1, "标题不能为空").max(160).optional(),
      sourceUrl: z.string().trim().max(500).nullish(),
      tags: z.string().max(300).optional(),
      notes: z.string().max(4000).nullish(),
      dominantColor: z.string().max(16).nullish(),
      palette: z.array(z.string()).max(6).optional(),
      width: z.number().int().positive().max(30000).nullish(),
      height: z.number().int().positive().max(30000).nullish(),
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
  if (parsed.data.sourceUrl !== undefined) {
    const raw = parsed.data.sourceUrl?.trim() ?? "";
    const normalized = raw ? normalizeGalleryUrl(raw) : null;
    if (raw && !normalized) return { ok: false, error: "出处链接格式不正确" };
    sets.push("source_url = ?");
    params.push(normalized);
  }
  if (parsed.data.tags !== undefined) {
    sets.push("tags = ?");
    params.push(tagsToString(tagsFromString(parsed.data.tags)));
  }
  if (parsed.data.notes !== undefined) {
    sets.push("notes = ?");
    params.push(parsed.data.notes?.trim() || null);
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
  if (parsed.data.width !== undefined) {
    sets.push("width = ?");
    params.push(parsed.data.width ?? null);
  }
  if (parsed.data.height !== undefined) {
    sets.push("height = ?");
    params.push(parsed.data.height ?? null);
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE gallery_images SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "图片不存在" };
  refresh();
  return { ok: true };
}

export async function setGalleryFavorite(input: { id: string; favorite: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), favorite: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const res = getDb()
    .prepare("UPDATE gallery_images SET favorite = ? WHERE id = ?")
    .run(parsed.data.favorite ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "图片不存在" };
  refresh();
  return { ok: true };
}

export async function deleteGalleryImage(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const db = getDb();
  const row = db
    .prepare("SELECT file_path FROM gallery_images WHERE id = ?")
    .get(parsed.data.id) as { file_path: string } | undefined;
  db.prepare("DELETE FROM gallery_images WHERE id = ?").run(parsed.data.id);
  if (row) unlinkGalleryFile(row.file_path);
  refresh();
  return { ok: true };
}

export async function batchDeleteGalleryImages(input: { ids: string[] }): Promise<ActionResult<{ deleted: number }>> {
  const parsed = z.object({ ids: z.array(z.string().min(1)).min(1).max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const db = getDb();
  const select = db.prepare("SELECT file_path FROM gallery_images WHERE id = ?");
  const del = db.prepare("DELETE FROM gallery_images WHERE id = ?");
  const files: string[] = [];
  let deleted = 0;
  const tx = db.transaction(() => {
    for (const id of parsed.data.ids) {
      const row = select.get(id) as { file_path: string } | undefined;
      if (row) {
        files.push(row.file_path);
        del.run(id);
        deleted++;
      }
    }
  });
  tx();
  for (const f of files) unlinkGalleryFile(f);
  refresh();
  return { ok: true, data: { deleted } };
}
