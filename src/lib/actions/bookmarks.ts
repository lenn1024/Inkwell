"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { fetchBookmarkMeta } from "@/lib/metadata-fetch";
import {
  extractHighlights,
  normalizeBookmarkUrl,
  siteNameFromUrl,
  tagsFromString,
  tagsToString,
  trimSummary,
} from "@/lib/bookmarks-core";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 收藏 Server Actions（§6.4）。
 * 保存流程：URL + 可选站点名/简介/标签 → 抓取站点名称与约 200 字简介（失败静默降级为友好站点名）→ 卡片入列。
 * 断网时仅 URL 也必须保存成功。
 */
export async function createBookmark(input: {
  url: string;
  tags?: string;
  title?: string;
  description?: string;
}): Promise<ActionResult<{ id: string; fetched: boolean; title: string; hasDescription: boolean }>> {
  const parsed = z
    .object({
      url: z.string().trim().min(1, "请输入 URL"),
      tags: z.string().max(200).optional(),
      title: z.string().trim().max(200).optional(),
      description: z.string().trim().max(1000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入不合法" };
  }

  const url = normalizeBookmarkUrl(parsed.data.url);
  if (!url) {
    return { ok: false, error: "URL 格式不正确（仅支持 http/https 链接）" };
  }

  const meta = await fetchBookmarkMeta(url).catch(() => null);
  const title = parsed.data.title || meta?.title || siteNameFromUrl(url);
  const rawDesc = parsed.data.description || meta?.description || null;
  const description = rawDesc ? trimSummary(rawDesc, 200, 260) : null;

  const id = randomUUID();
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO bookmarks(id, url, title, description, favicon, status, tags, reading_notes, highlights, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'inbox', ?, NULL, '[]', ?, ?)`,
    )
    .run(
      id,
      url,
      title,
      description,
      meta?.favicon ?? null,
      tagsToString(tagsFromString(parsed.data.tags ?? "")),
      now,
      now,
    );
  refresh();
  return { ok: true, data: { id, fetched: meta !== null, title, hasDescription: Boolean(description) } };
}

/** 重新抓取已有收藏的站点名称、约 200 字简介与图标 */
export async function refreshBookmarkMeta(input: {
  id: string;
}): Promise<ActionResult<{ title: string; hasDescription: boolean }>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };

  const row = getDb()
    .prepare("SELECT url, title, description, favicon FROM bookmarks WHERE id = ?")
    .get(parsed.data.id) as
    | { url: string; title: string; description: string | null; favicon: string | null }
    | undefined;
  if (!row) return { ok: false, error: "收藏不存在" };

  const meta = await fetchBookmarkMeta(row.url).catch(() => null);
  if (!meta) {
    return { ok: false, error: "无法获取该站点信息，可能被拦截或需登录，可点击编辑手动填写" };
  }

  const nextTitle = meta.title || siteNameFromUrl(row.url);
  const nextDesc = meta.description ?? row.description;
  const nextFavicon = meta.favicon ?? row.favicon;

  getDb()
    .prepare("UPDATE bookmarks SET title = ?, description = ?, favicon = ?, updated_at = ? WHERE id = ?")
    .run(nextTitle, nextDesc, nextFavicon, nowIso(), parsed.data.id);
  refresh();
  return { ok: true, data: { title: nextTitle, hasDescription: Boolean(nextDesc) } };
}

/** 就地编辑站点名称、简介与标签 */
export async function updateBookmark(input: {
  id: string;
  title?: string;
  description?: string | null;
  tags?: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1, "站点名称不能为空").max(200).optional(),
      description: z.string().trim().max(1000).nullish(),
      tags: z.string().max(200).optional(),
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
  if (parsed.data.description !== undefined) {
    const clean = parsed.data.description?.trim() || null;
    sets.push("description = ?");
    params.push(clean);
  }
  if (parsed.data.tags !== undefined) {
    sets.push("tags = ?");
    params.push(tagsToString(tagsFromString(parsed.data.tags)));
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE bookmarks SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "收藏不存在" };
  refresh();
  return { ok: true };
}

/** 状态流转：inbox → reading → done → archived */
export async function setBookmarkStatus(input: {
  id: string;
  status: "inbox" | "reading" | "done" | "archived";
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      status: z.enum(["inbox", "reading", "done", "archived"]),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  getDb()
    .prepare("UPDATE bookmarks SET status = ?, updated_at = ? WHERE id = ?")
    .run(parsed.data.status, nowIso(), parsed.data.id);
  refresh();
  return { ok: true };
}

export async function setBookmarkTags(input: {
  id: string;
  tags: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({ id: z.string().min(1), tags: z.string().max(200) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  getDb()
    .prepare("UPDATE bookmarks SET tags = ?, updated_at = ? WHERE id = ?")
    .run(tagsToString(tagsFromString(parsed.data.tags)), nowIso(), parsed.data.id);
  refresh();
  return { ok: true };
}

export async function updateBookmarkTitle(input: {
  id: string;
  title: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({ id: z.string().min(1), title: z.string().trim().min(1, "标题不能为空").max(200) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "标题不能为空" };
  getDb()
    .prepare("UPDATE bookmarks SET title = ?, updated_at = ? WHERE id = ?")
    .run(parsed.data.title, nowIso(), parsed.data.id);
  refresh();
  return { ok: true };
}

/** 保存阅读笔记（markdown）：同步抽取 ==高亮== 摘录入 highlights 列 */
export async function saveReadingNotes(input: {
  id: string;
  notes: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({ id: z.string().min(1), notes: z.string().max(100_000) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const highlights = JSON.stringify(extractHighlights(parsed.data.notes));
  getDb()
    .prepare("UPDATE bookmarks SET reading_notes = ?, highlights = ?, updated_at = ? WHERE id = ?")
    .run(parsed.data.notes, highlights, nowIso(), parsed.data.id);
  refresh();
  return { ok: true };
}

export async function deleteBookmark(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  getDb().prepare("DELETE FROM bookmarks WHERE id = ?").run(parsed.data.id);
  refresh();
  return { ok: true };
}
