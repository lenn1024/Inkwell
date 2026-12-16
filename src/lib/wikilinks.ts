/**
 * Wikilink 纯函数：从 Markdown 源码提取 [[…]] 链接。
 * 与编辑器路径独立，索引器直接扫描文件正文（frontmatter 已剥离）。
 * 规则：
 *  - 语法 [[Target]] 或 [[Target|Alias]]
 *  - 忽略代码块（``` 围栏）与行内代码（` … `）
 *  - Target 按标题精确匹配（大小写不敏感于拉丁字母，中文原样）
 */

export interface ExtractedLink {
  /** 链接目标（原始文本，未 trim 大小写） */
  target: string;
  /** 显示别名，无则为 null */
  alias: string | null;
}

const WIKILINK_RE = /\[\[([^\[\]|]+)(?:\|([^\[\]]+))?\]\]/g;

/** 剥离代码块与行内代码后的正文（行内代码占位为等长空格，保持行号不变意义不大，简单替换即可） */
export function stripCode(content: string): string {
  // 围栏代码块
  let out = content.replace(/```[\s\S]*?```/g, (m) => " ".repeat(m.length));
  // 行内代码
  out = out.replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length));
  return out;
}

export function extractWikilinks(content: string): ExtractedLink[] {
  const clean = stripCode(content);
  const links: ExtractedLink[] = [];
  let m: RegExpExecArray | null;
  WIKILINK_RE.lastIndex = 0;
  while ((m = WIKILINK_RE.exec(clean)) !== null) {
    const target = m[1].trim();
    const alias = m[2] ? m[2].trim() : null;
    if (target) links.push({ target, alias });
  }
  return links;
}

/** 标题归一化：拉丁字母小写 + trim，用于重名消解 */
export function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

/** 从标题生成 slug（用于文件名）：保留中文/拉丁/数字/连字符 */
export function slugifyTitle(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{Script=Han}\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base || "untitled";
}

/** 平衡路径中的文件名：防重名冲突时附加 -2 / -3 … */
export function dedupeName(base: string, exists: (name: string) => boolean): string {
  if (!exists(base)) return base;
  let i = 2;
  while (exists(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}
