import { deflateRawSync, inflateRawSync } from "node:zlib";

/**
 * 极简 ZIP 读写 —— 备份导出/导入用，零第三方依赖。
 *
 * 写：每个条目在 store / deflate(raw) 中取更小者；文件名按 UTF-8 标志写出。
 * 读：EOCD → 中央目录 → 本地头解压（store 或 inflateRaw），CRC32 全量校验。
 * 不支持 zip64 / 加密 / 跨盘 —— 个人数据目录规模远不需要。
 */

export interface ZipEntry {
  /** zip 内相对路径，POSIX 风格（导出时相对 data/） */
  path: string;
  data: Buffer;
  mtime?: Date;
}

export interface ParsedZipEntry {
  path: string;
  data: Buffer;
}

/* ---------------- CRC32 ---------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------------- 写 ---------------- */

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const FLAG_UTF8 = 0x0800;

/** DOS 时间（本地时区）：2 秒粒度 */
function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear());
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export function buildZip(entries: ZipEntry[]): Buffer {
  if (entries.length > 0xffff) throw new Error("zip 条目过多（> 65535），不支持 zip64");

  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    if (!entry.path || entry.path.includes("\\")) {
      throw new Error(`zip 内路径非法：${entry.path}`);
    }
    const name = Buffer.from(entry.path, "utf8");
    const deflated = entry.data.length > 0 ? deflateRawSync(entry.data, { level: 6 }) : entry.data;
    const useDeflate = deflated.length < entry.data.length;
    const payload = useDeflate ? deflated : entry.data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(entry.data);
    const { time, date } = dosDateTime(entry.mtime ?? new Date());

    if (offset + payload.length + name.length + 76 > 0xffffffff) {
      throw new Error("zip 总量超过 4GB，不支持 zip64");
    }

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(SIG_LOCAL, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(FLAG_UTF8, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra len
    name.copy(local, 30);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(SIG_CENTRAL, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(FLAG_UTF8, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);

    locals.push(local, payload);
    centrals.push(central);
    offset += local.length + payload.length;
  }

  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4); // disk
  eocd.writeUInt16LE(0, 6); // cd start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len
  return Buffer.concat([...locals, cd, eocd]);
}

/* ---------------- 读 ---------------- */

export function parseZip(buf: Buffer): ParsedZipEntry[] {
  if (buf.length < 22) throw new Error("不是有效的 zip 文件（内容过短）");

  // 从尾部向前找 EOCD（允许注释最长 65535 字节）
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen <= buf.length) {
        eocd = i;
        break;
      }
    }
  }
  if (eocd === -1) throw new Error("不是有效的 zip 文件（未找到目录结尾记录）");

  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset + cdSize > eocd) throw new Error("zip 中央目录损坏");

  const out: ParsedZipEntry[] = [];
  let pos = cdOffset;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== SIG_CENTRAL) {
      throw new Error("zip 中央目录损坏");
    }
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    // zip64 指示值（0xFFFFFFFF）不支持
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error("不支持 zip64 格式的备份文件");
    }
    const name = buf.slice(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue; // 目录条目

    // 本地头
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== SIG_LOCAL) {
      throw new Error(`zip 条目损坏：${name}`);
    }
    const lnameLen = buf.readUInt16LE(localOffset + 26);
    const lextraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lnameLen + lextraLen;
    const payload = buf.slice(dataStart, dataStart + compSize);

    let data: Buffer;
    if (method === 0) {
      data = payload;
    } else if (method === 8) {
      try {
        data = inflateRawSync(payload);
      } catch {
        throw new Error(`zip 条目解压失败：${name}`);
      }
    } else {
      throw new Error(`zip 条目使用了不支持的压缩方式（${method}）：${name}`);
    }

    if (data.length !== uncompSize) throw new Error(`zip 条目大小不匹配：${name}`);
    if (crc32(data) !== crc) throw new Error(`zip 条目校验失败：${name}`);
    out.push({ path: name, data });
  }
  return out;
}
