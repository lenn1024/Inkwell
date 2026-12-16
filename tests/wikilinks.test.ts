import { describe, expect, it } from "vitest";
import { dedupeName, extractWikilinks, normalizeTitle, slugifyTitle, stripCode } from "../src/lib/wikilinks";

describe("extractWikilinks", () => {
  it("提取基本双链", () => {
    const out = extractWikilinks("参见 [[首页]] 和 [[项目管理]]。");
    expect(out).toEqual([
      { target: "首页", alias: null },
      { target: "项目管理", alias: null },
    ]);
  });

  it("提取带别名的双链", () => {
    const out = extractWikilinks("[[GTD|任务管理方法]]");
    expect(out).toEqual([{ target: "GTD", alias: "任务管理方法" }]);
  });

  it("忽略代码块内的双链", () => {
    const out = extractWikilinks("```\n[[不应提取]]\n```\n正文 [[应提取]]");
    expect(out).toEqual([{ target: "应提取", alias: null }]);
  });

  it("忽略行内代码内的双链", () => {
    const out = extractWikilinks("`[[code]]` 与 [[真实]]");
    expect(out).toEqual([{ target: "真实", alias: null }]);
  });

  it("空目标与未闭合不提取", () => {
    expect(extractWikilinks("[[]]")).toEqual([]);
    expect(extractWikilinks("[[未闭合")).toEqual([]);
  });

  it("同一目标多次出现都保留（供反链计数）", () => {
    const out = extractWikilinks("[[A]] [[A]] [[A|别名]]");
    expect(out).toHaveLength(3);
  });
});

describe("normalizeTitle", () => {
  it("拉丁字母小写 + 去空白", () => {
    expect(normalizeTitle("  GTD ")).toBe("gtd");
  });
  it("中文保持原样", () => {
    expect(normalizeTitle("项目管理")).toBe("项目管理");
  });
});

describe("slugifyTitle", () => {
  it("中文直接保留", () => {
    expect(slugifyTitle("项目管理")).toBe("项目管理");
  });
  it("空格转连字符", () => {
    expect(slugifyTitle("Getting Things Done")).toBe("getting-things-done");
  });
  it("非法字符移除", () => {
    expect(slugifyTitle("《读书笔记》：第一期")).toBe("读书笔记第一期");
  });
  it("空标题兜底", () => {
    expect(slugifyTitle("!!!")).toBe("untitled");
  });
});

describe("stripCode", () => {
  it("围栏与行内代码替换为空白", () => {
    const out = stripCode("`a`\n\n```js\nconst x = 1;\n```");
    expect(out).toMatch(/^\s+\n\n\s+$/);
    expect(out).toHaveLength("`a`\n\n```js\nconst x = 1;\n```".length);
  });
});

describe("dedupeName", () => {
  it("无冲突返回原名", () => {
    expect(dedupeName("笔记", (n) => n === "索引")).toBe("笔记");
  });
  it("冲突时追加 -2", () => {
    expect(dedupeName("笔记", (n) => n === "笔记")).toBe("笔记-2");
  });
  it("连续冲突递增", () => {
    expect(dedupeName("笔记", (n) => n === "笔记" || n === "笔记-2")).toBe("笔记-3");
  });
});
