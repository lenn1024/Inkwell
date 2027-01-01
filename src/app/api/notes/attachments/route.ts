import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import {
  ensureAttachmentTable,
  getFileExtension,
  inferAttachmentMime,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentFilename,
  type NoteAttachment,
} from "@/lib/attachments";

export const dynamic = "force-dynamic";

/** 上传笔记附件：multipart/form-data（pageId + file）→ data/uploads/attachments/ */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const pageId = String(form.get("pageId") ?? "").trim();
  if (!pageId) {
    return Response.json({ ok: false, error: "缺少笔记标识 pageId" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ ok: false, error: "未选择附件文件" }, { status: 400 });
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: "附件内容为空" }, { status: 400 });
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return Response.json({ ok: false, error: "单个附件上限为 100 MB" }, { status: 413 });
  }

  const db = getDb();
  const page = db.prepare("SELECT id FROM pages WHERE id = ?").get(pageId) as { id: string } | undefined;
  if (!page) {
    return Response.json({ ok: false, error: "目标笔记不存在" }, { status: 404 });
  }

  const filename = sanitizeAttachmentFilename(file.name);
  const ext = getFileExtension(filename);
  const mimeType = inferAttachmentMime(filename, file.type);

  const dir = path.join(UPLOADS_DIR, "attachments");
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${Date.now().toString(36)}-${randomBytes(5).toString("hex")}${ext}`;
  const absPath = path.join(dir, storedName);
  const storedPath = `uploads/attachments/${storedName}`;

  const bytes = new Uint8Array(await file.arrayBuffer());
  fs.writeFileSync(absPath, bytes);

  ensureAttachmentTable();
  const id = randomUUID();
  const createdAt = nowIso();

  db.prepare(
    `INSERT INTO page_attachments(id, page_id, filename, stored_path, mime_type, size_bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, pageId, filename, storedPath, mimeType, bytes.length, createdAt);

  revalidatePath("/", "layout");

  const attachment: NoteAttachment = {
    id,
    page_id: pageId,
    filename,
    stored_path: storedPath,
    mime_type: mimeType,
    size_bytes: bytes.length,
    created_at: createdAt,
  };

  return Response.json({ ok: true, data: { attachment } });
}
