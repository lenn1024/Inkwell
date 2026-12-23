import { describe, expect, it } from "vitest";
import { IMAGE_MIME_EXT, MAX_IMAGE_BYTES, imageExtForMime, sniffImageExt } from "../src/lib/image-upload";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

describe("imageExtForMime（白名单）", () => {
  it("四种位图 MIME 映射到扩展名", () => {
    expect(imageExtForMime("image/png")).toBe(".png");
    expect(imageExtForMime("image/jpeg")).toBe(".jpg");
    expect(imageExtForMime("image/webp")).toBe(".webp");
    expect(imageExtForMime("image/gif")).toBe(".gif");
  });

  it("拒绝 SVG / 可执行 / 未知类型", () => {
    expect(imageExtForMime("image/svg+xml")).toBeNull();
    expect(imageExtForMime("text/html")).toBeNull();
    expect(imageExtForMime("application/octet-stream")).toBeNull();
    expect(imageExtForMime("")).toBeNull();
  });
});

describe("sniffImageExt（魔数）", () => {
  it("识别 PNG / JPEG / GIF / WebP", () => {
    expect(sniffImageExt(PNG)).toBe(".png");
    expect(sniffImageExt(JPEG)).toBe(".jpg");
    expect(sniffImageExt(GIF)).toBe(".gif");
    expect(sniffImageExt(WEBP)).toBe(".webp");
  });

  it("非图片 / 过短输入返回 null", () => {
    expect(sniffImageExt(new TextEncoder().encode("<html>hello</html>"))).toBeNull();
    expect(sniffImageExt(new Uint8Array())).toBeNull();
    expect(sniffImageExt(new Uint8Array([0x89, 0x50]))).toBeNull();
  });

  it("GIF87a 也识别", () => {
    expect(sniffImageExt(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]))).toBe(".gif");
  });
});

describe("常量", () => {
  it("上限 10MB、白名单四类", () => {
    expect(MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    expect(Object.keys(IMAGE_MIME_EXT)).toHaveLength(4);
  });
});
