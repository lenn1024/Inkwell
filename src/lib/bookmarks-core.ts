import { stripCode } from "./wikilinks";

/**
 * 收藏 / 稍后读（§6.4）纯函数层：无 db / fs 依赖，客户端组件可直接 import。
 * SQLite 访问在 bookmarks.ts；网络抓取在 metadata-fetch.ts。
 */

export type BookmarkStatus = "inbox" | "reading" | "done" | "archived";

export const BOOKMARK_STATUSES: BookmarkStatus[] = ["inbox", "reading", "done", "archived"];

export const STATUS_LABEL: Record<BookmarkStatus, string> = {
  inbox: "收件箱",
  reading: "阅读中",
  done: "已读",
  archived: "已归档",
};

/** 状态流的下一步（inbox→reading→done→archived，归档后回收件箱） */
export function nextStatus(s: BookmarkStatus): BookmarkStatus {
  switch (s) {
    case "inbox":
      return "reading";
    case "reading":
      return "done";
    case "done":
      return "archived";
    case "archived":
      return "inbox";
  }
}

export function nextStatusLabel(s: BookmarkStatus): string {
  switch (s) {
    case "inbox":
      return "开始阅读";
    case "reading":
      return "标记已读";
    case "done":
      return "归档";
    case "archived":
      return "移回收件箱";
  }
}

export function parseBookmarkStatus(v: string | undefined): BookmarkStatus | null {
  return BOOKMARK_STATUSES.includes(v as BookmarkStatus) ? (v as BookmarkStatus) : null;
}

export interface BookmarkRow {
  id: string;
  url: string;
  title: string;
  description: string | null;
  /** data/ 下相对路径（uploads/favicons/xx.png），空 = 未抓取到 */
  favicon: string | null;
  status: BookmarkStatus;
  /** 逗号分隔 */
  tags: string;
  reading_notes: string | null;
  /** JSON 数组字符串（高亮摘录） */
  highlights: string;
  created_at: string;
  updated_at: string;
}

/** 逗号分隔标签 ↔ 数组（中英文逗号均支持；去空、去重、保序） */
export function tagsFromString(s: string): string[] {
  const out: string[] = [];
  for (const t of s.split(/[,，]/)) {
    const v = t.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function tagsToString(tags: string[]): string {
  return tagsFromString(tags.join(",")).join(",");
}

/** 规范化用户输入的 URL：缺协议补 https://，非法或非 http(s) 或主机无点 → null */
export function normalizeBookmarkUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withProto);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname.includes(".")) return null;
  return u.toString();
}

/** 提取展示用域名（无 www 前缀） */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 常见站点中文/品牌名映射，抓取失败或原站仅返回域名时作为兜底站点名 */
const KNOWN_SITE_NAMES: Record<string, string> = {
  "github.com": "GitHub",
  "gitlab.com": "GitLab",
  "gitee.com": "Gitee 码云",
  "zhihu.com": "知乎",
  "bilibili.com": "哔哩哔哩",
  "douban.com": "豆瓣",
  "juejin.cn": "稀土掘金",
  "sspai.com": "少数派",
  "v2ex.com": "V2EX",
  "nextjs.org": "Next.js",
  "react.dev": "React",
  "reactjs.org": "React",
  "vuejs.org": "Vue.js",
  "tailwindcss.com": "Tailwind CSS",
  "developer.mozilla.org": "MDN Web Docs",
  "wikipedia.org": "维基百科",
  "zh.wikipedia.org": "维基百科",
  "en.wikipedia.org": "Wikipedia",
  "youtube.com": "YouTube",
  "x.com": "X",
  "twitter.com": "X",
  "notion.so": "Notion",
  "figma.com": "Figma",
  "openai.com": "OpenAI",
  "anthropic.com": "Anthropic",
  "huggingface.co": "Hugging Face",
  "vercel.com": "Vercel",
  "cloudflare.com": "Cloudflare",
  "npmjs.com": "npm",
  "pypi.org": "PyPI",
  "reddit.com": "Reddit",
  "medium.com": "Medium",
  "substack.com": "Substack",
  "news.ycombinator.com": "Hacker News",
  "ruanyifeng.com": "阮一峰的网络日志",
  "csdn.net": "CSDN",
  "cnblogs.com": "博客园",
  "jianshu.com": "简书",
  "xiaohongshu.com": "小红书",
  "weibo.com": "微博",
  "mp.weixin.qq.com": "微信公众号",
  "weixin.qq.com": "微信",
  "stackoverflow.com": "Stack Overflow",
  "producthunt.com": "Product Hunt",
  "dribbble.com": "Dribbble",
  "behance.net": "Behance",
  "unsplash.com": "Unsplash",
  "pinterest.com": "Pinterest",
  "ippure.com": "IPPure",
};

const MULTI_PART_TLDS = new Set([
  "com.cn",
  "org.cn",
  "net.cn",
  "gov.cn",
  "edu.cn",
  "co.uk",
  "co.jp",
  "com.hk",
  "com.tw",
  "com.au",
]);

/** 判断一段文本是否只是裸域名或链接（如 example.com、www.foo.cn、https://a.com） */
export function isDomainLike(text: string | null | undefined): boolean {
  const s = (text ?? "").trim();
  if (!s) return true;
  if (/^https?:\/\//i.test(s)) return true;
  if (/\s/.test(s)) return false;
  // 纯主机名（含至少一个点，且以常见字母顶级域结尾）
  return /^(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,12}(?:\/.*)?$/i.test(
    s,
  );
}

/** 从 URL 推断友好的站点名称（不含 .com/.cn 等域名后缀） */
export function siteNameFromUrl(url: string): string {
  const host = hostOf(url).toLowerCase();
  if (KNOWN_SITE_NAMES[host]) return KNOWN_SITE_NAMES[host];

  const parts = host.split(".").filter(Boolean);
  if (parts.length >= 2) {
    // 尝试匹配根域名（如 docs.github.com → github.com）
    const lastTwo = parts.slice(-2).join(".");
    const rootDomain = MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3 ? parts.slice(-3).join(".") : lastTwo;
    if (KNOWN_SITE_NAMES[rootDomain]) return KNOWN_SITE_NAMES[rootDomain];

    // 剥离顶级域名，保留核心品牌段并格式化
    const tldCount = MULTI_PART_TLDS.has(lastTwo) ? 2 : 1;
    const withoutTld = parts.slice(0, Math.max(1, parts.length - tldCount));
    const meaningful = withoutTld.filter((p) => !["www", "m", "mobile", "web", "app", "docs", "blog"].includes(p));
    const brand = meaningful[meaningful.length - 1] ?? withoutTld[0] ?? host;
    const words = brand
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => (w.length <= 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
    if (words.length > 0) return words.join(" ");
  }

  return host;
}

/** 展示用站点标题：若旧记录仅存了裸域名，自动转为友好站点名 */
export function displayBookmarkTitle(title: string, url: string): string {
  const clean = title.trim();
  if (!clean || isDomainLike(clean)) return siteNameFromUrl(url);
  return clean;
}

/** 将简介整理为约 200 字的通顺摘要（优先在句末标点自然收尾） */
export function trimSummary(raw: string, target = 200, max = 230): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;

  const slice = clean.slice(0, max);
  // 优先在 [target - 45, max] 区间内找自然句尾标点
  const minBreak = Math.max(100, target - 45);
  let cut = -1;
  for (let i = slice.length - 1; i >= minBreak; i--) {
    const ch = slice[i];
    if (ch === "。" || ch === "！" || ch === "？" || ch === "；") {
      cut = i + 1;
      break;
    }
    if ((ch === "." || ch === "!" || ch === "?" || ch === ";") && (i + 1 === slice.length || slice[i + 1] === " ")) {
      cut = i + 1;
      break;
    }
  }
  if (cut > 0) return slice.slice(0, cut).trim();

  // 次优：在逗号或空格处截断并补省略号
  const soft = clean.slice(0, target);
  let softCut = -1;
  for (let i = soft.length - 1; i >= Math.max(80, target - 30); i--) {
    if (soft[i] === "，" || soft[i] === "," || soft[i] === "、" || soft[i] === " ") {
      softCut = i;
      break;
    }
  }
  const base = (softCut > 0 ? soft.slice(0, softCut) : soft).trim().replace(/[，,、;；:：-]+$/, "");
  return `${base}…`;
}

/** favicon 本地路径 → 浏览器可访问 URL（/uploads/ 路由服务 data/uploads/）；非法前缀 → null */
export function faviconHref(rel: string | null): string | null {
  if (!rel) return null;
  const p = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!p.startsWith("uploads/")) return null;
  return `/${p}`;
}

/** 从阅读笔记 markdown 提取 ==高亮== 文本（跳过代码块与行内代码） */
export function extractHighlights(notes: string | null | undefined): string[] {
  if (!notes) return [];
  const clean = stripCode(notes);
  const out: string[] = [];
  const re = /==([^=\n]+)==/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    const v = m[1].trim();
    if (v) out.push(v);
  }
  return out;
}
