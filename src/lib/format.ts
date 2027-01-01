/**
 * 展示层时间格式化。
 *
 * nowIso()（content.ts）写入的是 UTC 的 "YYYY-MM-DD HH:mm" 字符串，
 * 无时区标记 —— 这里按 UTC 解析，再换算到浏览器本地时区显示。
 */

/** 解析 nowIso() 时间戳（或任何 ISO 串）为 Date；失败返回 Invalid Date */
export function parseStamp(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(s);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z`);
  return new Date(s);
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 相对化时间：今天/昨天带时刻，更早只落日期；跨年带年份 */
export function fmtWhen(iso: string, withTime = true): string {
  const d = parseStamp(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();

  if (sameDay(d, now)) return withTime ? `今天 ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : "今天";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return withTime ? `昨天 ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : "昨天";

  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  if (d.getFullYear() === now.getFullYear()) return withTime ? `${md} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : md;
  return `${d.getFullYear()}年${md}`;
}

/** 本地时区精确到分的完整时间：YYYY-MM-DD HH:mm */
export function fmtDateTime(iso: string): string {
  const d = parseStamp(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
