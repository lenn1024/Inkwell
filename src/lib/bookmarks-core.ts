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
