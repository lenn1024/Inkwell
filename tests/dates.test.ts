import { describe, expect, it } from "vitest";
import { pad2, todayStr } from "../src/lib/dates";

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
