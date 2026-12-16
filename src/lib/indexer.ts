import { getDb, ftsUpsert, ftsDelete } from "./db";
import { extractWikilinks, normalizeTitle } from "./wikilinks";
import { listAllMdFiles, readPageFile } from "./content";

export interface IndexedPageRow {
  id: string;
  path: string;
  type: string;
  title: string;
  aliases: string;
  tags: string;
  word_count: number;
  pinned: number;
  created_at: string;
  updated_at: string;
}

/** 重建 title 索引（含别名），归一化 key → id */
function buildTitleIndex(): Map<string, string> {
  const db = getDb();
  const rows = db.prepare("SELECT id, title, aliases FROM pages").all() as {
    id: string;
    title: string;
    aliases: string;
  }[];
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(normalizeTitle(r.title), r.id);
    for (const a of r.aliases.split(",").map((s) => s.trim()).filter(Boolean)) {
      map.set(normalizeTitle(a), r.id);
    }
  }
  return map;
}

/** 索引单个页面（upsert pages + page_links + FTS）。返回页面 id。 */
export function indexPage(relPath: string): string | null {
  const page = readPageFile(relPath);
  if (!page) return null;
  const db = getDb();
  const { frontmatter: fm, body } = page;

  const wordCount = countWords(body);
  db.prepare(
    `INSERT INTO pages(id, path, type, title, aliases, tags, word_count, pinned, created_at, updated_at)
     VALUES (@id, @path, @type, @title, @aliases, @tags, @word_count, @pinned, @created_at, @updated_at)
     ON CONFLICT(id) DO UPDATE SET
       path = @path, type = @type, title = @title, aliases = @aliases, tags = @tags,
       word_count = @word_count, pinned = @pinned, updated_at = @updated_at`,
  ).run({
    id: fm.id,
    path: page.relPath,
    type: fm.type,
    title: fm.title,
    aliases: fm.aliases.join(", "),
    tags: fm.tags.join(", "),
    word_count: wordCount,
    pinned: fm.pinned ? 1 : 0,
    created_at: fm.created,
    updated_at: fm.updated,
  });

  // 同步 path 变化时删除旧路径行（rename 后 id 不变但 path 唯一约束可能撞旧行）
  db.prepare("DELETE FROM pages WHERE id = @id AND path != @path").run({ id: fm.id, path: page.relPath });

  // 重建该页的出链
  db.prepare("DELETE FROM page_links WHERE source_id = ?").run(fm.id);
  const titleIndex = buildTitleIndex();
  const seen = new Set<string>();
  for (const link of extractWikilinks(body)) {
    const key = normalizeTitle(link.target);
    if (seen.has(key)) continue;
    seen.add(key);
    const resolved = titleIndex.get(key) ?? null;
    db.prepare(
      "INSERT OR REPLACE INTO page_links(source_id, target_title, resolved_id) VALUES (?, ?, ?)",
    ).run(fm.id, link.target, resolved);
  }

  // 重新解析所有页面的出链（标题索引可能因本页新增而变化）
  resolveAllLinks();

  ftsUpsert(db, { id: fm.id, title: fm.title, aliases: fm.aliases.join(" "), content: body });
  return fm.id;
}

/** 删除页面的索引行（文件已删时调用） */
export function unindexPage(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM pages WHERE id = ?").run(id);
  db.prepare("DELETE FROM page_links WHERE source_id = ? OR resolved_id = ?").run(id, id);
  db.prepare("UPDATE page_links SET resolved_id = NULL WHERE resolved_id = ?").run(id);
  ftsDelete(db, id);
}

/** 全库反解析：所有出链重新对齐 title 索引（页面删除/改名后调用） */
export function resolveAllLinks(): void {
  const db = getDb();
  const titleIndex = buildTitleIndex();
  const rows = db.prepare("SELECT source_id, target_title FROM page_links").all() as {
    source_id: string;
    target_title: string;
  }[];
  const stmt = db.prepare("UPDATE page_links SET resolved_id = ? WHERE source_id = ? AND target_title = ?");
  for (const r of rows) {
    const key = normalizeTitle(r.target_title);
    const existing = db
      .prepare("SELECT resolved_id FROM page_links WHERE source_id = ? AND target_title = ?")
      .get(r.source_id, r.target_title) as { resolved_id: string | null } | undefined;
    const resolved = titleIndex.get(key) ?? null;
    if (!existing || existing.resolved_id !== resolved) {
      stmt.run(resolved, r.source_id, r.target_title);
    }
  }
}

/** 全量重建：fs 扫描 → 清表 → 逐页索引。返回索引页数。 */
export function rebuildAll(): number {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM page_links").run();
    db.prepare("DELETE FROM pages").run();
    db.exec("DELETE FROM pages_fts");
  });
  tx();
  const files = listAllMdFiles();
  for (const f of files) {
    indexPage(f);
  }
  return files.length;
}

/** 字数统计：中文按字计，拉丁按词计 */
export function countWords(body: string): number {
  const cjk = (body.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
  const latin = (body.match(/[A-Za-z0-9]+/g) ?? []).length;
  return cjk + latin;
}

/** 查询：按 id 取页面行 */
export function getPageById(id: string): IndexedPageRow | undefined {
  return getDb().prepare("SELECT * FROM pages WHERE id = ?").get(id) as IndexedPageRow | undefined;
}

/** 查询：索引页数（侧栏索引状态用；0 = 未构建） */
export function countIndexedPages(): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM pages").get() as { n: number }).n;
}

/** 查询：全部 wiki 页面轻量引用（wikilink 补全候选项） */
export function listWikiPageRefs(): { id: string; title: string; path: string }[] {
  return getDb()
    .prepare("SELECT id, title, path FROM pages WHERE type = 'wiki' ORDER BY title")
    .all() as { id: string; title: string; path: string }[];
}

/** 查询：全部内容页轻量引用（日记/笔记编辑器的 wikilink 补全候选） */
export function listAllPageRefs(): { id: string; title: string; path: string }[] {
  return getDb()
    .prepare("SELECT id, title, path FROM pages WHERE type != 'inbox' ORDER BY title")
    .all() as { id: string; title: string; path: string }[];
}

export interface NoteListRow {
  id: string;
  path: string;
  title: string;
  tags: string;
  pinned: number;
  updated_at: string;
}

/** 查询：笔记列表（置顶优先，再按更新时间倒序） */
export function listNotes(): NoteListRow[] {
  return getDb()
    .prepare("SELECT id, path, title, tags, pinned, updated_at FROM pages WHERE type = 'note' ORDER BY pinned DESC, updated_at DESC")
    .all() as NoteListRow[];
}

/** 查询：有日记文件的日期集合（月历圆点），返回 YYYY-MM-DD */
export function getJournalDates(): Set<string> {
  const rows = getDb()
    .prepare("SELECT path FROM pages WHERE type = 'journal'")
    .all() as { path: string }[];
  const out = new Set<string>();
  for (const r of rows) {
    const m = /journal\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/.exec(r.path);
    if (m) out.add(m[1]);
  }
  return out;
}

export interface InboxRow {
  id: string;
  path: string;
  title: string;
  created_at: string;
}

/** 查询：收件箱（快速捕捉暂存） */
export function listInbox(): InboxRow[] {
  return getDb()
    .prepare("SELECT id, path, title, created_at FROM pages WHERE type = 'inbox' ORDER BY created_at DESC")
    .all() as InboxRow[];
}

/** 查询：按相对路径取页面行 */
export function getPageByPath(relPath: string): IndexedPageRow | undefined {
  return getDb().prepare("SELECT * FROM pages WHERE path = ?").get(relPath) as IndexedPageRow | undefined;
}

/** 查询：按标题（或别名）找已存在页面，未解析返回 undefined */
export function findPageByTitle(title: string): IndexedPageRow | undefined {
  const key = normalizeTitle(title);
  const rows = getDb().prepare("SELECT * FROM pages").all() as IndexedPageRow[];
  for (const r of rows) {
    if (normalizeTitle(r.title) === key) return r;
    if (r.aliases.split(",").map((s) => s.trim().toLowerCase()).includes(key)) return r;
  }
  return undefined;
}

/** 反向链接：谁链接到 target_id */
export function getBacklinks(targetId: string): { source: IndexedPageRow; target_title: string }[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT pl.target_title, p.* FROM page_links pl
       JOIN pages p ON p.id = pl.source_id
       WHERE pl.resolved_id = ?
       ORDER BY p.updated_at DESC`,
    )
    .all(targetId) as (IndexedPageRow & { target_title: string })[];
  return rows.map((r) => ({ source: r, target_title: r.target_title }));
}

/** 页面树（文件夹层级）——从 pages 表读取，供 FileTree 组件 */
export interface TreeNode {
  kind: "folder" | "page";
  name: string;
  path: string; // 文件夹路径（无后缀）或页面 relPath
  children: TreeNode[];
  page?: IndexedPageRow;
}

export function getWikiTree(): TreeNode[] {
  const rows = getDb()
    .prepare("SELECT * FROM pages WHERE type = 'wiki' ORDER BY path")
    .all() as IndexedPageRow[];
  const root: TreeNode = { kind: "folder", name: "", path: "", children: [] };
  const folderMap = new Map<string, TreeNode>();
  folderMap.set("", root);

  const ensureFolder = (dir: string): TreeNode => {
    if (folderMap.has(dir)) return folderMap.get(dir)!;
    const parent = ensureFolder(dir.split("/").slice(0, -1).join("/"));
    const node: TreeNode = {
      kind: "folder",
      name: dir.split("/").pop()!,
      path: dir,
      children: [],
    };
    parent.children.push(node);
    folderMap.set(dir, node);
    return node;
  };

  for (const r of rows) {
    const dir = r.path.includes("/") ? r.path.split("/").slice(0, -1).join("/") : "";
    const folder = ensureFolder(dir);
    folder.children.push({ kind: "page", name: r.title, path: r.path, children: [], page: r });
  }
  sortTree(root.children);
  return root.children;
}

function sortTree(nodes: TreeNode[]): void {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-Hans-CN");
  });
  for (const n of nodes) sortTree(n.children);
}
