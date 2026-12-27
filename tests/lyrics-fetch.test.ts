import { describe, expect, it } from "vitest";
import {
  cleanSearchTerm,
  isValidLyricsText,
  mergeBilingualLrc,
  scoreLyricsCandidate,
} from "../src/lib/lyrics-fetch";

describe("lyrics-fetch helpers", () => {
  it("cleans noisy format/version suffixes from track titles", () => {
    expect(cleanSearchTerm("稻香 [FLAC]")).toBe("稻香");
    expect(cleanSearchTerm("Shape of You (Official Video) feat. Someone")).toBe("Shape of You");
    expect(cleanSearchTerm("晴天【无损音质】")).toBe("晴天");
    expect(cleanSearchTerm("Bohemian Rhapsody (Remastered 2011)")).toBe("Bohemian Rhapsody");
  });

  it("validates lyric text and rejects empty or instrumental placeholders", () => {
    expect(isValidLyricsText("")).toBe(false);
    expect(isValidLyricsText("[00:00.00]纯音乐，请欣赏")).toBe(false);
    expect(isValidLyricsText("[00:00.00]纯音乐")).toBe(false);
    expect(isValidLyricsText("[00:12.40]对这个世界如果你有太多的抱怨")).toBe(true);
  });

  it("scores synced and exact metadata + duration candidates higher", () => {
    const query = { title: "稻香", artist: "周杰伦", duration: 223 };
    const exactSynced = scoreLyricsCandidate(query, {
      title: "稻香",
      artist: "周杰伦",
      duration: 223.4,
      synced: true,
    });
    const wrongDurationPlain = scoreLyricsCandidate(query, {
      title: "稻香 (Live)",
      artist: "群星",
      duration: 310,
      synced: false,
    });
    expect(exactSynced).toBeGreaterThan(wrongDurationPlain + 50);
  });

  it("merges bilingual LRC only when primary is non-CJK and translation is CJK", () => {
    const en = "[00:10.00]Hello world\n[00:15.50]Good night";
    const zh = "[00:10.05]你好世界\n[00:15.50]晚安";
    const merged = mergeBilingualLrc(en, zh);
    expect(merged).toContain("[00:10.00]Hello world · 你好世界");
    expect(merged).toContain("[00:15.50]Good night · 晚安");

    // 原词已经是中文时不重复拼接
    const alreadyZh = "[00:10.00]笑一个吧功成名就不是目的";
    expect(mergeBilingualLrc(alreadyZh, zh)).toBe(alreadyZh);
  });
});
