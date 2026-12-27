import { describe, expect, it } from "vitest";
import {
  isMeaningfulAlbumName,
  normalizeMusicText,
  scoreCoverCandidate,
  toArabicNumeralVariant,
  upgradeItunesArtworkUrl,
} from "../src/lib/cover-fetch";

describe("cover-fetch helpers", () => {
  it("filters generic folder/placeholder album names", () => {
    expect(isMeaningfulAlbumName("")).toBe(false);
    expect(isMeaningfulAlbumName("未分类专辑")).toBe(false);
    expect(isMeaningfulAlbumName("Music")).toBe(false);
    expect(isMeaningfulAlbumName("本地导入曲库")).toBe(false);
    expect(isMeaningfulAlbumName("魔杰座")).toBe(true);
    expect(isMeaningfulAlbumName("Random Access Memories")).toBe(true);
  });

  it("upgrades iTunes 100x100 artwork URLs to 600x600 HD", () => {
    expect(
      upgradeItunesArtworkUrl("https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/100x100bb.jpg"),
    ).toBe("https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/600x600bb.jpg");
  });

  it("normalizes Simplified/Traditional Chinese and Chinese numerals", () => {
    expect(normalizeMusicText("十一月的萧邦")).toBe(normalizeMusicText("11月的蕭邦"));
    expect(normalizeMusicText("周杰伦")).toBe(normalizeMusicText("周杰倫"));
    expect(normalizeMusicText("发如雪")).toBe(normalizeMusicText("髮如雪"));
    expect(toArabicNumeralVariant("十一月的萧邦")).toBe("11月的萧邦");
  });

  it("rejects knock-off piano covers and wrong-artist covers in favor of authentic studio albums", () => {
    const q1 = { album: "十一月的萧邦", artist: "周杰伦", title: "夜曲" };
    const official = scoreCoverCandidate(q1, { album: "11月的蕭邦", artist: "周杰倫", title: "夜曲" });
    const pianoCover = scoreCoverCandidate(q1, { album: "周杰伦 Piano Cover", artist: "某钢琴手", title: "夜曲 (钢琴版)" });
    expect(official).toBeGreaterThan(100);
    expect(pianoCover).toBeLessThan(0);

    const q2 = { album: "七里香", artist: "周杰伦", title: "七里香" };
    const realQlx = scoreCoverCandidate(q2, { album: "七里香", artist: "周杰伦", title: "七里香" });
    const randomCover = scoreCoverCandidate(q2, { album: "七里香", artist: "小明", title: "七里香" });
    expect(realQlx).toBeGreaterThan(100);
    expect(randomCover).toBeLessThan(48);
  });
});
