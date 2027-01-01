/**
 * 本地音乐模块纯函数层：零外部依赖，客户端与服务端共用。
 * - 支持的音频格式识别与 MIME 映射
 * - 文件名智能解析（序号 / 歌手 - 曲名）
 * - LRC 同步歌词解析（支持多时间戳行与元数据标签过滤）
 * - 确定性声波剪影生成 & 缺省封面谐波调色板
 * - 时间格式化 & EQ 音效预设定义
 */

export type MusicSourceType = "local" | "upload";
export type RepeatMode = "all" | "one" | "off";
export type VisualizerStyle = "bars" | "wave" | "radial";
export type StageViewMode = "vinyl" | "cover" | "lyrics";
export type EqPresetId = "flat" | "warm-vinyl" | "bass-boost" | "study-night" | "vocal-clear";

export interface MusicFolderRow {
  id: string;
  name: string;
  dir_path: string;
  source_type: MusicSourceType;
  track_count: number;
  last_scanned_at: string;
  created_at: string;
}

export interface MusicTrackRow {
  id: string;
  folder_id: string | null;
  title: string;
  artist: string;
  album: string;
  file_path: string;
  source_type: MusicSourceType;
  format: string;
  mime_type: string;
  duration: number | null;
  size_bytes: number;
  cover_path: string | null;
  dominant_color: string | null;
  /** JSON 字符串数组，如 ["#5e6ad2","#9b6be8","#e89f6b"] */
  palette: string;
  lyrics: string | null;
  favorite: number;
  play_count: number;
  last_played_at: string | null;
  track_no: number | null;
  created_at: string;
  updated_at: string;
}

export interface LyricLine {
  time: number; // 秒
  text: string;
}

export interface EqPreset {
  id: EqPresetId;
  label: string;
  subtitle: string;
  /** dB 增益：低频 (120Hz) / 中频 (1.2kHz) / 高频 (8kHz) */
  low: number;
  mid: number;
  high: number;
}

export const EQ_PRESETS: ReadonlyArray<EqPreset> = [
  { id: "flat", label: "原声直出", subtitle: "Studio Flat", low: 0, mid: 0, high: 0 },
  { id: "warm-vinyl", label: "暖调黑胶", subtitle: "Warm Vinyl", low: 3.5, mid: 1.0, high: -1.8 },
  { id: "bass-boost", label: "低音律动", subtitle: "Deep Bass", low: 6.0, mid: -0.5, high: 1.5 },
  { id: "study-night", label: "深夜书房", subtitle: "Lo-Fi Study", low: 2.0, mid: -1.5, high: -3.0 },
  { id: "vocal-clear", label: "清澈人声", subtitle: "Vocal Air", low: -1.0, mid: 3.5, high: 2.5 },
];

export const AUDIO_EXT_INFO: Record<string, { mime: string; format: string }> = {
  ".mp3": { mime: "audio/mpeg", format: "MP3" },
  ".flac": { mime: "audio/flac", format: "FLAC" },
  ".wav": { mime: "audio/wav", format: "WAV" },
  ".m4a": { mime: "audio/mp4", format: "M4A" },
  ".aac": { mime: "audio/aac", format: "AAC" },
  ".ogg": { mime: "audio/ogg", format: "OGG" },
  ".opus": { mime: "audio/opus", format: "OPUS" },
  ".webm": { mime: "audio/webm", format: "WEBM" },
  ".aiff": { mime: "audio/aiff", format: "AIFF" },
  ".aif": { mime: "audio/aiff", format: "AIFF" },
};

export const SUPPORTED_AUDIO_EXTENSIONS = Object.keys(AUDIO_EXT_INFO);

export const MAX_UPLOAD_AUDIO_BYTES = 120 * 1024 * 1024; // 单文件 120MB 上限

export function getAudioExtInfo(filename: string): { ext: string; mime: string; format: string } | null {
  const dot = filename.lastIndexOf(".");
  if (dot === -1) return null;
  const ext = filename.slice(dot).toLowerCase();
  const info = AUDIO_EXT_INFO[ext];
  if (!info) return null;
  return { ext, ...info };
}

export function isSupportedAudioFile(filename: string): boolean {
  return getAudioExtInfo(filename) !== null;
}

/**
 * 从文件名智能提取序号、歌手、曲名。
 * 常见命名：
 * - "01 - Jay Chou - 晴天.flac"
 * - "02. 夜曲.mp3"
 * - "坂本龙一 - Merry Christmas Mr. Lawrence.mp3"
 * - "03_LoFi_Rain.wav"
 */
export function parseAudioFilename(filename: string): {
  title: string;
  artist: string;
  trackNo: number | null;
} {
  const base = filename
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[^.]+$/, "")
    .trim() ?? "";

  if (!base) return { title: "未命名曲目", artist: "", trackNo: null };

  let rest = base;
  let trackNo: number | null = null;

  // 匹配前导序号，如 "01 - "、"02. "、"03 "、"1-04 "
  const numMatch = /^(?:\d+-)?(\d{1,3})\s*(?:[-._、）)]|\s+)\s*(.+)$/.exec(rest);
  if (numMatch) {
    const n = Number(numMatch[1]);
    // 排除年份前缀如 "2024 - xxx"
    if (n > 0 && n <= 199) {
      trackNo = n;
      rest = numMatch[2].trim();
    }
  }

  // 匹配 "Artist - Title"（两侧带空格的短横线 / 长横线）
  const splitMatch = /^(.+?)\s+[-–—]\s+(.+)$/.exec(rest);
  if (splitMatch) {
    const left = splitMatch[1].trim();
    const right = splitMatch[2].trim();
    if (left && right) {
      return { artist: left, title: right, trackNo };
    }
  }

  return { title: rest.replace(/_/g, " ").trim() || "未命名曲目", artist: "", trackNo };
}

/**
 * 清理增强型 LRC（ELRC 逐字时间戳 `<00:00.366>` / `<00:01:02.345>`）及 KRC/QRC 逐字标记 `<120,350,0>`，
 * 避免逐字标签直接显示在歌词行中形成“乱码”感。
 */
export function stripEnhancedLrcTags(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/<\d{1,3}:\d{2}(?::\d{2})?(?:[.:]\d{1,3})?>/g, "")
    .replace(/<\d+,\d+(?:,\d+)?>/g, "");
}

/**
 * 解析 LRC 同步歌词：支持 `[mm:ss.xx]`、`[mm:ss.xxx]`、`[mm:ss]`、增强型逐字 LRC `<mm:ss.xxx>` 及单行多时间戳 `[00:12.00][01:02.00]副歌`。
 * 若没有时间戳（纯文本歌词），返回空数组由调用方回退为纯文本渲染。
 */
export function parseLrcLyrics(raw: string | null | undefined): LyricLine[] {
  if (!raw) return [];
  const lines: LyricLine[] = [];
  const timeTagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const cleaned = stripEnhancedLrcTags(raw);

  for (const rawLine of cleaned.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const times: number[] = [];
    let match: RegExpExecArray | null;
    timeTagRe.lastIndex = 0;
    while ((match = timeTagRe.exec(line)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? "0";
      const frac = fracRaw.length === 1 ? Number(fracRaw) / 10 : fracRaw.length === 2 ? Number(fracRaw) / 100 : Number(fracRaw) / 1000;
      times.push(mins * 60 + secs + frac);
    }
    if (times.length === 0) continue;
    const text = line.replace(timeTagRe, "").trim();
    if (!text) continue;
    for (const t of times) {
      lines.push({ time: t, text });
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

/** 二分查找当前播放时间对应的歌词行索引 */
export function findActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  if (currentTime < lines[0].time) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= currentTime + 0.08) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hi;
}

/** 格式化秒为 m:ss 或 h:mm:ss */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "--:--";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 音频流 URL */
export function musicStreamHref(id: string): string {
  return `/api/music/stream/${encodeURIComponent(id)}`;
}

/** 封面访问 URL */
export function musicCoverHref(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null;
  const p = coverPath.replace(/\\/g, "/").replace(/^\/+/, "");
  return p.startsWith("uploads/") ? `/${p}` : `/uploads/${p}`;
}

/**
 * 精选 8 套高审美「黑胶唱片氛围调色板」（用于无封面或封面采样前的动态光场与唱片标贴）
 */
const HARMONIC_PALETTES: ReadonlyArray<[string, string, string]> = [
  ["#6875e2", "#9f7aea", "#38bdf8"], // 靛蓝星雾
  ["#d97706", "#f59e0b", "#ec4899"], // 琥珀黄昏
  ["#0d9488", "#2dd4bf", "#6366f1"], // 翡翠深海
  ["#e11d48", "#fb7185", "#f59e0b"], // 绯红玫瑰
  ["#7c3aed", "#c084fc", "#38bdf8"], // 紫晶极光
  ["#2563eb", "#60a5fa", "#a78bfa"], // 冰川午夜
  ["#059669", "#34d399", "#fbbf24"], // 苔藓森语
  ["#db2777", "#f472b6", "#818cf8"], // 霓虹樱雾
];

export function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 获取音轨的有效三色调色板（优先真实封面提取色，否则基于标题/歌手生成稳定谐波色） */
export function resolveTrackPalette(track: Pick<MusicTrackRow, "id" | "title" | "artist" | "dominant_color" | "palette"> | null): [string, string, string] {
  if (!track) return HARMONIC_PALETTES[0];
  try {
    const parsed = JSON.parse(track.palette);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
      if (valid.length >= 3) return [valid[0], valid[1], valid[2]];
      if (valid.length === 2) return [valid[0], valid[1], valid[0]];
      if (valid.length === 1) return [valid[0], valid[0], HARMONIC_PALETTES[0][1]];
    }
  } catch {
    /* fall through */
  }
  if (track.dominant_color && /^#[0-9a-f]{6}$/i.test(track.dominant_color)) {
    const fallback = HARMONIC_PALETTES[stableHash(track.id + track.title) % HARMONIC_PALETTES.length];
    return [track.dominant_color, fallback[1], fallback[2]];
  }
  const idx = stableHash(`${track.artist}|${track.title}|${track.id}`) % HARMONIC_PALETTES.length;
  return HARMONIC_PALETTES[idx];
}

/**
 * 为指定曲目生成一条富有音乐律动感的确定性声波剪影（0.16..1.0），用于互动波形进度条。
 */
export function generateWaveformBars(seed: string, count = 64): number[] {
  let state = stableHash(seed || "inkwell-music") || 1337;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const pos = i / Math.max(1, count - 1);
    // 模拟真实曲目的前奏 → 主歌 → 副歌高潮 → 尾声包络
    const envelope = 0.42 + 0.42 * Math.sin(pos * Math.PI) + 0.16 * Math.sin(pos * Math.PI * 3.2);
    const jitter = 0.45 + nextRand() * 0.55;
    raw.push(Math.min(1, Math.max(0.16, envelope * jitter)));
  }

  // 轻度三点平滑，让波形更自然连贯
  return raw.map((v, i) => {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(count - 1, i + 1)];
    return Number((prev * 0.2 + v * 0.6 + next * 0.2).toFixed(3));
  });
}
