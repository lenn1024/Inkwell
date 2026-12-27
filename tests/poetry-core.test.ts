import { describe, expect, it } from "vitest";
import {
  buildVerticalLeaves,
  countPoetryChars,
  formatAuthorColophon,
  resolvePoetryHighlight,
  splitPoetryStanzas,
  splitReciteClause,
  STARTER_POETRY_WORKS,
  toChineseLeafNumber,
} from "../src/lib/poetry-core";

describe("poetry-core", () => {
  it("splits stanzas and preserves line breaks", () => {
    const stanzas = splitPoetryStanzas("第一句\n第二句\n\n下阕第一句\r\n下阕第二句\n");
    expect(stanzas).toEqual([
      ["第一句", "第二句"],
      ["下阕第一句", "下阕第二句"],
    ]);
  });

  it("splits recite clauses cleanly at Chinese punctuation or midpoint", () => {
    expect(splitReciteClause("莫听穿林打叶声，何妨吟啸且徐行。")).toEqual({
      prompt: "莫听穿林打叶声，",
      hidden: "何妨吟啸且徐行。",
    });
    expect(splitReciteClause("枯藤老树昏鸦")).toEqual({
      prompt: "枯藤老",
      hidden: "树昏鸦",
    });
  });

  it("formats dynasty and author colophons cleanly", () => {
    expect(formatAuthorColophon("宋", "苏轼")).toBe("〔宋〕苏轼");
    expect(formatAuthorColophon("", "李白")).toBe("李白");
    expect(formatAuthorColophon("唐", "")).toBe("〔唐〕佚名");
    expect(formatAuthorColophon("", "")).toBe("佚名");
  });

  it("resolves highlight quote and counts CJK characters", () => {
    expect(
      resolvePoetryHighlight({
        highlight: "一蓑烟雨任平生。",
        content: "莫听穿林打叶声，何妨吟啸且徐行。",
      }),
    ).toBe("一蓑烟雨任平生。");

    expect(
      resolvePoetryHighlight({
        highlight: "",
        content: "床前明月光，\n疑是地上霜。",
      }),
    ).toBe("床前明月光，");

    expect(countPoetryChars("枯藤老树昏鸦，小桥流水人家。")).toBe(12);
    expect(STARTER_POETRY_WORKS).toHaveLength(8);
  });

  it("paginates vertical book leaves cleanly without overflow", () => {
    const shortPoem = STARTER_POETRY_WORKS[4]; // 天净沙·秋思
    const shortLeaves = buildVerticalLeaves(shortPoem, 10);
    expect(shortLeaves).toHaveLength(1);
    expect(shortLeaves[0][0].kind).toBe("title");
    expect(shortLeaves[0][1].kind).toBe("author");

    const longProse = STARTER_POETRY_WORKS[2]; // 前赤壁赋
    const longLeaves = buildVerticalLeaves(longProse, 10);
    expect(longLeaves.length).toBeGreaterThan(1);
    expect(longLeaves.every((leaf) => leaf.length <= 10)).toBe(true);

    expect(toChineseLeafNumber(1)).toBe("一");
    expect(toChineseLeafNumber(10)).toBe("十");
    expect(toChineseLeafNumber(12)).toBe("十二");
  });
});
