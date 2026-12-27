/**
 * 诗词歌赋打印 & 打印预览文档生成器（单一数据源：预览与实际打印 100% 一致）。
 * 支持：
 * - A4 纵向 / A4 横向 / A5 书页精确 @page 尺寸
 * - 横排雅读 / 竖排古籍分叶装帧（每叶自动干净换页，绝不断字截断）
 * - 纯净白纸（省墨）/ 温润宣纸底色
 * - 疑难字 <ruby> 朱砂注音、题眼名句与笺注赏析、古籍双线边栏与朱砂篆印
 */

import {
  buildVerticalLeaves,
  formatAuthorColophon,
  POETRY_CATEGORY_MAP,
  splitPoetryStanzas,
  toChineseLeafNumber,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";
import { tokenizePoetryPinyin } from "@/lib/poetry-pinyin";

export type PrintPaperSize = "a4-portrait" | "a4-landscape" | "a5-portrait";
export type PrintPaperTone = "white" | "rice";
export type PrintFontScale = "sm" | "md" | "lg";

export interface PoetryPrintOptions {
  paper: PrintPaperSize;
  layout: PoetryLayout;
  paperTone: PrintPaperTone;
  showPinyin: boolean;
  includeNotes: boolean;
  showBorder: boolean;
  fontScale: PrintFontScale;
  /** 可选：注入当前页面已加载的字体家族名（如 Noto Serif SC） */
  serifFontFamily?: string;
}

export const PAPER_META: Record<
  PrintPaperSize,
  { label: string; cssSize: string; widthMm: number; heightMm: number; colsPerLeaf: number }
> = {
  "a4-portrait": { label: "A4 纵向", cssSize: "A4 portrait", widthMm: 210, heightMm: 297, colsPerLeaf: 10 },
  "a4-landscape": { label: "A4 横向", cssSize: "A4 landscape", widthMm: 297, heightMm: 210, colsPerLeaf: 15 },
  "a5-portrait": { label: "A5 书页", cssSize: "A5 portrait", widthMm: 148, heightMm: 210, colsPerLeaf: 7 },
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderAnnotatedHtml(text: string, showPinyin: boolean): string {
  if (!showPinyin) return esc(text);
  return tokenizePoetryPinyin(text)
    .map((tok) =>
      tok.pinyin
        ? `<ruby>${esc(tok.text)}<rp>(</rp><rt>${esc(tok.pinyin)}</rt><rp>)</rp></ruby>`
        : esc(tok.text),
    )
    .join("");
}

function renderSealHtml(text: string, variant: "solid" | "outline", sizePx: number): string {
  const isMulti = [...text].length > 1;
  const cls = variant === "solid" ? "seal seal-solid" : "seal seal-outline";
  return `<span class="${cls}" style="width:${sizePx}px;height:${sizePx}px;font-size:${Math.round(sizePx * (isMulti ? 0.38 : 0.56))}px">
    <span class="seal-inner"></span>
    <span class="seal-text${isMulti ? " seal-multi" : ""}">${esc(text)}</span>
  </span>`;
}

/** 构造完整可打印 HTML 文档（可直接塞入预览 iframe 或触发 contentWindow.print()） */
export function buildPoetryPrintHtml(
  work: PoetryWorkRow,
  options: PoetryPrintOptions,
  extraHeadCss = "",
): string {
  const paper = PAPER_META[options.paper];
  const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
  const colophon = formatAuthorColophon(work.dynasty, work.author);

  const fontPx =
    options.fontScale === "sm"
      ? { title: 24, verse: 17, prose: 15, vertical: 17 }
      : options.fontScale === "lg"
        ? { title: 32, verse: 22, prose: 19, vertical: 21 }
        : { title: 28, verse: 19.5, prose: 17, vertical: 19 };

  const paperBg = options.paperTone === "rice" ? "#faf6ee" : "#ffffff";
  const tintBg = options.paperTone === "rice" ? "#f2eadc" : "#f7f5f0";
  const serifStack = [
    options.serifFontFamily?.trim(),
    '"Noto Serif SC"',
    '"Source Han Serif SC"',
    '"Songti SC"',
    '"STSong"',
    '"SimSun"',
    "Georgia",
    "serif",
  ]
    .filter(Boolean)
    .join(", ");

  const bodyHtml =
    options.layout === "vertical"
      ? buildVerticalSheetsHtml(work, options, cat.seal, paper.colsPerLeaf)
      : buildHorizontalDocumentHtml(work, options, cat.seal, cat.verseMode, colophon);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${esc(work.title)} · 墨池雅集</title>
  ${extraHeadCss}
  <style>
    @page {
      size: ${paper.cssSize};
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: ${paperBg};
      color: #1f1c18;
      font-family: ${serifStack};
      -webkit-font-smoothing: antialiased;
    }
    /* 预览态（屏幕下显示清晰纸张阴影；打印时自动去除外壳边距） */
    @media screen {
      body {
        background: #232220;
        padding: 24px 16px 36px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
      }
      .print-sheet {
        width: ${paper.widthMm}mm;
        min-height: ${paper.heightMm}mm;
        padding: 14mm;
        background: ${paperBg};
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.42);
        border-radius: 3px;
      }
    }
    @media print {
      body {
        background: ${paperBg};
        padding: 0;
      }
      .print-sheet {
        width: 100%;
        min-height: 0;
        padding: 0;
        box-shadow: none;
        border-radius: 0;
      }
      .sheet-break {
        break-after: page;
        page-break-after: always;
      }
    }

    .frame-outer {
      position: relative;
      ${options.showBorder ? "border: 1.5px solid rgba(132, 110, 84, 0.48); padding: 5px;" : ""}
    }
    .frame-inner {
      position: relative;
      ${options.showBorder ? "border: 0.75px solid rgba(132, 110, 84, 0.28); padding: 28px 34px;" : "padding: 12px 16px;"}
    }

    /* 朱砂印章 */
    .seal {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      font-weight: 600;
      line-height: 1;
      vertical-align: middle;
      flex-shrink: 0;
    }
    .seal-solid {
      background: #b83b2a;
      color: #fdf7f2;
    }
    .seal-outline {
      border: 1.5px solid #b83b2a;
      color: #b83b2a;
      background: rgba(184, 59, 42, 0.04);
    }
    .seal-inner {
      position: absolute;
      inset: 2px;
      border-radius: 2px;
      border: 0.75px solid currentColor;
      opacity: 0.4;
    }
    .seal-multi {
      writing-mode: vertical-rl;
      letter-spacing: -0.04em;
    }

    /* 疑难字注音 */
    ruby {
      ruby-align: center;
      ruby-position: over;
    }
    rt {
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
      font-size: 0.52em;
      font-weight: 500;
      color: #a63d2f;
      letter-spacing: 0.02em;
      line-height: 1.1;
    }

    /* 横排雅读 */
    .h-header {
      text-align: center;
      margin-bottom: 24px;
    }
    .h-title-row {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }
    .h-title {
      margin: 0;
      font-size: ${fontPx.title}px;
      font-weight: 600;
      letter-spacing: 0.1em;
      color: #181512;
    }
    .h-colophon {
      margin: 10px 0 0;
      font-size: 14px;
      letter-spacing: 0.18em;
      color: #6b5d4e;
    }
    .h-divider {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin: 16px auto 0;
    }
    .h-divider-line {
      width: 42px;
      height: 1px;
      background: rgba(132, 110, 84, 0.35);
    }
    .h-divider-dot {
      width: 5px;
      height: 5px;
      transform: rotate(45deg);
      background: rgba(184, 59, 42, 0.75);
    }
    .h-subtitle {
      margin: 16px auto 0;
      max-width: 88%;
      padding: 10px 16px;
      border-radius: 6px;
      background: ${tintBg};
      font-size: 13px;
      line-height: 2.15;
      color: #5c5044;
      text-align: left;
    }
    .h-body {
      margin-top: 22px;
    }
    .h-stanza + .h-stanza {
      margin-top: 18px;
    }
    .h-line-verse {
      margin: 0 0 8px;
      text-align: center;
      font-size: ${fontPx.verse}px;
      line-height: 2.45;
      letter-spacing: 0.12em;
      color: #26221c;
    }
    .h-line-prose {
      margin: 0 0 12px;
      text-indent: 2em;
      text-align: justify;
      font-size: ${fontPx.prose}px;
      line-height: 2.5;
      letter-spacing: 0.05em;
      color: #26221c;
    }

    /* 卷下题眼与笺注 */
    .notes-block {
      margin-top: 28px;
      padding-top: 18px;
      border-top: 1px solid rgba(132, 110, 84, 0.25);
      break-inside: avoid;
    }
    .highlight-box {
      border-left: 3px solid #b83b2a;
      padding: 6px 0 6px 14px;
      margin-bottom: 14px;
    }
    .highlight-label {
      font-size: 11px;
      letter-spacing: 0.16em;
      color: #b83b2a;
      margin-bottom: 4px;
    }
    .highlight-text {
      margin: 0;
      font-size: 15px;
      line-height: 1.85;
      color: #1f1c18;
    }
    .notes-card {
      padding: 12px 16px;
      background: ${tintBg};
      border-radius: 6px;
      font-size: 13.5px;
      line-height: 1.95;
      color: #463d34;
      white-space: pre-wrap;
    }
    .notes-title {
      font-size: 11.5px;
      letter-spacing: 0.14em;
      color: #7c6b58;
      margin-bottom: 6px;
      font-weight: 600;
    }

    /* 竖排古籍书叶 */
    .v-leaf-inner {
      display: flex;
      flex-direction: row-reverse;
      align-items: stretch;
      justify-content: center;
      min-height: ${options.paper === "a4-landscape" ? "148mm" : options.paper === "a5-portrait" ? "145mm" : "210mm"};
      padding: 20px 14px;
    }
    .v-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 0 ${options.showPinyin ? "13px" : "10px"};
      border-left: 0.75px solid rgba(132, 110, 84, 0.28);
    }
    .v-col-last {
      border-left: none;
    }
    .v-col-gap {
      margin-left: 12px;
    }
    .v-text {
      writing-mode: vertical-rl;
      text-orientation: mixed;
      color: #24201b;
    }
    .v-title {
      font-size: ${fontPx.vertical + 6}px;
      font-weight: 600;
      letter-spacing: 0.2em;
      color: #181512;
    }
    .v-author {
      padding-top: 34px;
      font-size: 13.5px;
      letter-spacing: 0.22em;
      color: #6b5d4e;
    }
    .v-subtitle {
      padding-top: 16px;
      font-size: 12.5px;
      line-height: 1.8;
      letter-spacing: 0.12em;
      color: #786a5b;
    }
    .v-body {
      font-size: ${fontPx.vertical}px;
      line-height: 1.9;
      letter-spacing: 0.16em;
    }
    .v-indent {
      padding-top: 26px;
    }

    .sheet-footer {
      margin-top: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      letter-spacing: 0.18em;
      color: #8b7c6b;
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

function buildHorizontalDocumentHtml(
  work: PoetryWorkRow,
  options: PoetryPrintOptions,
  seal: string,
  verseMode: boolean,
  colophon: string,
): string {
  const stanzas = splitPoetryStanzas(work.content);
  const lineCls = verseMode ? "h-line-verse" : "h-line-prose";

  const stanzasHtml = stanzas
    .map(
      (stanza) =>
        `<div class="h-stanza">${stanza
          .map((line) => `<p class="${lineCls}">${renderAnnotatedHtml(line, options.showPinyin)}</p>`)
          .join("")}</div>`,
    )
    .join("");

  const notesHtml =
    options.includeNotes && (work.highlight.trim() || work.notes.trim())
      ? `<section class="notes-block">
          ${
            work.highlight.trim()
              ? `<div class="highlight-box">
                  <div class="highlight-label">题眼名句</div>
                  <p class="highlight-text">「${esc(work.highlight.trim())}」</p>
                </div>`
              : ""
          }
          ${
            work.notes.trim()
              ? `<div class="notes-card"><div class="notes-title">笺注与赏析</div>${esc(work.notes.trim())}</div>`
              : ""
          }
        </section>`
      : "";

  return `<div class="print-sheet">
    <div class="frame-outer">
      <div class="frame-inner">
        <header class="h-header">
          <div class="h-title-row">
            ${options.showBorder ? renderSealHtml(seal, "solid", 26) : ""}
            <h1 class="h-title">${esc(work.title)}</h1>
          </div>
          <p class="h-colophon">${esc(colophon)}</p>
          <div class="h-divider">
            <span class="h-divider-line"></span>
            <span class="h-divider-dot"></span>
            <span class="h-divider-line"></span>
          </div>
          ${
            work.subtitle.trim()
              ? `<p class="h-subtitle">${renderAnnotatedHtml(work.subtitle.trim(), options.showPinyin)}</p>`
              : ""
          }
        </header>

        <main class="h-body">${stanzasHtml}</main>
        ${notesHtml}

        <footer class="sheet-footer">
          <span>墨池雅集 · INKWELL</span>
          ${options.showBorder ? renderSealHtml("墨池", "outline", 28) : `<span>${esc(work.title)}</span>`}
        </footer>
      </div>
    </div>
  </div>`;
}

function buildVerticalSheetsHtml(
  work: PoetryWorkRow,
  options: PoetryPrintOptions,
  seal: string,
  colsPerLeaf: number,
): string {
  const leaves = buildVerticalLeaves(work, colsPerLeaf);

  const leafSheets = leaves.map((leaf, leafIdx) => {
    const isLastLeaf = leafIdx === leaves.length - 1;
    const colsHtml = leaf
      .map((col, idx) => {
        const isLastCol = idx === leaf.length - 1;
        const kindCls =
          col.kind === "title"
            ? "v-title"
            : col.kind === "author"
              ? "v-author"
              : col.kind === "subtitle"
                ? "v-subtitle"
                : "v-body";
        const content =
          col.kind === "body" || col.kind === "subtitle"
            ? renderAnnotatedHtml(col.text, options.showPinyin)
            : esc(col.text);
        const titleSeal =
          col.kind === "title" && idx === 0 && options.showBorder
            ? `<span style="display:inline-block;margin-bottom:10px">${renderSealHtml(seal, "solid", 22)}</span>`
            : "";
        const endSeal =
          isLastLeaf && isLastCol && options.showBorder
            ? `<div style="margin-top:16px">${renderSealHtml("墨池", "outline", 28)}</div>`
            : "";

        return `<div class="v-col${isLastCol ? " v-col-last" : ""}${col.gapAfter ? " v-col-gap" : ""}">
          <div class="v-text ${kindCls}${col.indent ? " v-indent" : ""}">${titleSeal}${content}</div>
          ${endSeal}
        </div>`;
      })
      .join("");

    const needBreak =
      !isLastLeaf || (options.includeNotes && Boolean(work.highlight.trim() || work.notes.trim()));

    return `<div class="print-sheet${needBreak ? " sheet-break" : ""}">
      <div class="frame-outer">
        <div class="frame-inner" style="padding:18px 14px">
          <div class="v-leaf-inner">${colsHtml}</div>
          <footer class="sheet-footer" style="padding:0 12px">
            <span>墨池雅集 · ${esc(work.title)}</span>
            <span>第${toChineseLeafNumber(leafIdx + 1)}叶 · 共${toChineseLeafNumber(leaves.length)}叶</span>
          </footer>
        </div>
      </div>
    </div>`;
  });

  // 竖排模式下若勾选附印笺注，单独优雅附一页笺注页
  if (options.includeNotes && (work.highlight.trim() || work.notes.trim())) {
    leafSheets.push(`<div class="print-sheet">
      <div class="frame-outer">
        <div class="frame-inner">
          <header class="h-header" style="margin-bottom:16px">
            <h2 class="h-title" style="font-size:20px">《${esc(work.title)}》· 笺注与赏析</h2>
          </header>
          <section class="notes-block" style="margin-top:0;border-top:none;padding-top:0">
            ${
              work.highlight.trim()
                ? `<div class="highlight-box">
                    <div class="highlight-label">题眼名句</div>
                    <p class="highlight-text">「${esc(work.highlight.trim())}」</p>
                  </div>`
                : ""
            }
            ${
              work.notes.trim()
                ? `<div class="notes-card"><div class="notes-title">笺注与赏析</div>${esc(work.notes.trim())}</div>`
                : ""
            }
          </section>
          <footer class="sheet-footer">
            <span>墨池雅集 · INKWELL</span>
            ${options.showBorder ? renderSealHtml("墨池", "outline", 26) : ""}
          </footer>
        </div>
      </div>
    </div>`);
  }

  return leafSheets.join("\n");
}
