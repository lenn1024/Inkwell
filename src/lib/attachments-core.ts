/**
 * 笔记附件纯函数层：客户端与服务端共用，零外部依赖。
 * - 文件名清洗与扩展名识别
 * - 附件类别分类（PDF / 文档 / 表格 / 演示 / 压缩包 / 代码 / 图片 / 音视频）
 * - 安全在线预览判定（禁止 HTML / SVG / JS 直接 inline 渲染，防 XSS）
 * - 下载与预览 URL 构造
 */

export interface NoteAttachment {
  id: string;
  page_id: string;
  filename: string;
  stored_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export type AttachmentKind =
  | "pdf"
  | "image"
  | "audio"
  | "video"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "archive"
  | "code"
  | "text"
  | "other";

export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024; // 单附件上限 100 MB

/** 常见扩展名 → MIME 映射（不完全信任浏览器上报的 Content-Type） */
const EXT_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".markdown": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".yaml": "text/plain; charset=utf-8",
  ".yml": "text/plain; charset=utf-8",
  ".toml": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
  ".xml": "text/plain; charset=utf-8",
  ".html": "text/plain; charset=utf-8",
  ".htm": "text/plain; charset=utf-8",
  ".css": "text/plain; charset=utf-8",
  ".js": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".tsx": "text/plain; charset=utf-8",
  ".jsx": "text/plain; charset=utf-8",
  ".py": "text/plain; charset=utf-8",
  ".go": "text/plain; charset=utf-8",
  ".rs": "text/plain; charset=utf-8",
  ".java": "text/plain; charset=utf-8",
  ".c": "text/plain; charset=utf-8",
  ".cpp": "text/plain; charset=utf-8",
  ".sh": "text/plain; charset=utf-8",
  ".sql": "text/plain; charset=utf-8",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
  ".tar": "application/x-tar",
  ".gz": "application/gzip",
  ".epub": "application/epub+zip",
};

/** 禁止以可执行类型 inline 渲染的扩展名（防同源脚本注入） */
const UNSAFE_INLINE_EXTS = new Set([".html", ".htm", ".svg", ".xhtml", ".swf"]);

const CODE_EXTS = new Set([
  ".js",
  ".ts",
  ".tsx",
  ".jsx",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".cs",
  ".rb",
  ".php",
  ".swift",
  ".kt",
  ".sh",
  ".bash",
  ".zsh",
  ".sql",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
  ".css",
  ".scss",
  ".html",
  ".htm",
]);

const TEXT_EXTS = new Set([".txt", ".md", ".markdown", ".log", ".csv", ".ini", ".env"]);
const DOC_EXTS = new Set([".doc", ".docx", ".rtf", ".odt", ".pages", ".epub"]);
const SHEET_EXTS = new Set([".xls", ".xlsx", ".ods", ".numbers"]);
const SLIDE_EXTS = new Set([".ppt", ".pptx", ".odp", ".key"]);
const ARCHIVE_EXTS = new Set([".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".dmg"]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp", ".ico", ".svg"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".opus"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv", ".ogv", ".avi"]);

export function getFileExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  const ext = base.slice(idx).toLowerCase();
  return /^\.[a-z0-9]{1,12}$/.test(ext) ? ext : "";
}

/** 清洗上传文件名，移除路径分隔符与控制字符 */
export function sanitizeAttachmentFilename(raw: string): string {
  const base = (raw.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .trim();
  if (!base || base === "." || base === "..") return "未命名附件";
  return base.slice(0, 180);
}

/** 推断用于安全落盘/响应的 MIME 类型 */
export function inferAttachmentMime(filename: string, providedMime?: string): string {
  const ext = getFileExtension(filename);
  if (ext && EXT_MIME[ext]) return EXT_MIME[ext];
  const clean = (providedMime ?? "").trim().toLowerCase();
  if (
    clean &&
    !clean.includes("html") &&
    !clean.includes("svg") &&
    !clean.includes("javascript") &&
    /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(clean)
  ) {
    return clean;
  }
  return "application/octet-stream";
}

export function classifyAttachment(filename: string, mimeType = ""): AttachmentKind {
  const ext = getFileExtension(filename);
  const mime = mimeType.toLowerCase();

  if (ext === ".pdf" || mime === "application/pdf") return "pdf";
  if (IMAGE_EXTS.has(ext) || mime.startsWith("image/")) return "image";
  if (AUDIO_EXTS.has(ext) || mime.startsWith("audio/")) return "audio";
  if (VIDEO_EXTS.has(ext) || mime.startsWith("video/")) return "video";
  if (DOC_EXTS.has(ext)) return "document";
  if (SHEET_EXTS.has(ext)) return "spreadsheet";
  if (SLIDE_EXTS.has(ext)) return "presentation";
  if (ARCHIVE_EXTS.has(ext)) return "archive";
  if (CODE_EXTS.has(ext)) return "code";
  if (TEXT_EXTS.has(ext) || mime.startsWith("text/")) return "text";
  return "other";
}

export function getAttachmentPreviewMode(
  filename: string,
  mimeType = "",
): "pdf" | "image" | "audio" | "video" | "text" | null {
  const ext = getFileExtension(filename);
  if (UNSAFE_INLINE_EXTS.has(ext)) {
    return ext === ".svg" ? null : "text";
  }
  const kind = classifyAttachment(filename, mimeType);
  if (kind === "pdf") return "pdf";
  if (kind === "image") return "image";
  if (kind === "audio") return "audio";
  if (kind === "video") return "video";
  if (kind === "text" || kind === "code") return "text";
  return null;
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function attachmentDownloadHref(id: string): string {
  return `/api/notes/attachments/${encodeURIComponent(id)}`;
}

export function attachmentInlineHref(id: string): string {
  return `/api/notes/attachments/${encodeURIComponent(id)}?inline=1`;
}

export function attachmentKindLabel(kind: AttachmentKind, filename: string): string {
  const ext = getFileExtension(filename).replace(/^\./, "").toUpperCase();
  if (ext) return ext;
  switch (kind) {
    case "pdf":
      return "PDF";
    case "image":
      return "图片";
    case "audio":
      return "音频";
    case "video":
      return "视频";
    case "document":
      return "文档";
    case "spreadsheet":
      return "表格";
    case "presentation":
      return "演示";
    case "archive":
      return "压缩包";
    case "code":
      return "代码";
    case "text":
      return "文本";
    default:
      return "文件";
  }
}
