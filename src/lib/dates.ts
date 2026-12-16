/**
 * 纯日期工具（无 IO，可单测）。
 * 约定：日期字符串一律 `YYYY-MM-DD`（本地时区）；month0 为 0 基月份。
 */

export interface MonthCell {
  /** YYYY-MM-DD */
  date: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 本地今天的 YYYY-MM-DD */
export function todayStr(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** 月历矩阵：周一开头，固定 6 行 × 7 列（42 格，布局稳定） */
export function buildMonthMatrix(year: number, month0: number, today?: string): MonthCell[][] {
  const dow = (new Date(year, month0, 1).getDay() + 6) % 7; // 周一=0
  const start = new Date(year, month0, 1 - dow);
  const weeks: MonthCell[][] = [];
  const t = today ?? null;
  const cur = new Date(start);
  for (let w = 0; w < 6; w++) {
    const row: MonthCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = `${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`;
      row.push({
        date,
        day: cur.getDate(),
        inMonth: cur.getMonth() === month0,
        isToday: t === date,
      });
      cur.setDate(cur.getDate() + 1);
    }
    weeks.push(row);
  }
  return weeks;
}

/** ?month=YYYY-MM 参数解析；非法返回 null */
export function parseMonthParam(s: string | undefined): { year: number; month0: number } | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) return null;
  const month0 = Number(m[2]) - 1;
  if (month0 < 0 || month0 > 11) return null;
  return { year: Number(m[1]), month0 };
}

export function monthLabel(year: number, month0: number): string {
  return `${year} 年 ${month0 + 1} 月`;
}

export function prevMonth(year: number, month0: number): { year: number; month0: number } {
  return month0 === 0 ? { year: year - 1, month0: 11 } : { year, month0: month0 - 1 };
}

export function nextMonth(year: number, month0: number): { year: number; month0: number } {
  return month0 === 11 ? { year: year + 1, month0: 0 } : { year, month0: month0 + 1 };
}

export function monthParam(year: number, month0: number): string {
  return `${year}-${pad2(month0 + 1)}`;
}

function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

/** 严格校验 YYYY-MM-DD（含真实日历日，拒绝 2026-02-30） */
export function isValidDateStr(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month0 < 0 || month0 > 11) return false;
  return day >= 1 && day <= daysInMonth(year, month0);
}

/** 日记文件相对路径：journal/2026/2026-12-16.md */
export function journalRelPath(date: string): string {
  return `journal/${date.slice(0, 4)}/${date}.md`;
}

/** 日记页标题：2026-12-16 周三 */
export function journalTitle(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  return `${date} 周${WEEKDAYS[(d.getDay() + 6) % 7]}`;
}

/** 周一 ~ 周日的表头 */
export const MONTH_WEEKDAYS: readonly string[] = WEEKDAYS;
