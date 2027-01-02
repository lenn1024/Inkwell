import {
  discoverDlnaDevices,
  getLanIpv4Addresses,
  parseDeviceDescriptionXml,
  type DlnaDevice,
  type DlnaDeviceKind,
} from "@/lib/dlna";

export const dynamic = "force-dynamic";

const VIDEO_KIND_RANK: Record<DlnaDeviceKind, number> = {
  tv: 0,
  projector: 1,
  box: 2,
  renderer: 3,
  speaker: 4,
};

function sortForVideo(devices: DlnaDevice[]): DlnaDevice[] {
  return [...devices].sort((a, b) => {
    const ra = VIDEO_KIND_RANK[a.deviceKind ?? "renderer"] ?? 3;
    const rb = VIDEO_KIND_RANK[b.deviceKind ?? "renderer"] ?? 3;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, "zh-CN");
  });
}

function isPrivateLanHttpUrl(raw: string): boolean {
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

/** 扫描局域网内可投屏视频的 DLNA 设备（智能电视 / 投影仪 / 盒子 / Kodi / 乐播等） */
export async function GET() {
  try {
    const devices = sortForVideo(await discoverDlnaDevices(2_600));
    return Response.json({
      ok: true,
      devices,
      lanIps: getLanIpv4Addresses(),
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "局域网扫描失败" },
      { status: 500 },
    );
  }
}

/** 手动添加局域网 DLNA 设备描述 URL（路由器隔离 UDP 组播时兜底） */
export async function POST(req: Request) {
  let body: { locationUrl?: string };
  try {
    body = (await req.json()) as { locationUrl?: string };
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const raw = (body.locationUrl ?? "").trim();
  if (!raw || !isPrivateLanHttpUrl(raw)) {
    return Response.json(
      { ok: false, error: "仅允许局域网设备描述地址（http://192.168.x.x:...）" },
      { status: 400 },
    );
  }

  try {
    const res = await fetch(raw, { signal: AbortSignal.timeout(4_000) });
    if (!res.ok) {
      return Response.json({ ok: false, error: `设备无响应（HTTP ${res.status}）` }, { status: 502 });
    }
    const xml = await res.text();
    const device = parseDeviceDescriptionXml(xml, raw);
    if (!device) {
      return Response.json({ ok: false, error: "该地址不是有效的 DLNA 播放设备" }, { status: 400 });
    }
    return Response.json({ ok: true, device });
  } catch {
    return Response.json({ ok: false, error: "无法连接到指定局域网设备" }, { status: 502 });
  }
}
