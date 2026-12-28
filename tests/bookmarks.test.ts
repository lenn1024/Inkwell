import { describe, expect, it } from "vitest";
import MarkdownIt from "markdown-it";
import {
  displayBookmarkTitle,
  extractHighlights,
  faviconHref,
  hostOf,
  isDomainLike,
  nextStatus,
  nextStatusLabel,
  normalizeBookmarkUrl,
  parseBookmarkStatus,
  siteNameFromUrl,
  tagsFromString,
  tagsToString,
  trimSummary,
} from "../src/lib/bookmarks-core";
import { extractBookmarkMetaFromHtml } from "../src/lib/metadata-fetch";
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

describe("站点名称与 ~200 字简介提取", () => {
  it("识别裸域名并转换为友好站点名", () => {
    expect(isDomainLike("ippure.com")).toBe(true);
    expect(isDomainLike("www.github.com")).toBe(true);
    expect(isDomainLike("少数派")).toBe(false);
    expect(siteNameFromUrl("https://www.zhihu.com/question/123")).toBe("知乎");
    expect(siteNameFromUrl("https://ippure.com")).toBe("IPPure");
    expect(siteNameFromUrl("https://cool-design-tools.io")).toBe("Cool Design Tools");
    expect(displayBookmarkTitle("ippure.com", "https://ippure.com")).toBe("IPPure");
    expect(displayBookmarkTitle("少数派", "https://sspai.com")).toBe("少数派");
  });

  it("优先提取站点名并从 meta description 与正文合成约 200 字简介", () => {
    const html = `
      <html>
        <head>
          <meta property="og:site_name" content="少数派" />
          <title>少数派 - 高效工作，品质生活</title>
          <meta name="description" content="少数派致力于更好地运用数字产品或科学方法，帮助用户提升工作效率和生活品质。" />
        </head>
        <body>
          <main>
            <p>这里汇聚了来自各行业创作者的深度评测、效率工具指南、工作流实践与数字生活观察，帮助你发现真正好用的软件与硬件。</p>
            <p>无论是 macOS、Windows 还是移动端应用，你都能在这里找到系统化的教程与真实使用体验，减少踩坑成本。</p>
          </main>
        </body>
      </html>
    `;
    const meta = extractBookmarkMetaFromHtml(html, "https://sspai.com/");
    expect(meta.title).toBe("少数派");
    expect(meta.description).toBeTruthy();
    expect(meta.description!.length).toBeGreaterThanOrEqual(80);
    expect(meta.description!.length).toBeLessThanOrEqual(235);
    expect(meta.description).toContain("高效工作");
  });

  it("当 og:site_name 为裸域名时自动忽略并从 <title> 提取站点名", () => {
    const html = `
      <html>
        <head>
          <meta property="og:site_name" content="example.com" />
          <title>星尘书签 - 专注信息整理的个人阅读工具</title>
        </head>
        <body>
          <article>
            <p>星尘书签是一款本地优先的网页收藏与稍后读工具，支持自动抓取网页简介、离线阅读笔记以及全文检索功能，适合长期沉淀高质量资料。</p>
          </article>
        </body>
      </html>
    `;
    const meta = extractBookmarkMetaFromHtml(html, "https://example.com/");
    expect(meta.title).toBe("星尘书签");
    expect(meta.description).toContain("本地优先");
  });

  it("trimSummary 在 200 字附近按句尾自然截断", () => {
    const longText =
      "第一句介绍了这个网站的核心定位与主要服务对象，让用户一眼看懂它的用途。" +
      "第二句进一步补充了它的特色功能，包括全平台同步、开放接口、丰富的插件生态以及极快的响应速度。" +
      "第三句描述了社区生态与文档体系，帮助新手快速上手并解决日常使用中的各类问题。" +
      "第四句写的是非常靠后的补充细节，用于测试超出两百字上限后是否会在合适标点位置自然收尾而不会生硬截断。";
    const summary = trimSummary(longText, 200, 230);
    expect(summary.length).toBeLessThanOrEqual(230);
    expect(summary.endsWith("。") || summary.endsWith("…")).toBe(true);
  });
});
