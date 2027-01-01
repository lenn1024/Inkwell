"use server";

import { revalidatePath } from "next/cache";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { DATA_DIR } from "@/lib/paths";
import { rebuildAll } from "@/lib/indexer";
import { setAppSetting } from "@/lib/settings";
import { parseZip } from "@/lib/zip";
import type { ThemePref } from "@/lib/theme";
import type { ActionResult } from "./pages";

/** 导入时逐表合并的实体表（schema_meta / FTS 由重建索引处理） */
const MERGE_TABLES = [
  "pages",
  "page_links",
  "page_attachments",
  "tasks",
  "bookmarks",
  "quotes",
  "projects",
  "gallery_images",
  "music_folders",
  "music_tracks",
  "video_folders",
  "videos",
  "poetry_works",
  "app_settings",
] as const;

const DB_ENTRY = "app.db";
const SKIP_ENTRIES = new Set(["app.db-wal", "app.db-shm", ".import-tmp.db"]);

export interface ImportResult {
  files: number;
  tables: number;
  hasDb: boolean;
  pages: number;
}

/** 持久化外观主题到 SQLite，重启服务或更换端口后依然记住 */
export async function saveThemePrefAction(pref: ThemePref): Promise<ActionResult<void>> {
  const parsed = z
    .enum(["dark", "light", "nebula", "sakura", "tenmoku", "celadon", "system", "song-system"])
    .safeParse(pref);
  if (!parsed.success) return { ok: false, error: "不支持的主题值" };
  setAppSetting("theme", parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** 重建索引：文件即真相，索引可随时由文件重建 */
export async function rebuildIndexAction(): Promise<ActionResult<{ pages: number }>> {
  const pages = rebuildAll();
  revalidatePath("/", "layout");
  return { ok: true, data: { pages } };
}

/**
 * 导入备份 zip（合并式恢复）：
 * - content/ 与 uploads/ 下的文件覆盖落盘（不删除 zip 里没有的现有文件）
 * - app.db 挂载为 ATTACH 库，实体表按主键 INSERT OR REPLACE 合并
 * - 最后按文件重建索引
 */
export async function importBackup(formData: FormData): Promise<ActionResult<ImportResult>> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "请选择备份 zip 文件" };
  }
  const parsed = z
    .object({
      name: z.string().refine((n) => n.toLowerCase().endsWith(".zip"), "仅支持 .zip 备份文件"),
      size: z.number().max(200 * 1024 * 1024, "备份文件超过 200MB 上限"),
    })
    .parse({ name: file.name, size: file.size });

  let entries;
  try {
    entries = parseZip(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "zip 解析失败" };
  }
  if (entries.length === 0) return { ok: false, error: "zip 内没有可导入的文件" };

  // 路径安全：相对路径、无 ..、无隐藏段、无盘符
  for (const e of entries) {
    const p = e.path.replace(/\\/g, "/");
    if (
      p.startsWith("/") ||
      p.includes("..") ||
      p.includes(":") ||
      p.split("/").some((seg) => seg.length === 0 || seg.startsWith("."))
    ) {
      return { ok: false, error: `zip 内路径不安全，已拒绝导入：${e.path}` };
    }
  }

  // 1) 普通文件（除数据库外）直接落盘
  let files = 0;
  for (const e of entries) {
    const p = e.path.replace(/\\/g, "/");
    if (p === DB_ENTRY || SKIP_ENTRIES.has(p)) continue;
    const abs = path.join(DATA_DIR, p);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, e.data);
    files++;
  }

  // 2) 数据库合并（ATTACH 快照库，不动在用连接）
  const db = getDb();
  const dbEntry = entries.find((e) => e.path.replace(/\\/g, "/") === DB_ENTRY);
  let tables = 0;
  let hasDb = false;
  if (dbEntry) {
    hasDb = true;
    const tmp = path.join(DATA_DIR, ".import-tmp.db");
    fs.writeFileSync(tmp, dbEntry.data);
    let attached = false;
    try {
      db.prepare("ATTACH DATABASE ? AS import_src").run(tmp);
      attached = true;
      const merge = db.transaction(() => {
        for (const t of MERGE_TABLES) {
          try {
            db.exec(`INSERT OR REPLACE INTO main."${t}" SELECT * FROM import_src."${t}"`);
            tables++;
          } catch {
            /* 旧备份缺列/缺表：跳过该表，其余照常合并 */
          }
        }
      });
      merge();
    } finally {
      if (attached) {
        try {
          db.exec("DETACH DATABASE import_src");
        } catch {
          /* 事务异常时连接可能已回滚，忽略 */
        }
      }
      fs.rmSync(tmp, { force: true });
    }
  }

  // 3) 文件即真相：合并后全量重建索引
  const pages = rebuildAll();
  revalidatePath("/", "layout");
  void parsed;
  return { ok: true, data: { files, tables, hasDb, pages } };
}
