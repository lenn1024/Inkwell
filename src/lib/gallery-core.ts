/**
 * 图片画廊纯函数层：零外部依赖，客户端与服务端共用。
 * - 二进制魔数识别与真实像素宽高解析（PNG / JPEG / GIF / WebP / AVIF）
 * - 画幅分类（横图 / 竖图 / 方图）、调色板解析、URL 校验与文件大小格式化
 */

export type GalleryOrientation = "all" | "landscape" | "portrait" | "square";

export interface GalleryImageRow {
  id: string;
  title: string;
  /** data/ 下相对路径，如 uploads/gallery/xxx.webp */
  file_path: string;
  source_url: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  dominant_color: string | null;
  /** JSON 字符串数组，如 ["#1a2b3c","#d4c5b2"] */
  palette: string;
  /** 逗号分隔 */
  tags: string;
  notes: string | null;
  favorite: number;
  created_at: string;
  updated_at: string;
}

export const MAX_GALLERY_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB

const GALLERY_MIME_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

export function galleryExtForMime(mime: string): string | null {
  const clean = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return GALLERY_MIME_EXT[clean] ?? null;
}

export function galleryMimeForExt(ext: string): string {
  return EXT_TO_MIME[ext.toLowerCase()] ?? "application/octet-stream";
}

/** 按文件头魔数识别图片扩展名（PNG / JPEG / GIF / WebP / AVIF） */
export function sniffGalleryExt(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return ".png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return ".jpg";
  }
  if (bytes.length >= 6) {
    const head = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]);
    if (head === "GIF87a" || head === "GIF89a") return ".gif";
  }
  if (bytes.length >= 12) {
    const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (riff === "RIFF" && webp === "WEBP") return ".webp";
    const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (ftyp === "ftyp" && (brand === "avif" || brand === "avis" || brand === "mif1")) return ".avif";
  }
  return null;
}

/**
 * 零依赖解析图片像素尺寸（支持 PNG / GIF / JPEG / WebP VP8/VP8L/VP8X）。
 * 无法解析时返回 null，不影响保存。
 */
export function readImageDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const ext = sniffGalleryExt(bytes);
  if (!ext) return null;

  if (ext === ".png" && bytes.length >= 24) {
    const width = readU32BE(bytes, 16);
    const height = readU32BE(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (ext === ".gif" && bytes.length >= 10) {
    const width = readU16LE(bytes, 6);
    const height = readU16LE(bytes, 8);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (ext === ".jpg") {
    return readJpegDimensions(bytes);
  }

  if (ext === ".webp" && bytes.length >= 30) {
    return readWebpDimensions(bytes);
  }

  return null;
}

function readU16BE(b: Uint8Array, i: number): number {
  return (b[i] << 8) | b[i + 1];
}

function readU16LE(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8);
}

function readU32BE(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function readJpegDimensions(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    while (i < b.length && b[i] === 0xff) i++;
    if (i >= b.length) break;
    const marker = b[i++];
    // 无长度字段的标记
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (i + 2 > b.length) break;
    const len = readU16BE(b, i);
    if (len < 2 || i + len > b.length) break;
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && i + 7 < b.length) {
      const height = readU16BE(b, i + 3);
      const width = readU16BE(b, i + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    i += len;
  }
  return null;
}

function readWebpDimensions(b: Uint8Array): { width: number; height: number } | null {
  const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
  if (chunk === "VP8 " && b.length >= 30) {
    // Keyframe start code 0x9d 0x01 0x2a at offset 23..25
    if (b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      const width = readU16LE(b, 26) & 0x3fff;
      const height = readU16LE(b, 28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
  } else if (chunk === "VP8L" && b.length >= 25) {
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  } else if (chunk === "VP8X" && b.length >= 30) {
    const width = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
    const height = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

/** 本地相对路径 → 浏览器访问 URL */
export function galleryImageHref(filePath: string): string {
  const p = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  return p.startsWith("uploads/") ? `/${p}` : `/uploads/gallery/${p}`;
}

/** 安全解析色板 JSON 数组 */
export function parsePalette(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6);
  } catch {
    return [];
  }
}

export function sanitizeHexColor(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
}

export function getOrientation(width: number | null, height: number | null): Exclude<GalleryOrientation, "all"> {
  if (!width || !height) return "landscape";
  const ratio = width / height;
  if (ratio > 1.12) return "landscape";
  if (ratio < 0.88) return "portrait";
  return "square";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function formatAspectRatio(width: number | null, height: number | null): string {
  if (!width || !height) return "未知";
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height);
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw <= 21 && rh <= 21) return `${rw}:${rh}`;
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.04) return "16:9";
  if (Math.abs(ratio - 3 / 2) < 0.04) return "3:2";
  if (Math.abs(ratio - 4 / 3) < 0.04) return "4:3";
  if (Math.abs(ratio - 4 / 5) < 0.04) return "4:5";
  if (Math.abs(ratio - 9 / 16) < 0.04) return "9:16";
  if (Math.abs(ratio - 1) < 0.04) return "1:1";
  return `${ratio.toFixed(2)}:1`;
}

export function normalizeGalleryUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function defaultImageTitle(filenameOrUrl: string): string {
  const cleaned = filenameOrUrl
    .split(/[\\/]/)
    .pop()
    ?.split("?")[0]
    ?.replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 120) : "未命名图片";
}
