/**
 * 零依赖音频元数据与内嵌封面解析器（服务端用）。
 * 支持：
 * - MP3：ID3v2.2 / v2.3 / v2.4（标题、歌手、专辑、曲目号、内嵌歌词 USLT、内嵌封面 APIC/PIC）
 * - FLAC：STREAMINFO（精确时长）、VORBIS_COMMENT（标签/歌词）、PICTURE（内嵌封面）
 * - M4A / MP4：moov → mvhd（精确时长）+ udta/meta/ilst（©nam, ©ART, ©alb, trkn, ©lyr, covr）
 * - WAV：RIFF fmt + data 块（精确时长）
 * - OGG / OPUS：Vorbis/Opus Comment 标签解析
 *
 * 设计原则：纯读取头部缓冲区（通常 ≤ 4MB，大文件流式截断），出错绝不抛异常，安全降级到文件名解析。
 */

import fs from "node:fs";
import { sniffGalleryExt } from "./gallery-core";
import { stripEnhancedLrcTags } from "./music-core";

export interface ParsedAudioMeta {
  title?: string;
  artist?: string;
  album?: string;
  trackNo?: number;
  duration?: number;
  lyrics?: string;
  cover?: {
    data: Uint8Array;
    ext: string;
  };
}

const MAX_TAG_READ_BYTES = 4 * 1024 * 1024; // 仅读文件头 4MB 解析标签与封面，保护内存

export function parseAudioFileMetadata(absPath: string, ext: string): ParsedAudioMeta {
  try {
    const stat = fs.statSync(absPath);
    const readLen = Math.min(stat.size, MAX_TAG_READ_BYTES);
    if (readLen <= 0) return {};
    const fd = fs.openSync(absPath, "r");
    try {
      const buf = Buffer.allocUnsafe(readLen);
      const bytesRead = fs.readSync(fd, buf, 0, readLen, 0);
      const slice = bytesRead === readLen ? buf : buf.subarray(0, bytesRead);
      return parseAudioBufferMetadata(new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength), ext, stat.size);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return {};
  }
}

export function parseAudioBufferMetadata(bytes: Uint8Array, ext: string, totalFileSize = bytes.length): ParsedAudioMeta {
  const lower = ext.toLowerCase();
  try {
    if (lower === ".mp3") return parseMp3(bytes, totalFileSize);
    if (lower === ".flac") return parseFlac(bytes);
    if (lower === ".m4a" || lower === ".mp4" || lower === ".aac") return parseMp4(bytes);
    if (lower === ".wav") return parseWav(bytes);
    if (lower === ".ogg" || lower === ".opus") return parseOgg(bytes);
  } catch {
    /* 损坏文件降级为空元信息 */
  }
  return {};
}

// ============================================================
// MP3 (ID3v2.2 / v2.3 / v2.4)
// ============================================================
function parseMp3(b: Uint8Array, totalSize: number): ParsedAudioMeta {
  const out: ParsedAudioMeta = {};
  let audioStart = 0;

  if (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const major = b[3]; // 2, 3, or 4
    const flags = b[5];
    const tagSize = readSyncSafe32(b, 6);
    const tagEnd = Math.min(b.length, 10 + tagSize);
    audioStart = 10 + tagSize;
    let offset = 10;

    // 跳过扩展头
    if (flags & 0x40 && offset + 4 <= tagEnd) {
      const extSize = major === 4 ? readSyncSafe32(b, offset) : readU32BE(b, offset);
      offset += major === 4 ? extSize : 4 + extSize;
    }

    if (major === 3 || major === 4) {
      while (offset + 10 <= tagEnd) {
        if (b[offset] === 0) break;
        const frameId = ascii(b, offset, 4);
        if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
        const frameSize = major === 4 ? readSyncSafe32(b, offset + 4) : readU32BE(b, offset + 4);
        const frameStart = offset + 10;
        const frameEnd = frameStart + frameSize;
        if (frameSize <= 0 || frameEnd > tagEnd) break;

        handleId3Frame(out, frameId, b.subarray(frameStart, frameEnd));
        offset = frameEnd;
      }
    } else if (major === 2) {
      while (offset + 6 <= tagEnd) {
        if (b[offset] === 0) break;
        const frameId = ascii(b, offset, 3);
        const frameSize = (b[offset + 3] << 16) | (b[offset + 4] << 8) | b[offset + 5];
        const frameStart = offset + 6;
        const frameEnd = frameStart + frameSize;
        if (frameSize <= 0 || frameEnd > tagEnd) break;
        const mapped =
          frameId === "TT2" ? "TIT2" : frameId === "TP1" ? "TPE1" : frameId === "TAL" ? "TALB" : frameId === "TRK" ? "TRCK" : "";
        if (mapped) handleId3Frame(out, mapped, b.subarray(frameStart, frameEnd));
        offset = frameEnd;
      }
    }
  }

  // 粗略估算 CBR MP3 时长（前端 <audio> 加载后还会自动回填精确时长）
  const est = estimateMp3Duration(b, audioStart, totalSize);
  if (est && est > 0) out.duration = est;

  return out;
}

function handleId3Frame(out: ParsedAudioMeta, id: string, data: Uint8Array): void {
  if (data.length === 0) return;
  if (id === "TIT2") {
    const v = decodeId3Text(data);
    if (v) out.title = v;
  } else if (id === "TPE1") {
    const v = decodeId3Text(data);
    if (v) out.artist = v;
  } else if (id === "TALB") {
    const v = decodeId3Text(data);
    if (v) out.album = v;
  } else if (id === "TRCK") {
    const v = decodeId3Text(data);
    const n = parseInt(v.split("/")[0] ?? "", 10);
    if (Number.isFinite(n) && n > 0 && n < 1000) out.trackNo = n;
  } else if (id === "USLT" && !out.lyrics && data.length > 4) {
    const encoding = data[0];
    // 跳过 3 字节语言码 + 以 0 结尾的描述串
    let pos = 4;
    if (encoding === 1 || encoding === 2) {
      while (pos + 1 < data.length && !(data[pos] === 0 && data[pos + 1] === 0)) pos += 2;
      pos += 2;
    } else {
      while (pos < data.length && data[pos] !== 0) pos++;
      pos += 1;
    }
    if (pos < data.length) {
      const lyr = stripEnhancedLrcTags(decodeEncodedBytes(encoding, data.subarray(pos))).trim();
      if (lyr) out.lyrics = lyr;
    }
  } else if (id === "APIC" && !out.cover && data.length > 10) {
    const encoding = data[0];
    let pos = 1;
    // MIME 字符串（ASCII，0 结尾）
    while (pos < data.length && data[pos] !== 0) pos++;
    pos += 1; // 跳过 0
    pos += 1; // 跳过 picture type
    // 跳过描述串
    if (encoding === 1 || encoding === 2) {
      while (pos + 1 < data.length && !(data[pos] === 0 && data[pos + 1] === 0)) pos += 2;
      pos += 2;
    } else {
      while (pos < data.length && data[pos] !== 0) pos++;
      pos += 1;
    }
    if (pos < data.length) {
      const pic = data.subarray(pos);
      const ext = sniffGalleryExt(pic);
      if (ext) out.cover = { data: pic, ext };
    }
  }
}

function decodeId3Text(data: Uint8Array): string {
  if (data.length <= 1) return "";
  return decodeEncodedBytes(data[0], data.subarray(1)).replace(/\0+$/g, "").trim();
}

function decodeEncodedBytes(encoding: number, payload: Uint8Array): string {
  if (encoding === 0) {
    // ISO-8859-1 / 有时中文 MP3 误用 UTF-8 写入 encoding=0，优先尝试严格 UTF-8
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(payload);
    } catch {
      return new TextDecoder("latin1").decode(payload);
    }
  }
  if (encoding === 1) {
    // UTF-16 with BOM
    if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(payload.subarray(2));
    }
    if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(payload.subarray(2));
    }
    return new TextDecoder("utf-16le").decode(payload);
  }
  if (encoding === 2) {
    return new TextDecoder("utf-16be").decode(payload);
  }
  return new TextDecoder("utf-8").decode(payload);
}

const MPEG1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];

function estimateMp3Duration(b: Uint8Array, startOffset: number, totalSize: number): number | undefined {
  const searchLimit = Math.min(b.length - 4, startOffset + 16384);
  for (let i = Math.max(0, startOffset); i < searchLimit; i++) {
    if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) {
      const versionBits = (b[i + 1] >> 3) & 0x03;
      const layerBits = (b[i + 1] >> 1) & 0x03;
      const bitrateIdx = (b[i + 2] >> 4) & 0x0f;
      if (versionBits === 3 && layerBits === 1 && bitrateIdx > 0 && bitrateIdx < 15) {
        const kbps = MPEG1_L3_BITRATES[bitrateIdx];
        if (kbps > 0) {
          const audioBytes = Math.max(0, totalSize - i);
          return Math.round(((audioBytes * 8) / (kbps * 1000)) * 10) / 10;
        }
      }
    }
  }
  return undefined;
}

// ============================================================
// FLAC (fLaC metadata blocks)
// ============================================================
function parseFlac(b: Uint8Array): ParsedAudioMeta {
  const out: ParsedAudioMeta = {};
  if (b.length < 8 || ascii(b, 0, 4) !== "fLaC") return out;

  let offset = 4;
  while (offset + 4 <= b.length) {
    const header = b[offset];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const length = (b[offset + 1] << 16) | (b[offset + 2] << 8) | b[offset + 3];
    const blockStart = offset + 4;
    const blockEnd = blockStart + length;
    if (blockEnd > b.length) break;

    if (blockType === 0 && length >= 18) {
      // STREAMINFO: 采样率 20-bit + 声道 3-bit + 位深 5-bit + 总采样数 36-bit
      const sr = (b[blockStart + 10] << 12) | (b[blockStart + 11] << 4) | (b[blockStart + 12] >> 4);
      const samplesHi = b[blockStart + 13] & 0x0f;
      const samplesLo = readU32BE(b, blockStart + 14);
      const totalSamples = samplesHi * 4294967296 + samplesLo;
      if (sr > 0 && totalSamples > 0) {
        out.duration = Math.round((totalSamples / sr) * 10) / 10;
      }
    } else if (blockType === 4) {
      parseVorbisComments(b.subarray(blockStart, blockEnd), out);
    } else if (blockType === 6 && !out.cover) {
      parseFlacPicture(b.subarray(blockStart, blockEnd), out);
    }

    offset = blockEnd;
    if (isLast) break;
  }

  return out;
}

function parseVorbisComments(block: Uint8Array, out: ParsedAudioMeta): void {
  if (block.length < 8) return;
  let pos = 0;
  const vendorLen = readU32LE(block, pos);
  pos += 4 + vendorLen;
  if (pos + 4 > block.length) return;
  const count = readU32LE(block, pos);
  pos += 4;
  const decoder = new TextDecoder("utf-8");

  for (let i = 0; i < count && pos + 4 <= block.length; i++) {
    const len = readU32LE(block, pos);
    pos += 4;
    if (pos + len > block.length) break;
    const entry = decoder.decode(block.subarray(pos, pos + len));
    pos += len;
    const eq = entry.indexOf("=");
    if (eq === -1) continue;
    const key = entry.slice(0, eq).toUpperCase();
    const val = entry.slice(eq + 1).trim();
    if (!val) continue;
    if (key === "TITLE" && !out.title) out.title = val;
    else if ((key === "ARTIST" || key === "ALBUMARTIST") && !out.artist) out.artist = val;
    else if (key === "ALBUM" && !out.album) out.album = val;
    else if (key === "TRACKNUMBER" && !out.trackNo) {
      const n = parseInt(val.split("/")[0] ?? "", 10);
      if (Number.isFinite(n) && n > 0 && n < 1000) out.trackNo = n;
    } else if ((key === "LYRICS" || key === "UNSYNCEDLYRICS") && !out.lyrics) {
      out.lyrics = stripEnhancedLrcTags(val).trim();
    }
  }
}

function parseFlacPicture(block: Uint8Array, out: ParsedAudioMeta): void {
  if (block.length < 32) return;
  let pos = 4; // picture type
  const mimeLen = readU32BE(block, pos);
  pos += 4 + mimeLen;
  if (pos + 4 > block.length) return;
  const descLen = readU32BE(block, pos);
  pos += 4 + descLen + 16; // width/height/depth/colors (16 bytes)
  if (pos + 4 > block.length) return;
  const dataLen = readU32BE(block, pos);
  pos += 4;
  if (dataLen > 0 && pos + dataLen <= block.length) {
    const pic = block.subarray(pos, pos + dataLen);
    const ext = sniffGalleryExt(pic);
    if (ext) out.cover = { data: pic, ext };
  }
}

// ============================================================
// MP4 / M4A (ISO BMFF atoms)
// ============================================================
function parseMp4(b: Uint8Array): ParsedAudioMeta {
  const out: ParsedAudioMeta = {};
  walkMp4Atoms(b, 0, b.length, out, 0);
  return out;
}

const MP4_CONTAINERS = new Set(["moov", "udta", "meta", "ilst"]);

function walkMp4Atoms(b: Uint8Array, start: number, end: number, out: ParsedAudioMeta, depth: number): void {
  if (depth > 6) return;
  let pos = start;
  while (pos + 8 <= end) {
    let size = readU32BE(b, pos);
    const type = ascii(b, pos + 4, 4);
    let headerLen = 8;
    if (size === 1 && pos + 16 <= end) {
      const hi = readU32BE(b, pos + 8);
      const lo = readU32BE(b, pos + 12);
      size = hi * 4294967296 + lo;
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerLen || pos + size > end) break;

    const payloadStart = pos + headerLen;
    const payloadEnd = pos + size;

    if (type === "mvhd" && payloadEnd - payloadStart >= 20) {
      const version = b[payloadStart];
      if (version === 0) {
        const timescale = readU32BE(b, payloadStart + 12);
        const dur = readU32BE(b, payloadStart + 16);
        if (timescale > 0 && dur > 0) out.duration = Math.round((dur / timescale) * 10) / 10;
      } else if (version === 1 && payloadEnd - payloadStart >= 32) {
        const timescale = readU32BE(b, payloadStart + 20);
        const durHi = readU32BE(b, payloadStart + 24);
        const durLo = readU32BE(b, payloadStart + 28);
        const dur = durHi * 4294967296 + durLo;
        if (timescale > 0 && dur > 0) out.duration = Math.round((dur / timescale) * 10) / 10;
      }
    } else if (MP4_CONTAINERS.has(type)) {
      // 'meta' 是 FullBox，含 4 字节 version+flags
      const childStart = type === "meta" ? payloadStart + 4 : payloadStart;
      walkMp4Atoms(b, childStart, payloadEnd, out, depth + 1);
    } else if (depth >= 3) {
      // ilst 子项：©nam, ©ART, ©alb, trkn, ©lyr, covr
      const dataPayload = findMp4DataAtom(b, payloadStart, payloadEnd);
      if (dataPayload) {
        const rawBytes = b.subarray(pos + 4, pos + 8);
        const isCopy = rawBytes[0] === 0xa9;
        const suffix = ascii(b, pos + 5, 3);
        if (isCopy && suffix === "nam" && !out.title) {
          out.title = new TextDecoder("utf-8").decode(dataPayload).trim();
        } else if (isCopy && suffix === "ART" && !out.artist) {
          out.artist = new TextDecoder("utf-8").decode(dataPayload).trim();
        } else if (isCopy && suffix === "alb" && !out.album) {
          out.album = new TextDecoder("utf-8").decode(dataPayload).trim();
        } else if (isCopy && suffix === "lyr" && !out.lyrics) {
          out.lyrics = stripEnhancedLrcTags(new TextDecoder("utf-8").decode(dataPayload)).trim();
        } else if (type === "trkn" && dataPayload.length >= 4 && !out.trackNo) {
          const n = (dataPayload[2] << 8) | dataPayload[3];
          if (n > 0 && n < 1000) out.trackNo = n;
        } else if (type === "covr" && !out.cover) {
          const ext = sniffGalleryExt(dataPayload);
          if (ext) out.cover = { data: dataPayload, ext };
        }
      }
    }

    pos += size;
  }
}

function findMp4DataAtom(b: Uint8Array, start: number, end: number): Uint8Array | null {
  let pos = start;
  while (pos + 16 <= end) {
    const size = readU32BE(b, pos);
    const type = ascii(b, pos + 4, 4);
    if (size < 16 || pos + size > end) break;
    if (type === "data") {
      return b.subarray(pos + 16, pos + size);
    }
    pos += size;
  }
  return null;
}

// ============================================================
// WAV (RIFF fmt + data)
// ============================================================
function parseWav(b: Uint8Array): ParsedAudioMeta {
  const out: ParsedAudioMeta = {};
  if (b.length < 44 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WAVE") return out;

  let byteRate = 0;
  let dataSize = 0;
  let pos = 12;
  while (pos + 8 <= b.length) {
    const id = ascii(b, pos, 4);
    const size = readU32LE(b, pos + 4);
    if (id === "fmt " && pos + 8 + 16 <= b.length) {
      byteRate = readU32LE(b, pos + 8 + 8);
    } else if (id === "data") {
      dataSize = size;
      break;
    }
    pos += 8 + size + (size % 2);
  }
  if (byteRate > 0 && dataSize > 0) {
    out.duration = Math.round((dataSize / byteRate) * 10) / 10;
  }
  return out;
}

// ============================================================
// OGG / OPUS (Vorbis Comment / OpusTags)
// ============================================================
function parseOgg(b: Uint8Array): ParsedAudioMeta {
  const out: ParsedAudioMeta = {};
  if (b.length < 64 || ascii(b, 0, 4) !== "OggS") return out;
  // 查找 Vorbis comment 头部 "\x03vorbis" 或 "OpusTags"
  const limit = Math.min(b.length - 16, 65536);
  for (let i = 0; i < limit; i++) {
    if (
      b[i] === 0x03 &&
      b[i + 1] === 0x76 &&
      b[i + 2] === 0x6f &&
      b[i + 3] === 0x72 &&
      b[i + 4] === 0x62 &&
      b[i + 5] === 0x69 &&
      b[i + 6] === 0x73
    ) {
      parseVorbisComments(b.subarray(i + 7), out);
      break;
    }
    if (
      b[i] === 0x4f &&
      b[i + 1] === 0x70 &&
      b[i + 2] === 0x75 &&
      b[i + 3] === 0x73 &&
      b[i + 4] === 0x54 &&
      b[i + 5] === 0x61 &&
      b[i + 6] === 0x67 &&
      b[i + 7] === 0x73
    ) {
      parseVorbisComments(b.subarray(i + 8), out);
      break;
    }
  }
  return out;
}

// ============================================================
// 二进制小工具
// ============================================================
function ascii(b: Uint8Array, offset: number, len: number): string {
  let s = "";
  for (let i = 0; i < len && offset + i < b.length; i++) {
    s += String.fromCharCode(b[offset + i]);
  }
  return s;
}

function readU32BE(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function readU32LE(b: Uint8Array, i: number): number {
  return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
}

function readSyncSafe32(b: Uint8Array, i: number): number {
  return ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
}
