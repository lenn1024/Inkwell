/**
 * 习惯打卡的纯计算（无 IO，可单测）。
 * - computeStreak：当前连续天数（今天未打卡时从昨天起算——断签在次日才生效）
 * - buildHeatmap：12 周 × 7 天热力图（周一为第一行）
 * - weekProgress：本周（周一~周日）已打卡天数
 */

import { pad2 } from "./dates";

function fmt(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (fmt(d) !== s) return null; // 严格校验
  return d;
}

function shiftDay(d: Date, delta: number): Date {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setDate(c.getDate() + delta);
  return c;
}

/**
 * 当前连续 streak。
 * 规则：从「今天或昨天」中最近的一天开始向前数连续打卡日。
 * - 今天已打：从今天数起
 * - 今天未打：从昨天数起（今天的缺位不算断，明天再不打就归零）
 */
export function computeStreak(logDates: Iterable<string>, today: string): number {
  const logs = new Set(logDates);
  const t = parseDate(today);
  if (!t) return 0;

  let cursor = t;
  if (!logs.has(today)) {
    cursor = shiftDay(t, -1); // 从昨天起算
    if (!logs.has(fmt(cursor))) return 0; // 昨天也没打：已断
  }

  let streak = 0;
  while (logs.has(fmt(cursor))) {
    streak++;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export interface HeatCell {
  /** YYYY-MM-DD */
  date: string;
  /** 已打卡（level ≥ 1） */
  logged: boolean;
  /** 1–4 档强度（按当日打卡次数，见 heatLevel） */
  level: number;
  /** 未来格（今天之后）：渲染时隐藏 */
  future: boolean;
  isToday: boolean;
}

/**
 * 12 周 × 7 热力图（列=周 从旧到新，行=周一..周日）。
 * 窗口以「今天所在周」为最后一列；窗口起点 = 本周一 − 11 周。
 * @param logCounts date → 当日打卡次数
 */
export function buildHeatmap(
  logCounts: Record<string, number>,
  today: string,
  weeks = 12,
): HeatCell[][] {
  const t = parseDate(today);
  if (!t) return [];

  const monday = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const start = shiftDay(monday, -(weeks - 1) * 7);

  const grid: HeatCell[][] = [];
  const cursor = new Date(start);
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = fmt(cursor);
      const count = logCounts[date] ?? 0;
      const level = heatLevel(count);
      col.push({
        date,
        logged: count > 0,
        level,
        future: cursor > t,
        isToday: date === today,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    grid.push(col);
  }
  return grid;
}

/** 本周（周一~今天所在周）已打卡天数，及周目标进度 x/7 */
export function weekProgress(logDates: Iterable<string>, today: string): number {
  const logs = new Set(logDates);
  const t = parseDate(today);
  if (!t) return 0;
  const monday = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  let count = 0;
  for (let i = 0; i < 7; i++) {
    if (logs.has(fmt(shiftDay(monday, i)))) count++;
  }
  return count;
}

/** 热力图强度（1 = 0.25 → 4 = 1.0）——按每日打卡次数分档 */
export function heatLevel(count: number): number {
  if (count <= 0) return 0;
  if (count >= 4) return 4;
  return count;
}
