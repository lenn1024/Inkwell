import { getVideoById } from "@/lib/videos";
import {
  dlnaCastVideo,
  dlnaGetStatus,
  dlnaPause,
  dlnaPlay,
  dlnaSeek,
  dlnaSetVolume,
  dlnaStop,
  type DlnaDevice,
} from "@/lib/dlna";

export const dynamic = "force-dynamic";

type ControlBody =
  | {
      action: "cast";
      device: DlnaDevice;
      videoId: string;
      startSec?: number;
      forceTranscode?: boolean;
      transcodeFormat?: "auto" | "hls" | "mp4";
    }
  | { action: "play" | "pause" | "stop" | "status"; device: DlnaDevice }
  | { action: "seek"; device: DlnaDevice; seconds: number }
  | { action: "volume"; device: DlnaDevice; volume: number };

function isPrivateLanUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:") return false;
    const h = u.hostname;
    return (
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(h) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)
    );
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  let body: ControlBody;
  try {
    body = (await req.json()) as ControlBody;
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const device = body?.device;
  if (!device || !isPrivateLanUrl(device.avTransportUrl)) {
    return Response.json({ ok: false, error: "无效的局域网 DLNA 设备地址" }, { status: 400 });
  }
  if (device.renderingControlUrl && !isPrivateLanUrl(device.renderingControlUrl)) {
    return Response.json({ ok: false, error: "无效的音量控制地址" }, { status: 400 });
  }

  try {
    switch (body.action) {
      case "cast": {
        const video = getVideoById(body.videoId);
        if (!video) return Response.json({ ok: false, error: "视频不存在" }, { status: 404 });
        const result = await dlnaCastVideo(device, video, {
          startSec: typeof body.startSec === "number" ? body.startSec : 0,
          forceTranscode: Boolean(body.forceTranscode),
          transcodeFormat: body.transcodeFormat ?? "auto",
        });
        return Response.json({
          ok: true,
          transcoded: result.transcoded,
          delivery: result.delivery,
          duration: result.duration,
        });
      }
      case "play":
        await dlnaPlay(device);
        return Response.json({ ok: true });
      case "pause":
        await dlnaPause(device);
        return Response.json({ ok: true });
      case "stop":
        await dlnaStop(device);
        return Response.json({ ok: true });
      case "seek":
        await dlnaSeek(device, Number(body.seconds) || 0);
        return Response.json({ ok: true });
      case "volume":
        await dlnaSetVolume(device, Number(body.volume));
        return Response.json({ ok: true });
      case "status": {
        const status = await dlnaGetStatus(device);
        return Response.json({ ok: true, status });
      }
      default:
        return Response.json({ ok: false, error: "不支持的操作" }, { status: 400 });
    }
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "局域网投屏控制失败" },
      { status: 502 },
    );
  }
}
