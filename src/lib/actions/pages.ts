"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { findPageByTitle, indexPage, unindexPage, resolveAllLinks } from "@/lib/indexer";
import { readPageFile, writePageFile, deletePageFile, nowIso } from "@/lib/content";
import { deleteAttachmentsForPage } from "@/lib/attachments";

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

function refresh(): void {
  revalidatePath("/", "layout");
}

/** 更新页面正文 + frontmatter 元数据（笔记编辑器的 autosave 走这里） */
export async function updatePage(input: {
  id: string;
  body?: string;
  title?: string;
  aliases?: string[];
  tags?: string[];
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      body: z.string().optional(),
      title: z.string().trim().min(1).optional(),
      aliases: z.array(z.string()).optional(),
      tags: z.array(z.string()).optional(),
    })
    .parse(input);

  const db = getDb();
  const page = db.prepare("SELECT id, path FROM pages WHERE id = ?").get(parsed.id) as
    | { id: string; path: string }
    | undefined;
  if (!page) return { ok: false, error: "页面不存在（可能已被删除）" };

  const disk = readPageFile(page.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };
  const { frontmatter } = disk;

  const nextTitle = parsed.title ?? frontmatter.title;
  const nextAliases = parsed.aliases ?? frontmatter.aliases;
  const nextTags = parsed.tags ?? frontmatter.tags;
  const nextBody = parsed.body ?? disk.body;

  // 标题重名校验（改名时）
  if (parsed.title && parsed.title !== frontmatter.title) {
    const clash = findPageByTitle(parsed.title);
    if (clash && clash.id !== parsed.id) {
      return { ok: false, error: `标题「${parsed.title}」已被占用` };
    }
  }

  writePageFile({
    frontmatter: { ...frontmatter, title: nextTitle, aliases: nextAliases, tags: nextTags, updated: nowIso() },
    body: nextBody,
    relPath: page.path,
  });
  indexPage(page.path);
  resolveAllLinks();
  refresh();
  return { ok: true };
}

export async function deletePage(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const db = getDb();
  const page = db.prepare("SELECT path FROM pages WHERE id = ?").get(parsed.id) as { path: string } | undefined;
  if (!page) return { ok: false, error: "页面不存在" };
  deletePageFile(page.path);
  deleteAttachmentsForPage(parsed.id);
  unindexPage(parsed.id);
  refresh();
  return { ok: true };
}
