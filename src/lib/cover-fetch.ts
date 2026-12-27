/**
 * 多源高清专辑封面自动检索与下载器（零外部依赖，服务端运行）。
 * 数据源：
 * 1. iTunes Search API（苹果官方正版专辑库，支持 cn / tw 双区 + 专辑/单曲双路检索，600×600 高清图）
 * 2. 网易云音乐公开接口（专辑 + 单曲详情，华语/独立/ACG 补充）
 * 3. MusicBrainz + Cover Art Archive（开源全球唱片库兜底）
 *
 * 严格防错配机制：
 * - 简繁体与中文数字归一化（如「十一月的萧邦」↔「11月的蕭邦」、「周杰伦」↔「周杰倫」）
 * - 严格歌手一致性校验：歌手不符直接重扣分，杜绝翻唱/同名山寨曲顶替原版
 * - 过滤非原版噪声（Piano Cover / 伴奏 / 翻唱 / 钢琴版 / 八音盒 / 演唱会 Live / Remix / 精选）
 * - 二进制魔数校验确保为有效图片，超时或断网静默返回 null
 */

import { sniffGalleryExt } from "./gallery-core";
import { cleanSearchTerm, normalizeCompare } from "./lyrics-fetch";

const SEARCH_TIMEOUT_MS = 6_500;
const IMAGE_TIMEOUT_MS = 8_000;
const MAX_COVER_BYTES = 6 * 1024 * 1024;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type CoverSourceId = "itunes" | "netease" | "musicbrainz";

export const COVER_SOURCE_LABEL: Record<CoverSourceId, string> = {
  itunes: "Apple Music",
  netease: "网易云音乐",
  musicbrainz: "Cover Art Archive",
};

export interface CoverLookupQuery {
  title?: string;
  artist?: string;
  album?: string;
}

export interface FetchedCoverResult {
  bytes: Uint8Array;
  ext: string;
  source: CoverSourceId;
  sourceLabel: string;
  imageUrl: string;
}

const GENERIC_ALBUM_NAMES = new Set([
  "",
  "music",
  "downloads",
  "download",
  "desktop",
  "audio",
  "songs",
  "tracks",
  "unknown",
  "unknown album",
  "未分类专辑",
  "未知专辑",
  "本地导入曲库",
  "本地音乐",
  "我的音乐",
  "音乐",
  "下载",
  "桌面",
]);

/** 常见繁体 → 简体映射（覆盖华语音乐歌手、专辑与歌名高频字） */
const TRAD_TO_SIMP: Record<string, string> = {
  倫: "伦",
  傑: "杰",
  蕭: "萧",
  葉: "叶",
  髮: "发",
  龍: "龙",
  捲: "卷",
  風: "风",
  愛: "爱",
  簡: "简",
  單: "单",
  邊: "边",
  說: "说",
  聽: "听",
  夢: "梦",
  飛: "飞",
  雲: "云",
  電: "电",
  話: "话",
  聲: "声",
  樂: "乐",
  韻: "韵",
  華: "华",
  國: "国",
  語: "语",
  專: "专",
  輯: "辑",
  錄: "录",
  紀: "纪",
  念: "念",
  精: "精",
  選: "选",
  演: "演",
  唱: "唱",
  會: "会",
  實: "实",
  況: "况",
  舊: "旧",
  時: "时",
  間: "间",
  長: "长",
  門: "门",
  開: "开",
  關: "关",
  點: "点",
  燈: "灯",
  煙: "烟",
  塵: "尘",
  紅: "红",
  藍: "蓝",
  綠: "绿",
  黃: "黄",
  黑: "黑",
  淚: "泪",
  歲: "岁",
  號: "号",
  車: "车",
  書: "书",
  畫: "画",
  詩: "诗",
  詞: "词",
  遠: "远",
  離: "离",
  別: "别",
  歡: "欢",
  傷: "伤",
  痛: "痛",
  錯: "错",
  過: "过",
  無: "无",
  與: "与",
  為: "为",
  來: "来",
  後: "后",
  裡: "里",
  裏: "里",
  雙: "双",
  截: "截",
  雙截棍: "双截棍",
  臺: "台",
  灣: "湾",
  廣: "广",
  東: "东",
  陳: "陈",
  張: "张",
  劉: "刘",
  楊: "杨",
  趙: "赵",
  吳: "吴",
  鄭: "郑",
  孫: "孙",
  許: "许",
  鄧: "邓",
  謝: "谢",
  蔡: "蔡",
  羅: "罗",
  蘇: "苏",
  盧: "卢",
  蔣: "蒋",
  韓: "韩",
  譚: "谭",
  齊: "齐",
  韋: "韦",
  馮: "冯",
  龔: "龚",
  麗: "丽",
  學: "学",
  榮: "荣",
  輝: "辉",
  偉: "伟",
  達: "达",
  鋒: "锋",
  賢: "贤",
  銘: "铭",
  凱: "凯",
  澤: "泽",
  駿: "骏",
  鴻: "鸿",
  鵬: "鹏",
  鳳: "凤",
  鶴: "鹤",
  鳥: "鸟",
  魚: "鱼",
  馬: "马",
  貓: "猫",
  獨: "独",
  獸: "兽",
  覺: "觉",
  見: "见",
  親: "亲",
  觀: "观",
  記: "记",
  許願: "许愿",
  動: "动",
  靜: "静",
  響: "响",
  頭: "头",
  顏: "颜",
  題: "题",
  願: "愿",
  類: "类",
  飄: "飘",
  飲: "饮",
  飯: "饭",
  館: "馆",
  餘: "余",
  體: "体",
  驗: "验",
  驚: "惊",
  嘆: "叹",
  魔: "魔",
  術: "术",
  師: "师",
  謎: "谜",
  語錄: "语录",
};

/** 归一化文本用于精确比对：繁转简 + 中文数字转阿拉伯数字 + 去标点空白 */
export function normalizeMusicText(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = cleanSearchTerm(raw);
  // 逐字繁转简
  let simp = "";
  for (const ch of s) {
    simp += TRAD_TO_SIMP[ch] ?? ch;
  }
  s = simp;
  // 常见中文月份/序号归一化（十一月 → 11月，十二 → 12，十 → 10 等）
  s = s
    .replace(/十二/g, "12")
    .replace(/十一/g, "11")
    .replace(/十([一二三四五六七八九])/g, (_, d: string) => "1" + cnDigit(d))
    .replace(/([一二三四五六七八九])月/g, (_, d: string) => cnDigit(d) + "月")
    .replace(/十月/g, "10月");
  return normalizeCompare(s);
}

function cnDigit(ch: string): string {
  const map: Record<string, string> = {
    一: "1",
    二: "2",
    三: "3",
    四: "4",
    五: "5",
    六: "6",
    七: "7",
    八: "8",
    九: "9",
  };
  return map[ch] ?? ch;
}

/** 将搜索关键词中的中文数字生成阿拉伯数字变体（如「十一月的萧邦」→「11月的萧邦」） */
export function toArabicNumeralVariant(text: string): string {
  return text
    .replace(/十二/g, "12")
    .replace(/十一/g, "11")
    .replace(/十([一二三四五六七八九])/g, (_, d: string) => "1" + cnDigit(d))
    .replace(/([一二三四五六七八九])月/g, (_, d: string) => cnDigit(d) + "月")
    .replace(/十月/g, "10月");
}

/** 判断专辑名是否为有意义的真实专辑名（过滤常见文件夹兜底名） */
export function isMeaningfulAlbumName(album: string | null | undefined): boolean {
  if (!album) return false;
  const cleaned = cleanSearchTerm(album).trim().toLowerCase();
  return cleaned.length > 0 && !GENERIC_ALBUM_NAMES.has(cleaned);
}

/** 将 iTunes 100x100 缩略图 URL 升级为 600x600 高清封面 */
export function upgradeItunesArtworkUrl(url: string): string {
  return url.replace(/\/\d+x\d+bb(\.[a-z]+)$/i, "/600x600bb$1");
}

/** 非原版/翻唱/钢琴版/伴奏/演唱会等噪声关键词 */
const KNOCKOFF_RE =
  /\b(?:piano|cover|instrumental|karaoke|tribute|lullaby|music\s*box|remix|dj|acoustic\s*cover|orchestra|karaoke|backing\s*track|lo-?fi|8-?bit|ringtone|tribute\s*to)\b|钢琴|翻唱|伴奏|纯音乐|八音盒|吉他版|古筝|笛子|二胡|纯享|合集|精选|串烧|致敬|催眠|轻音乐|演奏版|改编|翻弹/i;

const LIVE_RE = /\b(?:live|concert|unplugged|tour)\b|演唱会|现场|巡回|音乐会/i;

/** 评估封面候选与目标的匹配度（含严格歌手校验与山寨/翻唱重罚） */
export function scoreCoverCandidate(
  query: CoverLookupQuery,
  cand: { album?: string; title?: string; artist?: string },
): number {
  let score = 0;
  const qAlbum = isMeaningfulAlbumName(query.album) ? normalizeMusicText(query.album) : "";
  const qTitle = normalizeMusicText(query.title);
  const qArtist = normalizeMusicText(query.artist);

  const cAlbum = normalizeMusicText(cand.album);
  const cTitle = normalizeMusicText(cand.title);
  const cArtist = normalizeMusicText(cand.artist);

  // 1) 专辑名匹配
  let albumMatched = false;
  if (qAlbum && cAlbum) {
    if (qAlbum === cAlbum) {
      score += 55;
      albumMatched = true;
    } else if (cAlbum.includes(qAlbum) || qAlbum.includes(cAlbum)) {
      // 长度差异过大时降权（防止 "Jay" 匹配 "Jay Chou Piano Cover Collection"）
      const lenRatio = Math.min(qAlbum.length, cAlbum.length) / Math.max(qAlbum.length, cAlbum.length);
      score += Math.round(14 + 26 * lenRatio);
      if (lenRatio >= 0.55) albumMatched = true;
    }
  }

  // 2) 单曲名匹配（单曲搜索反查正版所属专辑时极其准确）
  let titleMatched = false;
  if (qTitle && cTitle) {
    if (qTitle === cTitle) {
      score += 42;
      titleMatched = true;
    } else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) {
      const lenRatio = Math.min(qTitle.length, cTitle.length) / Math.max(qTitle.length, cTitle.length);
      score += Math.round(10 + 20 * lenRatio);
      if (lenRatio >= 0.5) titleMatched = true;
    }
  }

  // 3) 严格歌手一致性校验：避免同名歌曲被翻唱歌手/钢琴手截胡
  if (qArtist) {
    if (cArtist) {
      if (qArtist === cArtist) {
        score += 48;
      } else if (cArtist.includes(qArtist) || qArtist.includes(cArtist)) {
        score += 34;
      } else {
        // 歌手不匹配：
        // 若查询歌手与候选歌手均为中文（同语系却完全不同名，如「周杰伦」vs「某翻唱歌手」），直接重罚 -85
        // 若跨语系（如「周杰伦」vs「Jay Chou」），仅在专辑+歌名双全中且非同名自标题单曲时放宽
        const sameCjkScript = /[\u4e00-\u9fff]/.test(qArtist) && /[\u4e00-\u9fff]/.test(cArtist);
        if (sameCjkScript) {
          score -= 85;
        } else {
          score -= albumMatched && titleMatched && qAlbum !== qTitle ? 15 : 70;
        }
      }
    } else {
      score -= 25;
    }
  }

  // 4) 严厉过滤翻唱 / 钢琴版 / 伴奏 / 致敬等山寨专辑（仅当查询本身不含这些词时）
  const rawQuery = `${query.album ?? ""} ${query.title ?? ""} ${query.artist ?? ""}`;
  const rawCand = `${cand.album ?? ""} ${cand.title ?? ""} ${cand.artist ?? ""}`;
  if (KNOCKOFF_RE.test(rawCand) && !KNOCKOFF_RE.test(rawQuery)) {
    score -= 90;
  }
  if (LIVE_RE.test(rawCand) && !LIVE_RE.test(rawQuery)) {
    score -= 40;
  }

  return score;
}

/**
 * 多源检索并下载真实高清专辑封面：
 * - 第一梯队：并行查询 Apple Music iTunes（cn + tw 双区，同时覆盖专辑检索与单曲反查）
 * - 第二梯队：若 Apple Music 未命中高置信度正版封面，再查询网易云音乐与 MusicBrainz
 */
export async function fetchOnlineAlbumCover(query: CoverLookupQuery): Promise<FetchedCoverResult | null> {
  const cleanTitle = cleanSearchTerm(query.title ?? "");
  const cleanArtist = cleanSearchTerm(query.artist ?? "");
  const cleanAlbum = isMeaningfulAlbumName(query.album) ? cleanSearchTerm(query.album ?? "") : "";

  if (!cleanAlbum && !cleanTitle) return null;
  const normQuery: CoverLookupQuery = { title: cleanTitle, artist: cleanArtist, album: cleanAlbum };

  // 第一梯队：Apple Music (iTunes cn + tw) 与网易云音乐并行检索
  const [itunesCands, neteaseCands] = await Promise.all([
    searchItunesCovers(normQuery).catch(() => []),
    searchNeteaseCovers(normQuery).catch(() => []),
  ]);

  const ranked = [...itunesCands, ...neteaseCands]
    .filter((c) => c.score >= 48)
    .sort((a, b) => b.score - a.score);

  for (const cand of ranked.slice(0, 5)) {
    const img = await downloadAndVerifyImage(cand.imageUrl);
    if (img) {
      return {
        bytes: img.bytes,
        ext: img.ext,
        source: cand.source,
        sourceLabel: COVER_SOURCE_LABEL[cand.source],
        imageUrl: cand.imageUrl,
      };
    }
  }

  // 第二梯队兜底：MusicBrainz + Cover Art Archive
  const mbCand = await searchMusicBrainzCover(normQuery).catch(() => null);
  if (mbCand) {
    const img = await downloadAndVerifyImage(mbCand.imageUrl);
    if (img) {
      return {
        bytes: img.bytes,
        ext: img.ext,
        source: "musicbrainz",
        sourceLabel: COVER_SOURCE_LABEL.musicbrainz,
        imageUrl: mbCand.imageUrl,
      };
    }
  }

  return null;
}

interface CoverCandidate {
  imageUrl: string;
  score: number;
  source: CoverSourceId;
}

async function downloadAndVerifyImage(url: string): Promise<{ bytes: Uint8Array; ext: string } | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
      redirect: "follow",
      headers: {
        "user-agent": UA,
        accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 512 || bytes.length > MAX_COVER_BYTES) return null;
    const ext = sniffGalleryExt(bytes);
    if (!ext) return null;
    return { bytes, ext };
  } catch {
    return null;
  }
}

// ============================================================
// Source 1: iTunes Search API (Apple Music 600x600 高清正版封面)
// ============================================================
interface ItunesResult {
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
}

async function searchItunesCovers(q: CoverLookupQuery): Promise<CoverCandidate[]> {
  const requests: Array<{ term: string; entity: "album" | "song"; country: "cn" | "tw" }> = [];
  const seenReq = new Set<string>();
  const addReq = (term: string, entity: "album" | "song", country: "cn" | "tw") => {
    const clean = term.trim();
    if (!clean) return;
    const k = `${country}:${entity}:${clean}`;
    if (seenReq.has(k)) return;
    seenReq.add(k);
    requests.push({ term: clean, entity, country });
  };

  // 1) 单曲反查（最稳：哪怕专辑名简繁/数字不同，如「十一月的萧邦」vs「11月的蕭邦」，用「周杰伦 夜曲」也能直中正版录音室专辑！）
  if (q.title) {
    const songTerm = [q.artist, q.title].filter(Boolean).join(" ");
    addReq(songTerm, "song", "cn");
    addReq(songTerm, "song", "tw");
  }

  // 2) 专辑检索（同时支持中文数字转阿拉伯数字变体，如「11月的萧邦」）
  if (q.album) {
    const albumTerm = [q.artist, q.album].filter(Boolean).join(" ");
    addReq(albumTerm, "album", "cn");
    addReq(albumTerm, "album", "tw");
    const arabicAlbum = toArabicNumeralVariant(q.album);
    if (arabicAlbum !== q.album) {
      addReq([q.artist, arabicAlbum].filter(Boolean).join(" "), "album", "cn");
    }
  }

  const out: CoverCandidate[] = [];
  const seenUrl = new Set<string>();

  await Promise.all(
    requests.map(async (reqItem) => {
      const params = new URLSearchParams({
        term: reqItem.term,
        media: "music",
        entity: reqItem.entity,
        country: reqItem.country,
        limit: "15",
      });
      try {
        const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
          signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
          headers: { "user-agent": UA },
        });
        if (!res.ok) return;
        const json = (await res.json()) as { results?: ItunesResult[] };
        const results = json?.results;
        if (!Array.isArray(results)) return;

        for (const r of results) {
          if (!r.artworkUrl100) continue;
          const imageUrl = upgradeItunesArtworkUrl(r.artworkUrl100);
          if (seenUrl.has(imageUrl)) continue;
          const score =
            scoreCoverCandidate(q, {
              album: r.collectionName,
              title: r.trackName,
              artist: r.artistName,
            }) + 8; // Apple Music 正版 600×600 高清图加权
          if (score >= 48) {
            seenUrl.add(imageUrl);
            out.push({ imageUrl, score, source: "itunes" });
          }
        }
      } catch {
        /* ignore single store failure */
      }
    }),
  );

  return out;
}

// ============================================================
// Source 2: NetEase Cloud Music (600x600 专辑封面)
// ============================================================
interface NeteaseAlbum {
  name?: string;
  picUrl?: string;
  artist?: { name?: string };
}

interface NeteaseSong {
  id: number;
  name?: string;
  artists?: Array<{ name?: string }>;
  album?: { name?: string; picUrl?: string };
}

async function searchNeteaseCovers(q: CoverLookupQuery): Promise<CoverCandidate[]> {
  const out: CoverCandidate[] = [];

  if (q.album) {
    const keyword = [q.album, q.artist].filter(Boolean).join(" ");
    try {
      const res = await fetch(
        `https://music.163.com/api/search/get/web?s=${encodeURIComponent(keyword)}&type=10&offset=0&limit=8`,
        {
          signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
          headers: {
            "user-agent": UA,
            referer: "https://music.163.com/",
            accept: "application/json",
          },
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { result?: { albums?: NeteaseAlbum[] } };
        const albums = json?.result?.albums ?? [];
        for (const a of albums) {
          if (!a.picUrl || a.picUrl.includes("default_album")) continue;
          const score = scoreCoverCandidate(q, {
            album: a.name,
            artist: a.artist?.name,
          });
          if (score >= 52) {
            out.push({
              imageUrl: normalizeNeteasePicUrl(a.picUrl),
              score,
              source: "netease",
            });
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  if (out.length === 0 && q.title) {
    const keyword = [q.title, q.artist].filter(Boolean).join(" ");
    try {
      const res = await fetch(
        `https://music.163.com/api/search/get/web?s=${encodeURIComponent(keyword)}&type=1&offset=0&limit=8`,
        {
          signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
          headers: {
            "user-agent": UA,
            referer: "https://music.163.com/",
            accept: "application/json",
          },
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { result?: { songs?: NeteaseSong[] } };
        const songs = json?.result?.songs ?? [];
        const bestSong = songs
          .map((s) => ({
            song: s,
            score: scoreCoverCandidate(q, {
              title: s.name,
              album: s.album?.name,
              artist: s.artists?.map((a) => a.name).filter(Boolean).join(" / "),
            }),
          }))
          .sort((a, b) => b.score - a.score)[0];

        if (bestSong && bestSong.score >= 52) {
          let picUrl = bestSong.song.album?.picUrl;
          if (!picUrl || picUrl.includes("default_album")) {
            const detailRes = await fetch(
              `https://music.163.com/api/song/detail?ids=[${bestSong.song.id}]`,
              {
                signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
                headers: {
                  "user-agent": UA,
                  referer: "https://music.163.com/",
                  accept: "application/json",
                },
              },
            );
            if (detailRes.ok) {
              const detailJson = (await detailRes.json()) as {
                songs?: Array<{ album?: { picUrl?: string } }>;
              };
              picUrl = detailJson?.songs?.[0]?.album?.picUrl;
            }
          }
          if (picUrl && !picUrl.includes("default_album")) {
            out.push({
              imageUrl: normalizeNeteasePicUrl(picUrl),
              score: bestSong.score,
              source: "netease",
            });
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  return out;
}

function normalizeNeteasePicUrl(url: string): string {
  const https = url.replace(/^http:\/\//i, "https://");
  return https.includes("?") ? https : `${https}?param=600y600`;
}

// ============================================================
// Source 3: MusicBrainz + Cover Art Archive
// ============================================================
async function searchMusicBrainzCover(q: CoverLookupQuery): Promise<CoverCandidate | null> {
  const parts: string[] = [];
  if (q.album) parts.push(`release:"${q.album.replace(/"/g, "")}"`);
  else if (q.title) parts.push(`release:"${q.title.replace(/"/g, "")}"`);
  if (q.artist) parts.push(`artist:"${q.artist.replace(/"/g, "")}"`);
  if (parts.length === 0) return null;

  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(parts.join(" AND "))}&fmt=json&limit=3`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    headers: { "user-agent": "InkwellMusicPlayer/0.1 (local-first)" },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    releases?: Array<{ id?: string; title?: string }>;
  };
  const first = json?.releases?.[0];
  if (!first?.id) return null;

  return {
    imageUrl: `https://coverartarchive.org/release/${encodeURIComponent(first.id)}/front-500`,
    score: 50,
    source: "musicbrainz",
  };
}
