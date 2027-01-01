import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { getDb } from "./db";
import { nowIso } from "./content";
import { UPLOADS_DIR } from "./paths";
import { getAppSetting, setAppSetting } from "./settings";
import { sniffGalleryExt } from "./gallery-core";
import {
  getAudioExtInfo,
  parseAudioFilename,
  stripEnhancedLrcTags,
  type MusicFolderRow,
  type MusicTrackRow,
} from "./music-core";
import {
  clampPlaybackTime,
  MUSIC_PLAYBACK_SETTING_KEY,
  parseSavedPlayback,
  type InitialMusicPlayback,
  type SavedMusicPlayback,
} from "./music-playback";
import { parseAudioFileMetadata } from "./music-tags";

export type { MusicFolderRow, MusicTrackRow } from "./music-core";

const MAX_SCAN_DEPTH = 8;
const MAX_SCAN_FILES = 2000;
const FOLDER_COVER_NAMES = [
  "cover.jpg",
  "cover.jpeg",
  "cover.png",
  "cover.webp",
  "folder.jpg",
  "folder.jpeg",
  "folder.png",
  "front.jpg",
  "front.png",
  "album.jpg",
  "album.png",
];

/** 列出所有导入的音乐文件夹 */
export function listMusicFolders(): MusicFolderRow[] {
  return getDb()
    .prepare(
      `SELECT id, name, dir_path, source_type, track_count, last_scanned_at, created_at
       FROM music_folders
       ORDER BY created_at DESC`,
    )
    .all() as MusicFolderRow[];
}

/** 列出所有音乐曲目 */
export function listMusicTracks(): MusicTrackRow[] {
  return getDb()
    .prepare(
      `SELECT id, folder_id, title, artist, album, file_path, source_type, format, mime_type,
              duration, size_bytes, cover_path, dominant_color, palette, lyrics, favorite,
              play_count, last_played_at, track_no, created_at, updated_at
       FROM music_tracks
       ORDER BY COALESCE(folder_id, '') ASC, COALESCE(album, '') ASC, COALESCE(track_no, 9999) ASC, title ASC`,
    )
    .all() as MusicTrackRow[];
}

export function getMusicTrackById(id: string): MusicTrackRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, folder_id, title, artist, album, file_path, source_type, format, mime_type,
              duration, size_bytes, cover_path, dominant_color, palette, lyrics, favorite,
              play_count, last_played_at, track_no, created_at, updated_at
       FROM music_tracks WHERE id = ?`,
    )
    .get(id) as MusicTrackRow | undefined;
}

/** 探测本机常见音乐目录，给导入弹窗提供一键快捷入口 */
export function getSuggestedMusicDirs(): Array<{ label: string; dirPath: string }> {
  const home = os.homedir();
  const candidates = [
    { label: "系统音乐目录", dirPath: path.join(home, "Music") },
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
      /* 忽略无权限目录 */
    }
  }
  return out;
}

/** 展开 ~ 并规范化本地文件夹绝对路径 */
export function resolveLocalDirPath(raw: string): string {
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return "";
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

/** 将内嵌或目录封面按内容哈希去重写入 data/uploads/music-covers/，返回相对路径 */
export function persistCoverBytes(data: Uint8Array, ext: string): string {
  const dir = path.join(UPLOADS_DIR, "music-covers");
  fs.mkdirSync(dir, { recursive: true });
  const hash = createHash("sha1").update(data).digest("hex").slice(0, 16);
  const filename = `${hash}${ext}`;
  const abs = path.join(dir, filename);
  if (!fs.existsSync(abs)) {
    fs.writeFileSync(abs, data);
  }
  return `uploads/music-covers/${filename}`;
}

/** 在曲目所在目录查找常见封面文件并缓存 */
function findFolderCoverCached(dir: string, cache: Map<string, string | null>): string | null {
  if (cache.has(dir)) return cache.get(dir) ?? null;
  let found: string | null = null;
  try {
    const entries = fs.readdirSync(dir);
    const lowerMap = new Map(entries.map((name) => [name.toLowerCase(), name]));
    for (const candidate of FOLDER_COVER_NAMES) {
      const actual = lowerMap.get(candidate);
      if (!actual) continue;
      const abs = path.join(dir, actual);
      const stat = fs.statSync(abs);
      if (stat.isFile() && stat.size > 0 && stat.size <= 8 * 1024 * 1024) {
        const bytes = new Uint8Array(fs.readFileSync(abs));
        const ext = sniffGalleryExt(bytes);
        if (ext) {
          found = persistCoverBytes(bytes, ext);
          break;
        }
      }
    }
  } catch {
    /* ignore */
  }
  cache.set(dir, found);
  return found;
}

/** 查找同名 .lrc 歌词文件 */
function readCompanionLrc(audioAbsPath: string): string | null {
  const lrcPath = audioAbsPath.replace(/\.[^.]+$/, ".lrc");
  try {
    if (!fs.existsSync(lrcPath)) return null;
    const stat = fs.statSync(lrcPath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 512 * 1024) return null;
    return stripEnhancedLrcTags(fs.readFileSync(lrcPath, "utf8")).trim() || null;
  } catch {
    return null;
  }
}

export interface ScanFolderResult {
  folder: MusicFolderRow;
  added: number;
  updated: number;
  removed: number;
  total: number;
}

/**
 * 扫描并导入/刷新一个本地音乐文件夹：
 * - 零拷贝直接索引音频绝对路径，支持嵌套子文件夹
 * - 自动解析 ID3v2 / FLAC / M4A / WAV / OGG 元数据、内嵌封面、目录封面与同名 .lrc 歌词
 * - 增量同步：保留已有曲目的红心收藏、播放次数、用户编辑过的歌词与调色板
 */
export function scanLocalMusicFolder(rawDirPath: string, customName?: string): ScanFolderResult {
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

  // 查找或创建 folder 记录
  const existingFolder = db
    .prepare("SELECT id, name, dir_path, source_type, track_count, last_scanned_at, created_at FROM music_folders WHERE dir_path = ?")
    .get(absDir) as MusicFolderRow | undefined;

  const folderId = existingFolder?.id ?? randomUUID();
  if (!existingFolder) {
    db.prepare(
      `INSERT INTO music_folders(id, name, dir_path, source_type, track_count, last_scanned_at, created_at)
       VALUES (?, ?, ?, 'local', 0, ?, ?)`,
    ).run(folderId, folderName, absDir, now, now);
  } else if (customName?.trim()) {
    db.prepare("UPDATE music_folders SET name = ? WHERE id = ?").run(folderName, folderId);
  }

  // 递归收集所有支持的音频文件
  const audioFiles: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > MAX_SCAN_DEPTH || audioFiles.length >= MAX_SCAN_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    for (const entry of entries) {
      if (audioFiles.length >= MAX_SCAN_FILES) break;
      if (entry.name.startsWith(".")) continue;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(child, depth + 1);
      } else if (entry.isFile() && getAudioExtInfo(entry.name)) {
        audioFiles.push(child);
      }
    }
  };
  walk(absDir, 0);

  const existingTracks = db
    .prepare("SELECT id, file_path, lyrics, cover_path, duration FROM music_tracks WHERE folder_id = ?")
    .all(folderId) as Array<{
    id: string;
    file_path: string;
    lyrics: string | null;
    cover_path: string | null;
    duration: number | null;
  }>;
  const existingByPath = new Map(existingTracks.map((t) => [t.file_path, t]));
  const seenPaths = new Set<string>();
  const folderCoverCache = new Map<string, string | null>();

  let added = 0;
  let updated = 0;

  const insertStmt = db.prepare(
    `INSERT INTO music_tracks(
      id, folder_id, title, artist, album, file_path, source_type, format, mime_type,
      duration, size_bytes, cover_path, dominant_color, palette, lyrics, favorite,
      play_count, last_played_at, track_no, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'local', ?, ?, ?, ?, ?, NULL, '[]', ?, 0, 0, NULL, ?, ?, ?)`,
  );
  const updateStmt = db.prepare(
    `UPDATE music_tracks SET
      folder_id = ?, size_bytes = ?, duration = COALESCE(duration, ?),
      cover_path = COALESCE(cover_path, ?), lyrics = COALESCE(lyrics, ?), updated_at = ?
     WHERE id = ?`,
  );

  const tx = db.transaction(() => {
    for (const filePath of audioFiles) {
      seenPaths.add(filePath);
      const extInfo = getAudioExtInfo(filePath);
      if (!extInfo) continue;

      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
      } catch {
        continue;
      }

      const prev = existingByPath.get(filePath);
      if (prev) {
        // 已存在：补齐缺失的封面/歌词/时长，保留用户已修改字段
        let coverPath = prev.cover_path;
        let lyrics = prev.lyrics;
        let duration = prev.duration;
        if (!coverPath || !lyrics || !duration) {
          const meta = parseAudioFileMetadata(filePath, extInfo.ext);
          if (!coverPath) {
            coverPath = meta.cover
              ? persistCoverBytes(meta.cover.data, meta.cover.ext)
              : findFolderCoverCached(path.dirname(filePath), folderCoverCache);
          }
          if (!lyrics) lyrics = readCompanionLrc(filePath) ?? meta.lyrics ?? null;
          if (!duration && meta.duration) duration = meta.duration;
        }
        updateStmt.run(folderId, stat.size, duration, coverPath, lyrics, now, prev.id);
        updated++;
        continue;
      }

      // 检查是否被其他文件夹记录过同一绝对路径
      const conflict = db
        .prepare("SELECT id FROM music_tracks WHERE file_path = ?")
        .get(filePath) as { id: string } | undefined;
      if (conflict) {
        db.prepare("UPDATE music_tracks SET folder_id = ?, updated_at = ? WHERE id = ?").run(
          folderId,
          now,
          conflict.id,
        );
        updated++;
        continue;
      }

      const meta = parseAudioFileMetadata(filePath, extInfo.ext);
      const fallback = parseAudioFilename(path.basename(filePath));
      const parentDirName = path.basename(path.dirname(filePath));

      const title = (meta.title?.trim() || fallback.title).slice(0, 180);
      const artist = (meta.artist?.trim() || fallback.artist || "").slice(0, 120);
      const album = (
        meta.album?.trim() ||
        (path.dirname(filePath) !== absDir ? parentDirName : folderName)
      ).slice(0, 140);
      const trackNo = meta.trackNo ?? fallback.trackNo;

      const coverPath = meta.cover
        ? persistCoverBytes(meta.cover.data, meta.cover.ext)
        : findFolderCoverCached(path.dirname(filePath), folderCoverCache);
      const lyrics = readCompanionLrc(filePath) ?? meta.lyrics ?? null;

      insertStmt.run(
        randomUUID(),
        folderId,
        title,
        artist,
        album,
        filePath,
        extInfo.format,
        extInfo.mime,
        meta.duration ?? null,
        stat.size,
        coverPath,
        lyrics,
        trackNo,
        now,
        now,
      );
      added++;
    }

    // 移除磁盘上已被删除的音轨
    let removedCount = 0;
    const delStmt = db.prepare("DELETE FROM music_tracks WHERE id = ?");
    for (const prev of existingTracks) {
      if (!seenPaths.has(prev.file_path)) {
        delStmt.run(prev.id);
        removedCount++;
      }
    }

    const total = (
      db.prepare("SELECT COUNT(*) AS n FROM music_tracks WHERE folder_id = ?").get(folderId) as { n: number }
    ).n;
    db.prepare("UPDATE music_folders SET track_count = ?, last_scanned_at = ? WHERE id = ?").run(
      total,
      now,
      folderId,
    );

    return { removedCount, total };
  });

  const { removedCount, total } = tx();
  const folder = db
    .prepare("SELECT id, name, dir_path, source_type, track_count, last_scanned_at, created_at FROM music_folders WHERE id = ?")
    .get(folderId) as MusicFolderRow;

  return { folder, added, updated, removed: removedCount, total };
}

/** 确保上传曲目所属的虚拟文件夹存在，并刷新计数 */
export function ensureUploadFolder(folderName?: string): MusicFolderRow {
  const db = getDb();
  const cleanName = (folderName?.trim() || "本地导入曲库").slice(0, 120);
  const dirKey = `upload://${cleanName}`;
  const existing = db
    .prepare("SELECT id, name, dir_path, source_type, track_count, last_scanned_at, created_at FROM music_folders WHERE dir_path = ?")
    .get(dirKey) as MusicFolderRow | undefined;
  if (existing) return existing;

  const id = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO music_folders(id, name, dir_path, source_type, track_count, last_scanned_at, created_at)
     VALUES (?, ?, ?, 'upload', 0, ?, ?)`,
  ).run(id, cleanName, dirKey, now, now);

  return {
    id,
    name: cleanName,
    dir_path: dirKey,
    source_type: "upload",
    track_count: 0,
    last_scanned_at: now,
    created_at: now,
  };
}

export function refreshFolderTrackCount(folderId: string | null): void {
  if (!folderId) return;
  const db = getDb();
  const total = (
    db.prepare("SELECT COUNT(*) AS n FROM music_tracks WHERE folder_id = ?").get(folderId) as { n: number }
  ).n;
  db.prepare("UPDATE music_folders SET track_count = ?, last_scanned_at = ? WHERE id = ?").run(
    total,
    nowIso(),
    folderId,
  );
}

/** 读取上次持久化在 SQLite 中的播放歌曲与进度（若曲目已被删除则返回 null） */
export function getSavedMusicPlayback(): InitialMusicPlayback | null {
  const saved = parseSavedPlayback(getAppSetting(MUSIC_PLAYBACK_SETTING_KEY));
  if (!saved) return null;
  const track = getMusicTrackById(saved.trackId);
  if (!track) return null;
  const effectiveDuration = track.duration && track.duration > 0 ? track.duration : saved.duration;
  return {
    trackId: track.id,
    currentTime: clampPlaybackTime(saved.currentTime, effectiveDuration),
    duration: effectiveDuration,
    updatedAt: saved.updatedAt,
    track,
  };
}

/** 持久化上次播放的歌曲与进度到 SQLite app_settings */
export function saveMusicPlayback(state: SavedMusicPlayback | null): void {
  if (!state) {
    setAppSetting(MUSIC_PLAYBACK_SETTING_KEY, "");
    return;
  }
  const clean: SavedMusicPlayback = {
    trackId: state.trackId,
    currentTime: clampPlaybackTime(state.currentTime, state.duration),
    duration: Number.isFinite(state.duration) && state.duration > 0 ? Math.round(state.duration * 10) / 10 : 0,
    updatedAt: Number.isFinite(state.updatedAt) && state.updatedAt > 0 ? state.updatedAt : Date.now(),
  };
  setAppSetting(MUSIC_PLAYBACK_SETTING_KEY, JSON.stringify(clean));
}

/** 验证本地音频路径位于已注册的本地文件夹内（安全校验） */
export function isPathInsideRegisteredMusicFolder(absFilePath: string): boolean {
  const normFile = path.normalize(absFilePath);
  const folders = getDb()
    .prepare("SELECT dir_path FROM music_folders WHERE source_type = 'local'")
    .all() as Array<{ dir_path: string }>;
  for (const f of folders) {
    const normRoot = path.normalize(f.dir_path);
    if (normFile === normRoot || normFile.startsWith(normRoot + path.sep)) {
      return true;
    }
  }
  return false;
}
