"use server";

import { revalidatePath } from "next/cache";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getPageByPath, findPageByTitle, indexPage, unindexPage, resolveAllLinks } from "@/lib/indexer";
import { newPageFile, readPageFile, writePageFile, deletePageFile, movePageFile, nowIso } from "@/lib/content";
import { dedupeName, slugifyTitle } from "@/lib/wikilinks";

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 新建页面（文件 + 索引）。
 * folder 为 content/ 下相对目录（如 "wiki" 或 "wiki/生活"），缺省 wiki。
 */
export async function createPage(input: { title: string; folder?: string; template?: string }): Promise<
  ActionResult<{ id: string; path: string }>
> {
  const parsed = z
    .object({ title: z.string().trim().min(1, "标题不能为空"), folder: z.string().trim().optional(), template: z.string().optional() })
    .parse(input);
  const title = parsed.title;
  if (findPageByTitle(title)) {
    return { ok: false, error: `已存在同名页面「${title}」，请改用别名区分` };
  }

  const rawFolder = parsed.folder && parsed.folder.length > 0 ? parsed.folder.replace(/\\/g, "/") : "wiki";
  const dir = rawFolder.replace(/^wiki\/?/, "wiki").replace(/^\/+|\/+$/g, "");

  // 文件名去重
  const db = getDb();
  const exists = (name: string) => {
    const p = dir === "wiki" ? `wiki/${name}.md` : `${dir}/${name}.md`;
    return getPageByPath(p) !== undefined || !!db.prepare("SELECT 1 FROM pages WHERE path = ?").get(p);
  };
  const fileName = dedupeName(slugifyTitle(title), exists);

  const rel = dir === "wiki" ? `wiki/${fileName}.md` : `${dir}/${fileName}.md`;
  const file = newPageFile({
    title,
    type: "wiki",
    relPath: rel,
    body: parsed.template === "blank" ? "" : `# ${title}\n\n`,
  });
  writePageFile(file);
  const row = indexPage(rel);
  if (!row) return { ok: false, error: "索引失败" };
  refresh();
  return { ok: true, data: { id: row, path: rel } };}

/** 更新页面正文 + frontmatter 元数据（autosave 走这里） */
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

/** 重命名/移动页面（文件名与路径可变，id 不变） */
export async function renamePage(input: { id: string; newTitle: string; newFolder?: string }): Promise<ActionResult<{ path: string }>> {
  const parsed = z
    .object({ id: z.string().min(1), newTitle: z.string().trim().min(1), newFolder: z.string().trim().optional() })
    .parse(input);
  const db = getDb();
  const page = db.prepare("SELECT id, path, title FROM pages WHERE id = ?").get(parsed.id) as
    | { id: string; path: string; title: string }
    | undefined;
  if (!page) return { ok: false, error: "页面不存在" };
  if (parsed.newTitle !== page.title) {
    const clash = findPageByTitle(parsed.newTitle);
    if (clash && clash.id !== parsed.id) {
      return { ok: false, error: `标题「${parsed.newTitle}」已被占用` };
    }
  }

  const oldRel = page.path;
  const dir = parsed.newFolder && parsed.newFolder.length > 0 ? parsed.newFolder.replace(/\\/g, "/") : path.posix.dirname(oldRel);
  const fileName = slugifyTitle(parsed.newTitle);
  let rel = dir === "wiki" ? `wiki/${fileName}.md` : `${dir}/${fileName}.md`;
  if (rel !== oldRel) {
    const exists = (p: string) => p !== oldRel && !!db.prepare("SELECT 1 FROM pages WHERE path = ?").get(p);
    let candidate = rel;
    let i = 2;
    while (exists(candidate)) {
      candidate = dir === "wiki" ? `wiki/${fileName}-${i}.md` : `${dir}/${fileName}-${i}.md`;
      i++;
    }
    rel = candidate;
  }

  const disk = readPageFile(oldRel);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };
  const { frontmatter, body } = disk;

  movePageFile(oldRel, rel);
  writePageFile({ frontmatter: { ...frontmatter, title: parsed.newTitle, updated: nowIso() }, body, relPath: rel });

  // 更新索引：旧行删除 + 新路径索引
  unindexPage(parsed.id);
  indexPage(rel);
  resolveAllLinks();
  refresh();
  return { ok: true, data: { path: rel } };
}

export async function deletePage(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const db = getDb();
  const page = db.prepare("SELECT path FROM pages WHERE id = ?").get(parsed.id) as { path: string } | undefined;
  if (!page) return { ok: false, error: "页面不存在" };
  deletePageFile(page.path);
  unindexPage(parsed.id);
  refresh();
  return { ok: true };
}

/** 幽灵页创建：点击未解析链接时触发，落盘 + 索引后跳转 */
export async function createGhostPage(input: { title: string }): Promise<ActionResult<{ id: string; path: string }>> {
  return createPage({ title: input.title });
}

/** 笔记置顶/取消置顶（写回 frontmatter） */
export async function setPinned(input: { id: string; pinned: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), pinned: z.boolean() }).parse(input);
  const db = getDb();
  const page = db.prepare("SELECT id, path FROM pages WHERE id = ?").get(parsed.id) as
    | { id: string; path: string }
    | undefined;
  if (!page) return { ok: false, error: "页面不存在" };
  const disk = readPageFile(page.path);
  if (!disk) return { ok: false, error: "文件不存在（可能被外部删除）" };
  writePageFile({
    frontmatter: { ...disk.frontmatter, pinned: parsed.pinned, updated: nowIso() },
    body: disk.body,
    relPath: page.path,
  });
  indexPage(page.path);
  refresh();
  return { ok: true };
}
