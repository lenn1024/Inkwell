"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { fetchBookmarkMeta } from "@/lib/metadata-fetch";
import { extractHighlights, hostOf, normalizeBookmarkUrl, tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 收藏 Server Actions（§6.4）。
 * 保存流程：URL + 可选标签 → 抓取 og 元信息（5s 超时，失败静默降级）→ 卡片入列。
 * 断网时仅 URL 也必须保存成功（验收硬性要求）。
 */
export async function createBookmark(input: {
  url: string;
  tags?: string;
}): Promise<ActionResult<{ id: string; fetched: boolean; title: string }>> {
  const parsed = z
    .object({
      url: z.string().trim().min(1, "请输入 URL"),
      tags: z.string().max(200).optional(),
    })
    .parse(input);

  // 规范化：缺协议补 https://，非法/非 http(s)/主机无点拒绝
  const url = normalizeBookmarkUrl(parsed.url);
  if (!url) {
    return { ok: false, error: "URL 格式不正确（仅支持 http/https 链接）" };
  }

  // 元信息抓取：失败不阻断保存
  const meta = await fetchBookmarkMeta(url).catch(() => null);
  const title = meta?.title || hostOf(url);
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO bookmarks(id, url, title, description, favicon, status, tags, reading_notes, highlights, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'inbox', ?, NULL, '[]', ?, ?)`,
    )
    .run(
      id,
      url,
      title,
      meta?.description ?? null,
      meta?.favicon ?? null,
      tagsToString(tagsFromString(parsed.tags ?? "")),
      nowIso(),
      nowIso(),
    );
  refresh();
  return { ok: true, data: { id, fetched: meta !== null, title } };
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
    .parse(input);
  getDb()
    .prepare("UPDATE bookmarks SET status = ?, updated_at = ? WHERE id = ?")
    .run(parsed.status, nowIso(), parsed.id);
  refresh();
  return { ok: true };
}

export async function setBookmarkTags(input: {
  id: string;
  tags: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({ id: z.string().min(1), tags: z.string().max(200) })
    .parse(input);
  getDb()
    .prepare("UPDATE bookmarks SET tags = ?, updated_at = ? WHERE id = ?")
    .run(tagsToString(tagsFromString(parsed.tags)), nowIso(), parsed.id);
  refresh();
  return { ok: true };
}

export async function updateBookmarkTitle(input: {
  id: string;
  title: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({ id: z.string().min(1), title: z.string().trim().min(1, "标题不能为空").max(200) })
    .parse(input);
  getDb()
    .prepare("UPDATE bookmarks SET title = ?, updated_at = ? WHERE id = ?")
    .run(parsed.title, nowIso(), parsed.id);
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
    .parse(input);
  const highlights = JSON.stringify(extractHighlights(parsed.notes));
  getDb()
    .prepare("UPDATE bookmarks SET reading_notes = ?, highlights = ?, updated_at = ? WHERE id = ?")
    .run(parsed.notes, highlights, nowIso(), parsed.id);
  refresh();
  return { ok: true };
}

export async function deleteBookmark(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  getDb().prepare("DELETE FROM bookmarks WHERE id = ?").run(parsed.id);
  refresh();
  return { ok: true };
}
