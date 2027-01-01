import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { UPLOADS_DIR } from "./paths";
import type { NoteAttachment } from "./attachments-core";

export * from "./attachments-core";

/**
 * 兜底建表：next dev 热重载期间 globalThis.__inkwell_db 单例可能沿用旧迁移版本，
 * 首次读写笔记附件时确保 page_attachments 表存在。
 */
export function ensureAttachmentTable(): void {
  const db = getDb();
  db.exec(/* sql */ `
    CREATE TABLE IF NOT EXISTS page_attachments (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      stored_path TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_page_attachments_page ON page_attachments(page_id);
  `);
}

export function resolveAttachmentAbsPath(storedPath: string): string | null {
  const clean = storedPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/attachments/")) return null;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "attachments")) + path.sep;
  if (!abs.startsWith(root)) return null;
  return abs;
}

function unlinkStoredAttachment(storedPath: string): void {
  const abs = resolveAttachmentAbsPath(storedPath);
  if (!abs) return;
  try {
    fs.rmSync(abs, { force: true });
  } catch {
    /* ignore */
  }
}

export function listAttachmentsByPage(pageId: string): NoteAttachment[] {
  ensureAttachmentTable();
  return getDb()
    .prepare(
      `SELECT id, page_id, filename, stored_path, mime_type, size_bytes, created_at
       FROM page_attachments
       WHERE page_id = ?
       ORDER BY created_at DESC`,
    )
    .all(pageId) as NoteAttachment[];
}

export function countAttachmentsByPageMap(): Map<string, number> {
  const map = new Map<string, number>();
  try {
    ensureAttachmentTable();
    const rows = getDb()
      .prepare("SELECT page_id, COUNT(*) AS n FROM page_attachments GROUP BY page_id")
      .all() as Array<{ page_id: string; n: number }>;
    for (const r of rows) map.set(r.page_id, r.n);
  } catch {
    /* 兼容测试库 */
  }
  return map;
}

export function getAttachmentById(id: string): NoteAttachment | null {
  ensureAttachmentTable();
  const row = getDb()
    .prepare(
      `SELECT id, page_id, filename, stored_path, mime_type, size_bytes, created_at
       FROM page_attachments WHERE id = ?`,
    )
    .get(id) as NoteAttachment | undefined;
  return row ?? null;
}

export function deleteAttachmentById(id: string): boolean {
  ensureAttachmentTable();
  const db = getDb();
  const row = db
    .prepare("SELECT stored_path FROM page_attachments WHERE id = ?")
    .get(id) as { stored_path: string } | undefined;
  if (!row) return false;
  db.prepare("DELETE FROM page_attachments WHERE id = ?").run(id);
  unlinkStoredAttachment(row.stored_path);
  return true;
}

export function deleteAttachmentsForPage(pageId: string): void {
  try {
    ensureAttachmentTable();
    const db = getDb();
    const rows = db
      .prepare("SELECT stored_path FROM page_attachments WHERE page_id = ?")
      .all(pageId) as Array<{ stored_path: string }>;
    if (rows.length === 0) return;
    db.prepare("DELETE FROM page_attachments WHERE page_id = ?").run(pageId);
    for (const r of rows) {
      unlinkStoredAttachment(r.stored_path);
    }
  } catch {
    /* ignore */
  }
}
