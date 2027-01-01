import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import {
  cleanVideoTitle,
  getVideoExtInfo,
  MAX_UPLOAD_VIDEO_BYTES,
  type VideoRow,
} from "@/lib/videos-core";
import { ensureUploadVideoFolder, ensureVideoTables, refreshVideoFolderCount } from "@/lib/videos";

export const dynamic = "force-dynamic";

/** 浏览器选择/拖拽上传视频文件接口（可选附带同名 .srt/.vtt 字幕） */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ ok: false, error: "未选择视频文件" }, { status: 400 });
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: "视频文件为空" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_VIDEO_BYTES) {
    return Response.json(
      { ok: false, error: "上传单文件上限 1GB，大文件请直接使用「关联本地文件夹」（无大小限制）" },
      { status: 413 },
    );
  }

  const extInfo = getVideoExtInfo(file.name);
  if (!extInfo) {
    return Response.json(
      { ok: false, error: "暂不支持此格式（支持 MP4 / MOV / M4V / WEBM / MKV / RMVB / RM / AVI / WMV / FLV / OGV）" },
      { status: 415 },
    );
  }

  const folderName = String(form.get("folderName") ?? "").trim() || "本地导入影片";
  const subtitleText = String(form.get("subtitle") ?? "").trim();

  const dir = path.join(UPLOADS_DIR, "videos");
  fs.mkdirSync(dir, { recursive: true });
  const stem = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const storedName = `${stem}${extInfo.ext}`;
  const absPath = path.join(dir, storedName);

  const bytes = new Uint8Array(await file.arrayBuffer());
  fs.writeFileSync(absPath, bytes);

  let subtitlePath: string | null = null;
  if (subtitleText) {
    const subFile = `${stem}.vtt`;
    fs.writeFileSync(path.join(dir, subFile), subtitleText, "utf8");
    subtitlePath = `uploads/videos/${subFile}`;
  }

  ensureVideoTables();
  const folder = ensureUploadVideoFolder(folderName);
  const id = randomUUID();
  const relPath = `uploads/videos/${storedName}`;
  const title = cleanVideoTitle(file.name);
  const now = nowIso();

  getDb()
    .prepare(
      `INSERT INTO videos(
        id, folder_id, title, file_path, source_type, format, mime_type,
        duration, width, height, size_bytes, poster_path, subtitle_path,
        tags, notes, favorite, play_count, last_position, last_watched_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'upload', ?, ?, NULL, NULL, NULL, ?, NULL, ?, '', '', 0, 0, 0, NULL, ?, ?)`,
    )
    .run(id, folder.id, title, relPath, extInfo.format, extInfo.mime, bytes.length, subtitlePath, now, now);

  refreshVideoFolderCount(folder.id);
  revalidatePath("/", "layout");

  const row: VideoRow = {
    id,
    folder_id: folder.id,
    title,
    file_path: relPath,
    source_type: "upload",
    format: extInfo.format,
    mime_type: extInfo.mime,
    duration: null,
    width: null,
    height: null,
    size_bytes: bytes.length,
    poster_path: null,
    subtitle_path: subtitlePath,
    tags: "",
    notes: "",
    favorite: 0,
    play_count: 0,
    last_position: 0,
    last_watched_at: null,
    created_at: now,
    updated_at: now,
  };

  return Response.json({ ok: true, data: { video: row, folder } });
}
