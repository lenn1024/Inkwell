import { describe, expect, it } from "vitest";
import {
  defaultImageTitle,
  formatAspectRatio,
  formatFileSize,
  getOrientation,
  parsePalette,
  readImageDimensions,
  sniffGalleryExt,
} from "@/lib/gallery-core";

describe("gallery-core", () => {
  it("sniffs PNG/GIF/WebP/JPEG headers and parses pixel dimensions", () => {
    // 24-byte minimal PNG header with width=1920 (0x00000780), height=1080 (0x00000438)
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0x00, 0x00, 0x07, 0x80], 16);
    png.set([0x00, 0x00, 0x04, 0x38], 20);
    expect(sniffGalleryExt(png)).toBe(".png");
    expect(readImageDimensions(png)).toEqual({ width: 1920, height: 1080 });

    // 10-byte minimal GIF89a header with width=640 (LE), height=480 (LE)
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x80, 0x02, 0xe0, 0x01]);
    expect(sniffGalleryExt(gif)).toBe(".gif");
    expect(readImageDimensions(gif)).toEqual({ width: 640, height: 480 });
  });

  it("classifies orientations and formats aspect ratios", () => {
    expect(getOrientation(1920, 1080)).toBe("landscape");
    expect(getOrientation(1080, 1920)).toBe("portrait");
    expect(getOrientation(1000, 1000)).toBe("square");
    expect(formatAspectRatio(1920, 1080)).toBe("16:9");
    expect(formatAspectRatio(1200, 900)).toBe("4:3");
    expect(formatAspectRatio(1000, 1000)).toBe("1:1");
  });

  it("parses palette safely and formats file sizes & default titles", () => {
    expect(parsePalette('["#1a2b3c","#ZZZ","#ffffff"]')).toEqual(["#1a2b3c", "#ffffff"]);
    expect(parsePalette("bad json")).toEqual([]);
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(3 * 1024 * 1024)).toBe("3.00 MB");
    expect(defaultImageTitle("https://example.com/images/kyoto_sunset-01.webp?w=1200")).toBe(
      "kyoto sunset 01",
    );
  });
});
