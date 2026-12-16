/**
 * 自然语言日期解析（任务快速添加加分项，§6.3）。
 * 纯函数无 IO，可单测。约定：返回/接受的日期一律 `YYYY-MM-DD`（本地时区）。
 *
 * 支持语法：
 * - 相对词：今天 / 明天 / 后天 / 大后天
 * - 星期：周五 / 周五 / 星期五 / 礼拜五 / 下周五（下周的周五）/ 本周五
 * - 绝对：3月1日 / 12月1号 / 2027年3月1日
 */

import { pad2 } from "./dates";

const WEEKDAY_NAMES: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 0,
  天: 0,
};

function fmt(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseWeekday(word: string): number | null {
  const m = /[一二三四五六日天]/.exec(word);
  if (!m) return null;
  return WEEKDAY_NAMES[m[0]] ?? null;
}

/** 本周（周一开头）的周一 */
function startOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}

/**
 * 解析单个日期短语。matched 返回原文匹配片段（供从标题中剥离）。
 * 无日期返回 null。
 */
export function parseNaturalDate(
  text: string,
  today: Date = new Date(),
): { date: string; matched: string } | null {
  const t = text.trim();
  if (!t) return null;

  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  // —— 绝对日期：2027年3月1日 / 3月1日 / 3月1号 ——
  const abs = /((?:\d{4})?年)?(\d{1,2})月(\d{1,2})[日号]/.exec(t);
  if (abs) {
    const explicitYear = abs[1] ? Number(abs[1].replace("年", "")) : null;
    const month0 = Number(abs[2]) - 1;
    const day = Number(abs[3]);
    if (month0 >= 0 && month0 <= 11 && day >= 1 && day <= 31) {
      let d = new Date(explicitYear ?? base.getFullYear(), month0, day);
      // 校验真实日历日（拒绝 2 月 31 日）
      if (d.getMonth() === month0 && d.getDate() === day) {
        // 不带年份且今年已过 → 顺延明年（12 月说「3月1日」指来年 3 月）
        if (explicitYear === null && d < base) d = new Date(base.getFullYear() + 1, month0, day);
        return { date: fmt(d), matched: abs[0] };
      }
    }
  }

  // —— 相对词 ——
  const relatives: Array<[RegExp, number]> = [
    [/^今天|今晚|今日$/, 0],
    [/^明天|明晚|明日$/, 1],
    [/^后天$/, 2],
    [/^大后天$/, 3],
  ];
  for (const [re, offset] of relatives) {
    if (re.test(t)) {
      const d = new Date(base);
      d.setDate(d.getDate() + offset);
      return { date: fmt(d), matched: t };
    }
  }

  // —— 星期（本周内未过则本周，已过则下周；「下周X」强制下周）——
  const week = /^((?:下|本)?)周([一二三四五六日天])$|^((?:下|本)?)(?:星期|礼拜)([一二三四五六日天])$/.exec(t);
  if (week) {
    const prefix = (week[1] ?? week[3]) as string;
    const dayChar = (week[2] ?? week[4]) as string;
    const dow = parseWeekday(dayChar);
    if (dow !== null) {
      const monday = startOfWeek(base);
      const thisWeek = new Date(monday);
      thisWeek.setDate(monday.getDate() + ((dow + 6) % 7));
      if (prefix === "下") {
        thisWeek.setDate(thisWeek.getDate() + 7);
        return { date: fmt(thisWeek), matched: t };
      }
      // 本周/无前缀：已过（早于今天）则顺延到下周
      if (thisWeek < base) thisWeek.setDate(thisWeek.getDate() + 7);
      return { date: fmt(thisWeek), matched: t };
    }
  }

  return null;
}

/**
 * 从任务输入中抽取日期并从标题剥离。
 * 例：「交报告 周五」→ { title: "交报告", dueDate: "2026-12-18" }
 * 多个日期短语出现时取第一个，其余保留在标题里。
 */
export function extractDueDate(
  input: string,
  today: Date = new Date(),
): { title: string; dueDate: string | null } {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { title: "", dueDate: null };

  // 只有词数 ≤ 5 时才扫描（避免长正文里的误伤）
  if (tokens.length > 5) return { title: input.trim(), dueDate: null };

  for (let i = 0; i < tokens.length; i++) {
    const parsed = parseNaturalDate(tokens[i], today);
    if (parsed) {
      const title = tokens.filter((_, j) => j !== i).join(" ").trim();
      return { title: title.length > 0 ? title : "未命名任务", dueDate: parsed.date };
    }
  }
  return { title: input.trim(), dueDate: null };
}
