/**
 * 纯日期工具（无 IO，可单测）。
 * 约定：日期字符串一律 `YYYY-MM-DD`（本地时区）。
 */

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 本地今天的 YYYY-MM-DD */
export function todayStr(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** 把 `YYYY-MM-DD` 转成正文插入用的中文日期，如 2026年12月25日；非法输入原样返回 */
export function insertDateText(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return iso;
  return `${y}年${mo}月${d}日`;
}
