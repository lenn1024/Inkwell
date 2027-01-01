import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { DB_PATH, DATA_DIR } from "./paths";
import { readPageFile } from "./content";

/**
 * SQLite 单例：仅索引与结构化数据，文件才是真相。
 * 应用内 CRUD 在写文件后同步更新索引（同一事务性的 action 内）。
 */
declare global {
  var __inkwell_db: Database.Database | undefined;
}

function createDb(): Database.Database {
  mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

export function getDb(): Database.Database {
  if (!globalThis.__inkwell_db) {
    globalThis.__inkwell_db = createDb();
  }
  return globalThis.__inkwell_db;
}

/** 迁移：单用户本地系统，直接版本化 CREATE TABLE IF NOT EXISTS 即可 */
const SCHEMA = /* sql */ `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,          -- content 相对路径，如 notes/双链的复利.md
  type TEXT NOT NULL DEFAULT 'note',
  title TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '',   -- 逗号分隔
  tags TEXT NOT NULL DEFAULT '',      -- 逗号分隔
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS page_links (
  source_id TEXT NOT NULL,
  target_title TEXT NOT NULL,
  resolved_id TEXT,
  PRIMARY KEY (source_id, target_title)
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  area TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'inbox',
  tags TEXT NOT NULL DEFAULT '',
  reading_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pages_title ON pages(title);
CREATE INDEX IF NOT EXISTS idx_page_links_source ON page_links(source_id);
CREATE INDEX IF NOT EXISTS idx_page_links_target ON page_links(target_title);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
`;

function migrate(db: Database.Database): void {
  // 首次建库时 schema_meta 尚不存在——先建元表再读版本
  db.exec("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const v = db.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get() as
    | { value: string }
    | undefined;
  const current = v ? Number(v.value) : 0;
  if (current < 1) {
    db.exec(SCHEMA);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '1')").run();
  }
  if (current < 2) {
    // v1 的 contentless FTS5（content=''）不允许按 rowid DELETE，
    // autosave 高频 upsert 会抛 "cannot DELETE from contentless fts5 table"。
    // v2 起改为自带内容副本的普通 FTS5 表（个人规模下存储代价可忽略）。
    db.exec("DROP TABLE IF EXISTS pages_fts");
    db.exec(/* sql */ `
      CREATE VIRTUAL TABLE pages_fts USING fts5(
        title, aliases, content,
        tokenize = 'trigram'
      );
    `);
    // 表是新建的：从 pages 表回填 title/aliases，正文待下次索引补全
    const rows = db
      .prepare("SELECT id, title, aliases FROM pages")
      .all() as { id: string; title: string; aliases: string }[];
    const insert = db.prepare(
      "INSERT INTO pages_fts(rowid, title, aliases, content) VALUES (?, ?, ?, ?)",
    );
    for (const r of rows) {
      insert.run(ftsRowid(r.id), r.title, r.aliases, "");
    }
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '2')").run();
  }
  if (current < 3) {
    // v3：pages.pinned（笔记置顶排序用）+ FTS 加 id 列（搜索命中直接回查页面，
    // 不再依赖 djb2 rowid 反查）。
    db.exec("ALTER TABLE pages ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
    db.exec("DROP TABLE IF EXISTS pages_fts");
    db.exec(/* sql */ `
      CREATE VIRTUAL TABLE pages_fts USING fts5(
        id UNINDEXED,
        title,
        aliases,
        content,
        tokenize = 'trigram'
      );
    `);
    // 回填：元数据来自 pages 表，正文读文件（文件缺失给空串）
    const rows = db
      .prepare("SELECT id, path, title, aliases FROM pages")
      .all() as { id: string; path: string; title: string; aliases: string }[];
    const insert = db.prepare(
      "INSERT INTO pages_fts(rowid, id, title, aliases, content) VALUES (?, ?, ?, ?, ?)",
    );
    for (const r of rows) {
      const body = readPageFile(r.path)?.body ?? "";
      insert.run(ftsRowid(r.id), r.id, r.title, r.aliases, body);
    }
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '3')").run();
  }
  if (current < 4) {
    // v4：任务手动排序（拖拽 sort_order）+ 任务关联 wiki 页（page_id）。
    db.exec("ALTER TABLE tasks ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
    db.exec("ALTER TABLE tasks ADD COLUMN page_id TEXT");
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '4')").run();
  }
  if (current < 5) {
    // v5：收藏元信息（favicon 落盘路径）+ 高亮摘录（JSON 数组字符串）。
    db.exec("ALTER TABLE bookmarks ADD COLUMN favicon TEXT");
    db.exec("ALTER TABLE bookmarks ADD COLUMN highlights TEXT NOT NULL DEFAULT '[]'");
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '5')").run();
  }
  if (current < 6) {
    // v6：移除习惯模块（habits/habit_logs 表连同索引一起删）。
    db.exec("DROP INDEX IF EXISTS idx_habit_logs_habit");
    db.exec("DROP TABLE IF EXISTS habit_logs");
    db.exec("DROP TABLE IF EXISTS habits");
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '6')").run();
  }
  if (current < 7) {
    // v7：金词金句模块（quotes 表：正文 / 出处 / 标签 / 置顶）。
    db.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS quotes (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_quotes_pinned ON quotes(pinned);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '7')").run();
  }
  if (current < 8) {
    // v8：开源项目追踪模块（projects 表：仓库/语言/Star/状态/标签/研究笔记/置顶）。
    db.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        repo_url TEXT NOT NULL,
        homepage TEXT,
        description TEXT,
        language TEXT,
        stars INTEGER,
        status TEXT NOT NULL DEFAULT 'watching',
        tags TEXT NOT NULL DEFAULT '',
        notes TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_projects_pinned ON projects(pinned);
      CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '8')").run();
  }
  if (current < 9) {
    // v9：图片画廊模块（gallery_images 表：本地路径 / 尺寸 / 主色调色板 / 星标 / 标签 / 备注）。
    db.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS gallery_images (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        file_path TEXT NOT NULL,
        source_url TEXT,
        mime_type TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        dominant_color TEXT,
        palette TEXT NOT NULL DEFAULT '[]',
        tags TEXT NOT NULL DEFAULT '',
        notes TEXT,
        favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_gallery_favorite ON gallery_images(favorite);
      CREATE INDEX IF NOT EXISTS idx_gallery_created ON gallery_images(created_at);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '9')").run();
  }
  if (current < 10) {
    // v10：本地音乐播放器模块（music_folders 曲库目录 + music_tracks 音轨元数据）。
    db.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS music_folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        dir_path TEXT NOT NULL UNIQUE,
        source_type TEXT NOT NULL DEFAULT 'local',
        track_count INTEGER NOT NULL DEFAULT 0,
        last_scanned_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS music_tracks (
        id TEXT PRIMARY KEY,
        folder_id TEXT,
        title TEXT NOT NULL,
        artist TEXT NOT NULL DEFAULT '',
        album TEXT NOT NULL DEFAULT '',
        file_path TEXT NOT NULL UNIQUE,
        source_type TEXT NOT NULL DEFAULT 'local',
        format TEXT NOT NULL DEFAULT '',
        mime_type TEXT NOT NULL,
        duration REAL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        cover_path TEXT,
        dominant_color TEXT,
        palette TEXT NOT NULL DEFAULT '[]',
        lyrics TEXT,
        favorite INTEGER NOT NULL DEFAULT 0,
        play_count INTEGER NOT NULL DEFAULT 0,
        last_played_at TEXT,
        track_no INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_music_tracks_folder ON music_tracks(folder_id);
      CREATE INDEX IF NOT EXISTS idx_music_tracks_favorite ON music_tracks(favorite);
      CREATE INDEX IF NOT EXISTS idx_music_tracks_album ON music_tracks(album);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '10')").run();
  }
  if (current < 11) {
    // v11：应用级持久化偏好表（主题选择等，重启/换端口/备份迁移后不丢失）。
    db.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '11')").run();
  }
  if (current < 12) {
    // v12：诗词歌赋典藏模块（poetry_works 表：古诗 / 古词 / 古文 / 辞赋 / 元曲）。
    db.exec(/* sql */ `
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
      CREATE INDEX IF NOT EXISTS idx_poetry_category ON poetry_works(category);
      CREATE INDEX IF NOT EXISTS idx_poetry_pinned ON poetry_works(pinned);
      CREATE INDEX IF NOT EXISTS idx_poetry_favorite ON poetry_works(favorite);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '12')").run();
  }
  if (current < 13) {
    // v13：本地视频管理模块（video_folders 视频目录 + videos 视频元数据与观看进度）。
    db.exec(/* sql */ `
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

      CREATE INDEX IF NOT EXISTS idx_videos_folder ON videos(folder_id);
      CREATE INDEX IF NOT EXISTS idx_videos_favorite ON videos(favorite);
      CREATE INDEX IF NOT EXISTS idx_videos_watched ON videos(last_watched_at);
    `);
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '13')").run();
  }
  if (current < 14) {
    // v14：笔记附件表（page_attachments：关联到 pages.id，落盘在 data/uploads/attachments/）。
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
    db.prepare("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('version', '14')").run();
  }
}

/** FTS 同步：delete + insert（普通 FTS5 表，自带内容副本） */
export function ftsUpsert(
  db: Database.Database,
  page: { id: string; title: string; aliases: string; content: string },
): void {
  const rowid = ftsRowid(page.id);
  db.prepare("DELETE FROM pages_fts WHERE rowid = ?").run(rowid);
  db.prepare(
    "INSERT INTO pages_fts(rowid, id, title, aliases, content) VALUES (?, ?, ?, ?, ?)",
  ).run(rowid, page.id, page.title, page.aliases, page.content);
}

export function ftsDelete(db: Database.Database, id: string): void {
  db.prepare("DELETE FROM pages_fts WHERE rowid = ?").run(ftsRowid(id));
}

/** FTS 用页面 id 的稳定数值 rowid（djb2 hash，无碰撞处理：个人规模可接受，冲突时重建索引修复） */
export function ftsRowid(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i++) {
    h = ((h << 5) + h + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % 2_000_000_000;
}
