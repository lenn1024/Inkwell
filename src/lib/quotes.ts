import { getDb } from "./db";
import type { QuoteRow } from "./quotes-core";

/**
 * 金词金句查询层（SQLite 是唯一真相，备份/导出随 data/ 一起走）。
 * 纯函数（复制文本 / 摘要）在 quotes-core.ts；写操作在 actions/quotes.ts。
 */

export type { QuoteRow } from "./quotes-core";

export function listQuotes(): QuoteRow[] {
  return getDb()
    .prepare(
      `SELECT id, text, source, tags, pinned, created_at, updated_at
       FROM quotes ORDER BY pinned DESC, updated_at DESC`,
    )
    .all() as QuoteRow[];
}

export function getQuoteById(id: string): QuoteRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, text, source, tags, pinned, created_at, updated_at
       FROM quotes WHERE id = ?`,
    )
    .get(id) as QuoteRow | undefined;
}
