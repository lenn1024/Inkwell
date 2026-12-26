import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { escapeLike, ftsPhrase, likePattern, searchAll, isShortQuery } from "../src/lib/search";

describe("isShortQuery（LIKE 降级策略）", () => {
  it("≥3 字符走 FTS", () => {
    expect(isShortQuery("项目管理")).toBe(false);
    expect(isShortQuery("pro")).toBe(false);
    expect(isShortQuery("  abc ")).toBe(false);
  });

  it("<3 字符（含 2 字中文）降级 LIKE", () => {
    expect(isShortQuery("项目")).toBe(true);
    expect(isShortQuery("a")).toBe(true);
    expect(isShortQuery("ab")).toBe(true);
    expect(isShortQuery("  ")).toBe(true); // 全空白按 LIKE 路径（searchAll 里已拦空）
  });
});

describe("ftsPhrase", () => {
  it("整体加引号（trigram 短语匹配）", () => {
    expect(ftsPhrase("生活")).toBe('"生活"');
    expect(ftsPhrase("项目管理 方法")).toBe('"项目管理 方法"');
  });

  it("内部双引号转义", () => {
    expect(ftsPhrase('含"引号')).toBe('"含""引号"');
  });

  it("首尾空白去除", () => {
    expect(ftsPhrase("  咖啡  ")).toBe('"咖啡"');
  });
});

describe("escapeLike / likePattern", () => {
  it("通配符转义", () => {
    expect(escapeLike("100%_")).toBe("100\\%\\_");
    expect(escapeLike("反斜杠\\")).toBe("反斜杠\\\\");
  });

  it("模式加 % 前后", () => {
    expect(likePattern("咖啡")).toBe("%咖啡%");
  });
});

/** 自足的内存库：不再依赖 data/app.db 的真实用户数据 */
function makeDb(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE pages (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'note',
      title TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
    CREATE VIRTUAL TABLE pages_fts USING fts5(
      id UNINDEXED, title, aliases, content,
      tokenize = 'trigram'
    );
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY, title TEXT, notes TEXT,
      status TEXT NOT NULL DEFAULT 'todo'
    );
    CREATE TABLE bookmarks (
      id TEXT PRIMARY KEY, title TEXT, url TEXT, tags TEXT, reading_notes TEXT,
      status TEXT NOT NULL DEFAULT 'inbox'
    );
    CREATE TABLE quotes (
      id TEXT PRIMARY KEY, text TEXT NOT NULL, source TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, repo_url TEXT NOT NULL,
      homepage TEXT, description TEXT, language TEXT, stars INTEGER,
      status TEXT NOT NULL DEFAULT 'watching', tags TEXT NOT NULL DEFAULT '',
      notes TEXT, pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE gallery_images (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, file_path TEXT NOT NULL,
      source_url TEXT, mime_type TEXT NOT NULL, width INTEGER, height INTEGER,
      size_bytes INTEGER NOT NULL DEFAULT 0, dominant_color TEXT,
      palette TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '',
      notes TEXT, favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
  `);
  const addPage = (
    id: string,
    title: string,
    path: string,
    content: string,
    updatedAt: string,
    aliases = "",
    tags = "",
  ) => {
    db.prepare(
      "INSERT INTO pages(id, path, type, title, aliases, tags, updated_at) VALUES (?, ?, 'note', ?, ?, ?, ?)",
    ).run(id, path, title, aliases, tags, updatedAt);
    db.prepare("INSERT INTO pages_fts(id, title, aliases, content) VALUES (?, ?, ?, ?)").run(
      id,
      title,
      aliases,
      content,
    );
  };
  addPage("n1", "手冲咖啡参数实验", "notes/手冲咖啡参数实验.md", "记录几组手冲咖啡参数，方便对比。", "2026-12-23 00:43");
  addPage("n2", "双链的复利", "notes/双链的复利.md", "卡片盒笔记法让知识产生复利。", "2026-12-23 00:43");
  db.prepare("INSERT INTO tasks(id, title, notes, status) VALUES (?, ?, ?, 'todo')").run(
    "t1",
    "买滤纸和咖啡豆",
    "咖啡豆",
  );
  db.prepare(
    "INSERT INTO bookmarks(id, title, url, tags, reading_notes, status) VALUES (?, ?, ?, ?, ?, 'inbox')",
  ).run("b1", "咖啡冲煮指南", "https://example.com/coffee", "咖啡", "手冲");
  db.prepare(
    "INSERT INTO quotes(id, text, source, tags, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)",
  ).run("q1", "生活不是等待风暴过去，而是学会在雨中起舞。", "某书", "生活", "2026-12-23 00:43", "2026-12-23 00:43");
  db.prepare(
    "INSERT INTO projects(id, name, repo_url, description, language, stars, status, tags, notes, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'watching', ?, ?, 0, ?, ?)",
  ).run(
    "p1",
    "tiptap/tiptap",
    "https://github.com/ueberdosis/tiptap",
    "Headless editor framework",
    "TypeScript",
    28000,
    "编辑器",
    "适合本地知识库",
    "2026-12-25 10:00",
    "2026-12-25 10:00",
  );
  db.prepare(
    "INSERT INTO gallery_images(id, title, file_path, mime_type, width, height, size_bytes, tags, notes, favorite, created_at, updated_at) VALUES (?, ?, ?, 'image/png', 1600, 900, 120000, ?, ?, 1, ?, ?)",
  ).run(
    "g1",
    "京都雨夜街景",
    "uploads/gallery/kyoto.png",
    "摄影,夜景",
    "冷暖对比很高级",
    "2026-12-26 00:00",
    "2026-12-26 00:00",
  );
  return db;
}

describe("searchAll（内存库集成）", () => {
  it("空查询返回空数组", () => {
    const db = makeDb();
    expect(searchAll("", 24, db)).toEqual([]);
    expect(searchAll("   ", 24, db)).toEqual([]);
  });

  it("中文 2 字查询走 LIKE 也能命中已有内容", () => {
    const db = makeDb();
    const hits = searchAll("咖啡", 24, db);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.some((h) => h.type === "note" && h.title === "手冲咖啡参数实验")).toBe(true);
  });

  it("≥3 字查询走 FTS 命中正文内容", () => {
    const db = makeDb();
    const hits = searchAll("手冲咖啡", 24, db);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.some((h) => h.title === "手冲咖啡参数实验")).toBe(true);
  });

  it("命中带路径与类型（含任务与收藏）", () => {
    const db = makeDb();
    const hits = searchAll("咖啡", 24, db);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const h of hits) {
      expect(typeof h.id).toBe("string");
      expect(h.id.length).toBeGreaterThan(0);
      // task / bookmark / quote / project / gallery 来自 SQLite 表，无 md 路径；其余命中应带 .md 路径
      if (h.type !== "task" && h.type !== "bookmark" && h.type !== "quote" && h.type !== "project" && h.type !== "gallery") {
        expect(h.path.endsWith(".md")).toBe(true);
      }
    }
    expect(hits.some((h) => h.type === "bookmark")).toBe(true);
    expect(hits.some((h) => h.type === "task")).toBe(true);
  });

  it("金句命中带类型与摘要（无文件路径）", () => {
    const db = makeDb();
    const hits = searchAll("风暴", 24, db);
    const hit = hits.find((h) => h.type === "quote");
    expect(hit).toBeTruthy();
    expect(hit?.id).toBe("q1");
    expect(hit?.path).toBe("");
    expect(hit?.title).toContain("生活不是等待风暴过去");
  });

  it("开源项目命中带类型与项目名（无文件路径）", () => {
    const db = makeDb();
    const hits = searchAll("tiptap", 24, db);
    const hit = hits.find((h) => h.type === "project");
    expect(hit).toBeTruthy();
    expect(hit?.id).toBe("p1");
    expect(hit?.path).toBe("");
    expect(hit?.title).toBe("tiptap/tiptap");
  });

  it("画廊图片命中带类型与标题（无文件路径）", () => {
    const db = makeDb();
    const hits = searchAll("京都", 24, db);
    const hit = hits.find((h) => h.type === "gallery");
    expect(hit).toBeTruthy();
    expect(hit?.id).toBe("g1");
    expect(hit?.path).toBe("");
    expect(hit?.title).toBe("京都雨夜街景");
  });

  it("不存在的词无命中", () => {
    const db = makeDb();
    expect(searchAll("不存在的搜索词xyzzy", 24, db)).toEqual([]);
  });
});
