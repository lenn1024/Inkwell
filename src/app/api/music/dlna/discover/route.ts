import { discoverDlnaDevices, getLanIpv4Addresses, parseDeviceDescriptionXml } from "@/lib/dlna";

export const dynamic = "force-dynamic";

/** 扫描局域网内所有 DLNA 投屏音箱（含开启 DLNA 的小爱音箱） */
export async function GET() {
  try {
    const devices = await discoverDlnaDevices(2_400);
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

/** 兜底：手动通过设备 XML 描述 URL 添加 DLNA 音箱（如路由器限制 UDP 组播时） */
export async function POST(req: Request) {
  let body: { locationUrl?: string };
  try {
    body = (await req.json()) as { locationUrl?: string };
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const raw = (body.locationUrl ?? "").trim();
  if (!raw || !isPrivateLanHttpUrl(raw)) {
    return Response.json({ ok: false, error: "仅允许局域网设备描述地址（http://192.168.x.x:...）" }, { status: 400 });
  }

  try {
    const res = await fetch(raw, { signal: AbortSignal.timeout(4_000) });
    if (!res.ok) return Response.json({ ok: false, error: `设备无响应（HTTP ${res.status}）` }, { status: 502 });
    const xml = await res.text();
    const device = parseDeviceDescriptionXml(xml, raw);
    if (!device) {
      return Response.json({ ok: false, error: "该地址不是有效的 DLNA 音频播放设备" }, { status: 400 });
    }
    return Response.json({ ok: true, device });
  } catch {
    return Response.json({ ok: false, error: "无法连接到指定局域网设备" }, { status: 502 });
  }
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
