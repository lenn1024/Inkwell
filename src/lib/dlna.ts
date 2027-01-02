/**
 * 零依赖局域网 DLNA / UPnP 音箱发现、SOAP 远程控制与局域网音频流中继服务。
 *
 * 为什么内置按需局域网中继（LAN Relay）？
 * - 墨池默认绑定回环地址 127.0.0.1（本地优先安全原则），局域网内的小爱音箱无法直接访问 127.0.0.1。
 * - 当用户投屏到 DLNA 音箱时，本模块按需启动一个极轻量的 0.0.0.0 临时端口 HTTP 音频流服务，
 *   仅凭一次性随机 Token 暴露正在投屏的音轨与封面（完整支持 HEAD / Range 206 / DLNA 响应头），
 *   不影响主站点的回环绑定安全模型。
 */

import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { UPLOADS_DIR } from "./paths";
import { getMusicTrackById, isPathInsideRegisteredMusicFolder } from "./music";
import { getAudioExtInfo, type MusicTrackRow } from "./music-core";
import { getVideoById } from "./videos";
import { getVideoExtInfo, needsServerTranscode, type VideoRow } from "./videos-core";
import {
  createTranscodedMp4WebStream,
  probeVideoMetaWithFfprobe,
  resolveAuthorizedVideoPath,
} from "./video-transcode";
import {
  buildVodM3u8Playlist,
  getOrProduceHlsSegment,
  parseTimeSeekRangeHeader,
  prewarmHlsSegment,
} from "./video-hls";

export type DlnaDeviceKind = "tv" | "projector" | "box" | "speaker" | "renderer";

export interface DlnaDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  host: string;
  location: string;
  avTransportUrl: string;
  renderingControlUrl: string | null;
  isXiaoAi: boolean;
  deviceKind?: DlnaDeviceKind;
}

export interface DlnaPlaybackStatus {
  state: "PLAYING" | "PAUSED_PLAYBACK" | "STOPPED" | "TRANSITIONING" | "NO_MEDIA_PRESENT" | "UNKNOWN";
  currentTime: number;
  duration: number;
}

const SSDP_ADDR = "239.255.255.250";
const SSDP_PORT = 1900;
const SOAP_TIMEOUT_MS = 5_000;

// ============================================================
// 纯文本工具（供单测与 XML/时间解析复用）
// ============================================================

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** 秒 → DLNA REL_TIME 格式 HH:MM:SS */
export function formatDlnaTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** DLNA REL_TIME (H:MM:SS 或 HH:MM:SS.fff) → 秒 */
export function parseDlnaTime(raw: string | null | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "NOT_IMPLEMENTED") return 0;
  const parts = trimmed.split(":");
  if (parts.length !== 3) return 0;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = Number(parts[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return 0;
  return Math.max(0, h * 3600 + m * 60 + s);
}

/** 判断设备是否为小米 / 小爱音箱 */
export function isXiaoAiDevice(name: string, manufacturer: string, model: string): boolean {
  const combined = `${name} ${manufacturer} ${model}`.toLowerCase();
  return /小爱|xiaoai|xiaomi|mi\s*ai|mijia|米家|lx0|l05|l06|l09|l15|s12|oh2|oh2p/.test(combined);
}

/** 识别局域网 DLNA 渲染器类别（用于视频投屏列表优先展示电视/投影仪/盒子） */
export function classifyDlnaDeviceKind(
  name: string,
  manufacturer: string,
  model: string,
): DlnaDeviceKind {
  const combined = `${name} ${manufacturer} ${model}`.toLowerCase();
  if (/投影|projector|xgimi|极米|jmgo|坚果|dangbei|当贝|fengmi|峰米|benq|epson/.test(combined)) {
    return "projector";
  }
  if (/tv|电视|bravia|sony|hisense|海信|tcl|skyworth|创维|changhong|长虹|samsung|lg\s*webos|philips|sharp|mitv|小米电视|雷鸟|ffalcon|vidda/.test(combined)) {
    return "tv";
  }
  if (/box|盒子|kodi|plex|infuse|vlc|potplayer|乐播|lebo|airpin|apple\s*tv|fire\s*tv|shield|chromecast|mibox|小米盒子|极光|银河奇异果|云视听/.test(combined)) {
    return "box";
  }
  if (/音箱|speaker|soundbar|sonos|homepod|bose|jbl|marshall|小爱|xiaoai|天猫精灵|小度/.test(combined)) {
    return "speaker";
  }
  return "renderer";
}

/** 解析 UPnP Device Description XML，提取名称、厂商与控制 URL */
export function parseDeviceDescriptionXml(xml: string, locationUrl: string): DlnaDevice | null {
  const readTag = (src: string, tag: string): string => {
    const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(src);
    return m ? decodeXmlEntities(m[1].trim()) : "";
  };

  // 提取每个 <service> 块寻找 AVTransport 与 RenderingControl
  let avControlRaw = "";
  let rcControlRaw = "";
  const serviceRe = /<service\b[^>]*>([\s\S]*?)<\/service>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = serviceRe.exec(xml)) !== null) {
    const block = sm[1];
    const stype = readTag(block, "serviceType");
    const ctrl = readTag(block, "controlURL");
    if (!ctrl) continue;
    if (/AVTransport:1/i.test(stype) && !avControlRaw) avControlRaw = ctrl;
    if (/RenderingControl:1/i.test(stype) && !rcControlRaw) rcControlRaw = ctrl;
  }

  if (!avControlRaw) return null;

  let baseUrl: URL;
  try {
    baseUrl = new URL(locationUrl);
  } catch {
    return null;
  }

  const urlBase = readTag(xml, "URLBase");
  const resolveBase = urlBase && /^https?:\/\//i.test(urlBase) ? urlBase : baseUrl.origin;

  const avTransportUrl = new URL(avControlRaw, resolveBase).toString();
  const renderingControlUrl = rcControlRaw ? new URL(rcControlRaw, resolveBase).toString() : null;
  const friendlyName = readTag(xml, "friendlyName") || baseUrl.hostname;
  const manufacturer = readTag(xml, "manufacturer");
  const model = readTag(xml, "modelName") || readTag(xml, "modelDescription");
  const udn = readTag(xml, "UDN") || `${baseUrl.host}:${avTransportUrl}`;

  return {
    id: udn,
    name: friendlyName,
    manufacturer,
    model,
    host: baseUrl.hostname,
    location: locationUrl,
    avTransportUrl,
    renderingControlUrl,
    isXiaoAi: isXiaoAiDevice(friendlyName, manufacturer, model),
    deviceKind: classifyDlnaDeviceKind(friendlyName, manufacturer, model),
  };
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** 构造标准 DIDL-Lite 元数据（小爱/主流 DLNA 音箱识别歌名/歌手/封面的标准格式） */
export function buildDidlLiteMetadata(opts: {
  title: string;
  artist: string;
  album: string;
  mimeType: string;
  streamUrl: string;
  coverUrl?: string | null;
  duration?: number | null;
}): string {
  const durAttr = opts.duration && opts.duration > 0 ? ` duration="${formatDlnaTime(opts.duration)}"` : "";
  const protocolInfo = `http-get:*:${opts.mimeType}:DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000`;
  const artTag = opts.coverUrl ? `<upnp:albumArtURI>${escapeXml(opts.coverUrl)}</upnp:albumArtURI>` : "";

  return (
    `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">` +
    `<item id="0" parentID="-1" restricted="1">` +
    `<dc:title>${escapeXml(opts.title || "Inkwell Audio")}</dc:title>` +
    `<upnp:artist>${escapeXml(opts.artist || "本地曲库")}</upnp:artist>` +
    `<upnp:album>${escapeXml(opts.album || "墨池 Inkwell")}</upnp:album>` +
    artTag +
    `<upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
    `<res protocolInfo="${escapeXml(protocolInfo)}"${durAttr}>${escapeXml(opts.streamUrl)}</res>` +
    `</item></DIDL-Lite>`
  );
}

/** 构造标准视频 DIDL-Lite 元数据（智能电视 / 投影仪 / 电视盒子 / Kodi / 乐播投屏通用） */
export function buildVideoDidlLiteMetadata(opts: {
  title: string;
  mimeType: string;
  streamUrl: string;
  posterUrl?: string | null;
  duration?: number | null;
  sizeBytes?: number | null;
  width?: number | null;
  height?: number | null;
  transcoded?: boolean;
  /** byte: DLNA.ORG_OP=01（MP4/HLS 可拖动），time: DLNA.ORG_OP=10（TimeSeekRange 时间拖动），none: 00 */
  seekMode?: "byte" | "time" | "none";
}): string {
  const durAttr = opts.duration && opts.duration > 0 ? ` duration="${formatDlnaTime(opts.duration)}"` : "";
  const sizeAttr =
    !opts.transcoded && opts.sizeBytes && opts.sizeBytes > 0 ? ` size="${Math.floor(opts.sizeBytes)}"` : "";
  const resAttr =
    opts.width && opts.height && opts.width > 0 && opts.height > 0
      ? ` resolution="${opts.width}x${opts.height}"`
      : "";
  const mode = opts.seekMode ?? (opts.transcoded ? "time" : "byte");
  const op = mode === "byte" ? "01" : mode === "time" ? "10" : "00";
  const protocolInfo = `http-get:*:${opts.mimeType}:DLNA.ORG_OP=${op};DLNA.ORG_CI=${opts.transcoded ? "1" : "0"};DLNA.ORG_FLAGS=01700000000000000000000000000000`;
  const artTag = opts.posterUrl ? `<upnp:albumArtURI>${escapeXml(opts.posterUrl)}</upnp:albumArtURI>` : "";

  return (
    `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">` +
    `<item id="0" parentID="-1" restricted="1">` +
    `<dc:title>${escapeXml(opts.title || "Inkwell Video")}</dc:title>` +
    artTag +
    `<upnp:class>object.item.videoItem.movie</upnp:class>` +
    `<res protocolInfo="${escapeXml(protocolInfo)}"${durAttr}${sizeAttr}${resAttr}>${escapeXml(opts.streamUrl)}</res>` +
    `</item></DIDL-Lite>`
  );
}

// ============================================================
// 局域网 IP 选择（优先与目标音箱同网段的物理网卡 IPv4）
// ============================================================

export function getLanIpv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    // 跳过代理/VPN 虚拟隧道网卡（如 Shadowrocket/Clash utun）
    if (/^(?:utun|tun|tap|ppp|awdl|llw|bridge)/i.test(name)) continue;
    for (const info of list) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (info.address.startsWith("169.254.")) continue; // link-local
      if (info.address.startsWith("198.18.") || info.address.startsWith("198.19.")) continue; // Fake-IP / TUN
      if (/^(?:en|eth|wlan|wi-fi)/i.test(name)) {
        preferred.push(info.address);
      } else {
        fallback.push(info.address);
      }
    }
  }
  return [...preferred, ...fallback];
}

export function pickBestLanIpForTarget(targetHost: string): string | null {
  const addrs = getLanIpv4Addresses();
  if (addrs.length === 0) return null;
  const targetPrefix3 = targetHost.split(".").slice(0, 3).join(".");
  const sameSubnet = addrs.find((a) => a.split(".").slice(0, 3).join(".") === targetPrefix3);
  if (sameSubnet) return sameSubnet;
  const targetPrefix2 = targetHost.split(".").slice(0, 2).join(".");
  const sameNet2 = addrs.find((a) => a.split(".").slice(0, 2).join(".") === targetPrefix2);
  return sameNet2 ?? addrs[0];
}

// ============================================================
// 按需局域网音频流中继服务（仅凭一次性 Token 暴露正在投屏的音轨与封面）
// ============================================================

interface RelayState {
  version?: number;
  server: http.Server;
  port: number;
  token: string;
  allowedTrackIds: Set<string>;
  allowedVideoIds: Set<string>;
}

const RELAY_VERSION = 3;

declare global {
  var __inkwell_dlna_relay: RelayState | undefined;
}

function resolveTrackDiskPath(track: MusicTrackRow): string | null {
  if (track.source_type === "upload") {
    const clean = track.file_path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean.startsWith("uploads/music/")) return null;
    const sub = clean.slice("uploads/".length);
    const abs = path.normalize(path.join(UPLOADS_DIR, sub));
    const root = path.normalize(path.join(UPLOADS_DIR, "music")) + path.sep;
    return abs.startsWith(root) ? abs : null;
  }
  const abs = path.normalize(track.file_path);
  return isPathInsideRegisteredMusicFolder(abs) ? abs : null;
}

function resolveCoverDiskPath(coverPath: string | null): string | null {
  if (!coverPath) return null;
  const clean = coverPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/music-covers/")) return null;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "music-covers")) + path.sep;
  return abs.startsWith(root) ? abs : null;
}

function resolveVideoPosterDiskPath(posterPath: string | null): string | null {
  if (!posterPath) return null;
  const clean = posterPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean.startsWith("uploads/video-posters/")) return null;
  const sub = clean.slice("uploads/".length);
  const abs = path.normalize(path.join(UPLOADS_DIR, sub));
  const root = path.normalize(path.join(UPLOADS_DIR, "video-posters")) + path.sep;
  return abs.startsWith(root) ? abs : null;
}

async function ensureLanRelayServer(): Promise<RelayState> {
  if (
    globalThis.__inkwell_dlna_relay?.server.listening &&
    globalThis.__inkwell_dlna_relay.version === RELAY_VERSION
  ) {
    return globalThis.__inkwell_dlna_relay;
  }

  // 若开发热更新前已有旧版中继服务，柔和关闭后升级
  if (globalThis.__inkwell_dlna_relay?.server) {
    try {
      globalThis.__inkwell_dlna_relay.server.close();
    } catch {
      /* ignore */
    }
  }

  const token = randomBytes(12).toString("hex");
  const allowedTrackIds = new Set<string>();
  const allowedVideoIds = new Set<string>();

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url ?? "/", "http://localhost");
    const parts = parsedUrl.pathname.split("/").filter(Boolean);

    // -------- VOD HLS 实时转码路由：/hls/<token>/<videoId>/<index.m3u8 | seg-XXXXX.ts> --------
    if (parts.length === 4 && parts[0] === "hls" && parts[1] === token) {
      const videoId = decodeURIComponent(parts[2]);
      const leaf = parts[3];
      if (!allowedVideoIds.has(videoId)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      const video = getVideoById(videoId);
      if (!video) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const videoAbs = resolveAuthorizedVideoPath(video);
      if (!videoAbs || !fs.existsSync(videoAbs)) {
        res.writeHead(404);
        res.end("Missing");
        return;
      }

      if (leaf === "index.m3u8") {
        void (async () => {
          let dur = video.duration ?? 0;
          if (!dur || dur <= 0) {
            const probed = await probeVideoMetaWithFfprobe(videoAbs);
            dur = probed?.duration ?? 3600;
          }
          const playlist = Buffer.from(buildVodM3u8Playlist(dur), "utf8");
          const headers: Record<string, string> = {
            "content-type": "application/vnd.apple.mpegurl; charset=utf-8",
            "content-length": String(playlist.length),
            "cache-control": "no-cache",
            "access-control-allow-origin": "*",
            "transfermode.dlna.org": "Streaming",
            "contentfeatures.dlna.org":
              "DLNA.ORG_OP=01;DLNA.ORG_CI=1;DLNA.ORG_FLAGS=01700000000000000000000000000000",
          };
          res.writeHead(200, headers);
          if (req.method === "HEAD") res.end();
          else res.end(playlist);
        })();
        return;
      }

      const segMatch = /^seg-(\d{5})\.ts$/i.exec(leaf);
      if (segMatch) {
        const segIdx = Number.parseInt(segMatch[1], 10);
        const ac = new AbortController();
        res.on("close", () => ac.abort());
        void (async () => {
          let dur = video.duration ?? 0;
          if (!dur || dur <= 0) {
            const probed = await probeVideoMetaWithFfprobe(videoAbs);
            dur = probed?.duration ?? 3600;
          }
          const segFile = await getOrProduceHlsSegment(videoId, videoAbs, dur, segIdx, ac.signal);
          if (res.writableEnded) return;
          if (!segFile || !fs.existsSync(segFile)) {
            res.writeHead(404);
            res.end("Segment not ready");
            return;
          }
          const stat = fs.statSync(segFile);
          const tsHeaders: Record<string, string> = {
            "content-type": "video/mp2t",
            "accept-ranges": "bytes",
            "cache-control": "private, max-age=3600",
            "access-control-allow-origin": "*",
          };
          if (req.method === "HEAD") {
            res.writeHead(200, { ...tsHeaders, "content-length": String(stat.size) });
            res.end();
            return;
          }
          res.writeHead(200, { ...tsHeaders, "content-length": String(stat.size) });
          fs.createReadStream(segFile).pipe(res);
        })();
        return;
      }

      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    // /cast/<token>/<trackId>.<ext>  |  /cover/<token>/<trackId>.<ext>
    // /video/<token>/<videoId>.<ext> |  /vposter/<token>/<videoId>.<ext>
    if (parts.length !== 3 || parts[1] !== token) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    const kind = parts[0];
    const mediaId = decodeURIComponent(parts[2].replace(/\.[^.]+$/, ""));

    // -------- 视频海报 / 视频流分支 --------
    if (kind === "vposter" || kind === "video") {
      if (!allowedVideoIds.has(mediaId)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      const video = getVideoById(mediaId);
      if (!video) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }

      if (kind === "vposter") {
        const posterAbs = resolveVideoPosterDiskPath(video.poster_path);
        if (!posterAbs || !fs.existsSync(posterAbs)) {
          res.writeHead(404);
          res.end("Not Found");
          return;
        }
        const stat = fs.statSync(posterAbs);
        const ext = path.extname(posterAbs).toLowerCase();
        const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
        res.writeHead(200, {
          "content-type": mime,
          "content-length": String(stat.size),
          "cache-control": "public, max-age=3600",
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        fs.createReadStream(posterAbs).pipe(res);
        return;
      }

      const videoAbs = resolveAuthorizedVideoPath(video);
      if (!videoAbs) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      const vExt = getVideoExtInfo(videoAbs);
      if (!vExt) {
        res.writeHead(415);
        res.end("Unsupported");
        return;
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(videoAbs);
      } catch {
        res.writeHead(404);
        res.end("Missing");
        return;
      }

      const wantTranscode =
        parsedUrl.searchParams.get("transcode") === "1" || needsServerTranscode(videoAbs);

      if (wantTranscode) {
        const rawTimeSeek =
          typeof req.headers["timeseekrange.dlna.org"] === "string"
            ? req.headers["timeseekrange.dlna.org"]
            : undefined;
        const headerStart = parseTimeSeekRangeHeader(rawTimeSeek);
        const queryStart = Number(parsedUrl.searchParams.get("start") ?? 0);
        const startSec =
          headerStart !== null
            ? headerStart
            : Number.isFinite(queryStart) && queryStart > 0
              ? queryStart
              : 0;
        const dur = video.duration && video.duration > 0 ? video.duration : 0;

        const dlnaTcHeaders: Record<string, string> = {
          "content-type": "video/mp4",
          "transfermode.dlna.org": "Streaming",
          "contentfeatures.dlna.org":
            dur > 0
              ? "DLNA.ORG_OP=10;DLNA.ORG_CI=1;DLNA.ORG_FLAGS=01700000000000000000000000000000"
              : "DLNA.ORG_OP=00;DLNA.ORG_CI=1;DLNA.ORG_FLAGS=01700000000000000000000000000000",
          ...(dur > 0
            ? {
                "timeseekrange.dlna.org": `npt=${startSec.toFixed(3)}-${dur.toFixed(3)}/${dur.toFixed(3)}`,
                "x-availableseekrange": `1 npt=0.000-${dur.toFixed(3)}`,
              }
            : {}),
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        };
        if (req.method === "HEAD") {
          res.writeHead(200, dlnaTcHeaders);
          res.end();
          return;
        }
        const ac = new AbortController();
        res.on("close", () => ac.abort());
        const webStream = createTranscodedMp4WebStream(videoAbs, startSec, ac.signal);
        if (!webStream) {
          res.writeHead(501);
          res.end("FFmpeg not installed");
          return;
        }
        res.writeHead(200, dlnaTcHeaders);
        const reader = webStream.getReader();
        const pump = () => {
          void reader
            .read()
            .then(({ done, value }) => {
              if (done || res.writableEnded) {
                if (!res.writableEnded) res.end();
                return;
              }
              if (!res.write(value)) {
                res.once("drain", pump);
              } else {
                pump();
              }
            })
            .catch(() => {
              if (!res.writableEnded) res.end();
            });
        };
        pump();
        return;
      }

      const fileSize = stat.size;
      const contentType = video.mime_type || vExt.mime;
      const dlnaVideoHeaders: Record<string, string> = {
        "content-type": contentType,
        "accept-ranges": "bytes",
        "transfermode.dlna.org": "Streaming",
        "contentfeatures.dlna.org":
          "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000",
        "access-control-allow-origin": "*",
      };

      if (req.method === "HEAD") {
        res.writeHead(200, { ...dlnaVideoHeaders, "content-length": String(fileSize) });
        res.end();
        return;
      }

      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
        if (m) {
          let start = m[1] ? Number.parseInt(m[1], 10) : 0;
          let end = m[2] ? Number.parseInt(m[2], 10) : fileSize - 1;
          if (!m[1] && m[2]) {
            start = Math.max(0, fileSize - Number.parseInt(m[2], 10));
            end = fileSize - 1;
          }
          if (start >= 0 && start < fileSize && end >= start) {
            end = Math.min(end, fileSize - 1);
            res.writeHead(206, {
              ...dlnaVideoHeaders,
              "content-range": `bytes ${start}-${end}/${fileSize}`,
              "content-length": String(end - start + 1),
            });
            fs.createReadStream(videoAbs, { start, end }).pipe(res);
            return;
          }
        }
      }

      res.writeHead(200, { ...dlnaVideoHeaders, "content-length": String(fileSize) });
      fs.createReadStream(videoAbs).pipe(res);
      return;
    }

    // -------- 音频封面 / 音频流分支 --------
    const trackId = mediaId;
    if (!allowedTrackIds.has(trackId)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    const track = getMusicTrackById(trackId);
    if (!track) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    if (kind === "cover") {
      const coverAbs = resolveCoverDiskPath(track.cover_path);
      if (!coverAbs || !fs.existsSync(coverAbs)) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const stat = fs.statSync(coverAbs);
      const ext = path.extname(coverAbs).toLowerCase();
      const mime =
        ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      res.writeHead(200, {
        "content-type": mime,
        "content-length": String(stat.size),
        "cache-control": "public, max-age=3600",
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(coverAbs).pipe(res);
      return;
    }

    if (kind !== "cast") {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    const audioAbs = resolveTrackDiskPath(track);
    if (!audioAbs) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    const extInfo = getAudioExtInfo(audioAbs);
    if (!extInfo) {
      res.writeHead(415);
      res.end("Unsupported");
      return;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(audioAbs);
    } catch {
      res.writeHead(404);
      res.end("Missing");
      return;
    }

    const fileSize = stat.size;
    const contentType = track.mime_type || extInfo.mime;
    const dlnaHeaders: Record<string, string> = {
      "content-type": contentType,
      "accept-ranges": "bytes",
      "transfermode.dlna.org": "Streaming",
      "contentfeatures.dlna.org":
        "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000",
      "access-control-allow-origin": "*",
    };

    if (req.method === "HEAD") {
      res.writeHead(200, {
        ...dlnaHeaders,
        "content-length": String(fileSize),
      });
      res.end();
      return;
    }

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
      if (m) {
        let start = m[1] ? Number.parseInt(m[1], 10) : 0;
        let end = m[2] ? Number.parseInt(m[2], 10) : fileSize - 1;
        if (!m[1] && m[2]) {
          start = Math.max(0, fileSize - Number.parseInt(m[2], 10));
          end = fileSize - 1;
        }
        if (start >= 0 && start < fileSize && end >= start) {
          end = Math.min(end, fileSize - 1);
          res.writeHead(206, {
            ...dlnaHeaders,
            "content-range": `bytes ${start}-${end}/${fileSize}`,
            "content-length": String(end - start + 1),
          });
          fs.createReadStream(audioAbs, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, {
      ...dlnaHeaders,
      "content-length": String(fileSize),
    });
    fs.createReadStream(audioAbs).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const state: RelayState = { version: RELAY_VERSION, server, port, token, allowedTrackIds, allowedVideoIds };
  globalThis.__inkwell_dlna_relay = state;
  return state;
}

// ============================================================
// SSDP 局域网设备发现（UDP 239.255.255.250:1900）
// ============================================================

export async function discoverDlnaDevices(timeoutMs = 2_400): Promise<DlnaDevice[]> {
  const locations = new Set<string>();

  await new Promise<void>((resolve) => {
    const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
    let closed = false;

    const finish = () => {
      if (closed) return;
      closed = true;
      try {
        socket.close();
      } catch {
        /* ignore */
      }
      resolve();
    };

    socket.on("error", () => finish());
    socket.on("message", (msg) => {
      const text = msg.toString("utf8");
      const m = /^LOCATION:\s*(.+)$/im.exec(text);
      if (m?.[1]) {
        const loc = m[1].trim();
        if (/^https?:\/\//i.test(loc)) locations.add(loc);
      }
    });

    const lanIps = getLanIpv4Addresses();

    const sendSearch = (st: string) => {
      const payload = Buffer.from(
        [
          "M-SEARCH * HTTP/1.1",
          `HOST: ${SSDP_ADDR}:${SSDP_PORT}`,
          'MAN: "ssdp:discover"',
          "MX: 2",
          `ST: ${st}`,
          "",
          "",
        ].join("\r\n"),
      );
      // 显式在每张物理局域网网卡上发送组播，避免代理 TUN 网卡劫持 SSDP 探测包
      if (lanIps.length > 0) {
        for (const ip of lanIps) {
          try {
            socket.setMulticastInterface(ip);
            socket.send(payload, 0, payload.length, SSDP_PORT, SSDP_ADDR);
          } catch {
            /* ignore */
          }
        }
      } else {
        try {
          socket.send(payload, 0, payload.length, SSDP_PORT, SSDP_ADDR);
        } catch {
          /* ignore */
        }
      }
    };

    socket.bind(0, () => {
      try {
        socket.setMulticastTTL(4);
      } catch {
        /* ignore */
      }
      sendSearch("urn:schemas-upnp-org:service:AVTransport:1");
      sendSearch("urn:schemas-upnp-org:device:MediaRenderer:1");
      // 350ms 后补发一次，降低 Wi-Fi 丢包漏检概率
      setTimeout(() => {
        if (!closed) {
          sendSearch("urn:schemas-upnp-org:service:AVTransport:1");
        }
      }, 350);
    });

    setTimeout(finish, timeoutMs);
  });

  // 并行拉取每个设备的 XML 描述并解析
  const devices: DlnaDevice[] = [];
  const seenIds = new Set<string>();

  await Promise.all(
    [...locations].map(async (loc) => {
      try {
        const res = await fetch(loc, { signal: AbortSignal.timeout(3_000) });
        if (!res.ok) return;
        const xml = await res.text();
        const dev = parseDeviceDescriptionXml(xml, loc);
        if (dev && !seenIds.has(dev.id)) {
          seenIds.add(dev.id);
          devices.push(dev);
        }
      } catch {
        /* 忽略不可达设备 */
      }
    }),
  );

  // 小爱音箱优先排在最前面
  devices.sort((a, b) => {
    if (a.isXiaoAi !== b.isXiaoAi) return a.isXiaoAi ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });

  return devices;
}

// ============================================================
// UPnP SOAP 指令发送器
// ============================================================

async function sendSoapAction(
  controlUrl: string,
  serviceType: string,
  action: string,
  bodyXml: string,
): Promise<string> {
  const envelope =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body>` +
    `<u:${action} xmlns:u="${serviceType}">${bodyXml}</u:${action}>` +
    `</s:Body></s:Envelope>`;

  const res = await fetch(controlUrl, {
    method: "POST",
    signal: AbortSignal.timeout(SOAP_TIMEOUT_MS),
    headers: {
      "content-type": 'text/xml; charset="utf-8"',
      soapaction: `"${serviceType}#${action}"`,
    },
    body: envelope,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`DLNA ${action} 失败（HTTP ${res.status}）`);
  }
  return text;
}

const AV_SERVICE = "urn:schemas-upnp-org:service:AVTransport:1";
const RC_SERVICE = "urn:schemas-upnp-org:service:RenderingControl:1";

export async function dlnaCastTrack(device: DlnaDevice, track: MusicTrackRow): Promise<void> {
  const lanIp = pickBestLanIpForTarget(device.host);
  if (!lanIp) {
    throw new Error("未检测到可用的局域网 IPv4 地址，请检查电脑 Wi-Fi 连接");
  }
  const relay = await ensureLanRelayServer();
  relay.allowedTrackIds.add(track.id);

  const extInfo = getAudioExtInfo(track.file_path);
  const ext = extInfo?.ext ?? ".mp3";
  const mime = track.mime_type || extInfo?.mime || "audio/mpeg";
  const streamUrl = `http://${lanIp}:${relay.port}/cast/${relay.token}/${encodeURIComponent(track.id)}${ext}`;

  let coverUrl: string | null = null;
  if (track.cover_path && resolveCoverDiskPath(track.cover_path)) {
    const cExt = path.extname(track.cover_path).toLowerCase() || ".jpg";
    coverUrl = `http://${lanIp}:${relay.port}/cover/${relay.token}/${encodeURIComponent(track.id)}${cExt}`;
  }

  const metadata = buildDidlLiteMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album,
    mimeType: mime,
    streamUrl,
    coverUrl,
    duration: track.duration,
  });

  // 先尝试柔和停止上一首（部分音箱切歌前需要 Stop）
  await sendSoapAction(device.avTransportUrl, AV_SERVICE, "Stop", "<InstanceID>0</InstanceID>").catch(() => {});

  await sendSoapAction(
    device.avTransportUrl,
    AV_SERVICE,
    "SetAVTransportURI",
    `<InstanceID>0</InstanceID>` +
      `<CurrentURI>${escapeXml(streamUrl)}</CurrentURI>` +
      `<CurrentURIMetaData>${escapeXml(metadata)}</CurrentURIMetaData>`,
  );

  await sendSoapAction(
    device.avTransportUrl,
    AV_SERVICE,
    "Play",
    "<InstanceID>0</InstanceID><Speed>1</Speed>",
  );
}

/** 将本地视频推送到局域网 DLNA 设备（电视 / 投影仪 / 盒子 / Kodi 等） */
export async function dlnaCastVideo(
  device: DlnaDevice,
  video: VideoRow,
  opts?: { startSec?: number; forceTranscode?: boolean; transcodeFormat?: "auto" | "hls" | "mp4" },
): Promise<{ transcoded: boolean; delivery: "native" | "hls" | "mp4"; duration: number }> {
  const lanIp = pickBestLanIpForTarget(device.host);
  if (!lanIp) {
    throw new Error("未检测到可用的局域网 IPv4 地址，请检查电脑 Wi-Fi 连接");
  }
  const relay = await ensureLanRelayServer();
  relay.allowedVideoIds.add(video.id);

  const videoAbs = resolveAuthorizedVideoPath(video);
  const extInfo = getVideoExtInfo(video.file_path);
  const transcoded = Boolean(opts?.forceTranscode || needsServerTranscode(video.file_path));
  const startSec = opts?.startSec && opts.startSec > 2 ? Math.floor(opts.startSec) : 0;

  let duration = video.duration ?? 0;
  if ((!duration || duration <= 0) && videoAbs) {
    const probed = await probeVideoMetaWithFfprobe(videoAbs);
    if (probed?.duration) duration = probed.duration;
  }

  let posterUrl: string | null = null;
  if (video.poster_path && resolveVideoPosterDiskPath(video.poster_path)) {
    const pExt = path.extname(video.poster_path).toLowerCase() || ".jpg";
    posterUrl = `http://${lanIp}:${relay.port}/vposter/${relay.token}/${encodeURIComponent(video.id)}${pExt}`;
  }

  const pushUri = async (streamUrl: string, metadata: string) => {
    await sendSoapAction(device.avTransportUrl, AV_SERVICE, "Stop", "<InstanceID>0</InstanceID>").catch(() => {});
    await sendSoapAction(
      device.avTransportUrl,
      AV_SERVICE,
      "SetAVTransportURI",
      `<InstanceID>0</InstanceID>` +
        `<CurrentURI>${escapeXml(streamUrl)}</CurrentURI>` +
        `<CurrentURIMetaData>${escapeXml(metadata)}</CurrentURIMetaData>`,
    );
    await sendSoapAction(
      device.avTransportUrl,
      AV_SERVICE,
      "Play",
      "<InstanceID>0</InstanceID><Speed>1</Speed>",
    );
  };

  // 转码播放时优先使用预声明总时长的 VOD HLS (.m3u8)：电视立刻显示总时长，支持遥控器与网页自由快进/快退
  if (transcoded && opts?.transcodeFormat !== "mp4" && videoAbs && duration > 0) {
    const hlsUrl = `http://${lanIp}:${relay.port}/hls/${relay.token}/${encodeURIComponent(video.id)}/index.m3u8`;
    const hlsMeta = buildVideoDidlLiteMetadata({
      title: video.title,
      mimeType: "application/vnd.apple.mpegurl",
      streamUrl: hlsUrl,
      posterUrl,
      duration,
      width: video.width,
      height: video.height,
      transcoded: true,
      seekMode: "byte",
    });

    prewarmHlsSegment(video.id, videoAbs, duration, startSec);

    try {
      await pushUri(hlsUrl, hlsMeta);
      if (startSec > 3) {
        setTimeout(() => {
          void dlnaSeek(device, startSec).catch(() => {});
        }, 700);
      }
      return { transcoded: true, delivery: "hls", duration };
    } catch {
      // 若老旧电视原生 DLNA 拒绝 .m3u8，自动降级为支持 TimeSeekRange 的 MP4 流
    }
  }

  const ext = transcoded ? ".mp4" : (extInfo?.ext ?? ".mp4");
  const mime = transcoded ? "video/mp4" : (video.mime_type || extInfo?.mime || "video/mp4");

  const qs = new URLSearchParams();
  if (transcoded) qs.set("transcode", "1");
  if (transcoded && startSec > 0) qs.set("start", String(startSec));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const streamUrl = `http://${lanIp}:${relay.port}/video/${relay.token}/${encodeURIComponent(video.id)}${ext}${suffix}`;
  const metadata = buildVideoDidlLiteMetadata({
    title: video.title,
    mimeType: mime,
    streamUrl,
    posterUrl,
    duration,
    sizeBytes: video.size_bytes,
    width: video.width,
    height: video.height,
    transcoded,
    seekMode: transcoded ? (duration > 0 ? "time" : "none") : "byte",
  });

  await pushUri(streamUrl, metadata);

  if (!transcoded && startSec > 3) {
    setTimeout(() => {
      void dlnaSeek(device, startSec).catch(() => {});
    }, 650);
  }

  return { transcoded, delivery: transcoded ? "mp4" : "native", duration };
}

export async function dlnaPlay(device: DlnaDevice): Promise<void> {
  await sendSoapAction(
    device.avTransportUrl,
    AV_SERVICE,
    "Play",
    "<InstanceID>0</InstanceID><Speed>1</Speed>",
  );
}

export async function dlnaPause(device: DlnaDevice): Promise<void> {
  await sendSoapAction(device.avTransportUrl, AV_SERVICE, "Pause", "<InstanceID>0</InstanceID>");
}

export async function dlnaStop(device: DlnaDevice): Promise<void> {
  await sendSoapAction(device.avTransportUrl, AV_SERVICE, "Stop", "<InstanceID>0</InstanceID>");
}

export async function dlnaSeek(device: DlnaDevice, seconds: number): Promise<void> {
  await sendSoapAction(
    device.avTransportUrl,
    AV_SERVICE,
    "Seek",
    `<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>${formatDlnaTime(seconds)}</Target>`,
  );
}

export async function dlnaSetVolume(device: DlnaDevice, volume01: number): Promise<void> {
  if (!device.renderingControlUrl) return;
  const vol = Math.max(0, Math.min(100, Math.round(volume01 * 100)));
  await sendSoapAction(
    device.renderingControlUrl,
    RC_SERVICE,
    "SetVolume",
    `<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>${vol}</DesiredVolume>`,
  );
}

export async function dlnaGetStatus(device: DlnaDevice): Promise<DlnaPlaybackStatus> {
  const [transportXml, posXml] = await Promise.all([
    sendSoapAction(device.avTransportUrl, AV_SERVICE, "GetTransportInfo", "<InstanceID>0</InstanceID>").catch(() => ""),
    sendSoapAction(device.avTransportUrl, AV_SERVICE, "GetPositionInfo", "<InstanceID>0</InstanceID>").catch(() => ""),
  ]);

  const readXmlVal = (xml: string, tag: string): string | undefined => {
    const m = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([^<]+)<\\/(?:[\\w-]+:)?${tag}>`, "i").exec(xml);
    return m?.[1]?.trim();
  };

  const rawState = (readXmlVal(transportXml, "CurrentTransportState")?.toUpperCase() ??
    "UNKNOWN") as DlnaPlaybackStatus["state"];
  const rel = parseDlnaTime(readXmlVal(posXml, "RelTime"));
  const abs = parseDlnaTime(readXmlVal(posXml, "AbsTime"));
  const dur = parseDlnaTime(readXmlVal(posXml, "TrackDuration"));

  return {
    state: rawState,
    currentTime: rel > 0 ? rel : abs,
    duration: dur,
  };
}
