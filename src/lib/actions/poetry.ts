"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import { ensurePoetryTable, listPoetryWorks } from "@/lib/poetry";
import {
  STARTER_POETRY_WORKS,
  type PoetryCategory,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";
import type { ActionResult } from "./pages";

const CATEGORY_ENUM = z.enum(["shi", "ci", "wen", "fu", "qu"]);
const LAYOUT_ENUM = z.enum(["horizontal", "vertical"]);

function refresh(): void {
  revalidatePath("/", "layout");
}

export async function createPoetryWork(input: {
  title: string;
  subtitle?: string;
  category?: PoetryCategory;
  dynasty?: string;
  author?: string;
  content: string;
  highlight?: string;
  notes?: string;
  tags?: string;
  layout?: PoetryLayout;
}): Promise<ActionResult<PoetryWorkRow>> {
  const parsed = z
    .object({
      title: z.string().trim().min(1, "篇名不能为空").max(160),
      subtitle: z.string().trim().max(400).optional(),
      category: CATEGORY_ENUM.optional(),
      dynasty: z.string().trim().max(40).optional(),
      author: z.string().trim().max(80).optional(),
      content: z.string().trim().min(1, "正文不能为空").max(60000),
      highlight: z.string().trim().max(400).optional(),
      notes: z.string().trim().max(20000).optional(),
      tags: z.string().max(300).optional(),
      layout: LAYOUT_ENUM.optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  ensurePoetryTable();
  const id = randomUUID();
  const now = nowIso();
  const row: PoetryWorkRow = {
    id,
    title: parsed.data.title,
    subtitle: parsed.data.subtitle ?? "",
    category: parsed.data.category ?? "shi",
    dynasty: parsed.data.dynasty ?? "",
    author: parsed.data.author ?? "",
    content: parsed.data.content,
    highlight: parsed.data.highlight ?? "",
    notes: parsed.data.notes ?? "",
    tags: tagsToString(tagsFromString(parsed.data.tags ?? "")),
    layout: parsed.data.layout ?? "horizontal",
    pinned: 0,
    favorite: 0,
    created_at: now,
    updated_at: now,
  };

  getDb()
    .prepare(
      `INSERT INTO poetry_works(
        id, title, subtitle, category, dynasty, author, content, highlight,
        notes, tags, layout, pinned, favorite, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    )
    .run(
      row.id,
      row.title,
      row.subtitle,
      row.category,
      row.dynasty,
      row.author,
      row.content,
      row.highlight,
      row.notes,
      row.tags,
      row.layout,
      row.created_at,
      row.updated_at,
    );

  refresh();
  return { ok: true, data: row };
}

export async function updatePoetryWork(input: {
  id: string;
  title?: string;
  subtitle?: string;
  category?: PoetryCategory;
  dynasty?: string;
  author?: string;
  content?: string;
  highlight?: string;
  notes?: string;
  tags?: string;
  layout?: PoetryLayout;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1, "篇名不能为空").max(160).optional(),
      subtitle: z.string().trim().max(400).optional(),
      category: CATEGORY_ENUM.optional(),
      dynasty: z.string().trim().max(40).optional(),
      author: z.string().trim().max(80).optional(),
      content: z.string().trim().min(1, "正文不能为空").max(60000).optional(),
      highlight: z.string().trim().max(400).optional(),
      notes: z.string().trim().max(20000).optional(),
      tags: z.string().max(300).optional(),
      layout: LAYOUT_ENUM.optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  ensurePoetryTable();
  const sets: string[] = [];
  const params: unknown[] = [];

  if (parsed.data.title !== undefined) {
    sets.push("title = ?");
    params.push(parsed.data.title);
  }
  if (parsed.data.subtitle !== undefined) {
    sets.push("subtitle = ?");
    params.push(parsed.data.subtitle);
  }
  if (parsed.data.category !== undefined) {
    sets.push("category = ?");
    params.push(parsed.data.category);
  }
  if (parsed.data.dynasty !== undefined) {
    sets.push("dynasty = ?");
    params.push(parsed.data.dynasty);
  }
  if (parsed.data.author !== undefined) {
    sets.push("author = ?");
    params.push(parsed.data.author);
  }
  if (parsed.data.content !== undefined) {
    sets.push("content = ?");
    params.push(parsed.data.content);
  }
  if (parsed.data.highlight !== undefined) {
    sets.push("highlight = ?");
    params.push(parsed.data.highlight);
  }
  if (parsed.data.notes !== undefined) {
    sets.push("notes = ?");
    params.push(parsed.data.notes);
  }
  if (parsed.data.tags !== undefined) {
    sets.push("tags = ?");
    params.push(tagsToString(tagsFromString(parsed.data.tags)));
  }
  if (parsed.data.layout !== undefined) {
    sets.push("layout = ?");
    params.push(parsed.data.layout);
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE poetry_works SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "篇目不存在" };
  refresh();
  return { ok: true };
}

export async function togglePoetryPin(input: {
  id: string;
  pinned: boolean;
}): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), pinned: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensurePoetryTable();
  const res = getDb()
    .prepare("UPDATE poetry_works SET pinned = ? WHERE id = ?")
    .run(parsed.data.pinned ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "篇目不存在" };
  refresh();
  return { ok: true };
}

export async function togglePoetryFavorite(input: {
  id: string;
  favorite: boolean;
}): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), favorite: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensurePoetryTable();
  const res = getDb()
    .prepare("UPDATE poetry_works SET favorite = ? WHERE id = ?")
    .run(parsed.data.favorite ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "篇目不存在" };
  refresh();
  return { ok: true };
}

export async function deletePoetryWork(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  ensurePoetryTable();
  getDb().prepare("DELETE FROM poetry_works WHERE id = ?").run(parsed.data.id);
  refresh();
  return { ok: true };
}

/** 一键导入 5 篇传世名作（涵盖诗、词、古文、赋、曲），幂等跳过已有篇名 */
export async function importStarterPoetryAction(): Promise<
  ActionResult<{ added: number; works: PoetryWorkRow[] }>
> {
  ensurePoetryTable();
  const db = getDb();
  const now = nowIso();
  const existingTitles = new Set(
    (db.prepare("SELECT title FROM poetry_works").all() as Array<{ title: string }>).map((r) => r.title),
  );
  const insert = db.prepare(
    `INSERT INTO poetry_works(
      id, title, subtitle, category, dynasty, author, content, highlight,
      notes, tags, layout, pinned, favorite, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
  );

  let added = 0;
  const tx = db.transaction(() => {
    for (const item of STARTER_POETRY_WORKS) {
      if (existingTitles.has(item.title)) continue;
      insert.run(
        randomUUID(),
        item.title,
        item.subtitle,
        item.category,
        item.dynasty,
        item.author,
        item.content,
        item.highlight,
        item.notes,
        item.tags,
        item.layout,
        now,
        now,
      );
      added++;
    }
  });
  tx();

  refresh();
  return { ok: true, data: { added, works: listPoetryWorks() } };
}
