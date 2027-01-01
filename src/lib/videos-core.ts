/**
 * 本地视频管理模块纯函数层：零外部依赖，客户端与服务端共用。
 * - 视频格式识别与 MIME 映射
 * - 分辨率标签（4K / 2K / 1080P / 720P）与观看进度计算
 * - SRT 字幕 → WebVTT 无损转换（供原生 HTML5 <track> 直接渲染）
 * - 文件名清洗与文件体积/时长格式化
 */

export type VideoSourceType = "local" | "upload";

export interface VideoFolderRow {
  id: string;
  name: string;
  dir_path: string;
  source_type: VideoSourceType;
  video_count: number;
  last_scanned_at: string;
  created_at: string;
}

export interface VideoRow {
  id: string;
  folder_id: string | null;
  title: string;
  /** 本地绝对路径 或 uploads/videos/... */
  file_path: string;
  source_type: VideoSourceType;
  format: string;
  mime_type: string;
  duration: number | null;
  width: number | null;
  height: number | null;
  size_bytes: number;
  /** uploads/video-posters/... */
  poster_path: string | null;
  /** 同目录伴生字幕文件绝对路径 或 uploads/videos/... */
  subtitle_path: string | null;
  tags: string;
  notes: string;
  favorite: number;
  play_count: number;
  last_position: number;
  last_watched_at: string | null;
  created_at: string;
  updated_at: string;
}

export const VIDEO_EXT_INFO: Record<string, { mime: string; format: string }> = {
  ".mp4": { mime: "video/mp4", format: "MP4" },
  ".m4v": { mime: "video/mp4", format: "M4V" },
  ".mov": { mime: "video/quicktime", format: "MOV" },
  ".webm": { mime: "video/webm", format: "WEBM" },
  ".mkv": { mime: "video/x-matroska", format: "MKV" },
  ".ogv": { mime: "video/ogg", format: "OGV" },
  ".avi": { mime: "video/x-msvideo", format: "AVI" },
  ".rmvb": { mime: "application/vnd.rn-realmedia-vbr", format: "RMVB" },
  ".rm": { mime: "application/vnd.rn-realmedia", format: "RM" },
  ".wmv": { mime: "video/x-ms-wmv", format: "WMV" },
  ".flv": { mime: "video/x-flv", format: "FLV" },
};

/** 浏览器无法原生解码、需要服务端通过 FFmpeg 实时转码为 fMP4 播放的封装格式 */
export const TRANSCODE_VIDEO_FORMATS = new Set(["RMVB", "RM", "WMV", "FLV", "AVI"]);

export function needsServerTranscode(formatOrFilename: string): boolean {
  const upper = formatOrFilename.trim().toUpperCase();
  if (TRANSCODE_VIDEO_FORMATS.has(upper)) return true;
  const info = getVideoExtInfo(formatOrFilename);
  return info ? TRANSCODE_VIDEO_FORMATS.has(info.format) : false;
}

export const SUPPORTED_VIDEO_EXTENSIONS = Object.keys(VIDEO_EXT_INFO);
export const MAX_UPLOAD_VIDEO_BYTES = 1024 * 1024 * 1024; // 1 GB 单文件上传上限（本地关联无上限）

export function getVideoExtInfo(filename: string): { ext: string; mime: string; format: string } | null {
  const dot = filename.lastIndexOf(".");
  if (dot === -1) return null;
  const ext = filename.slice(dot).toLowerCase();
  const info = VIDEO_EXT_INFO[ext];
  if (!info) return null;
  return { ext, ...info };
}

export function isSupportedVideoFile(filename: string): boolean {
  return getVideoExtInfo(filename) !== null;
}

/** 从文件名提取干净展示标题 */
export function cleanVideoTitle(filename: string): string {
  const base = filename
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[^.]+$/, "")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base ? base.slice(0, 180) : "未命名视频";
}

/** 根据像素宽高返回清晰的画质徽标 */
export function formatResolutionBadge(width: number | null, height: number | null): string | null {
  if (!width || !height) return null;
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 3800 || minDim >= 2100) return "4K";
  if (maxDim >= 2500 || minDim >= 1400) return "2K";
  if (maxDim >= 1900 || minDim >= 1060) return "1080P";
  if (maxDim >= 1260 || minDim >= 700) return "720P";
  return `${width}×${height}`;
}

/** 计算观看进度百分比（0..100） */
export function calcWatchProgress(lastPosition: number, duration: number | null): number {
  if (!duration || duration <= 0 || lastPosition <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((lastPosition / duration) * 100)));
}

/** 判断视频是否属于「继续观看」（已看 ≥3 秒且尚未看完 96%） */
export function isInProgressVideo(v: Pick<VideoRow, "last_position" | "duration">): boolean {
  if (v.last_position < 3) return false;
  if (!v.duration || v.duration <= 0) return true;
  return v.last_position / v.duration < 0.96;
}

/** 格式化文件体积（支持 GB） */
export function formatVideoSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 视频流 URL（支持服务端转码与起始秒数参数，供 RMVB 等格式实时播放与拖动） */
export function videoStreamHref(
  id: string,
  opts?: { transcode?: boolean; start?: number },
): string {
  const base = `/api/videos/stream/${encodeURIComponent(id)}`;
  const params = new URLSearchParams();
  if (opts?.transcode) params.set("transcode", "1");
  if (opts?.start && opts.start > 0) params.set("start", String(Math.floor(opts.start * 10) / 10));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/** 视频封面海报 URL */
export function videoPosterHref(posterPath: string | null | undefined): string | null {
  if (!posterPath) return null;
  const p = posterPath.replace(/\\/g, "/").replace(/^\/+/, "");
  return p.startsWith("uploads/") ? `/${p}` : `/uploads/${p}`;
}

/** 字幕 VTT URL */
export function videoSubtitleHref(id: string): string {
  return `/api/videos/subtitle/${encodeURIComponent(id)}`;
}

/** 将标准 SubRip (.srt) 文本转换为浏览器原生支持的 WebVTT (.vtt) */
export function srtToWebVtt(raw: string): string {
  const cleaned = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!cleaned) return "WEBVTT\n\n";
  if (/^WEBVTT\b/i.test(cleaned)) return cleaned + "\n";

  // 把时间轴中的逗号毫秒 `00:01:23,450 --> 00:01:26,000` 转为点号 `00:01:23.450 --> 00:01:26.000`
  const converted = cleaned.replace(
    /(\d{1,2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{3})/g,
    "$1.$2 --> $3.$4",
  );
  return `WEBVTT\n\n${converted}\n`;
}
