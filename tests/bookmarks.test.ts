import { describe, expect, it } from "vitest";
import MarkdownIt from "markdown-it";
import {
  extractHighlights,
  faviconHref,
  hostOf,
  nextStatus,
  nextStatusLabel,
  normalizeBookmarkUrl,
  parseBookmarkStatus,
  tagsFromString,
  tagsToString,
} from "../src/lib/bookmarks-core";
import { highlightIt } from "../src/lib/markdown/highlight-it";

describe("tagsFromString / tagsToString", () => {
  it("中英文逗号分隔 + 去空白", () => {
    expect(tagsFromString("咖啡, 写作，gtd")).toEqual(["咖啡", "写作", "gtd"]);
  });
  it("去重保序", () => {
    expect(tagsFromString("a, b, a, c")).toEqual(["a", "b", "c"]);
  });
  it("空与纯空白", () => {
    expect(tagsFromString("")).toEqual([]);
    expect(tagsFromString("  , , ")).toEqual([]);
  });
  it("往返无损", () => {
    const tags = ["效率", "深度工作", "阅读"];
    expect(tagsFromString(tagsToString(tags))).toEqual(tags);
  });
});

describe("normalizeBookmarkUrl", () => {
  it("缺协议补 https://", () => {
    expect(normalizeBookmarkUrl("example.com/article")).toBe("https://example.com/article");
  });
  it("已有协议原样保留（http 允许）", () => {
    expect(normalizeBookmarkUrl("http://example.com")).toBe("http://example.com/");
  });
  it("首尾空白剔除", () => {
    expect(normalizeBookmarkUrl("  https://example.com  ")).toBe("https://example.com/");
  });
  it("非 http(s) 协议拒绝", () => {
    expect(normalizeBookmarkUrl("ftp://example.com")).toBeNull();
    expect(normalizeBookmarkUrl("javascript:alert(1)")).toBeNull();
  });
  it("主机无点拒绝", () => {
    expect(normalizeBookmarkUrl("localhost")).toBeNull();
    expect(normalizeBookmarkUrl("https://localhost")).toBeNull();
  });
  it("空输入拒绝", () => {
    expect(normalizeBookmarkUrl("")).toBeNull();
    expect(normalizeBookmarkUrl("   ")).toBeNull();
  });
});

describe("状态流", () => {
  it("inbox → reading → done → archived → inbox 循环", () => {
    expect(nextStatus("inbox")).toBe("reading");
    expect(nextStatus("reading")).toBe("done");
    expect(nextStatus("done")).toBe("archived");
    expect(nextStatus("archived")).toBe("inbox");
  });
  it("推进按钮文案", () => {
    expect(nextStatusLabel("inbox")).toBe("开始阅读");
    expect(nextStatusLabel("archived")).toBe("移回收件箱");
  });
  it("parseBookmarkStatus 合法值 / 非法值", () => {
    expect(parseBookmarkStatus("reading")).toBe("reading");
    expect(parseBookmarkStatus(undefined)).toBeNull();
    expect(parseBookmarkStatus("bogus")).toBeNull();
  });
});

describe("faviconHref / hostOf", () => {
  it("合法 uploads 前缀转浏览器路径", () => {
    expect(faviconHref("uploads/favicons/example.com.png")).toBe(
      "/uploads/favicons/example.com.png",
    );
  });
  it("反斜杠与绝对前缀容忍", () => {
    expect(faviconHref("uploads\\favicons\\a.png")).toBe("/uploads/favicons/a.png");
  });
  it("null 与非法前缀拒绝", () => {
    expect(faviconHref(null)).toBeNull();
    expect(faviconHref("wiki/x.md")).toBeNull();
    expect(faviconHref("data/uploads/evil")).toBeNull();
  });
  it("hostOf 去 www 前缀", () => {
    expect(hostOf("https://www.example.com/post")).toBe("example.com");
  });
});

describe("extractHighlights", () => {
  it("提取全部高亮文本", () => {
    expect(extractHighlights("开头 ==第一处== 中间 ==第二处== 结尾")).toEqual([
      "第一处",
      "第二处",
    ]);
  });
  it("跳过代码块", () => {
    expect(extractHighlights("```\n==不提取==\n```\n==提取==")).toEqual(["提取"]);
  });
  it("跳过行内代码", () => {
    expect(extractHighlights("`==代码==` 与 ==真实==")).toEqual(["真实"]);
  });
  it("null / 空笔记 / 未闭合", () => {
    expect(extractHighlights(null)).toEqual([]);
    expect(extractHighlights("")).toEqual([]);
    expect(extractHighlights("单侧 == 未闭合")).toEqual([]);
  });
});

describe("highlight-it（markdown-it 插件）", () => {
  const md = new MarkdownIt({ html: false });
  md.use(highlightIt);

  it("==文本== 渲染为 mark[data-paper-highlight]", () => {
    expect(md.renderInline("==高亮==")).toBe(
      '<mark data-paper-highlight="true">高亮</mark>',
    );
  });
  it("正文中段的高亮也解析（= 为终结符，text 规则让位）", () => {
    expect(md.renderInline("前缀 ==高亮== 后缀")).toContain(
      '<mark data-paper-highlight="true">高亮</mark>',
    );
  });
  it("单侧 == 不受影响", () => {
    expect(md.renderInline("a == b")).toBe("a == b");
  });
  it("与 wikilink 插件共存（先后注册互不干扰）", async () => {
    const { wikilinkIt } = await import("../src/lib/markdown/wikilink-it");
    const md2 = new MarkdownIt({ html: false });
    md2.use(wikilinkIt);
    md2.use(highlightIt);
    const html = md2.renderInline("[[目标]] 和 ==高亮==");
    expect(html).toContain('data-wikilink="目标"');
    expect(html).toContain('<mark data-paper-highlight="true">高亮</mark>');
  });
  it("HTML 特殊字符转义", () => {
    expect(md.renderInline('=="<b>"==')).toBe(
      '<mark data-paper-highlight="true">&quot;&lt;b&gt;&quot;</mark>',
    );
  });
});
