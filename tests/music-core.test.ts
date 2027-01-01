import { describe, expect, it } from "vitest";
import {
  findActiveLyricIndex,
  formatDuration,
  generateWaveformBars,
  getAudioExtInfo,
  isSupportedAudioFile,
  parseAudioFilename,
  parseLrcLyrics,
  resolveTrackPalette,
  stripEnhancedLrcTags,
} from "../src/lib/music-core";
import { parseAudioBufferMetadata } from "../src/lib/music-tags";

describe("music-core", () => {
  it("recognizes supported audio formats", () => {
    expect(isSupportedAudioFile("song.mp3")).toBe(true);
    expect(isSupportedAudioFile("Track.FLAC")).toBe(true);
    expect(isSupportedAudioFile("beat.wav")).toBe(true);
    expect(isSupportedAudioFile("voice.m4a")).toBe(true);
    expect(isSupportedAudioFile("ambient.ogg")).toBe(true);
    expect(isSupportedAudioFile("notes.md")).toBe(false);
    expect(getAudioExtInfo("demo.opus")).toEqual({
      ext: ".opus",
      mime: "audio/opus",
      format: "OPUS",
    });
  });

  it("parses track number, artist, and title from filenames", () => {
    expect(parseAudioFilename("01 - 坂本龙一 - Merry Christmas Mr. Lawrence.flac")).toEqual({
      trackNo: 1,
      artist: "坂本龙一",
      title: "Merry Christmas Mr. Lawrence",
    });
    expect(parseAudioFilename("07. 夜曲.mp3")).toEqual({
      trackNo: 7,
      artist: "",
      title: "夜曲",
    });
    expect(parseAudioFilename("Nujabes — Feather.mp3")).toEqual({
      trackNo: null,
      artist: "Nujabes",
      title: "Feather",
    });
    // 年份不被误判为曲目序号
    expect(parseAudioFilename("2025 - Spring Rain.wav")).toEqual({
      trackNo: null,
      artist: "2025",
      title: "Spring Rain",
    });
  });

  it("parses LRC synced lyrics including multi-timestamp lines", () => {
    const lrc = `
[ti:测试曲]
[00:10.50]第一句
[00:20.00][01:05.25]重复副歌
[00:15.20]第二句
`;
    const parsed = parseLrcLyrics(lrc);
    expect(parsed).toEqual([
      { time: 10.5, text: "第一句" },
      { time: 15.2, text: "第二句" },
      { time: 20, text: "重复副歌" },
      { time: 65.25, text: "重复副歌" },
    ]);
    expect(findActiveLyricIndex(parsed, 5)).toBe(-1);
    expect(findActiveLyricIndex(parsed, 11)).toBe(0);
    expect(findActiveLyricIndex(parsed, 15.2)).toBe(1);
    expect(findActiveLyricIndex(parsed, 70)).toBe(3);
  });

  it("strips enhanced LRC word-level timestamps cleanly", () => {
    const elrc =
      "[00:00.00]<00:00.000>青<00:00.366>花<00:00.732>瓷<00:01.098>\n[00:21.98]<00:21.980>素<00:22.200>胚<00:22.500>勾<00:22.800>勒出青花";
    expect(stripEnhancedLrcTags(elrc)).toBe("[00:00.00]青花瓷\n[00:21.98]素胚勾勒出青花");
    expect(parseLrcLyrics(elrc)).toEqual([
      { time: 0, text: "青花瓷" },
      { time: 21.98, text: "素胚勾勒出青花" },
    ]);
  });

  it("formats durations cleanly", () => {
    expect(formatDuration(null)).toBe("--:--");
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3661)).toBe("1:01:01");
  });

  it("generates deterministic waveform bars and harmonic palettes", () => {
    const w1 = generateWaveformBars("track-a", 40);
    const w2 = generateWaveformBars("track-a", 40);
    expect(w1).toEqual(w2);
    expect(w1).toHaveLength(40);
    expect(w1.every((v) => v >= 0.16 && v <= 1)).toBe(true);

    const stored = resolveTrackPalette({
      id: "1",
      title: "A",
      artist: "B",
      dominant_color: "#112233",
      palette: JSON.stringify(["#112233", "#445566", "#778899"]),
    });
    expect(stored).toEqual(["#112233", "#445566", "#778899"]);

    const fallback = resolveTrackPalette({
      id: "2",
      title: "Rain",
      artist: "LoFi",
      dominant_color: null,
      palette: "[]",
    });
    expect(fallback).toHaveLength(3);
    expect(fallback.every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
  });
});

describe("music-tags binary parser", () => {
  it("reads WAV duration from RIFF fmt + data chunks", () => {
    // 构造最小合法 WAV 头：44100Hz stereo 16-bit => byteRate = 176400 bytes/sec, 2s => dataSize = 352800
    const buf = new Uint8Array(44);
    const view = new DataView(buf.buffer);
    buf.set(Buffer.from("RIFF"), 0);
    view.setUint32(4, 36 + 352800, true);
    buf.set(Buffer.from("WAVE"), 8);
    buf.set(Buffer.from("fmt "), 12);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 2, true); // stereo
    view.setUint32(24, 44100, true);
    view.setUint32(28, 176400, true); // byteRate
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    buf.set(Buffer.from("data"), 36);
    view.setUint32(40, 352800, true);

    const meta = parseAudioBufferMetadata(buf, ".wav");
    expect(meta.duration).toBe(2);
  });

  it("reads ID3v2.3 UTF-8 / UTF-16 frames from MP3 header", () => {
    const titleBytes = Buffer.concat([Buffer.from([0x03]), Buffer.from("晴天", "utf8")]);
    const artistBytes = Buffer.concat([Buffer.from([0x03]), Buffer.from("周杰伦", "utf8")]);

    const makeFrame = (id: string, payload: Buffer) => {
      const h = Buffer.alloc(10);
      h.write(id, 0, 4, "ascii");
      h.writeUInt32BE(payload.length, 4);
      return Buffer.concat([h, payload]);
    };

    const body = Buffer.concat([makeFrame("TIT2", titleBytes), makeFrame("TPE1", artistBytes)]);
    const header = Buffer.alloc(10);
    header.write("ID3", 0, 3, "ascii");
    header[3] = 3; // v2.3
    header[4] = 0;
    header[5] = 0;
    // syncsafe size (< 128)
    header[9] = body.length;

    const full = Buffer.concat([header, body]);
    const meta = parseAudioBufferMetadata(new Uint8Array(full), ".mp3");
    expect(meta.title).toBe("晴天");
    expect(meta.artist).toBe("周杰伦");
  });
});
