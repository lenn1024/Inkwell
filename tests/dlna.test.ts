import { describe, expect, it } from "vitest";
import {
  buildDidlLiteMetadata,
  buildVideoDidlLiteMetadata,
  classifyDlnaDeviceKind,
  formatDlnaTime,
  isXiaoAiDevice,
  parseDeviceDescriptionXml,
  parseDlnaTime,
} from "../src/lib/dlna";
import { evaluateDlnaProgress } from "../src/lib/dlna-sync";
import { buildVodM3u8Playlist, parseTimeSeekRangeHeader } from "../src/lib/video-hls";

describe("dlna helpers", () => {
  it("formats and parses DLNA REL_TIME strings", () => {
    expect(formatDlnaTime(0)).toBe("00:00:00");
    expect(formatDlnaTime(223)).toBe("00:03:43");
    expect(formatDlnaTime(3665)).toBe("01:01:05");

    expect(parseDlnaTime("00:03:43")).toBe(223);
    expect(parseDlnaTime("1:01:05.5")).toBe(3665.5);
    expect(parseDlnaTime("NOT_IMPLEMENTED")).toBe(0);
  });

  it("identifies XiaoAi / Xiaomi speakers accurately", () => {
    expect(isXiaoAiDevice("小爱音箱 Pro", "Xiaomi", "LX06")).toBe(true);
    expect(isXiaoAiDevice("客厅音箱", "Xiaomi Inc.", "L05C")).toBe(true);
    expect(isXiaoAiDevice("Living Room Sonos", "Sonos", "One")).toBe(false);
  });

  it("parses UPnP device XML and resolves relative controlURLs", () => {
    const xml = `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <friendlyName>书房的小爱音箱 Pro</friendlyName>
    <manufacturer>Xiaomi</manufacturer>
    <modelName>LX06</modelName>
    <UDN>uuid:xiaoai-lx06-001</UDN>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
        <controlURL>/upnp/control/AVTransport1</controlURL>
      </service>
      <service>
        <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
        <controlURL>/upnp/control/RenderingControl1</controlURL>
      </service>
    </serviceList>
  </device>
</root>`;

    const dev = parseDeviceDescriptionXml(xml, "http://192.168.31.88:49152/description.xml");
    expect(dev).toEqual({
      id: "uuid:xiaoai-lx06-001",
      name: "书房的小爱音箱 Pro",
      manufacturer: "Xiaomi",
      model: "LX06",
      host: "192.168.31.88",
      location: "http://192.168.31.88:49152/description.xml",
      avTransportUrl: "http://192.168.31.88:49152/upnp/control/AVTransport1",
      renderingControlUrl: "http://192.168.31.88:49152/upnp/control/RenderingControl1",
      isXiaoAi: true,
      deviceKind: "speaker",
    });
  });

  it("classifies LAN DLNA device kinds and builds video DIDL-Lite metadata", () => {
    expect(classifyDlnaDeviceKind("客厅小米电视", "Xiaomi", "MiTV")).toBe("tv");
    expect(classifyDlnaDeviceKind("卧室极米投影仪", "XGIMI", "H3S")).toBe("projector");
    expect(classifyDlnaDeviceKind("Kodi (MacBook)", "XBMC", "Kodi")).toBe("box");
    expect(classifyDlnaDeviceKind("小爱音箱 Pro", "Xiaomi", "LX06")).toBe("speaker");

    const vDidl = buildVideoDidlLiteMetadata({
      title: "星际穿越 & 4K",
      mimeType: "video/mp4",
      streamUrl: "http://192.168.31.10:51234/video/tok/vid.mp4",
      posterUrl: "http://192.168.31.10:51234/vposter/tok/vid.jpg",
      duration: 10140,
      sizeBytes: 4294967296,
      width: 3840,
      height: 2160,
    });
    expect(vDidl).toContain("<dc:title>星际穿越 &amp; 4K</dc:title>");
    expect(vDidl).toContain("<upnp:class>object.item.videoItem.movie</upnp:class>");
    expect(vDidl).toContain('resolution="3840x2160"');
    expect(vDidl).toContain('duration="02:49:00"');
    expect(vDidl).toContain("<upnp:albumArtURI>http://192.168.31.10:51234/vposter/tok/vid.jpg</upnp:albumArtURI>");
  });

  it("builds VOD HLS playlists with exact duration and parses TimeSeekRange headers", () => {
    const m3u8 = buildVodM3u8Playlist(15, 6);
    expect(m3u8).toContain("#EXT-X-PLAYLIST-TYPE:VOD");
    expect(m3u8).toContain("#EXTINF:6.000,\nseg-00000.ts");
    expect(m3u8).toContain("#EXTINF:6.000,\nseg-00001.ts");
    expect(m3u8).toContain("#EXTINF:3.000,\nseg-00002.ts");
    expect(m3u8).toContain("#EXT-X-ENDLIST");

    expect(parseTimeSeekRangeHeader("npt=123.500-")).toBe(123.5);
    expect(parseTimeSeekRangeHeader("npt=00:21:35-")).toBe(1295);
    expect(parseTimeSeekRangeHeader("npt=01:02:03-02:00:00")).toBe(3723);
    expect(parseTimeSeekRangeHeader(undefined)).toBeNull();
  });

  it("builds valid escaped DIDL-Lite metadata with album art", () => {
    const didl = buildDidlLiteMetadata({
      title: "稻香 & 晴天",
      artist: "周杰伦",
      album: "魔杰座",
      mimeType: "audio/flac",
      streamUrl: "http://192.168.31.10:51234/cast/tok/id.flac",
      coverUrl: "http://192.168.31.10:51234/cover/tok/id.jpg",
      duration: 223,
    });
    expect(didl).toContain("<dc:title>稻香 &amp; 晴天</dc:title>");
    expect(didl).toContain("<upnp:artist>周杰伦</upnp:artist>");
    expect(didl).toContain("<upnp:albumArtURI>http://192.168.31.10:51234/cover/tok/id.jpg</upnp:albumArtURI>");
    expect(didl).toContain('duration="00:03:43"');
    expect(didl).toContain("http-get:*:audio/flac:");
  });

  it("detects end-of-track across all XiaoAi DLNA firmware behaviors", () => {
    const base = {
      reportedDuration: 223,
      knownTrackDuration: 223,
      wasPlaying: true,
      userPaused: false,
      elapsedSinceCastMs: 60_000,
      maxSeenTime: 220,
      endStallCount: 0,
      everReportedTime: true,
    };

    // 1. NO_MEDIA_PRESENT
    expect(evaluateDlnaProgress({ ...base, state: "NO_MEDIA_PRESENT", currentTime: 0 }).ended).toBe(true);

    // 2. PAUSED_PLAYBACK at end without user pause
    expect(evaluateDlnaProgress({ ...base, state: "PAUSED_PLAYBACK", currentTime: 0 }).ended).toBe(true);

    // 3. Never auto-advance when user manually paused
    expect(
      evaluateDlnaProgress({ ...base, state: "PAUSED_PLAYBACK", userPaused: true, currentTime: 0 }).ended,
    ).toBe(false);

    // 4. Position rollback from near end to 0 while still reporting PLAYING
    expect(evaluateDlnaProgress({ ...base, state: "PLAYING", currentTime: 0 }).ended).toBe(true);

    // 5. Stuck at track end for 2 consecutive polls
    const stall1 = evaluateDlnaProgress({ ...base, state: "PLAYING", currentTime: 222.5, maxSeenTime: 222.5 });
    expect(stall1.ended).toBe(false);
    const stall2 = evaluateDlnaProgress({
      ...base,
      state: "PLAYING",
      currentTime: 222.5,
      maxSeenTime: stall1.nextMaxSeenTime,
      endStallCount: stall1.nextEndStallCount,
    });
    expect(stall2.ended).toBe(true);

    // 6. Wall-clock fallback when speaker never reports RelTime
    expect(
      evaluateDlnaProgress({
        ...base,
        state: "PLAYING",
        currentTime: 0,
        reportedDuration: 0,
        maxSeenTime: 0,
        everReportedTime: false,
        elapsedSinceCastMs: 228_000,
      }).ended,
    ).toBe(true);
  });
});
