/**
 * 客户端图片主色与 5 色调色板提取 + 真实像素尺寸读取。
 * 使用 48×48 离屏 Canvas 快速采样量化，无外部依赖，单图耗时 < 3ms。
 */

export interface ExtractedImageVisual {
  width: number;
  height: number;
  dominantColor: string | null;
  palette: string[];
}

export async function extractFromFile(file: File): Promise<ExtractedImageVisual | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await extractFromImageUrl(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractFromImageUrl(url: string): Promise<ExtractedImageVisual | null> {
  try {
    const img = await loadImage(url);
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height) return null;
    const palette = samplePalette(img);
    return {
      width,
      height,
      dominantColor: palette[0] ?? null,
      palette,
    };
  } catch {
    return null;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function samplePalette(img: HTMLImageElement): string[] {
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  // 量化到 5-bit/通道（每格 8 步长），累加每个色桶的 RGB 与权重
  const buckets = new Map<number, { r: number; g: number; b: number; count: number; score: number }>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 160) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const qr = r >> 3;
    const qg = g >> 3;
    const qb = b >> 3;
    const key = (qr << 10) | (qg << 5) | qb;

    // 轻微偏好有一定饱和度且不过曝/过死黑的色彩，保留柔和画面层次
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const lumWeight = lum > 0.06 && lum < 0.94 ? 1.15 : 0.7;
    const weight = (1 + sat * 1.4) * lumWeight;

    const prev = buckets.get(key);
    if (prev) {
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count += 1;
      prev.score += weight;
    } else {
      buckets.set(key, { r, g, b, count: 1, score: weight });
    }
  }

  const ranked = [...buckets.values()]
    .map((b) => ({
      r: Math.round(b.r / b.count),
      g: Math.round(b.g / b.count),
      b: Math.round(b.b / b.count),
      score: b.score,
    }))
    .sort((a, b) => b.score - a.score);

  const picked: Array<{ r: number; g: number; b: number }> = [];
  for (const cand of ranked) {
    if (picked.length >= 5) break;
    const tooClose = picked.some((p) => colorDist(p, cand) < 46);
    if (!tooClose) picked.push(cand);
  }
  // 兜底：若图片几乎单色，放宽距离再补足
  if (picked.length < 3) {
    for (const cand of ranked) {
      if (picked.length >= 4) break;
      const tooClose = picked.some((p) => colorDist(p, cand) < 20);
      if (!tooClose) picked.push(cand);
    }
  }

  return picked.map((c) => toHex(c.r, c.g, c.b));
}

function colorDist(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function toHex(r: number, g: number, b: number): string {
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
