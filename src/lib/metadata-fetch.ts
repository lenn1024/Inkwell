import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "./paths";
import { isDomainLike, siteNameFromUrl, trimSummary } from "./bookmarks-core";

/**
 * 网页元信息抓取（§6.4）：
 * - 站点名称（优先 og:site_name / application-name / JSON-LD / 智能拆分 <title>，绝不以裸域名作标题）
 * - ~200 字通顺简介（整合 og:description / meta description / JSON-LD / 正文首段提取）
 * - 自动识别 UTF-8 / GBK / GB18030 编码，避免中文站点乱码
 * - 任何失败（超时 / 断网 / 非法响应）都静默降级，确保离线也能保存
 */

const HTML_TIMEOUT_MS = 10_000;
const FAVICON_TIMEOUT_MS = 5_000;
const MAX_HTML_CHARS = 350_000;
const MAX_FAVICON_BYTES = 512 * 1024;

export interface FetchedBookmarkMeta {
  title: string;
  description: string | null;
  /** data/ 下相对路径（uploads/favicons/<host>.<ext>）；null = 未抓到 */
  favicon: string | null;
}

/** 完整入口：抓 HTML → 解析站点名与约 200 字简介 → 下载 favicon 落盘 */
export async function fetchBookmarkMeta(url: string): Promise<FetchedBookmarkMeta | null> {
  let html = await fetchHtml(url).catch(() => null);
  let targetUrl = url;

  // 若子页面抓取失败，尝试回退抓取站点首页以获得站点名称与简介
  if (!html) {
    const origin = originOf(url);
    if (origin && origin !== url.replace(/\/+$/, "")) {
      html = await fetchHtml(origin).catch(() => null);
      if (html) targetUrl = origin;
    }
  }
  if (!html) return null;

  try {
    const parsed = extractBookmarkMetaFromHtml(html, targetUrl);
    let { title, description } = parsed;
    const { faviconUrl } = parsed;

    // 若子页抓不到真实站点名或简介过短，轻量补抓首页以补全站点名与简介
    const origin = originOf(url);
    if (
      origin &&
      targetUrl !== origin &&
      (isDomainLike(title) || title === siteNameFromUrl(url) || !description || description.length < 40)
    ) {
      const homeHtml = await fetchHtml(origin).catch(() => null);
      if (homeHtml) {
        const homeMeta = extractBookmarkMetaFromHtml(homeHtml, origin);
        if (isDomainLike(title) || title === siteNameFromUrl(url)) {
          title = homeMeta.title;
        }
        if ((!description || description.length < 40) && homeMeta.description) {
          description = description
            ? trimSummary(mergeSummarySegments([description, homeMeta.description]), 200, 230)
            : homeMeta.description;
        }
      }
    }

    let favicon: string | null = null;
    if (faviconUrl) {
      favicon = persistFavicon(url, await downloadFavicon([faviconUrl], url));
    } else {
      favicon = persistFavicon(
        url,
        await downloadFavicon([new URL("/favicon.ico", url).toString()], url),
      );
    }

    return {
      title: !title || isDomainLike(title) ? siteNameFromUrl(url) : title,
      description: description || null,
      favicon,
    };
  } catch {
    return null;
  }
}

/* ---------------- HTML 抓取（含自动编码解码） ---------------- */

async function fetchHtml(url: string): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(HTML_TIMEOUT_MS),
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
      },
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text/plain")) {
    return null;
  }

  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length === 0) return null;
  const text = decodeHtmlBytes(buf, contentType);
  return text.slice(0, MAX_HTML_CHARS);
}

function decodeHtmlBytes(bytes: Uint8Array, contentType: string): string {
  const headerCharset = /charset\s*=\s*["']?([a-z0-9_-]+)/i.exec(contentType)?.[1]?.toLowerCase();
  const sniff = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const metaCharset =
    /<meta[^>]+charset\s*=\s*["']?([a-z0-9_-]+)/i.exec(sniff)?.[1]?.toLowerCase() ??
    /<meta[^>]+content\s*=\s*["'][^"']*charset=([a-z0-9_-]+)/i.exec(sniff)?.[1]?.toLowerCase();

  const charset = headerCharset ?? metaCharset ?? "utf-8";
  const normalized =
    charset === "gb2312" || charset === "gbk" || charset === "gb18030" ? "gb18030" : charset;

  try {
    return new TextDecoder(normalized, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

/* ---------------- 纯函数解析（便于单测） ---------------- */

export function extractBookmarkMetaFromHtml(
  html: string,
  pageUrl: string,
): { title: string; description: string | null; faviconUrl: string | null } {
  const metas = parseMetaTags(html);
  const jsonLd = parseJsonLd(html);

  const rawSiteName = firstClean(
    [
      metas.get("og:site_name"),
      metas.get("application-name"),
      metas.get("apple-mobile-web-app-title"),
      jsonLd.siteName,
    ],
    true,
  );

  const rawTitle = firstClean(
    [
      metas.get("og:title"),
      metas.get("twitter:title"),
      extractTagText(html, "title"),
      jsonLd.headline,
      extractTagText(html, "h1"),
    ],
    false,
  );

  const { siteName, extraSubtitle } = resolveSiteTitle(rawSiteName, rawTitle, pageUrl);

  // 汇总描述候选：优先完整 meta description / og:description / twitter:description / JSON-LD
  const descCandidates = [
    metas.get("description"),
    metas.get("og:description"),
    metas.get("twitter:description"),
    jsonLd.description,
  ]
    .map((s) => cleanText(s ?? ""))
    .filter((s) => s.length >= 8 && !isDomainLike(s));

  // 最有信息量的 meta 描述排在前面
  descCandidates.sort((a, b) => b.length - a.length);
  const primaryDesc = descCandidates[0] ?? "";

  const segments: string[] = [];
  if (primaryDesc) segments.push(primaryDesc);
  if (extraSubtitle && extraSubtitle.length >= 6 && !containsNear(primaryDesc, extraSubtitle)) {
    // 若标题本身带有清晰的站点定位/副标题且未在简介中重复，则补入简介
    if (!primaryDesc) segments.push(extraSubtitle);
    else if (primaryDesc.length < 130) segments.push(extraSubtitle);
  }

  // 若现有简介仍不足 ~150 字，从正文可读段落补充到约 200 字
  const currentLen = segments.join(" ").length;
  if (currentLen < 150) {
    const bodyParagraphs = extractReadableParagraphs(html);
    for (const para of bodyParagraphs) {
      if (segments.join(" ").length >= 210) break;
      if (containsNear(segments.join(" "), para)) continue;
      if (para === siteName) continue;
      segments.push(para);
    }
  }

  const merged = mergeSummarySegments(segments);
  const description = merged ? trimSummary(merged, 200, 230) : null;

  return {
    title: siteName,
    description,
    faviconUrl: faviconUrlFromHtml(html, pageUrl),
  };
}

/**
 * 站点名称决策：
 * - 目标：标题显示站点名字，绝不显示裸域名
 * - 优先使用 og:site_name / application-name / JSON-LD siteName
 * - 其次从 <title> 按分隔符拆分出精炼站点名，并把剩余标语留给简介
 * - 兜底用 siteNameFromUrl(pageUrl)（剥离 .com/.cn 的友好品牌名）
 */
function resolveSiteTitle(
  explicitSiteName: string | null,
  rawTitle: string | null,
  pageUrl: string,
): { siteName: string; extraSubtitle: string | null } {
  const isHome = isHomepageUrl(pageUrl);

  if (explicitSiteName && !isDomainLike(explicitSiteName)) {
    const cleaned = explicitSiteName.slice(0, 80);
    // 若页面标题包含额外标语/文章主题，保留给简介补充
    let extra: string | null = null;
    if (rawTitle && !isDomainLike(rawTitle)) {
      const stripped = stripBrandFromTitle(rawTitle, cleaned);
      if (stripped && stripped.length >= 6) extra = stripped;
    }
    return { siteName: cleaned, extraSubtitle: extra };
  }

  if (rawTitle && !isDomainLike(rawTitle)) {
    const parts = rawTitle
      .split(/\s*(?:\||｜|—|–|::|·|•|\s+-\s+|\s+_\s+)\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !isDomainLike(s));

    if (parts.length >= 2) {
      const first = parts[0];
      const last = parts[parts.length - 1];
      if (isHome) {
        // 首页常见格式：「少数派 - 高效工作，品质生活」或「高效工作 - 少数派」
        const pickLast = last.length <= 16 && first.length > last.length * 1.8;
        const chosen = pickLast ? last : first;
        const rest = (pickLast ? parts.slice(0, -1) : parts.slice(1)).join("，");
        return { siteName: chosen.slice(0, 80), extraSubtitle: rest || null };
      }
      // 子页常见格式：「文章标题 - 站点名」→ 末尾短段通常是站点名
      if (last.length <= 24) {
        const rest = parts.slice(0, -1).join(" - ");
        return { siteName: last.slice(0, 80), extraSubtitle: rest || null };
      }
      if (first.length <= 24) {
        const rest = parts.slice(1).join(" - ");
        return { siteName: first.slice(0, 80), extraSubtitle: rest || null };
      }
    }

    return { siteName: rawTitle.slice(0, 80), extraSubtitle: null };
  }

  return { siteName: siteNameFromUrl(pageUrl), extraSubtitle: null };
}

function stripBrandFromTitle(title: string, brand: string): string {
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return title
    .replace(new RegExp(`^${escaped}\\s*(?:[-–—|｜_·:：]+\\s*)?`, "i"), "")
    .replace(new RegExp(`(?:\\s*[-–—|｜_·:：]+)?\\s*${escaped}$`, "i"), "")
    .trim();
}

function isHomepageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const p = u.pathname.replace(/\/+$/, "");
    return p === "" || /^\/index\.[a-z]+$/i.test(p) || /^\/(zh|zh-cn|en)$/i.test(p);
  } catch {
    return true;
  }
}

/** 从正文提取可读段落（剔除脚本、样式、导航、页眉页脚与常见杂项） */
function extractReadableParagraphs(html: string): string[] {
  // 优先定位 <article> 或 <main> 主内容区
  const mainMatch =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ??
    /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ??
    html;

  const cleaned = mainMatch
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|nav|header|footer|aside|form|button|select|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const blocks: string[] = [];
  const blockRe = /<(p|h1|h2|h3|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(cleaned)) !== null && blocks.length < 24) {
    const text = cleanText(stripHtmlTags(m[2]));
    if (isUsefulParagraph(text)) blocks.push(text);
  }

  // 若页面全用 <div> 排版且未命中 <p>，兜底提取纯文本片段
  if (blocks.length === 0) {
    const fallback = cleanText(stripHtmlTags(cleaned));
    if (fallback.length >= 20) {
      blocks.push(fallback.slice(0, 320));
    }
  }

  return blocks;
}

function isUsefulParagraph(text: string): boolean {
  if (text.length < 14) return false;
  if (isDomainLike(text)) return false;
  // 过滤常见页脚/Cookie/版权/登录噪点
  if (/(?:cookie|隐私政策|用户协议|备案号|icp备|all rights reserved|copyright\s*©|扫码登录|立即登录|版权所有)/i.test(text)) {
    return false;
  }
  return true;
}

function mergeSummarySegments(segments: string[]): string {
  const out: string[] = [];
  for (const seg of segments) {
    const s = seg.trim();
    if (!s) continue;
    if (out.length === 0) {
      out.push(s);
    } else {
      const prev = out[out.length - 1];
      const hasEndPunct = /[。！？.!?；;]$/.test(prev);
      out.push(hasEndPunct ? s : `。${s}`);
    }
  }
  return out.join("").replace(/。+/g, "。").trim();
}

function containsNear(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const a = haystack.toLowerCase().replace(/\s+/g, "");
  const b = needle.toLowerCase().replace(/\s+/g, "");
  if (a.includes(b)) return true;
  if (b.length >= 16 && a.includes(b.slice(0, 16))) return true;
  return false;
}

/** 遍历 <meta> 标签，取 property/name → content 映射（同时支持属性任意顺序与单双引号） */
function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const tagRe = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const tag = m[0];
    const name =
      /(?:property|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(tag);
    const key = (name?.[1] ?? name?.[2] ?? name?.[3] ?? "").trim().toLowerCase();
    const contentMatch =
      /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const val = contentMatch?.[1] ?? contentMatch?.[2];
    if (key && val !== undefined && !map.has(key)) {
      map.set(key, decodeEntities(val));
    }
  }
  return map;
}

/** 解析 JSON-LD 中的 WebSite / Organization / Article 名称与描述 */
function parseJsonLd(html: string): {
  siteName: string | null;
  headline: string | null;
  description: string | null;
} {
  const out: { siteName: string | null; headline: string | null; description: string | null } = {
    siteName: null,
    headline: null,
    description: null,
  };
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim()) as unknown;
      const items = flattenJsonLd(parsed);
      for (const obj of items) {
        const type = String(obj["@type"] ?? "").toLowerCase();
        if (!out.siteName) {
          if (type.includes("website") || type.includes("organization")) {
            const n = asStr(obj.name);
            if (n && !isDomainLike(n)) out.siteName = n;
          }
          const pub = obj.publisher as Record<string, unknown> | undefined;
          const pubName = pub ? asStr(pub.name) : null;
          if (!out.siteName && pubName && !isDomainLike(pubName)) out.siteName = pubName;
        }
        if (!out.headline) {
          const h = asStr(obj.headline) ?? asStr(obj.name);
          if (h && !isDomainLike(h)) out.headline = h;
        }
        if (!out.description) {
          const d = asStr(obj.description);
          if (d && d.length >= 10) out.description = d;
        }
      }
    } catch {
      /* 非法 JSON-LD 跳过 */
    }
  }
  return out;
}

function flattenJsonLd(input: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (Array.isArray(rec["@graph"])) {
      for (const item of rec["@graph"]) walk(item);
    }
    out.push(rec);
  };
  walk(input);
  return out;
}

function asStr(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = cleanText(decodeEntities(v));
  return s || null;
}

function extractTagText(html: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const raw = re.exec(html)?.[1];
  if (!raw) return null;
  const text = cleanText(decodeEntities(stripHtmlTags(raw)));
  return text || null;
}

function stripHtmlTags(s: string): string {
  return s.replace(/<[^>]+>/g, " ");
}

function cleanText(s: string): string {
  return decodeEntities(s).replace(/\s+/g, " ").trim();
}

function firstClean(candidates: Array<string | null | undefined>, rejectDomain: boolean): string | null {
  for (const c of candidates) {
    const v = cleanText(c ?? "");
    if (!v) continue;
    if (rejectDomain && isDomainLike(v)) continue;
    return v;
  }
  return null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
      const code = parseInt(n, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&middot;/gi, "·")
    .replace(/&amp;/gi, "&");
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/* ---------------- favicon ---------------- */

function faviconUrlFromHtml(html: string, pageUrl: string): string | null {
  const linkRe = /<link\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    const rel = /rel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    if (!/\b(icon|shortcut icon|apple-touch-icon)\b/.test(rel)) continue;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    try {
      return new URL(decodeEntities(href), pageUrl).toString();
    } catch {
      continue;
    }
  }
  return null;
}

async function downloadFavicon(candidates: string[], pageUrl: string): Promise<Buffer | null> {
  const all = [...candidates, new URL("/favicon.ico", pageUrl).toString()];
  for (const candidate of all) {
    try {
      const res = await fetch(candidate, {
        signal: AbortSignal.timeout(FAVICON_TIMEOUT_MS),
        redirect: "follow",
      });
      if (!res.ok) continue;
      const type = res.headers.get("content-type") ?? "";
      if (!/image\//.test(type) && !type.includes("octet-stream")) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_FAVICON_BYTES) continue;
      return buf;
    } catch {
      continue;
    }
  }
  return null;
}

function persistFavicon(pageUrl: string, buf: Buffer | null): string | null {
  if (!buf) return null;
  const host = hostOf(pageUrl).replace(/[^a-z0-9.-]/gi, "_");
  const ext = faviconExt(buf);
  try {
    const dir = path.join(UPLOADS_DIR, "favicons");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${host}${ext}`), buf);
    return `uploads/favicons/${host}${ext}`;
  } catch {
    return null;
  }
}

function faviconExt(buf: Buffer): string {
  const hex = buf.subarray(0, 8).toString("hex");
  if (hex.startsWith("89504e47")) return ".png";
  if (buf.subarray(0, 3).toString("latin1") === "GIF") return ".gif";
  if (hex.startsWith("3c737667") || hex.startsWith("3c3f786d")) return ".svg";
  return ".ico";
}
