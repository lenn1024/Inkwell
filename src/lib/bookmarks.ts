import { getDb } from "./db";
import type { BookmarkRow } from "./bookmarks-core";

/**
 * 收藏 / 稍后读（§6.4）查询层：SQLite 访问。
 * 纯函数（状态流转 / 标签 / URL 规范化 / 高亮抽取）在 bookmarks-core.ts。
 * reading_notes 是 markdown 源码，==高亮== 语法由编辑器层渲染。
 */

export type { BookmarkRow, BookmarkStatus } from "./bookmarks-core";

/** 全部收藏（UI 层做状态/标签过滤；个人规模无需 SQL 过滤） */
export function listBookmarks(): BookmarkRow[] {
  return getDb()
    .prepare(
      `SELECT id, url, title, description, favicon, status, tags, reading_notes, highlights, created_at, updated_at
       FROM bookmarks
       ORDER BY created_at DESC`,
    )
    .all() as BookmarkRow[];
}

export function getBookmarkById(id: string): BookmarkRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, url, title, description, favicon, status, tags, reading_notes, highlights, created_at, updated_at
       FROM bookmarks WHERE id = ?`,
    )
    .get(id) as BookmarkRow | undefined;
}
