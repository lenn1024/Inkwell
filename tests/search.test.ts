import { describe, expect, it } from "vitest";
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

describe("searchAll（集成 · data/app.db 实际数据）", () => {
  it("空查询返回空数组", () => {
    expect(searchAll("")).toEqual([]);
    expect(searchAll("   ")).toEqual([]);
  });

  it("中文 2 字查询走 LIKE 也能命中已有内容（手冲咖啡参数实验笔记存在）", () => {
    const hits = searchAll("咖啡");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.some((h) => h.type === "note" && h.title === "手冲咖啡参数实验")).toBe(true);
  });

  it("≥3 字查询走 FTS 命中正文内容（「手冲咖啡」出现在笔记标题/正文）", () => {
    const hits = searchAll("手冲咖啡");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.some((h) => h.title === "手冲咖啡参数实验")).toBe(true);
  });

  it("命中带路径与类型", () => {
    const hits = searchAll("咖啡");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const h of hits) {
      expect(typeof h.id).toBe("string");
      expect(h.id.length).toBeGreaterThan(0);
      // task 与 bookmark 来自 SQLite 表，无 md 路径；其余命中应带 .md 路径
      if (h.type !== "task" && h.type !== "bookmark") {
        expect(h.path?.endsWith(".md")).toBe(true);
      }
    }
    // 收藏命中：正文/标签含「咖啡」的收藏应出现
    expect(hits.some((h) => h.type === "bookmark")).toBe(true);
  });

  it("不存在的词无命中", () => {
    expect(searchAll("不存在的搜索词xyzzy")).toEqual([]);
  });
});
