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

// ============================================================
// 局域网 IP 选择（优先与目标音箱同网段的物理网卡 IPv4）
// ============================================================

export function getLanIpv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (info.address.startsWith("169.254.")) continue; // link-local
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
  server: http.Server;
  port: number;
  token: string;
  allowedTrackIds: Set<string>;
}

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

async function ensureLanRelayServer(): Promise<RelayState> {
  if (globalThis.__inkwell_dlna_relay?.server.listening) {
    return globalThis.__inkwell_dlna_relay;
  }

  const token = randomBytes(12).toString("hex");
  const allowedTrackIds = new Set<string>();

  const server = http.createServer((req, res) => {
    const urlPath = (req.url ?? "").split("?")[0] ?? "";
    const parts = urlPath.split("/").filter(Boolean);
    // /cast/<token>/<trackId>.<ext>  或  /cover/<token>/<trackId>.<ext>
    if (parts.length !== 3 || parts[1] !== token) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    const kind = parts[0];
    const trackId = parts[2].replace(/\.[^.]+$/, "");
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
  const state: RelayState = { server, port, token, allowedTrackIds };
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
      try {
        socket.send(payload, 0, payload.length, SSDP_PORT, SSDP_ADDR);
      } catch {
        /* ignore */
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
