import { describe, expect, it } from "vitest";
import { countAnnotatedChars, tokenizePoetryPinyin } from "../src/lib/poetry-pinyin";
import { STARTER_POETRY_WORKS } from "../src/lib/poetry-core";

describe("poetry-pinyin annotation engine", () => {
  it("disambiguates classical polyphonic phrases accurately", () => {
    const tokens1 = tokenizePoetryPinyin("会于会稽山阴之兰亭，修禊事也。");
    expect(tokens1.filter((t) => t.pinyin)).toEqual([
      { text: "会", pinyin: "kuài" },
      { text: "稽", pinyin: "jī" },
      { text: "禊", pinyin: "xì" },
    ]);

    const tokens2 = tokenizePoetryPinyin("浩浩乎如冯虚御风，山川相缪，驾一叶之扁舟，举酒属客。");
    expect(tokens2.filter((t) => t.pinyin)).toEqual([
      { text: "冯", pinyin: "píng" },
      { text: "缪", pinyin: "liáo" },
      { text: "扁", pinyin: "piān" },
      { text: "属", pinyin: "zhǔ" },
    ]);

    const tokens3 = tokenizePoetryPinyin("名曰宓妃，访风景于崇阿，潦水尽而寒潭清。");
    expect(tokens3.filter((t) => t.pinyin)).toEqual([
      { text: "宓", pinyin: "fú" },
      { text: "阿", pinyin: "ē" },
      { text: "潦", pinyin: "lǎo" },
    ]);
  });

  it("annotates obscure characters across Luo Shen Fu, Teng Wang Ge Xu, and Xiang Ji Xuan Zhi", () => {
    const luoshen = STARTER_POETRY_WORKS.find((w) => w.title === "洛神赋")!;
    const tengwang = STARTER_POETRY_WORKS.find((w) => w.title === "滕王阁序")!;
    const xiangji = STARTER_POETRY_WORKS.find((w) => w.title === "项脊轩志")!;

    expect(countAnnotatedChars(`${luoshen.subtitle}\n${luoshen.content}`)).toBeGreaterThan(45);
    expect(countAnnotatedChars(tengwang.content)).toBeGreaterThan(35);
    expect(countAnnotatedChars(xiangji.content)).toBeGreaterThan(20);
  });

  it("leaves ordinary everyday Chinese text clean without clutter", () => {
    const tokens = tokenizePoetryPinyin("明月几时有，把酒问青天。");
    expect(tokens).toEqual([{ text: "明月几时有，把酒问青天。" }]);
  });
});
