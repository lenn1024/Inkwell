import { describe, expect, it } from "vitest";
import {
  clampPlaybackTime,
  parseSavedPlayback,
  pickNewerPlayback,
} from "@/lib/music-playback";

describe("music-playback", () => {
  it("clamps negative, NaN, and end-of-track playback times", () => {
    expect(clampPlaybackTime(-5, 200)).toBe(0);
    expect(clampPlaybackTime(Number.NaN, 200)).toBe(0);
    expect(clampPlaybackTime(84.36, 200)).toBe(84.4);
    // 距曲尾不足 1.5s 归零，避免下次打开卡在最后 0.1 秒
    expect(clampPlaybackTime(199.2, 200)).toBe(0);
    expect(clampPlaybackTime(210, 200)).toBe(0);
    // 未知时长时保留合理正值
    expect(clampPlaybackTime(42.14, 0)).toBe(42.1);
  });

  it("parses valid playback JSON and rejects malformed payloads", () => {
    expect(parseSavedPlayback(null)).toBeNull();
    expect(parseSavedPlayback("")).toBeNull();
    expect(parseSavedPlayback("not-json")).toBeNull();
    expect(parseSavedPlayback(JSON.stringify({ trackId: "" }))).toBeNull();

    expect(
      parseSavedPlayback(
        JSON.stringify({
          trackId: "track-42",
          currentTime: 93.45,
          duration: 245.2,
          updatedAt: 1700000000000,
        }),
      ),
    ).toEqual({
      trackId: "track-42",
      currentTime: 93.5,
      duration: 245.2,
      updatedAt: 1700000000000,
    });
  });

  it("picks the newer record between server SQLite and browser localStorage", () => {
    const older = { trackId: "a", currentTime: 20, duration: 200, updatedAt: 1000 };
    const newer = { trackId: "b", currentTime: 88, duration: 210, updatedAt: 2000 };

    expect(pickNewerPlayback(older, newer)).toEqual(newer);
    expect(pickNewerPlayback(newer, older)).toEqual(newer);
    expect(pickNewerPlayback(older, null)).toEqual(older);
    expect(pickNewerPlayback(null, newer)).toEqual(newer);
    expect(pickNewerPlayback(null, null)).toBeNull();
  });
});
