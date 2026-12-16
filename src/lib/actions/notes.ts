"use server";

import { revalidatePath } from "next/cache";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getPageByPath, indexPage } from "@/lib/indexer";
import { newPageFile, writePageFile, readPageFile, nowIso } from "@/lib/content";
import { slugifyTitle, dedupeName } from "@/lib/wikilinks";
import type { ActionResult } from "./pages";

const NOTES_DIR = "notes";

/**
 * 新建笔记：标题缺省「未命名笔记」，重名自动加序号。
 * 与 wiki 的报错策略不同——笔记是高频快速创建流，不打断用户。
 */
export async function createNote(input: { title?: string; tags?: string[]; body?: string }): Promise<
  ActionResult<{ id: string; path: string; title: string }>
> {
  const parsed = z
    .object({
      title: z.string().trim().optional(),
      tags: z.array(z.string()).optional(),
      body: z.string().optional(),
    })
    .parse(input);

  // 标题去重（同名笔记自动编号）
  const base = parsed.title && parsed.title.length > 0 ? parsed.title : "未命名笔记";
  const db = getDb();
  const existsTitle = (t: string) => !!db.prepare("SELECT 1 FROM pages WHERE title = ?").get(t);
  let title = base;
  let i = 2;
  while (existsTitle(title)) {
    title = `${base} ${i}`;
    i++;
  }

  const existsFile = (name: string) => getPageByPath(`notes/${name}.md`) !== undefined;
  const fileName = dedupeName(slugifyTitle(title), existsFile);
  const relPath = path.posix.join(NOTES_DIR, `${fileName}.md`);

  const file = newPageFile({
    title,
    type: "note",
    relPath,
    body: parsed.body ?? "",
    tags: parsed.tags,
  });
  writePageFile(file);
  const id = indexPage(relPath);
  if (!id) return { ok: false, error: "索引失败" };
  revalidatePath("/", "layout");
  return { ok: true, data: { id, path: relPath, title } };
}

/** 笔记置顶/取消置顶（写回 frontmatter，与 updatePage 走同一文件路径） */
export async function setNotePinned(input: { id: string; pinned: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), pinned: z.boolean() }).parse(input);
  const db = getDb();
  const page = db.prepare("SELECT id, path FROM pages WHERE id = ?").get(parsed.id) as
    | { id: string; path: string }
    | undefined;
  if (!page) return { ok: false, error: "笔记不存在" };
  const disk = readPageFile(page.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };
  writePageFile({
    frontmatter: { ...disk.frontmatter, pinned: parsed.pinned, updated: nowIso() },
    body: disk.body,
    relPath: page.path,
  });
  indexPage(page.path);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** 更新笔记标签（列表页快捷编辑） */
export async function setNoteTags(input: { id: string; tags: string[] }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), tags: z.array(z.string()) }).parse(input);
  const db = getDb();
  const page = db.prepare("SELECT id, path FROM pages WHERE id = ?").get(parsed.id) as
    | { id: string; path: string }
    | undefined;
  if (!page) return { ok: false, error: "笔记不存在" };
  const disk = readPageFile(page.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };
  writePageFile({
    frontmatter: { ...disk.frontmatter, tags: parsed.tags, updated: nowIso() },
    body: disk.body,
    relPath: page.path,
  });
  indexPage(page.path);
  revalidatePath("/", "layout");
  return { ok: true };
}
