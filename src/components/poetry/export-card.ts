/**
 * 客户端高清宣纸诗词意境书签 PNG 导出器（零外部依赖，纯 HTML5 Canvas）。
 * 渲染 1080×1440 博物馆藏品级宣纸卡片：淡墨远山、双线古籍边栏、宋体雅排、朱砂篆印。
 */

import {
  formatAuthorColophon,
  POETRY_CATEGORY_MAP,
  splitPoetryStanzas,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";

export function exportPoetryCardPng(work: PoetryWorkRow, layout: PoetryLayout): void {
  const width = 1080;
  const height = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // 1) 温润宣纸渐变底
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#fcf9f2");
  bg.addColorStop(0.55, "#f8f2e6");
  bg.addColorStop(1, "#f2e9d8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2) 极细宣纸纤维点状肌理
  ctx.save();
  for (let i = 0; i < 1800; i++) {
    const x = ((i * 7919) % width);
    const y = ((i * 6271) % height);
    ctx.fillStyle = i % 2 === 0 ? "rgba(120, 96, 68, 0.032)" : "rgba(255, 255, 255, 0.25)";
    ctx.fillRect(x, y, (i % 3) + 1, 1);
  }
  ctx.restore();

  // 3) 底部淡墨远山剪影
  ctx.save();
  ctx.fillStyle = "rgba(48, 42, 34, 0.045)";
  ctx.beginPath();
  ctx.moveTo(0, height - 240);
  ctx.bezierCurveTo(220, height - 340, 420, height - 200, 680, height - 290);
  ctx.bezierCurveTo(880, height - 355, 980, height - 240, width, height - 270);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(48, 42, 34, 0.065)";
  ctx.beginPath();
  ctx.moveTo(0, height - 150);
  ctx.bezierCurveTo(280, height - 230, 560, height - 120, 820, height - 190);
  ctx.bezierCurveTo(960, height - 220, 1020, height - 160, width, height - 175);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4) 传统古籍双线边栏
  ctx.strokeStyle = "rgba(140, 118, 92, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(52, 52, width - 104, height - 104);
  ctx.strokeStyle = "rgba(140, 118, 92, 0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(64, 64, width - 128, height - 128);

  const serif = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif';
  const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
  const colophon = formatAuthorColophon(work.dynasty, work.author);
  const stanzas = splitPoetryStanzas(work.content);

  if (layout === "vertical") {
    drawVerticalCard(ctx, { width, height, serif, work, colophon, stanzas, seal: cat.seal });
  } else {
    drawHorizontalCard(ctx, { width, height, serif, work, colophon, stanzas, seal: cat.seal });
  }

  // 5) 底部雅集小款
  ctx.save();
  ctx.fillStyle = "rgba(122, 106, 86, 0.65)";
  ctx.font = `500 22px ${serif}`;
  ctx.textAlign = "center";
  ctx.fillText("墨 池 雅 集  ·  I N K W E L L", width / 2, height - 92);
  ctx.restore();

  // 下载 PNG
  const link = document.createElement("a");
  link.download = `${work.title.replace(/[\\/:*?"<>|]/g, "_")}-墨池雅集.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function drawHorizontalCard(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    serif: string;
    work: PoetryWorkRow;
    colophon: string;
    stanzas: string[][];
    seal: string;
  },
) {
  const { width, height, serif, work, colophon, stanzas, seal } = opts;

  // 篇名
  ctx.fillStyle = "#1d1a16";
  ctx.font = `600 54px ${serif}`;
  ctx.textAlign = "center";
  ctx.fillText(work.title, width / 2, 195, width - 200);

  // 朝代 · 作者
  ctx.fillStyle = "#7a6a58";
  ctx.font = `400 28px ${serif}`;
  ctx.fillText(colophon, width / 2, 255);

  // 朱砂细分隔线
  ctx.strokeStyle = "rgba(184, 59, 42, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 44, 295);
  ctx.lineTo(width / 2 + 44, 295);
  ctx.stroke();

  // 正文自动排版（根据总行数微调字号，保证画面留白舒朗）
  const flatLines: string[] = [];
  for (let i = 0; i < stanzas.length; i++) {
    for (const line of stanzas[i]) {
      for (const wrapped of wrapChineseLine(line, 20)) {
        flatLines.push(wrapped);
      }
    }
    if (i < stanzas.length - 1) flatLines.push("");
  }

  const maxLines = 18;
  const visible = flatLines.slice(0, maxLines);
  const fontSize = visible.length > 13 ? 32 : visible.length > 9 ? 36 : 42;
  const lineH = Math.round(fontSize * 1.85);
  const totalH = visible.length * lineH;
  const areaTop = 345;
  const areaBottom = height - 240;
  let y = Math.max(areaTop, areaTop + Math.round((areaBottom - areaTop - totalH) / 2)) + fontSize;

  ctx.fillStyle = "#2b2620";
  ctx.font = `400 ${fontSize}px ${serif}`;
  ctx.textAlign = "center";
  for (const line of visible) {
    if (line) ctx.fillText(line, width / 2, y, width - 200);
    y += lineH;
  }

  // 右下角朱砂印章
  drawSealOnCanvas(ctx, width - 168, height - 220, 64, seal, serif);
}

function drawVerticalCard(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    serif: string;
    work: PoetryWorkRow;
    colophon: string;
    stanzas: string[][];
    seal: string;
  },
) {
  const { width, height, serif, work, colophon, stanzas, seal } = opts;

  // 收集自右向左的竖列文本
  const columns: Array<{ chars: string[]; kind: "title" | "author" | "body" }> = [];
  columns.push({ chars: [...work.title], kind: "title" });
  columns.push({ chars: [...colophon], kind: "author" });
  for (const stanza of stanzas) {
    for (const line of stanza) {
      for (const chunk of wrapChineseLine(line, 18)) {
        columns.push({ chars: [...chunk], kind: "body" });
      }
    }
  }

  const shown = columns.slice(0, 12);
  const colStep = shown.length > 9 ? 70 : 82;
  const totalW = (shown.length - 1) * colStep;
  const startX = Math.min(width - 140, width / 2 + totalW / 2);
  const topY = 175;
  const bottomY = height - 220;

  // 淡乌丝栏竖线
  ctx.strokeStyle = "rgba(140, 118, 92, 0.14)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= shown.length; i++) {
    const lx = startX + colStep / 2 - i * colStep;
    ctx.beginPath();
    ctx.moveTo(lx, 130);
    ctx.lineTo(lx, bottomY + 30);
    ctx.stroke();
  }

  ctx.textAlign = "center";
  shown.forEach((col, ci) => {
    const x = startX - ci * colStep;
    const isTitle = col.kind === "title";
    const isAuthor = col.kind === "author";
    const size = isTitle ? 48 : isAuthor ? 28 : 36;
    const stepY = isTitle ? 58 : isAuthor ? 38 : 48;
    ctx.font = `${isTitle ? 600 : 400} ${size}px ${serif}`;
    ctx.fillStyle = isTitle ? "#1a1714" : isAuthor ? "#8c765c" : "#2c2721";
    let y = isAuthor ? topY + 60 : topY;
    for (const ch of col.chars) {
      if (y > bottomY) break;
      ctx.fillText(ch, x, y);
      y += stepY;
    }
  });

  // 左下角朱砂篆印（卷尾传统落印位）
  drawSealOnCanvas(ctx, 130, height - 230, 64, seal, serif);
}

function drawSealOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  char: string,
  serif: string,
) {
  ctx.save();
  ctx.fillStyle = "#b83b2a";
  roundBox(ctx, x, y, size, size, 8);
  ctx.fill();

  ctx.strokeStyle = "rgba(253, 247, 242, 0.5)";
  ctx.lineWidth = 2;
  roundBox(ctx, x + 5, y + 5, size - 10, size - 10, 4);
  ctx.stroke();

  ctx.fillStyle = "#fdf7f2";
  ctx.font = `600 ${Math.round(size * 0.52)}px ${serif}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(char, x + size / 2, y + size / 2 + 2);
  ctx.restore();
}

function roundBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapChineseLine(line: string, maxChars: number): string[] {
  const chars = [...line.trim()];
  if (chars.length <= maxChars) return [line.trim()];
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += maxChars) {
    out.push(chars.slice(i, i + maxChars).join(""));
  }
  return out;
}
