/**
 * 金词金句纯函数层：无 db / fs 依赖，客户端组件可直接 import。
 * SQLite 访问在 quotes.ts；写操作在 actions/quotes.ts。
 */

export interface QuoteRow {
  id: string;
  /** 金句正文（可多行） */
  text: string;
  /** 出处、作者或书名；空串 = 未填 */
  source: string;
  /** 逗号分隔标签 */
  tags: string;
  /** 0/1：置顶优先排序 */
  pinned: number;
  created_at: string;
  updated_at: string;
}

/** 复制到剪贴板的文本：有出处时附一行「—— 出处」 */
export function quoteCopyText(q: { text: string; source?: string | null }): string {
  const text = q.text.trim();
  const source = (q.source ?? "").trim();
  return source ? `“${text}”\n—— ${source}` : `“${text}”`;
}

/** 搜索命中 / 列表用的一行摘要（折叠空白，超长截断加省略号） */
export function quoteExcerpt(text: string, max = 28): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}
