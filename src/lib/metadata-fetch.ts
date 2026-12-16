import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "./paths";

/**
 * 网页元信息抓取（§6.4）：og:title / og:description / favicon。
 * 任何失败（超时 / 断网 / 非法响应）都静默返回 null —— 保存流程必须无网络也能成功。
 */

const HTML_TIMEOUT_MS = 5_000;
const FAVICON_TIMEOUT_MS = 5_000;
const MAX_HTML_CHARS = 300_000;
const MAX_FAVICON_BYTES = 512 * 1024;

export interface FetchedBookmarkMeta {
  title: string;
  description: string | null;
  /** data/ 下相对路径（uploads/favicons/<host>.<ext>）；null = 未抓到 */
  favicon: string | null;
}

/** 完整入口：抓 HTML → 解析 og meta → 下载 favicon 落盘 */
export async function fetchBookmarkMeta(url: string): Promise<FetchedBookmarkMeta | null> {
  const html = await fetchHtml(url).catch(() => null);
  if (!html) return null;
  try {
    const { title, description, faviconUrl } = extractMeta(html, url);
    let favicon: string | null = null;
    if (faviconUrl) {
      favicon = persistFavicon(url, await downloadFavicon([faviconUrl], url));
    } else {
      // link 标签未声明 → 兜底试 /favicon.ico
      favicon = persistFavicon(
        url,
        await downloadFavicon([new URL("/favicon.ico", url).toString()], url),
      );
    }
    return { title, description, favicon };
  } catch {
    return null;
  }
}

/* ---------------- HTML 抓取 ---------------- */

async function fetchHtml(url: string): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(HTML_TIMEOUT_MS),
      redirect: "follow",
      headers: {
        // 部分站点对无 UA 返回 403
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        accept: "text/html,application/xhtml+xml",
      },
    });
  } catch {
    return null; // 断网 / DNS / 超时
  }
  if (!res.ok) return null;
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("html")) return null;
  const text = await res.text();
  return text.slice(0, MAX_HTML_CHARS);
}

/* ---------------- meta 解析（轻量正则，无外部依赖） ---------------- */

function extractMeta(
  html: string,
  pageUrl: string,
): { title: string; description: string | null; faviconUrl: string | null } {
  const metas = parseMetaTags(html);
  const ogTitle = metas.get("og:title");
  const ogDesc = metas.get("og:description");
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];

  const title = decodeEntities(ogTitle ?? titleTag ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const description = ogDesc
    ? decodeEntities(ogDesc).replace(/\s+/g, " ").trim().slice(0, 400)
    : null;

  return {
    title: title || hostOf(pageUrl),
    description: description || null,
    faviconUrl: faviconUrlFromHtml(html, pageUrl),
  };
}

/** 遍历 <meta> 标签，取 property/name → content 映射（首个出现优先） */
function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const tagRe = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const tag = m[0];
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (name && content !== undefined && !map.has(name)) map.set(name, content);
  }
  return map;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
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
    if (!/\b(icon|shortcut icon)\b/.test(rel)) continue;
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

/** 依次尝试候选地址，任一成功返回字节（限制大小 + 校验 image/*） */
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

/** 落盘 uploads/favicons/<host>.<ext>；返回 data/ 相对路径，字节为空返回 null */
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
  if (hex.startsWith("89504e47")) return ".png"; // PNG magic
  if (buf.subarray(0, 3).toString("latin1") === "GIF") return ".gif";
  if (hex.startsWith("3c737667") || hex.startsWith("3c3f786d")) return ".svg"; // "<svg" / "<?xm"
  return ".ico";
}
