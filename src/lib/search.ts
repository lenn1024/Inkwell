import type Database from "better-sqlite3";
import { getDb } from "./db";
import { quoteExcerpt } from "./quotes-core";

/**
 * 全局搜索：FTS5 trigram 全文 + 短查询 LIKE 降级（§6.5）。
 * - 查询（去空白后）≥3 字符 → pages_fts MATCH（title/aliases/content 全文）
 * - <3 字符 → LIKE 降级（pages.title/aliases/tags + tasks.title/notes）
 * 返回扁平命中数组，调用方按 type 分组渲染。
 */

export type SearchHitType =
  | "note"
  | "task"
  | "bookmark"
  | "quote"
  | "project"
  | "gallery"
  | "music"
  | "video"
  | "poetry";

export interface SearchHit {
  id: string;
  type: SearchHitType;
  title: string;
  /** content 相对路径（task 无文件，为空串） */
  path: string;
}

/** 策略选择：≥3 字符走 FTS（非 use 前缀命名，避免 eslint 误判为 React Hook） */
export function isShortQuery(q: string): boolean {
  return [...q.trim()].length < 3;
}

/** trigram 短语查询：整体加引号，内部双引号转义 */
export function ftsPhrase(q: string): string {
  return `"${q.trim().replace(/"/g, '""')}"`;
}

/** LIKE 模式：%q%（转义 % _ \ 通配符） */
export function likePattern(q: string): string {
  return `%${escapeLike(q.trim())}%`;
}

export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

interface PageRow {
  id: string;
  path: string;
  type: string;
  title: string;
}

export function searchAll(query: string, limit = 24, db: Database.Database = getDb()): SearchHit[] {
  const q = query.trim();
  if (!q) return [];

  const pages: PageRow[] = isShortQuery(q)
    ? (db
        .prepare(
          `SELECT id, path, type, title FROM pages
           WHERE title LIKE ? ESCAPE '\\' OR aliases LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\'
           ORDER BY updated_at DESC LIMIT ?`,
        )
        .all(likePattern(q), likePattern(q), likePattern(q), limit) as PageRow[])
    : (db
        .prepare(
          `SELECT p.id, p.path, p.type, p.title
           FROM pages_fts f JOIN pages p ON p.id = f.id
           WHERE pages_fts MATCH ?
           ORDER BY p.updated_at DESC LIMIT ?`,
        )
        .all(ftsPhrase(q), limit) as PageRow[]);

  const pat = likePattern(q);
  const tasks = db
    .prepare(
      `SELECT id, title FROM tasks
       WHERE status != 'archived' AND (title LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')
       LIMIT 8`,
    )
    .all(pat, pat) as { id: string; title: string }[];

  const bookmarks = db
    .prepare(
      `SELECT id, title FROM bookmarks
       WHERE status != 'archived' AND (title LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR reading_notes LIKE ? ESCAPE '\\')
       LIMIT 8`,
    )
    .all(pat, pat, pat, pat) as { id: string; title: string }[];

  const quotes = db
    .prepare(
      `SELECT id, text FROM quotes
       WHERE text LIKE ? ESCAPE '\\' OR source LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\'
       ORDER BY updated_at DESC LIMIT 8`,
    )
    .all(pat, pat, pat) as { id: string; text: string }[];

  const projects = db
    .prepare(
      `SELECT id, name FROM projects
       WHERE status != 'archived' AND (name LIKE ? ESCAPE '\\' OR repo_url LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR language LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')
       ORDER BY pinned DESC, updated_at DESC LIMIT 8`,
    )
    .all(pat, pat, pat, pat, pat, pat) as { id: string; name: string }[];

  const gallery = db
    .prepare(
      `SELECT id, title FROM gallery_images
       WHERE title LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\' OR source_url LIKE ? ESCAPE '\\'
       ORDER BY favorite DESC, created_at DESC LIMIT 8`,
    )
    .all(pat, pat, pat, pat) as { id: string; title: string }[];

  let music: { id: string; title: string; artist: string }[] = [];
  try {
    music = db
      .prepare(
        `SELECT id, title, artist FROM music_tracks
         WHERE title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\' OR album LIKE ? ESCAPE '\\'
         ORDER BY favorite DESC, play_count DESC, updated_at DESC LIMIT 8`,
      )
      .all(pat, pat, pat) as { id: string; title: string; artist: string }[];
  } catch {
    /* 测试库若仅初始化旧 schema，忽略 music_tracks */
  }

  let poetry: { id: string; title: string; author: string; dynasty: string }[] = [];
  try {
    poetry = db
      .prepare(
        `SELECT id, title, author, dynasty FROM poetry_works
         WHERE title LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\' OR dynasty LIKE ? ESCAPE '\\'
            OR content LIKE ? ESCAPE '\\' OR highlight LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\'
         ORDER BY pinned DESC, favorite DESC, updated_at DESC LIMIT 8`,
      )
      .all(pat, pat, pat, pat, pat, pat) as { id: string; title: string; author: string; dynasty: string }[];
  } catch {
    /* 测试库若仅初始化旧 schema，忽略 poetry_works */
  }

  let videos: { id: string; title: string; format: string }[] = [];
  try {
    videos = db
      .prepare(
        `SELECT id, title, format FROM videos
         WHERE title LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\' OR format LIKE ? ESCAPE '\\'
         ORDER BY favorite DESC, last_watched_at DESC, updated_at DESC LIMIT 8`,
      )
      .all(pat, pat, pat, pat) as { id: string; title: string; format: string }[];
  } catch {
    /* 测试库若仅初始化旧 schema，忽略 videos */
  }

  const hits: SearchHit[] = pages.map((r) => ({
    id: r.id,
    type: (r.type as SearchHitType) ?? "note",
    title: r.title,
    path: r.path,
  }));
  for (const t of tasks) hits.push({ id: t.id, type: "task", title: t.title, path: "" });
  for (const b of bookmarks) hits.push({ id: b.id, type: "bookmark", title: b.title, path: "" });
  for (const q of quotes) hits.push({ id: q.id, type: "quote", title: quoteExcerpt(q.text), path: "" });
  for (const p of projects) hits.push({ id: p.id, type: "project", title: p.name, path: "" });
  for (const g of gallery) hits.push({ id: g.id, type: "gallery", title: g.title, path: "" });
  for (const m of music) {
    hits.push({
      id: m.id,
      type: "music",
      title: m.artist ? `${m.title} — ${m.artist}` : m.title,
      path: "",
    });
  }
  for (const w of poetry) {
    const by = [w.dynasty, w.author].filter(Boolean).join("·");
    hits.push({
      id: w.id,
      type: "poetry",
      title: by ? `${w.title}（${by}）` : w.title,
      path: "",
    });
  }
  for (const v of videos) {
    hits.push({
      id: v.id,
      type: "video",
      title: v.format ? `${v.title} · ${v.format}` : v.title,
      path: "",
    });
  }
  return hits;
}
