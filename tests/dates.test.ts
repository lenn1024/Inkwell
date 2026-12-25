import { describe, expect, it } from "vitest";
import { insertDateText, pad2, todayStr } from "../src/lib/dates";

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

describe("insertDateText", () => {
  it("转为中文日期", () => {
    expect(insertDateText("2026-12-25")).toBe("2026年12月25日");
    expect(insertDateText("2026-01-03")).toBe("2026年1月3日");
  });

  it("非法输入原样返回", () => {
    expect(insertDateText("not-a-date")).toBe("not-a-date");
    expect(insertDateText("2026-13-01")).toBe("2026-13-01");
    expect(insertDateText("2026-00-10")).toBe("2026-00-10");
  });
});
