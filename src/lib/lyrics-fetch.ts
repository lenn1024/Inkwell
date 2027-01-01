/**
 * 多源同步歌词自动检索与下载器（零外部依赖，服务端运行）。
 * 数据源：
 * 1. LRCLIB（开放高精度时间轴歌词库，国际曲目与主流华语覆盖广）
 * 2. 网易云音乐公开接口（华语 / 日韩 / ACG 曲库丰富，支持原词与翻译合并）
 * 3. 酷狗歌词公开接口（华语高命中率兜底，直接返回标准 UTF-8 LRC）
 *
 * 所有网络请求带独立超时且静默兜底，断网/限流绝不影响本地播放。
 */

import { parseLrcLyrics, stripEnhancedLrcTags } from "./music-core";

const FETCH_TIMEOUT_MS = 6_500;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type LyricsSourceId = "lrclib" | "netease" | "kugou";

export interface FetchedLyricsResult {
  lyrics: string;
  synced: boolean;
  source: LyricsSourceId;
  sourceLabel: string;
  score: number;
}

export interface LyricsLookupQuery {
  title: string;
  artist?: string;
  album?: string;
  duration?: number | null;
}

export const LYRICS_SOURCE_LABEL: Record<LyricsSourceId, string> = {
  lrclib: "LRCLIB",
  netease: "网易云音乐",
  kugou: "酷狗音乐",
};

/** 清洗曲名中的常见噪声后缀（如 [FLAC]、(Live)、(Official Audio)、feat. xxx） */
export function cleanSearchTerm(raw: string): string {
  return raw
    .replace(/\[[^\]]*(?:flac|mp3|wav|hi-res|24bit|48khz|320k|lossless|hq|sq|mv)[^\]]*\]/gi, " ")
    .replace(/\([^)]*(?:official|video|audio|lyric|mv|remaster(?:ed)?|hd|hq|ver\.?|version)[^)]*\)/gi, " ")
    .replace(/【[^】]*】/g, " ")
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCompare(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_·.,'"`~!?()（）【】[\]《》<>:：;；/\\&]+/g, "");
}

function hasCjk(s: string): boolean {
  return /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(s);
}

/** 评估候选曲目与查询目标的匹配分（0..100+） */
export function scoreLyricsCandidate(
  query: LyricsLookupQuery,
  cand: {
    title?: string;
    artist?: string;
    duration?: number | null;
    synced: boolean;
  },
): number {
  let score = cand.synced ? 45 : 15;

  const qTitle = normalizeCompare(cleanSearchTerm(query.title));
  const cTitle = normalizeCompare(cleanSearchTerm(cand.title ?? ""));
  if (qTitle && cTitle) {
    if (qTitle === cTitle) score += 38;
    else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) score += 24;
  }

  const qArtist = normalizeCompare(query.artist ?? "");
  const cArtist = normalizeCompare(cand.artist ?? "");
  if (qArtist && cArtist) {
    if (qArtist === cArtist) score += 22;
    else if (cArtist.includes(qArtist) || qArtist.includes(cArtist)) score += 14;
  }

  if (query.duration && cand.duration && query.duration > 0 && cand.duration > 0) {
    const diff = Math.abs(query.duration - cand.duration);
    if (diff <= 2) score += 16;
    else if (diff <= 5) score += 10;
    else if (diff <= 12) score += 4;
    else if (diff > 35) score -= 18;
  }

  return score;
}

/** 判断抓回的文本是否为有效歌词（过滤纯音乐占位或过短文本） */
export function isValidLyricsText(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length < 16) return false;
  const stripped = trimmed.replace(/\[[^\]]*\]/g, "").trim();
  if (stripped.length < 8) return false;
  if (/^(?:纯音乐(?:[，,\s]*请欣赏)?|instrumental|no lyrics|暂无歌词)[，,。.\s！!]*$/i.test(stripped)) {
    return false;
  }
  return true;
}

/** 合并原词与同时间戳中文翻译（仅当原词非中文且翻译含中文时） */
export function mergeBilingualLrc(primaryLrc: string, translatedLrc?: string | null): string {
  if (!translatedLrc || !translatedLrc.trim()) return primaryLrc.trim();
  if (hasCjk(primaryLrc) || !hasCjk(translatedLrc)) return primaryLrc.trim();

  const mainLines = parseLrcLyrics(primaryLrc);
  const transLines = parseLrcLyrics(translatedLrc);
  if (mainLines.length === 0 || transLines.length === 0) return primaryLrc.trim();

  const transByBucket = new Map<number, string>();
  for (const t of transLines) {
    transByBucket.set(Math.round(t.time * 2), t.text);
  }

  const merged: string[] = [];
  for (const m of mainLines) {
    const bucket = Math.round(m.time * 2);
    const trans =
      transByBucket.get(bucket) ?? transByBucket.get(bucket - 1) ?? transByBucket.get(bucket + 1);
    const ts = formatLrcTimestamp(m.time);
    merged.push(trans && trans !== m.text ? `${ts}${m.text} · ${trans}` : `${ts}${m.text}`);
  }
  return merged.join("\n");
}

function formatLrcTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `[${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
}

/**
 * 综合多源检索最佳同步歌词：
 * - 并行请求 LRCLIB 与网易云音乐，择优返回高分同步 LRC
 * - 若均未命中高质量同步歌词，则自动兜底请求酷狗音乐歌词库
 */
export async function fetchOnlineLyrics(query: LyricsLookupQuery): Promise<FetchedLyricsResult | null> {
  const cleanTitle = cleanSearchTerm(query.title);
  if (!cleanTitle) return null;
  const cleanArtist = cleanSearchTerm(query.artist ?? "");
  const normalizedQuery: LyricsLookupQuery = {
    title: cleanTitle,
    artist: cleanArtist,
    album: query.album ? cleanSearchTerm(query.album) : "",
    duration: query.duration,
  };

  // 第一梯队：并行请求 LRCLIB 与网易云音乐
  const [lrcRes, neRes] = await Promise.all([
    fetchFromLrclib(normalizedQuery).catch(() => null),
    fetchFromNetease(normalizedQuery).catch(() => null),
  ]);

  const candidates: FetchedLyricsResult[] = [];
  if (lrcRes) candidates.push(lrcRes);
  if (neRes) candidates.push(neRes);

  // 如果第一梯队已经拿到高置信度同步歌词，直接返回最佳者
  const bestPrimary = pickBest(candidates);
  if (bestPrimary && bestPrimary.synced && bestPrimary.score >= 70) {
    return bestPrimary;
  }

  // 第二梯队兜底：酷狗歌词（对华语歌曲极高命中率）
  const kgRes = await fetchFromKugou(normalizedQuery).catch(() => null);
  if (kgRes) candidates.push(kgRes);

  return pickBest(candidates);
}

function pickBest(list: FetchedLyricsResult[]): FetchedLyricsResult | null {
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => {
    if (a.synced !== b.synced) return a.synced ? -1 : 1;
    return b.score - a.score;
  });
  const best = sorted[0];
  if (!best) return null;
  return { ...best, lyrics: stripEnhancedLrcTags(best.lyrics).trim() };
}

// ============================================================
// Source 1: LRCLIB (https://lrclib.net)
// ============================================================
interface LrclibItem {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

async function fetchFromLrclib(q: LyricsLookupQuery): Promise<FetchedLyricsResult | null> {
  // 1) 优先精确匹配接口（有歌手和时长时命中极准）
  if (q.artist) {
    const exactParams = new URLSearchParams({
      track_name: q.title,
      artist_name: q.artist,
    });
    if (q.album) exactParams.set("album_name", q.album);
    if (q.duration && q.duration > 0) exactParams.set("duration", String(Math.round(q.duration)));

    try {
      const exactRes = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { "user-agent": "Inkwell/0.1 (Local Music Player)" },
      });
      if (exactRes.ok) {
        const item = (await exactRes.json()) as LrclibItem;
        const parsed = toLrclibCandidate(q, item);
        if (parsed && parsed.synced) return parsed;
      }
    } catch {
      /* 降级到搜索接口 */
    }
  }

  // 2) 模糊搜索接口
  const searchParams = new URLSearchParams();
  if (q.artist) {
    searchParams.set("track_name", q.title);
    searchParams.set("artist_name", q.artist);
  } else {
    searchParams.set("q", q.title);
  }

  const res = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": "Inkwell/0.1 (Local Music Player)" },
  });
  if (!res.ok) return null;
  const list = (await res.json()) as LrclibItem[];
  if (!Array.isArray(list) || list.length === 0) {
    // 若带 artist 搜不到，去掉 artist 再试一次纯标题搜索
    if (q.artist) {
      const retryRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(q.title)}`,
        {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: { "user-agent": "Inkwell/0.1 (Local Music Player)" },
        },
      );
      if (!retryRes.ok) return null;
      const retryList = (await retryRes.json()) as LrclibItem[];
      return bestFromLrclibList(q, retryList);
    }
    return null;
  }
  return bestFromLrclibList(q, list);
}

function bestFromLrclibList(q: LyricsLookupQuery, list: LrclibItem[]): FetchedLyricsResult | null {
  if (!Array.isArray(list)) return null;
  const scored: FetchedLyricsResult[] = [];
  for (const item of list.slice(0, 10)) {
    const c = toLrclibCandidate(q, item);
    if (c) scored.push(c);
  }
  return pickBest(scored);
}

function toLrclibCandidate(q: LyricsLookupQuery, item: LrclibItem): FetchedLyricsResult | null {
  if (!item || item.instrumental) return null;
  const syncedText = isValidLyricsText(item.syncedLyrics) ? item.syncedLyrics!.trim() : null;
  const plainText = isValidLyricsText(item.plainLyrics) ? item.plainLyrics!.trim() : null;
  const lyrics = syncedText ?? plainText;
  if (!lyrics) return null;

  const synced = Boolean(syncedText && parseLrcLyrics(syncedText).length > 0);
  const score = scoreLyricsCandidate(q, {
    title: item.trackName,
    artist: item.artistName,
    duration: item.duration,
    synced,
  });
  return {
    lyrics,
    synced,
    source: "lrclib",
    sourceLabel: LYRICS_SOURCE_LABEL.lrclib,
    score,
  };
}

// ============================================================
// Source 2: NetEase Cloud Music (music.163.com)
// ============================================================
interface NeteaseSong {
  id: number;
  name?: string;
  duration?: number; // ms
  artists?: Array<{ name?: string }>;
}

async function fetchFromNetease(q: LyricsLookupQuery): Promise<FetchedLyricsResult | null> {
  const keyword = [q.title, q.artist].filter(Boolean).join(" ");
  const searchUrl = `https://music.163.com/api/search/get/web?s=${encodeURIComponent(keyword)}&type=1&offset=0&limit=6`;
  const res = await fetch(searchUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      "user-agent": UA,
      referer: "https://music.163.com/",
      accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { result?: { songs?: NeteaseSong[] } };
  const songs = data?.result?.songs;
  if (!Array.isArray(songs) || songs.length === 0) return null;

  // 按元数据匹配度排序，取前 2 首尝试拉歌词
  const ranked = songs
    .map((s) => {
      const artist = s.artists?.map((a) => a.name).filter(Boolean).join(" / ") ?? "";
      const dur = typeof s.duration === "number" ? s.duration / 1000 : null;
      return {
        song: s,
        artist,
        dur,
        metaScore: scoreLyricsCandidate(q, { title: s.name, artist, duration: dur, synced: true }),
      };
    })
    .sort((a, b) => b.metaScore - a.metaScore)
    .slice(0, 2);

  for (const entry of ranked) {
    try {
      const lyrRes = await fetch(
        `https://music.163.com/api/song/lyric?id=${entry.song.id}&lv=1&kv=1&tv=-1`,
        {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            "user-agent": UA,
            referer: "https://music.163.com/",
            accept: "application/json",
          },
        },
      );
      if (!lyrRes.ok) continue;
      const lyrJson = (await lyrRes.json()) as {
        lrc?: { lyric?: string };
        tlyric?: { lyric?: string };
      };
      const rawLrc = lyrJson?.lrc?.lyric;
      if (!isValidLyricsText(rawLrc)) continue;

      const merged = mergeBilingualLrc(rawLrc!, lyrJson?.tlyric?.lyric);
      const synced = parseLrcLyrics(merged).length > 0;
      const score = scoreLyricsCandidate(q, {
        title: entry.song.name,
        artist: entry.artist,
        duration: entry.dur,
        synced,
      });
      return {
        lyrics: merged,
        synced,
        source: "netease",
        sourceLabel: LYRICS_SOURCE_LABEL.netease,
        score,
      };
    } catch {
      continue;
    }
  }

  return null;
}

// ============================================================
// Source 3: Kugou Public Lyrics API (lyrics.kugou.com)
// ============================================================
interface KugouCandidate {
  id: string;
  accesskey: string;
  song?: string;
  singer?: string;
  duration?: number; // ms
  score?: number;
}

async function fetchFromKugou(q: LyricsLookupQuery): Promise<FetchedLyricsResult | null> {
  const keyword = q.artist ? `${q.artist} - ${q.title}` : q.title;
  const params = new URLSearchParams({
    ver: "1",
    man: "yes",
    client: "pc",
    keyword,
  });
  if (q.duration && q.duration > 0) {
    params.set("duration", String(Math.round(q.duration * 1000)));
  }

  const res = await fetch(`https://lyrics.kugou.com/search?${params.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": UA },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { candidates?: KugouCandidate[] };
  const cands = data?.candidates;
  if (!Array.isArray(cands) || cands.length === 0) return null;

  const best = cands[0];
  if (!best?.id || !best?.accesskey) return null;

  const dlParams = new URLSearchParams({
    ver: "1",
    client: "pc",
    id: best.id,
    accesskey: best.accesskey,
    fmt: "lrc",
    charset: "utf8",
  });
  const dlRes = await fetch(`https://lyrics.kugou.com/download?${dlParams.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": UA },
  });
  if (!dlRes.ok) return null;
  const dlJson = (await dlRes.json()) as { content?: string };
  if (!dlJson?.content) return null;

  const decoded = Buffer.from(dlJson.content, "base64").toString("utf8").replace(/^\uFEFF/, "").trim();
  if (!isValidLyricsText(decoded)) return null;

  const synced = parseLrcLyrics(decoded).length > 0;
  const score = scoreLyricsCandidate(q, {
    title: best.song,
    artist: best.singer,
    duration: typeof best.duration === "number" ? best.duration / 1000 : null,
    synced,
  });
  return {
    lyrics: decoded,
    synced,
    source: "kugou",
    sourceLabel: LYRICS_SOURCE_LABEL.kugou,
    score,
  };
}
