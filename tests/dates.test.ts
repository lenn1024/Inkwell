import { describe, expect, it } from "vitest";
import {
  buildMonthMatrix,
  isValidDateStr,
  journalRelPath,
  journalTitle,
  monthLabel,
  monthParam,
  nextMonth,
  pad2,
  parseMonthParam,
  prevMonth,
  todayStr,
} from "../src/lib/dates";

describe("pad2", () => {
  it("个位补零", () => {
    expect(pad2(1)).toBe("01");
    expect(pad2(12)).toBe("12");
    expect(pad2(0)).toBe("00");
  });
});

describe("todayStr", () => {
  it("本地日期 YYYY-MM-DD", () => {
    expect(todayStr(new Date(2026, 11, 16, 23, 30))).toBe("2026-12-16");
    expect(todayStr(new Date(2026, 0, 3, 0, 5))).toBe("2026-01-03");
  });
});

describe("buildMonthMatrix", () => {
  it("固定 6 行 7 列（布局稳定）", () => {
    const weeks = buildMonthMatrix(2026, 11, "2026-12-16");
    expect(weeks).toHaveLength(6);
    for (const w of weeks) expect(w).toHaveLength(7);
  });

  it("首格是周一或之前的天（2026-12-01 是周二 → 首格 2026-11-30 周一）", () => {
    const weeks = buildMonthMatrix(2026, 11);
    expect(weeks[0][0].date).toBe("2026-11-30");
    expect(weeks[0][0].day).toBe(30);
    expect(weeks[0][0].inMonth).toBe(false);
  });

  it("整月所有格子日期连续且覆盖当月（42 格 42 天）", () => {
    const weeks = buildMonthMatrix(2026, 1); // 2026-02（28 天）
    const flat = weeks.flat();
    // 连续性：每个格子比前一个大 1 天
    for (let i = 1; i < flat.length; i++) {
      const prev = new Date(`${flat[i - 1].date}T00:00:00`);
      const cur = new Date(`${flat[i].date}T00:00:00`);
      expect(cur.getTime() - prev.getTime()).toBe(86400000);
    }
    const inMonth = flat.filter((c) => c.inMonth);
    expect(inMonth).toHaveLength(28);
    expect(inMonth[0].date).toBe("2026-02-01");
    expect(inMonth[27].date).toBe("2026-02-28");
  });

  it("isToday 精确命中今天", () => {
    const weeks = buildMonthMatrix(2026, 11, "2026-12-16");
    const todayCells = weeks.flat().filter((c) => c.isToday);
    expect(todayCells).toHaveLength(1);
    expect(todayCells[0].date).toBe("2026-12-16");
  });

  it("跨月尾格衔接正确（2026-01 从 2025-12-29 周一开始，止于 2026-02-08 周日）", () => {
    const weeks = buildMonthMatrix(2026, 0);
    expect(weeks[0][0].date).toBe("2025-12-29");
    expect(weeks[5][6].date).toBe("2026-02-08");
  });
});

describe("parseMonthParam", () => {
  it("合法 YYYY-MM", () => {
    expect(parseMonthParam("2026-12")).toEqual({ year: 2026, month0: 11 });
    expect(parseMonthParam("2026-01")).toEqual({ year: 2026, month0: 0 });
  });

  it("非法输入返回 null", () => {
    expect(parseMonthParam(undefined)).toBeNull();
    expect(parseMonthParam("")).toBeNull();
    expect(parseMonthParam("2026-13")).toBeNull();
    expect(parseMonthParam("2026-00")).toBeNull();
    expect(parseMonthParam("26-12")).toBeNull();
    expect(parseMonthParam("2026/12")).toBeNull();
    expect(parseMonthParam("2026-1")).toBeNull();
  });
});

describe("prev/nextMonth", () => {
  it("年内翻月", () => {
    expect(prevMonth(2026, 4)).toEqual({ year: 2026, month0: 3 });
    expect(nextMonth(2026, 4)).toEqual({ year: 2026, month0: 5 });
  });

  it("跨年翻月", () => {
    expect(prevMonth(2026, 0)).toEqual({ year: 2025, month0: 11 });
    expect(nextMonth(2026, 11)).toEqual({ year: 2027, month0: 0 });
  });
});

describe("monthParam / monthLabel", () => {
  it("格式化", () => {
    expect(monthParam(2026, 11)).toBe("2026-12");
    expect(monthParam(2026, 0)).toBe("2026-01");
    expect(monthLabel(2026, 11)).toBe("2026 年 12 月");
    expect(monthLabel(2026, 0)).toBe("2026 年 1 月");
  });
});

describe("isValidDateStr", () => {
  it("合法日期", () => {
    expect(isValidDateStr("2026-12-16")).toBe(true);
    expect(isValidDateStr("2024-02-29")).toBe(true); // 闰年
  });

  it("拒绝日历上不存在的日期", () => {
    expect(isValidDateStr("2026-02-30")).toBe(false);
    expect(isValidDateStr("2026-13-01")).toBe(false);
    expect(isValidDateStr("2026-02-29")).toBe(false); // 平年
    expect(isValidDateStr("20261216")).toBe(false);
    expect(isValidDateStr("2026-12-1")).toBe(false);
    expect(isValidDateStr("")).toBe(false);
    expect(isValidDateStr("abcd-ef-gh")).toBe(false);
  });
});

describe("journalRelPath / journalTitle", () => {
  it("路径 = journal/<年>/<日期>.md", () => {
    expect(journalRelPath("2026-12-16")).toBe("journal/2026/2026-12-16.md");
    expect(journalRelPath("2026-01-01")).toBe("journal/2026/2026-01-01.md");
  });

  it("标题带中文星期（2026-12-16 是周三）", () => {
    expect(journalTitle("2026-12-16")).toBe("2026-12-16 周三");
    expect(journalTitle("2026-12-14")).toBe("2026-12-14 周一");
    expect(journalTitle("2026-12-20")).toBe("2026-12-20 周日");
  });
});
