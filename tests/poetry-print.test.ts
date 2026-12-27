import { describe, expect, it } from "vitest";
import { buildPoetryPrintHtml } from "../src/components/poetry/print-document";
import { STARTER_POETRY_WORKS, type PoetryWorkRow } from "../src/lib/poetry-core";

function toWorkRow(idx: number): PoetryWorkRow {
  const s = STARTER_POETRY_WORKS[idx];
  return {
    id: `test-${idx}`,
    ...s,
    pinned: 0,
    favorite: 1,
    created_at: "2026-12-27 16:00",
    updated_at: "2026-12-27 16:00",
  };
}

describe("poetry print document builder", () => {
  it("generates horizontal A4 print HTML with ruby pinyin and notes", () => {
    const work = toWorkRow(2); // 前赤壁赋
    const html = buildPoetryPrintHtml(work, {
      paper: "a4-portrait",
      layout: "horizontal",
      paperTone: "rice",
      showPinyin: true,
      includeNotes: true,
      showBorder: true,
      fontScale: "md",
    });

    expect(html).toContain("size: A4 portrait;");
    expect(html).toContain("#faf6ee");
    expect(html).toContain("<ruby>冯<rp>(</rp><rt>píng</rt><rp>)</rp></ruby>");
    expect(html).toContain("题眼名句");
    expect(html).toContain("笺注与赏析");
  });

  it("omits pinyin and notes when toggled off and paginates vertical leaves", () => {
    const work = toWorkRow(5); // 洛神赋
    const html = buildPoetryPrintHtml(work, {
      paper: "a4-landscape",
      layout: "vertical",
      paperTone: "white",
      showPinyin: false,
      includeNotes: false,
      showBorder: false,
      fontScale: "sm",
    });

    expect(html).toContain("size: A4 landscape;");
    expect(html).not.toContain("<ruby>");
    expect(html).not.toContain("笺注与赏析");
    expect(html).toContain("sheet-break");
    expect(html).toContain("第一叶");
  });
});
