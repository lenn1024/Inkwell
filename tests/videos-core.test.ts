import { describe, expect, it } from "vitest";
import {
  calcWatchProgress,
  cleanVideoTitle,
  formatResolutionBadge,
  formatVideoSize,
  getVideoExtInfo,
  isInProgressVideo,
  isSupportedVideoFile,
  needsServerTranscode,
  srtToWebVtt,
  videoPosterHref,
  videoStreamHref,
  videoSubtitleHref,
} from "@/lib/videos-core";

describe("videos-core", () => {
  it("recognizes supported video extensions case-insensitively", () => {
    expect(isSupportedVideoFile("movie.mp4")).toBe(true);
    expect(isSupportedVideoFile("clip.MOV")).toBe(true);
    expect(isSupportedVideoFile("show.mkv")).toBe(true);
    expect(isSupportedVideoFile("web.webm")).toBe(true);
    expect(isSupportedVideoFile("classic.rmvb")).toBe(true);
    expect(isSupportedVideoFile("old.RM")).toBe(true);
    expect(isSupportedVideoFile("legacy.wmv")).toBe(true);
    expect(isSupportedVideoFile("clip.flv")).toBe(true);
    expect(isSupportedVideoFile("doc.pdf")).toBe(false);
    expect(isSupportedVideoFile("noext")).toBe(false);

    expect(getVideoExtInfo("Demo.M4V")).toEqual({
      ext: ".m4v",
      mime: "video/mp4",
      format: "M4V",
    });
    expect(getVideoExtInfo("Film.RMVB")).toEqual({
      ext: ".rmvb",
      mime: "application/vnd.rn-realmedia-vbr",
      format: "RMVB",
    });

    expect(needsServerTranscode("RMVB")).toBe(true);
    expect(needsServerTranscode("movie.rmvb")).toBe(true);
    expect(needsServerTranscode("movie.rm")).toBe(true);
    expect(needsServerTranscode("movie.mp4")).toBe(false);
    expect(needsServerTranscode("MP4")).toBe(false);
  });

  it("cleans video filenames into display titles", () => {
    expect(cleanVideoTitle("/Users/demo/Interstellar.2014.4K_HDR.mp4")).toBe("Interstellar 2014 4K HDR");
    expect(cleanVideoTitle("C:\\Videos\\纪录片_第一集.mkv")).toBe("纪录片 第一集");
    expect(cleanVideoTitle(".mp4")).toBe("未命名视频");
  });

  it("formats resolution badges accurately", () => {
    expect(formatResolutionBadge(3840, 2160)).toBe("4K");
    expect(formatResolutionBadge(2160, 3840)).toBe("4K");
    expect(formatResolutionBadge(2560, 1440)).toBe("2K");
    expect(formatResolutionBadge(1920, 1080)).toBe("1080P");
    expect(formatResolutionBadge(1280, 720)).toBe("720P");
    expect(formatResolutionBadge(854, 480)).toBe("854×480");
    expect(formatResolutionBadge(null, 1080)).toBeNull();
  });

  it("computes watch progress and continue-watching state", () => {
    expect(calcWatchProgress(0, 100)).toBe(0);
    expect(calcWatchProgress(50, 200)).toBe(25);
    expect(calcWatchProgress(250, 200)).toBe(100);
    expect(calcWatchProgress(30, null)).toBe(0);

    expect(isInProgressVideo({ last_position: 2.5, duration: 120 })).toBe(false);
    expect(isInProgressVideo({ last_position: 10, duration: 120 })).toBe(true);
    expect(isInProgressVideo({ last_position: 118, duration: 120 })).toBe(false);
    expect(isInProgressVideo({ last_position: 15, duration: null })).toBe(true);
  });

  it("formats byte sizes up to GB", () => {
    expect(formatVideoSize(512)).toBe("512 B");
    expect(formatVideoSize(2048)).toBe("2.0 KB");
    expect(formatVideoSize(15 * 1024 * 1024)).toBe("15.0 MB");
    expect(formatVideoSize(2.5 * 1024 * 1024 * 1024)).toBe("2.50 GB");
  });

  it("builds stable media URLs", () => {
    expect(videoStreamHref("abc 123")).toBe("/api/videos/stream/abc%20123");
    expect(videoStreamHref("abc", { transcode: true, start: 42.56 })).toBe(
      "/api/videos/stream/abc?transcode=1&start=42.5",
    );
    expect(videoSubtitleHref("abc")).toBe("/api/videos/subtitle/abc");
    expect(videoPosterHref("uploads/video-posters/a.jpg")).toBe("/uploads/video-posters/a.jpg");
    expect(videoPosterHref("video-posters/a.jpg")).toBe("/uploads/video-posters/a.jpg");
    expect(videoPosterHref(null)).toBeNull();
  });

  it("converts SRT subtitles with BOM and CRLF to WebVTT", () => {
    const srt =
      "\uFEFF1\r\n00:00:01,250 --> 00:00:04,500\r\n第一行字幕\r\n\r\n2\r\n00:01:02,000 --> 00:01:05,800\r\nSecond line";
    const vtt = srtToWebVtt(srt);
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("00:00:01.250 --> 00:00:04.500");
    expect(vtt).toContain("00:01:02.000 --> 00:01:05.800");
    expect(vtt).toContain("第一行字幕");
  });

  it("passes existing WebVTT through unchanged", () => {
    const existing = "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello";
    expect(srtToWebVtt(existing)).toBe(`${existing}\n`);
  });
});
