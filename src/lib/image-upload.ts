/**
 * 图片上传：白名单 MIME、魔数校验、大小上限、客户端上传 helper。
 * 服务端（/api/uploads）与浏览器端（工具条 / 粘贴）共用。
 */

/** 允许上传的图片类型 → 扩展名（不信任文件名，按 MIME 定扩展名） */
export const IMAGE_MIME_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function imageExtForMime(mime: string): string | null {
  return IMAGE_MIME_EXT[mime] ?? null;
}

/** 按文件头魔数识别图片格式（防止伪造 Content-Type 的非图片文件） */
export function sniffImageExt(bytes: Uint8Array): string | null {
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
  }
  return null;
}

export interface UploadImageResult {
  ok: boolean;
  url?: string;
  error?: string;
}

/** 浏览器端：上传一张图片，返回可写进 markdown 的站内地址 */
export async function uploadImage(file: File): Promise<UploadImageResult> {
  const fd = new FormData();
  fd.set("file", file);
  try {
    const res = await fetch("/api/uploads", { method: "POST", body: fd });
    const json = (await res.json().catch(() => null)) as
      | { ok: true; data: { url: string } }
      | { ok: false; error?: string }
      | null;
    if (res.ok && json && json.ok) return { ok: true, url: json.data.url };
    return {
      ok: false,
      error: json && !json.ok ? (json.error ?? "图片上传失败") : `图片上传失败（${res.status}）`,
    };
  } catch {
    return { ok: false, error: "网络异常，图片未上传" };
  }
}
