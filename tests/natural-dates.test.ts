import { describe, expect, it } from "vitest";
import { extractDueDate, parseNaturalDate } from "../src/lib/natural-dates";

// 2026-12-16 是周三；本周一 12-14，本周五 12-18
const WED = new Date(2026, 11, 16, 10, 0);

describe("parseNaturalDate · 相对词", () => {
  it("今天/今晚/今日", () => {
    expect(parseNaturalDate("今天", WED)).toEqual({ date: "2026-12-16", matched: "今天" });
    expect(parseNaturalDate("今晚", WED)).toEqual({ date: "2026-12-16", matched: "今晚" });
    expect(parseNaturalDate("今日", WED)).toEqual({ date: "2026-12-16", matched: "今日" });
  });

  it("明天/明晚/后天/大后天", () => {
    expect(parseNaturalDate("明天", WED)?.date).toBe("2026-12-17");
    expect(parseNaturalDate("明晚", WED)?.date).toBe("2026-12-17");
    expect(parseNaturalDate("后天", WED)?.date).toBe("2026-12-18");
    expect(parseNaturalDate("大后天", WED)?.date).toBe("2026-12-19");
  });
});

describe("parseNaturalDate · 星期", () => {
  it("周五（本周未过 → 本周五）", () => {
    expect(parseNaturalDate("周五", WED)?.date).toBe("2026-12-18");
    expect(parseNaturalDate("星期五", WED)?.date).toBe("2026-12-18");
    expect(parseNaturalDate("礼拜五", WED)?.date).toBe("2026-12-18");
  });

  it("周三=今天（已过当天仍指今天）", () => {
    expect(parseNaturalDate("周三", WED)?.date).toBe("2026-12-16");
  });

  it("周一（已过 → 顺延下周）", () => {
    expect(parseNaturalDate("周一", WED)?.date).toBe("2026-12-21");
    expect(parseNaturalDate("本周一", WED)?.date).toBe("2026-12-21");
  });

  it("下周五（强制下周）", () => {
    expect(parseNaturalDate("下周五", WED)?.date).toBe("2026-12-25");
    expect(parseNaturalDate("下星期五", WED)?.date).toBe("2026-12-25");
    expect(parseNaturalDate("下周日", WED)?.date).toBe("2026-12-27");
  });
});

describe("parseNaturalDate · 绝对日期", () => {
  it("M月D日（今年已过 → 顺延明年）", () => {
    expect(parseNaturalDate("3月1日", WED)?.date).toBe("2027-03-01");
    expect(parseNaturalDate("12月20日", WED)?.date).toBe("2026-12-20");
  });

  it("带年份（按字面解析，不顺延）", () => {
    expect(parseNaturalDate("2027年3月1日", WED)?.date).toBe("2027-03-01");
    expect(parseNaturalDate("2026年12月20日", WED)?.date).toBe("2026-12-20");
    expect(parseNaturalDate("2026年3月1日", WED)?.date).toBe("2026-03-01");
  });

  it("非法日期拒绝（2月30日）", () => {
    expect(parseNaturalDate("2月30日", WED)).toBeNull();
  });

  it("无日期返回 null", () => {
    expect(parseNaturalDate("写周报", WED)).toBeNull();
    expect(parseNaturalDate("", WED)).toBeNull();
  });
});

describe("extractDueDate", () => {
  it("「交报告 周五」→ 标题+日期剥离", () => {
    expect(extractDueDate("交报告 周五", WED)).toEqual({ title: "交报告", dueDate: "2026-12-18" });
  });

  it("「明天 交周报」→ 前缀日期也能识别", () => {
    expect(extractDueDate("明天 交周报", WED)).toEqual({ title: "交周报", dueDate: "2026-12-17" });
  });

  it("无日期 → 标题原样", () => {
    expect(extractDueDate("写周报", WED)).toEqual({ title: "写周报", dueDate: null });
  });

  it("只有日期词 → 标题回退为未命名任务", () => {
    expect(extractDueDate("明天", WED)).toEqual({ title: "未命名任务", dueDate: "2026-12-17" });
  });

  it("长文本（>5 词）不解析，避免误伤", () => {
    const long = "这是一段很长的 备注文本 关于周会 安排 三个字";
    expect(extractDueDate(long, WED)).toEqual({ title: long, dueDate: null });
  });

  it("空白输入", () => {
    expect(extractDueDate("   ", WED)).toEqual({ title: "", dueDate: null });
  });
});
