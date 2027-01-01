import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, CONTENT_DIR, UPLOADS_DIR } from "./paths";
import { getDb } from "./db";
import { normalizeThemePref, type ThemePref } from "./theme";

/** 设置页数据概况（服务端聚合，页面 force-dynamic） */
export interface DataStats {
  dataDir: string;
  counts: {
    note: number;
    tasksOpen: number;
    tasksDone: number;
    bookmarks: number;
    quotes: number;
    projects: number;
    gallery: number;
    music: number;
    videos: number;
    poetry: number;
  };
  bytes: { db: number; content: number; uploads: number; total: number };
  mdFiles: number;
}

function dirSize(dir: string): number {
  let total = 0;
  if (!fs.existsSync(dir)) return total;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile()) {
        try {
          total += fs.statSync(abs).size;
        } catch {
          /* 文件被并发删除：忽略 */
        }
      }
    }
  };
  walk(dir);
  return total;
}

function fileSafeSize(abs: string): number {
  try {
    return fs.statSync(abs).size;
  } catch {
    return 0;
  }
}

export function getAppSetting(key: string): string | null {
  try {
    const row = getDb()
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .get(key) as { value: string } | undefined;
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export function setAppSetting(key: string, value: string): void {
  const db = getDb();
  db.exec("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.prepare("INSERT OR REPLACE INTO app_settings(key, value) VALUES (?, ?)").run(key, value);
}

/** 读取持久化在 SQLite 中的外观主题偏好（未设置时返回 null，以便兼容旧 localStorage） */
export function getSavedThemePrefRaw(): ThemePref | null {
  const raw = getAppSetting("theme");
  if (!raw) return null;
  return normalizeThemePref(raw);
}

export function getSavedThemePref(): ThemePref {
  return getSavedThemePrefRaw() ?? "dark";
}

export function getDataStats(): DataStats {
  const db = getDb();
  const byType = Object.fromEntries(
    (db.prepare("SELECT type, COUNT(*) AS n FROM pages GROUP BY type").all() as { type: string; n: number }[]).map(
      (r) => [r.type, r.n],
    ),
  );
  const tasks = db.prepare("SELECT status, COUNT(*) AS n FROM tasks GROUP BY status").all() as {
    status: string;
    n: number;
  }[];
  const tasksDone = tasks.find((r) => r.status === "done")?.n ?? 0;
  const tasksOpen = tasks.filter((r) => r.status !== "done").reduce((s, r) => s + r.n, 0);

  const dbBytes = fileSafeSize(path.join(DATA_DIR, "app.db"));
  const contentBytes = dirSize(CONTENT_DIR);
  const uploadsBytes = dirSize(UPLOADS_DIR);

  let mdFiles = 0;
  if (fs.existsSync(CONTENT_DIR)) {
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const abs = path.join(d, e.name);
        if (e.isDirectory() && e.name !== "templates" && !e.name.startsWith(".")) walk(abs);
        else if (e.isFile() && e.name.endsWith(".md") && !d.endsWith("templates")) mdFiles++;
      }
    };
    walk(CONTENT_DIR);
  }

  let poetryCount = 0;
  try {
    poetryCount = (db.prepare("SELECT COUNT(*) AS n FROM poetry_works").get() as { n: number }).n;
  } catch {
    /* 兼容尚未重启的开发库 */
  }

  let videoCount = 0;
  try {
    videoCount = (db.prepare("SELECT COUNT(*) AS n FROM videos").get() as { n: number }).n;
  } catch {
    /* 兼容尚未重启的开发库 */
  }

  return {
    dataDir: DATA_DIR,
    counts: {
      note: byType["note"] ?? 0,
      tasksOpen,
      tasksDone,
      bookmarks: (db.prepare("SELECT COUNT(*) AS n FROM bookmarks").get() as { n: number }).n,
      quotes: (db.prepare("SELECT COUNT(*) AS n FROM quotes").get() as { n: number }).n,
      projects: (db.prepare("SELECT COUNT(*) AS n FROM projects").get() as { n: number }).n,
      gallery: (db.prepare("SELECT COUNT(*) AS n FROM gallery_images").get() as { n: number }).n,
      music: (db.prepare("SELECT COUNT(*) AS n FROM music_tracks").get() as { n: number }).n,
      videos: videoCount,
      poetry: poetryCount,
    },
    bytes: {
      db: dbBytes,
      content: contentBytes,
      uploads: uploadsBytes,
      total: dbBytes + contentBytes + uploadsBytes,
    },
    mdFiles,
  };
}
