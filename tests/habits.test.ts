import { describe, expect, it } from "vitest";
import { computeStreak, buildHeatmap, weekProgress } from "../src/lib/habits";

const T = "2026-12-16"; // 周三

describe("computeStreak", () => {
  it("今天已打卡，连续含今天", () => {
    expect(computeStreak(["2026-12-16", "2026-12-15", "2026-12-14"], T)).toBe(3);
  });

  it("今天未打卡从昨天起算（今天缺位不算断）", () => {
    expect(computeStreak(["2026-12-15", "2026-12-14", "2026-12-13"], T)).toBe(3);
  });

  it("断连重置：昨天今天都没打卡 → 0", () => {
    expect(computeStreak(["2026-12-14", "2026-12-13"], T)).toBe(0);
  });

  it("今天没打昨天打了 → streak 1（宽限）", () => {
    expect(computeStreak(["2026-12-15"], T)).toBe(1);
  });

  it("跨月正确：11-30 → 12-01 → 12-02 连续", () => {
    expect(computeStreak(["2026-12-02", "2026-12-01", "2026-11-30", "2026-11-29"], "2026-12-02")).toBe(4);
  });

  it("跨年正确：2026-12-31 → 2027-01-01 连续", () => {
    expect(computeStreak(["2027-01-01", "2026-12-31", "2026-12-30"], "2027-01-01")).toBe(3);
  });

  it("空记录 → 0", () => {
    expect(computeStreak([], T)).toBe(0);
  });

  it("乱序输入不影响结果", () => {
    expect(computeStreak(["2026-12-14", "2026-12-16", "2026-12-15"], T)).toBe(3);
  });

  it("非法 today 字符串 → 0", () => {
    expect(computeStreak(["2026-12-16"], "not-a-date")).toBe(0);
  });
});

describe("buildHeatmap", () => {
  it("固定 12 列 × 7 行 = 84 格", () => {
    const grid = buildHeatmap({}, T);
    expect(grid).toHaveLength(12);
    for (const col of grid) expect(col).toHaveLength(7);
    expect(grid.flat()).toHaveLength(84);
  });

  it("日期连续且首格在 11 周前的周一（2026-12-16 周三 → 首格 2026-09-28 周一）", () => {
    const grid = buildHeatmap({}, T);
    expect(grid[0][0].date).toBe("2026-09-28"); // 周一
    const flat = grid.flat();
    for (let i = 1; i < flat.length; i++) {
      const prev = new Date(`${flat[i - 1].date}T00:00:00`);
      const cur = new Date(`${flat[i].date}T00:00:00`);
      expect(cur.getTime() - prev.getTime()).toBe(86400000);
    }
  });

  it("末列包含今天，今天 isToday 唯一", () => {
    const grid = buildHeatmap({ "2026-12-16": 1 }, T);
    const todayCells = grid.flat().filter((c) => c.isToday);
    expect(todayCells).toHaveLength(1);
    expect(todayCells[0].date).toBe(T);
    expect(todayCells[0].logged).toBe(true);
  });

  it("未来格标记 future（今天之后）且隐藏语义在渲染层处理", () => {
    const grid = buildHeatmap({}, T);
    const flat = grid.flat();
    const futureCount = flat.filter((c) => c.future).length;
    expect(futureCount).toBe(4); // 周三之后：四五六日
    for (const c of flat) {
      if (c.future) expect(c.date > T).toBe(true);
    }
  });

  it("打卡日按次数分档 level=1，count=4 封顶 level=4，未打卡 level=0", () => {
    const grid = buildHeatmap({ "2026-12-10": 1, "2026-12-11": 3, "2026-12-12": 4 }, T);
    const flat = grid.flat();
    expect(flat.find((c) => c.date === "2026-12-10")?.level).toBe(1);
    expect(flat.find((c) => c.date === "2026-12-11")?.level).toBe(3);
    expect(flat.find((c) => c.date === "2026-12-12")?.level).toBe(4);
    expect(flat.find((c) => c.date === "2026-12-09")?.level).toBe(0);
  });
});

describe("weekProgress", () => {
  it("本周（周一~周日）打卡计数", () => {
    // 2026-12-16 是周三；本周一 12-14
    expect(weekProgress(["2026-12-14", "2026-12-15", "2026-12-16"], T)).toBe(3);
    expect(weekProgress(["2026-12-13"], T)).toBe(0); // 上周日不算本周
    expect(weekProgress(["2026-12-14", "2026-12-20"], T)).toBe(2); // 含未来日（周日）
  });

  it("空 → 0", () => {
    expect(weekProgress([], T)).toBe(0);
  });
});
