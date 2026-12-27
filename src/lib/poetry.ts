import { getDb } from "./db";
import type { PoetryWorkRow } from "./poetry-core";

export type { PoetryCategory, PoetryLayout, PoetryWorkRow } from "./poetry-core";

/** 惰性建表保护：确保运行中的开发服务热更新后无需重启即可读写 poetry_works */
export function ensurePoetryTable(): void {
  getDb().exec(/* sql */ `
    CREATE TABLE IF NOT EXISTS poetry_works (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'shi',
      dynasty TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      highlight TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      layout TEXT NOT NULL DEFAULT 'horizontal',
      pinned INTEGER NOT NULL DEFAULT 0,
      favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function listPoetryWorks(): PoetryWorkRow[] {
  ensurePoetryTable();
  return getDb()
    .prepare(
      `SELECT id, title, subtitle, category, dynasty, author, content, highlight,
              notes, tags, layout, pinned, favorite, created_at, updated_at
       FROM poetry_works
       ORDER BY pinned DESC, favorite DESC, updated_at DESC`,
    )
    .all() as PoetryWorkRow[];
}

export function getPoetryWorkById(id: string): PoetryWorkRow | undefined {
  ensurePoetryTable();
  return getDb()
    .prepare(
      `SELECT id, title, subtitle, category, dynasty, author, content, highlight,
              notes, tags, layout, pinned, favorite, created_at, updated_at
       FROM poetry_works WHERE id = ?`,
    )
    .get(id) as PoetryWorkRow | undefined;
}
