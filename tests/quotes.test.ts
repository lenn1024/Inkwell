import { describe, expect, it } from "vitest";
import { quoteCopyText, quoteExcerpt } from "../src/lib/quotes-core";

describe("quoteCopyText", () => {
  it("无出处时只包引号", () => {
    expect(quoteCopyText({ text: " 知者不惑 " })).toBe("“知者不惑”");
  });

  it("有出处时附一行破折号出处", () => {
    expect(quoteCopyText({ text: "知者不惑", source: "论语" })).toBe("“知者不惑”\n—— 论语");
  });

  it("空白出处视为未填", () => {
    expect(quoteCopyText({ text: "知者不惑", source: "  " })).toBe("“知者不惑”");
  });
});

describe("quoteExcerpt", () => {
  it("折叠空白为一行", () => {
    expect(quoteExcerpt("  第一行\n\n第二行\t结束 ")).toBe("第一行 第二行 结束");
  });

  it("超长截断并加省略号", () => {
    expect(quoteExcerpt("1234567890", 5)).toBe("12345…");
  });

  it("未超长不截断", () => {
    expect(quoteExcerpt("短句", 5)).toBe("短句");
  });
});
