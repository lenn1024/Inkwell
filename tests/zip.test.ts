import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { buildZip, crc32, parseZip } from "../src/lib/zip";

describe("crc32", () => {
  it("空数据 = 0", () => {
    expect(crc32(Buffer.alloc(0))).toBe(0);
  });

  it("已知向量：\"123456789\" = 0xCBF43926", () => {
    expect(crc32(Buffer.from("123456789", "ascii"))).toBe(0xcbf43926);
  });
});

describe("buildZip / parseZip 往返", () => {
  it("store 与 deflate 都能无损往返", () => {
    // 不可压内容（倾向 store）+ 高度可压内容（倾向 deflate）
    const random = Buffer.alloc(2048);
    for (let i = 0; i < random.length; i++) random[i] = (i * 31 + 7) & 0xff;
    const compressible = Buffer.from("墨池 ".repeat(500), "utf8");
    const entries = [
      { path: "app.db", data: random },
      { path: "content/notes/首页.md", data: Buffer.from("---\ntitle: 首页\n---\n\n你好，墨池。", "utf8") },
      { path: "content/notes/卡片盒.md", data: compressible },
    ];
    const zip = buildZip(entries);
    const parsed = parseZip(zip);
    expect(parsed.map((e) => e.path)).toEqual([
      "app.db",
      "content/notes/首页.md",
      "content/notes/卡片盒.md",
    ]);
    expect(parsed[0].data.equals(random)).toBe(true);
    expect(parsed[2].data.equals(compressible)).toBe(true);
    expect(parsed[1].data.toString("utf8")).toContain("你好，墨池。");
  });

  it("空文件条目往返", () => {
    const zip = buildZip([{ path: "empty.txt", data: Buffer.alloc(0) }]);
    const parsed = parseZip(zip);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].data.length).toBe(0);
  });

  it("目录条目（尾部 /）在读侧被跳过", () => {
    // 手工构造：一个目录条目 + 一个文件条目
    const file = Buffer.from("hello", "utf8");
    const dirName = Buffer.from("dir/", "utf8");
    const fileName = Buffer.from("dir/a.txt", "utf8");
    const fileZip = buildZip([{ path: "dir/a.txt", data: file }]);
    // 在 fileZip 的中央目录前面插入一个目录条目太繁琐——直接构造一个只含目录条目的 zip，
    // 验证读侧跳过即可
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    const mk = (name: Buffer) => {
      const crc = crc32(Buffer.alloc(0));
      const local = Buffer.alloc(30 + name.length);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0x0800, 6);
      local.writeUInt16LE(0, 8);
      local.writeUInt16LE(0, 10);
      local.writeUInt16LE(0, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(0, 18);
      local.writeUInt32LE(0, 22);
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(0, 28);
      name.copy(local, 30);
      const central = Buffer.alloc(46 + name.length);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0x0800, 8);
      central.writeUInt16LE(0, 10);
      central.writeUInt16LE(0, 12);
      central.writeUInt16LE(0, 14);
      central.writeUInt32LE(crc, 16);
      central.writeUInt32LE(0, 20);
      central.writeUInt32LE(0, 24);
      central.writeUInt16LE(name.length, 28);
      central.writeUInt16LE(0, 30);
      central.writeUInt16LE(0, 32);
      central.writeUInt16LE(0, 34);
      central.writeUInt16LE(0, 36);
      central.writeUInt32LE(0, 38);
      central.writeUInt32LE(offset, 42);
      name.copy(central, 46);
      locals.push(local);
      centrals.push(central);
      offset += local.length;
    };
    mk(dirName);
    mk(fileName);
    void fileZip;
    const cd = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(2, 8);
    eocd.writeUInt16LE(2, 10);
    eocd.writeUInt32LE(cd.length, 12);
    eocd.writeUInt32LE(offset, 16);
    const zip = Buffer.concat([...locals, cd, eocd]);
    const parsed = parseZip(zip);
    expect(parsed.map((e) => e.path)).toEqual(["dir/a.txt"]);
  });

  it("读外部（deflate raw）条目", () => {
    const raw = Buffer.from("外部压缩的数据外部压缩的数据", "utf8");
    const comp = deflateRawSync(raw, { level: 9 });
    const name = Buffer.from("x.bin", "utf8");
    const crc = crc32(raw);
    const local = Buffer.alloc(30 + name.length + comp.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    comp.copy(local, 30 + name.length);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(0, 42);
    name.copy(central, 46);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(central.length, 12);
    eocd.writeUInt32LE(local.length, 16);
    const zip = Buffer.concat([local, central, eocd]);
    const parsed = parseZip(zip);
    expect(parsed[0].data.toString("utf8")).toBe("外部压缩的数据外部压缩的数据");
  });

  it("损坏（CRC 不匹配）抛错", () => {
    const zip = Buffer.from(buildZip([{ path: "a.txt", data: Buffer.from("数据数据数据", "utf8") }]));
    // 翻转压缩数据区的一个字节（本地头 30 + 名 5 = 35 起）
    zip[40] ^= 0xff;
    expect(() => parseZip(zip)).toThrow(/校验失败|解压失败|不匹配|损坏/);
  });

  it("截断文件抛错", () => {
    const zip = buildZip([{ path: "a.txt", data: Buffer.from("x") }]);
    expect(() => parseZip(zip.slice(0, 10))).toThrow();
    expect(() => parseZip(Buffer.alloc(64, 0))).toThrow();
  });

  it("写侧拒绝反斜杠路径", () => {
    expect(() => buildZip([{ path: "a\\b.txt", data: Buffer.from("x") }])).toThrow(/路径非法/);
  });
});
