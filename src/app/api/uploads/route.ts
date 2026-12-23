import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { UPLOADS_DIR } from "@/lib/paths";
import { MAX_IMAGE_BYTES, imageExtForMime, sniffImageExt } from "@/lib/image-upload";

/**
 * 富文本图片上传：multipart/form-data（字段 file）→ data/uploads/images/。
 * 校验顺序：MIME 白名单 → 大小上限 → 魔数匹配（不信任 Content-Type 与文件名）。
 */
export async function POST(req: Request) {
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

  const ext = imageExtForMime(file.type);
  if (!ext) {
    return Response.json({ ok: false, error: "仅支持 PNG / JPEG / WebP / GIF 图片" }, { status: 415 });
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: "图片内容为空" }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Response.json({ ok: false, error: "图片超过 10MB 上限" }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffImageExt(bytes) !== ext) {
    return Response.json({ ok: false, error: "文件内容不是有效的图片" }, { status: 415 });
  }

  const dir = path.join(UPLOADS_DIR, "images");
  fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(dir, name), bytes);
  return Response.json({ ok: true, data: { url: `/uploads/images/${name}` } });
}
