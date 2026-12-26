import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import {
  defaultImageTitle,
  galleryExtForMime,
  galleryMimeForExt,
  MAX_GALLERY_IMAGE_BYTES,
  normalizeGalleryUrl,
  readImageDimensions,
  sanitizeHexColor,
  sniffGalleryExt,
  type GalleryImageRow,
} from "@/lib/gallery-core";

const REMOTE_TIMEOUT_MS = 10_000;

/**
 * 画廊图片导入 API：
 * - multipart/form-data：本地上传 / 拖拽 / 剪贴板粘贴（支持 PNG / JPEG / WebP / GIF / AVIF，上限 20MB）
 * - application/json：{ url, title?, tags?, notes? } 自动下载网络图片落盘到本地 data/uploads/gallery/
 */
export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return handleUrlImport(req);
  }
  return handleFileUpload(req);
}

async function handleFileUpload(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ ok: false, error: "未选择图片文件" }, { status: 400 });
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: "图片内容为空" }, { status: 400 });
  }
  if (file.size > MAX_GALLERY_IMAGE_BYTES) {
    return Response.json({ ok: false, error: "图片超过 20MB 上限" }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffGalleryExt(bytes);
  const declared = galleryExtForMime(file.type);
  const ext = sniffed ?? declared;
  if (!ext || !sniffed) {
    return Response.json({ ok: false, error: "仅支持 PNG / JPEG / WebP / GIF / AVIF 图片" }, { status: 415 });
  }

  const rawTitle = String(form.get("title") ?? "").trim();
  const title = (rawTitle || defaultImageTitle(file.name)).slice(0, 160);
  const rawSource = String(form.get("sourceUrl") ?? "").trim();
  const sourceUrl = rawSource ? normalizeGalleryUrl(rawSource) : null;
  const tags = tagsToString(tagsFromString(String(form.get("tags") ?? "")));
  const notes = String(form.get("notes") ?? "").trim().slice(0, 4000) || null;
  const dominantColor = sanitizeHexColor(String(form.get("dominantColor") ?? ""));
  const paletteRaw = String(form.get("palette") ?? "");
  const palette = parseIncomingPalette(paletteRaw);

  // 像素尺寸：服务端二进制解析优先，客户端传参兜底（如 AVIF）
  const parsedDim = readImageDimensions(bytes);
  const clientW = Number(form.get("width") ?? 0);
  const clientH = Number(form.get("height") ?? 0);
  const width = parsedDim?.width ?? (Number.isFinite(clientW) && clientW > 0 ? Math.round(clientW) : null);
  const height = parsedDim?.height ?? (Number.isFinite(clientH) && clientH > 0 ? Math.round(clientH) : null);

  const row = persistGalleryImage({
    bytes,
    ext,
    title,
    sourceUrl,
    width,
    height,
    dominantColor: dominantColor ?? palette[0] ?? null,
    palette,
    tags,
    notes,
  });

  revalidatePath("/", "layout");
  return Response.json({ ok: true, data: row });
}

async function handleUrlImport(req: Request) {
  let body: { url?: string; title?: string; tags?: string; notes?: string };
  try {
    body = (await req.json()) as { url?: string; title?: string; tags?: string; notes?: string };
  } catch {
    return Response.json({ ok: false, error: "JSON 格式错误" }, { status: 400 });
  }

  const normalized = normalizeGalleryUrl(body.url ?? "");
  if (!normalized) {
    return Response.json({ ok: false, error: "请输入有效的图片链接（http/https）" }, { status: 400 });
  }

  let res: Response;
  try {
    res = await fetch(normalized, {
      signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,image/*,*/*;q=0.8",
      },
    });
  } catch {
    return Response.json({ ok: false, error: "无法下载该图片链接，请检查网络或直接上传本地文件" }, { status: 502 });
  }

  if (!res.ok) {
    return Response.json({ ok: false, error: `图片下载失败（HTTP ${res.status}）` }, { status: 502 });
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length === 0) {
    return Response.json({ ok: false, error: "下载的图片内容为空" }, { status: 400 });
  }
  if (bytes.length > MAX_GALLERY_IMAGE_BYTES) {
    return Response.json({ ok: false, error: "图片超过 20MB 上限" }, { status: 413 });
  }

  const ext = sniffGalleryExt(bytes);
  if (!ext) {
    return Response.json({ ok: false, error: "目标链接不是有效的图片文件（支持 PNG / JPEG / WebP / GIF / AVIF）" }, { status: 415 });
  }

  const dim = readImageDimensions(bytes);
  const title = (body.title?.trim() || defaultImageTitle(normalized)).slice(0, 160);
  const tags = tagsToString(tagsFromString(body.tags ?? ""));
  const notes = body.notes?.trim().slice(0, 4000) || null;

  const row = persistGalleryImage({
    bytes,
    ext,
    title,
    sourceUrl: normalized,
    width: dim?.width ?? null,
    height: dim?.height ?? null,
    dominantColor: null,
    palette: [],
    tags,
    notes,
  });

  revalidatePath("/", "layout");
  return Response.json({ ok: true, data: row });
}

function persistGalleryImage(opts: {
  bytes: Uint8Array;
  ext: string;
  title: string;
  sourceUrl: string | null;
  width: number | null;
  height: number | null;
  dominantColor: string | null;
  palette: string[];
  tags: string;
  notes: string | null;
}): GalleryImageRow {
  const dir = path.join(UPLOADS_DIR, "gallery");
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}${opts.ext}`;
  fs.writeFileSync(path.join(dir, filename), opts.bytes);

  const id = randomUUID();
  const filePath = `uploads/gallery/${filename}`;
  const mimeType = galleryMimeForExt(opts.ext);
  const paletteJson = JSON.stringify(opts.palette);
  const now = nowIso();

  getDb()
    .prepare(
      `INSERT INTO gallery_images(
        id, title, file_path, source_url, mime_type, width, height, size_bytes,
        dominant_color, palette, tags, notes, favorite, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(
      id,
      opts.title,
      filePath,
      opts.sourceUrl,
      mimeType,
      opts.width,
      opts.height,
      opts.bytes.length,
      opts.dominantColor,
      paletteJson,
      opts.tags,
      opts.notes,
      now,
      now,
    );

  return {
    id,
    title: opts.title,
    file_path: filePath,
    source_url: opts.sourceUrl,
    mime_type: mimeType,
    width: opts.width,
    height: opts.height,
    size_bytes: opts.bytes.length,
    dominant_color: opts.dominantColor,
    palette: paletteJson,
    tags: opts.tags,
    notes: opts.notes,
    favorite: 0,
    created_at: now,
    updated_at: now,
  };
}

function parseIncomingPalette(raw: string): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((c) => (typeof c === "string" ? sanitizeHexColor(c) : null))
      .filter((c): c is string => Boolean(c))
      .slice(0, 6);
  } catch {
    return [];
  }
}
