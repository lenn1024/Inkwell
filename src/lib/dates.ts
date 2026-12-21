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
