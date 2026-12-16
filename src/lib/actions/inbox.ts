"use server";

import { revalidatePath } from "next/cache";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getPageById, getPageByPath, indexPage, unindexPage, resolveAllLinks } from "@/lib/indexer";
import { newPageFile, writePageFile, readPageFile, deletePageFile, nowIso } from "@/lib/content";
import { slugifyTitle, dedupeName } from "@/lib/wikilinks";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 收件箱条目 → 笔记：把捕捉内容搬进 notes/<slug>.md，
 * 正文原样保留（首行提升为标题），原 inbox 文件删除。
 */
export async function convertInboxToNote(input: { id: string }): Promise<ActionResult<{ path: string; title: string }>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const row = getPageById(parsed.id);
  if (!row) return { ok: false, error: "收件箱条目不存在" };
  const disk = readPageFile(row.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };

  const rawBody = disk.body.trim();
  const firstLine = rawBody.split("\n")[0]?.replace(/^#+\s*/, "").trim() || row.title;
  const title = firstLine.slice(0, 80) || "未命名笔记";

  // 标题同名自动编号
  const db = getDb();
  const existsTitle = (t: string) => !!db.prepare("SELECT 1 FROM pages WHERE title = ? AND id != ?").get(t, parsed.id);
  let finalTitle = title;
  let i = 2;
  while (existsTitle(finalTitle)) {
    finalTitle = `${title} ${i}`;
    i++;
  }

  const existsFile = (name: string) => getPageByPath(`notes/${name}.md`) !== undefined;
  const fileName = dedupeName(slugifyTitle(finalTitle), existsFile);
  const relPath = path.posix.join("notes", `${fileName}.md`);

  const note = newPageFile({
    title: finalTitle,
    type: "note",
    relPath,
    body: rawBody,
    tags: disk.frontmatter.tags,
  });
  writePageFile(note);

  deletePageFile(row.path);
  unindexPage(parsed.id);
  indexPage(relPath);
  resolveAllLinks();
  refresh();
  return { ok: true, data: { path: relPath, title: finalTitle } };
}

/** 收件箱条目 → 任务（tasks 表，M3 待办流） */
export async function convertInboxToTask(input: { id: string }): Promise<ActionResult<{ taskId: string }>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const row = getPageById(parsed.id);
  if (!row) return { ok: false, error: "收件箱条目不存在" };
  const disk = readPageFile(row.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };

  const rawBody = disk.body.trim();
  const title = (rawBody.split("\n")[0]?.replace(/^#+\s*/, "").trim() || row.title).slice(0, 120);
  const notes = rawBody.split("\n").slice(1).join("\n").trim() || null;
  const taskId = randomUUID();

  const db = getDb();
  db.prepare(
    `INSERT INTO tasks(id, title, notes, status, priority, created_at)
     VALUES (?, ?, ?, 'todo', 'medium', ?)`,
  ).run(taskId, title, notes, nowIso());

  deletePageFile(row.path);
  unindexPage(parsed.id);
  refresh();
  return { ok: true, data: { taskId } };
}

/** 删除收件箱条目 */
export async function deleteInboxItem(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const row = getPageById(parsed.id);
  if (!row) return { ok: false, error: "收件箱条目不存在" };
  deletePageFile(row.path);
  unindexPage(parsed.id);
  refresh();
  return { ok: true };
}
