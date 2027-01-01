import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { getDb } from "./db";
import { nowIso } from "./content";
import { UPLOADS_DIR } from "./paths";
import { sniffGalleryExt } from "./gallery-core";
import { resolveLocalDirPath } from "./music";
import {
  cleanVideoTitle,
  getVideoExtInfo,
  type VideoFolderRow,
  type VideoRow,
} from "./videos-core";

export type { VideoFolderRow, VideoRow } from "./videos-core";

const MAX_SCAN_DEPTH = 8;
const MAX_SCAN_FILES = 2000;
const POSTER_EXTS = [".jpg", ".jpeg", ".png", ".webp"];
const SUBTITLE_EXTS = [".vtt", ".srt", ".zh.vtt", ".zh.srt", ".chs.srt", ".chs.vtt"];

/** 惰性建表保护：确保运行中的开发服务热更新后无需重启即可读写视频表 */
export function ensureVideoTables(): void {
  getDb().exec(/* sql */ `
    CREATE TABLE IF NOT EXISTS video_folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      dir_path TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL DEFAULT 'local',
      video_count INTEGER NOT NULL DEFAULT 0,
      last_scanned_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      folder_id TEXT,
      title TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL DEFAULT 'local',
      format TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      duration REAL,
      width INTEGER,
      height INTEGER,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      poster_path TEXT,
      subtitle_path TEXT,
      tags TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      favorite INTEGER NOT NULL DEFAULT 0,
      play_count INTEGER NOT NULL DEFAULT 0,
      last_position REAL NOT NULL DEFAULT 0,
      last_watched_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function listVideoFolders(): VideoFolderRow[] {
  ensureVideoTables();
  return getDb()
    .prepare(
      `SELECT id, name, dir_path, source_type, video_count, last_scanned_at, created_at
       FROM video_folders
       ORDER BY created_at DESC`,
    )
    .all() as VideoFolderRow[];
}

export function listVideos(): VideoRow[] {
  ensureVideoTables();
  return getDb()
    .prepare(
      `SELECT id, folder_id, title, file_path, source_type, format, mime_type,
              duration, width, height, size_bytes, poster_path, subtitle_path,
              tags, notes, favorite, play_count, last_position, last_watched_at,
              created_at, updated_at
       FROM videos
       ORDER BY COALESCE(last_watched_at, '') DESC, created_at DESC, title ASC`,
    )
    .all() as VideoRow[];
}

export function getVideoById(id: string): VideoRow | undefined {
  ensureVideoTables();
  return getDb()
    .prepare(
      `SELECT id, folder_id, title, file_path, source_type, format, mime_type,
              duration, width, height, size_bytes, poster_path, subtitle_path,
              tags, notes, favorite, play_count, last_position, last_watched_at,
              created_at, updated_at
       FROM videos WHERE id = ?`,
    )
    .get(id) as VideoRow | undefined;
}

/** 探测本机常见视频目录，给导入弹窗提供一键快捷入口 */
export function getSuggestedVideoDirs(): Array<{ label: string; dirPath: string }> {
  const home = os.homedir();
  const candidates = [
    { label: "系统影片目录", dirPath: path.join(home, "Movies") },
    { label: "系统视频目录", dirPath: path.join(home, "Videos") },
    { label: "下载目录", dirPath: path.join(home, "Downloads") },
    { label: "桌面", dirPath: path.join(home, "Desktop") },
  ];
  const out: Array<{ label: string; dirPath: string }> = [];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c.dirPath) && fs.statSync(c.dirPath).isDirectory()) {
        out.push(c);
      }
    } catch {
      /* ignore */
    }
  }
  return out;
}

/** 持久化视频海报封面到 data/uploads/video-posters/<hash>.<ext> */
export function persistVideoPosterBytes(data: Uint8Array, ext: string): string {
  const dir = path.join(UPLOADS_DIR, "video-posters");
  fs.mkdirSync(dir, { recursive: true });
  const hash = createHash("sha1").update(data).digest("hex").slice(0, 16);
  const filename = `${hash}${ext}`;
  const abs = path.join(dir, filename);
  if (!fs.existsSync(abs)) {
    fs.writeFileSync(abs, data);
  }
  return `uploads/video-posters/${filename}`;
}

/** 查找视频同目录的同名海报图片 */
function findCompanionPoster(videoAbsPath: string): string | null {
  const stem = videoAbsPath.replace(/\.[^.]+$/, "");
  for (const ext of POSTER_EXTS) {
    const cand = `${stem}${ext}`;
    try {
      if (!fs.existsSync(cand)) continue;
      const stat = fs.statSync(cand);
      if (stat.isFile() && stat.size > 0 && stat.size <= 8 * 1024 * 1024) {
        const bytes = new Uint8Array(fs.readFileSync(cand));
        const sniffed = sniffGalleryExt(bytes);
        if (sniffed) return persistVideoPosterBytes(bytes, sniffed);
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** 查找视频同目录的同名外挂字幕（.vtt / .srt） */
function findCompanionSubtitle(videoAbsPath: string): string | null {
  const stem = videoAbsPath.replace(/\.[^.]+$/, "");
  for (const ext of SUBTITLE_EXTS) {
    const cand = `${stem}${ext}`;
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return cand;
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

export interface ScanVideoFolderResult {
  folder: VideoFolderRow;
  added: number;
  updated: number;
  removed: number;
  total: number;
}

/**
 * 关联并扫描本地视频文件夹（零拷贝索引）：
 * - 递归扫描子目录中的受支持视频文件
 * - 自动发现伴生海报图与伴生 .vtt/.srt 外挂字幕
 * - 增量同步：保留已有观看进度、星标收藏、标签、备注与客户端已提取的封面帧
 */
export function scanLocalVideoFolder(rawDirPath: string, customName?: string): ScanVideoFolderResult {
  ensureVideoTables();
  const absDir = resolveLocalDirPath(rawDirPath);
  if (!absDir || !fs.existsSync(absDir)) {
    throw new Error("文件夹路径不存在，请检查后重试");
  }
  const dirStat = fs.statSync(absDir);
  if (!dirStat.isDirectory()) {
    throw new Error("指定路径不是文件夹");
  }

  const db = getDb();
  const now = nowIso();
  const folderName = (customName?.trim() || path.basename(absDir) || absDir).slice(0, 120);

  const existingFolder = db
    .prepare(
      "SELECT id, name, dir_path, source_type, video_count, last_scanned_at, created_at FROM video_folders WHERE dir_path = ?",
    )
    .get(absDir) as VideoFolderRow | undefined;

  const folderId = existingFolder?.id ?? randomUUID();
  if (!existingFolder) {
    db.prepare(
      `INSERT INTO video_folders(id, name, dir_path, source_type, video_count, last_scanned_at, created_at)
       VALUES (?, ?, ?, 'local', 0, ?, ?)`,
    ).run(folderId, folderName, absDir, now, now);
  } else if (customName?.trim()) {
    db.prepare("UPDATE video_folders SET name = ? WHERE id = ?").run(folderName, folderId);
  }

  const videoFiles: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > MAX_SCAN_DEPTH || videoFiles.length >= MAX_SCAN_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    for (const entry of entries) {
      if (videoFiles.length >= MAX_SCAN_FILES) break;
      if (entry.name.startsWith(".")) continue;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(child, depth + 1);
      } else if (entry.isFile() && getVideoExtInfo(entry.name)) {
        videoFiles.push(child);
      }
    }
  };
  walk(absDir, 0);

  const existingVideos = db
    .prepare("SELECT id, file_path, poster_path, subtitle_path FROM videos WHERE folder_id = ?")
    .all(folderId) as Array<{
    id: string;
    file_path: string;
    poster_path: string | null;
    subtitle_path: string | null;
  }>;
  const existingByPath = new Map(existingVideos.map((v) => [v.file_path, v]));
  const seenPaths = new Set<string>();

  let added = 0;
  let updated = 0;

  const insertStmt = db.prepare(
    `INSERT INTO videos(
      id, folder_id, title, file_path, source_type, format, mime_type,
      duration, width, height, size_bytes, poster_path, subtitle_path,
      tags, notes, favorite, play_count, last_position, last_watched_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'local', ?, ?, NULL, NULL, NULL, ?, ?, ?, '', '', 0, 0, 0, NULL, ?, ?)`,
  );
  const updateStmt = db.prepare(
    `UPDATE videos SET
      folder_id = ?, size_bytes = ?, poster_path = COALESCE(poster_path, ?),
      subtitle_path = COALESCE(subtitle_path, ?), updated_at = ?
     WHERE id = ?`,
  );

  const tx = db.transaction(() => {
    for (const filePath of videoFiles) {
      seenPaths.add(filePath);
      const extInfo = getVideoExtInfo(filePath);
      if (!extInfo) continue;

      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
      } catch {
        continue;
      }

      const prev = existingByPath.get(filePath);
      if (prev) {
        const poster = prev.poster_path ? null : findCompanionPoster(filePath);
        const sub = prev.subtitle_path ? null : findCompanionSubtitle(filePath);
        updateStmt.run(folderId, stat.size, poster, sub, now, prev.id);
        updated++;
        continue;
      }

      const conflict = db
        .prepare("SELECT id FROM videos WHERE file_path = ?")
        .get(filePath) as { id: string } | undefined;
      if (conflict) {
        db.prepare("UPDATE videos SET folder_id = ?, updated_at = ? WHERE id = ?").run(
          folderId,
          now,
          conflict.id,
        );
        updated++;
        continue;
      }

      const title = cleanVideoTitle(path.basename(filePath));
      const poster = findCompanionPoster(filePath);
      const subtitle = findCompanionSubtitle(filePath);

      insertStmt.run(
        randomUUID(),
        folderId,
        title,
        filePath,
        extInfo.format,
        extInfo.mime,
        stat.size,
        poster,
        subtitle,
        now,
        now,
      );
      added++;
    }

    let removedCount = 0;
    const delStmt = db.prepare("DELETE FROM videos WHERE id = ?");
    for (const prev of existingVideos) {
      if (!seenPaths.has(prev.file_path)) {
        delStmt.run(prev.id);
        removedCount++;
      }
    }

    const total = (
      db.prepare("SELECT COUNT(*) AS n FROM videos WHERE folder_id = ?").get(folderId) as { n: number }
    ).n;
    db.prepare("UPDATE video_folders SET video_count = ?, last_scanned_at = ? WHERE id = ?").run(
      total,
      now,
      folderId,
    );

    return { removedCount, total };
  });

  const { removedCount, total } = tx();
  const folder = db
    .prepare(
      "SELECT id, name, dir_path, source_type, video_count, last_scanned_at, created_at FROM video_folders WHERE id = ?",
    )
    .get(folderId) as VideoFolderRow;

  return { folder, added, updated, removed: removedCount, total };
}

export function ensureUploadVideoFolder(folderName?: string): VideoFolderRow {
  ensureVideoTables();
  const db = getDb();
  const cleanName = (folderName?.trim() || "本地导入影片").slice(0, 120);
  const dirKey = `upload://${cleanName}`;
  const existing = db
    .prepare(
      "SELECT id, name, dir_path, source_type, video_count, last_scanned_at, created_at FROM video_folders WHERE dir_path = ?",
    )
    .get(dirKey) as VideoFolderRow | undefined;
  if (existing) return existing;

  const id = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO video_folders(id, name, dir_path, source_type, video_count, last_scanned_at, created_at)
     VALUES (?, ?, ?, 'upload', 0, ?, ?)`,
  ).run(id, cleanName, dirKey, now, now);

  return {
    id,
    name: cleanName,
    dir_path: dirKey,
    source_type: "upload",
    video_count: 0,
    last_scanned_at: now,
    created_at: now,
  };
}

export function refreshVideoFolderCount(folderId: string | null): void {
  if (!folderId) return;
  const db = getDb();
  const total = (
    db.prepare("SELECT COUNT(*) AS n FROM videos WHERE folder_id = ?").get(folderId) as { n: number }
  ).n;
  db.prepare("UPDATE video_folders SET video_count = ?, last_scanned_at = ? WHERE id = ?").run(
    total,
    nowIso(),
    folderId,
  );
}

/** 验证本地文件路径位于已注册的视频文件夹内（防止目录越权访问） */
export function isPathInsideRegisteredVideoFolder(absFilePath: string): boolean {
  ensureVideoTables();
  const normFile = path.normalize(absFilePath);
  const folders = getDb()
    .prepare("SELECT dir_path FROM video_folders WHERE source_type = 'local'")
    .all() as Array<{ dir_path: string }>;
  for (const f of folders) {
    const normRoot = path.normalize(f.dir_path);
    if (normFile === normRoot || normFile.startsWith(normRoot + path.sep)) {
      return true;
    }
  }
  return false;
}
