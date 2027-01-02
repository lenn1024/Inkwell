"use client";

import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Airplay,
  Cast,
  Check,
  Loader2,
  MonitorPlay,
  Plus,
  Projector,
  RefreshCw,
  Speaker,
  Tv,
  Wifi,
} from "lucide-react";
import type { DlnaDevice, DlnaDeviceKind } from "@/lib/dlna";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const KIND_META: Record<
  DlnaDeviceKind,
  {
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }
> = {
  tv: { label: "电视", icon: Tv },
  projector: { label: "投影仪", icon: Projector },
  box: { label: "盒子/播放器", icon: MonitorPlay },
  renderer: { label: "投屏设备", icon: Cast },
  speaker: { label: "音箱", icon: Speaker },
};

export interface VideoCastPopoverProps {
  activeDevice: DlnaDevice | null;
  connecting: boolean;
  forceTranscode: boolean;
  autoTranscode: boolean;
  canAirPlay: boolean;
  onToggleForceTranscode: (next: boolean) => void;
  onSelectDevice: (device: DlnaDevice) => void;
  onDisconnect: () => void;
  onOpenAirPlay: () => void;
}

/**
 * 局域网视频投屏设备选择器：
 * - 自动通过 SSDP 扫描局域网内的 DLNA 智能电视、投影仪、电视盒子、Kodi、乐播投屏等设备
 * - 支持手动输入局域网设备描述 URL（路由器隔离 UDP 组播时兜底）
 * - 支持兼容转码模式（RMVB 自动转码，MKV/HEVC 可手动一键开启兼容转码）
 * - Safari 环境额外提供原生隔空播放（AirPlay）入口
 */
export function VideoCastPopover({
  activeDevice,
  connecting,
  forceTranscode,
  autoTranscode,
  canAirPlay,
  onToggleForceTranscode,
  onSelectDevice,
  onDisconnect,
  onOpenAirPlay,
}: VideoCastPopoverProps) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [devices, setDevices] = React.useState<DlnaDevice[]>([]);
  const [scannedOnce, setScannedOnce] = React.useState(false);
  const [showManual, setShowManual] = React.useState(false);
  const [manualUrl, setManualUrl] = React.useState("");
  const [addingManual, setAddingManual] = React.useState(false);

  const scanDevices = React.useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/videos/dlna/discover");
      const json = (await res.json()) as { ok: boolean; devices?: DlnaDevice[]; error?: string };
      if (json.ok && Array.isArray(json.devices)) {
        setDevices(json.devices);
      } else if (json.error) {
        toast({ title: "扫描局域网设备失败", description: json.error, variant: "error" });
      }
    } catch {
      toast({ title: "扫描局域网设备失败", variant: "error" });
    } finally {
      setScanning(false);
      setScannedOnce(true);
    }
  }, [toast]);

  React.useEffect(() => {
    if (open && !scannedOnce) {
      void scanDevices();
    }
  }, [open, scanDevices, scannedOnce]);

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    const url = manualUrl.trim();
    if (!url) return;
    setAddingManual(true);
    try {
      const res = await fetch("/api/videos/dlna/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locationUrl: url }),
      });
      const json = (await res.json()) as { ok: boolean; device?: DlnaDevice; error?: string };
      if (json.ok && json.device) {
        const added = json.device;
        setDevices((prev) => (prev.some((d) => d.id === added.id) ? prev : [added, ...prev]));
        setManualUrl("");
        setShowManual(false);
        toast({ title: `已添加「${added.name}」`, variant: "success" });
      } else {
        toast({ title: "添加失败", description: json.error, variant: "error" });
      }
    } finally {
      setAddingManual(false);
    }
  }

  const isCasting = Boolean(activeDevice);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={isCasting ? `正在投屏至：${activeDevice?.name}` : "扫描局域网设备投屏播放"}
          className={cn(
            "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium backdrop-blur-sm transition-colors",
            isCasting
              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
              : "border-white/15 bg-black/35 text-white/85 hover:bg-white/15 hover:text-white",
          )}
        >
          <span className="relative flex items-center justify-center">
            {connecting ? (
              <Loader2 size={13.5} className="animate-spin" />
            ) : (
              <Cast size={13.5} />
            )}
            {isCasting && !connecting && (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-0.5 size-1.5 animate-pulse rounded-full bg-emerald-400"
              />
            )}
          </span>
          <span className="max-w-[100px] truncate">
            {isCasting ? activeDevice?.name : "投屏"}
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={10}
          className="z-[60] w-[348px] animate-panel-in overflow-hidden rounded-[16px] border border-white/15 bg-[#151821]/95 p-3.5 text-white shadow-2xl backdrop-blur-xl outline-none"
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
            <div>
              <p className="text-[13.5px] font-semibold text-white">局域网投屏播放</p>
              <p className="text-[11px] text-white/55">
                发现同一 Wi-Fi 下的电视、投影仪、盒子与 DLNA 播放器
              </p>
            </div>
            {isCasting && (
              <button
                type="button"
                onClick={() => {
                  onDisconnect();
                  setOpen(false);
                }}
                className="shrink-0 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/20"
              >
                切回本机
              </button>
            )}
          </div>

          {/* 扫描结果区块 */}
          <div className="rounded-[12px] border border-white/10 bg-white/[0.04] p-2.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white/80">
                <Wifi size={12.5} className="text-accent" />
                局域网 DLNA 设备
              </span>
              <button
                type="button"
                disabled={scanning}
                onClick={() => void scanDevices()}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw size={11} className={scanning ? "animate-spin" : undefined} />
                {scanning ? "扫描中…" : "重新扫描"}
              </button>
            </div>

            {scanning && devices.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-5 text-[12px] text-white/65">
                <Loader2 size={14} className="animate-spin text-accent" />
                正在扫描局域网电视 / 投影仪…
              </div>
            ) : devices.length > 0 ? (
              <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                {devices.map((dev) => {
                  const connected = activeDevice?.id === dev.id;
                  const kind = dev.deviceKind ?? "renderer";
                  const meta = KIND_META[kind];
                  const Icon = meta.icon;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      disabled={connecting}
                      onClick={() => {
                        if (connected) {
                          onDisconnect();
                        } else {
                          onSelectDevice(dev);
                          setOpen(false);
                        }
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors disabled:opacity-55",
                        connected
                          ? "bg-emerald-500/20 text-white"
                          : "text-white/85 hover:bg-white/10 hover:text-white",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          connected
                            ? "bg-emerald-500 text-white"
                            : kind === "tv" || kind === "projector" || kind === "box"
                              ? "bg-accent/25 text-accent"
                              : "bg-white/10 text-white/70",
                        )}
                      >
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-medium text-white">{dev.name}</span>
                          <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-[1px] text-[9.5px] text-white/70">
                            {meta.label}
                          </span>
                        </div>
                        <p className="truncate font-mono text-[10.5px] text-white/45">
                          {dev.host}
                          {dev.model ? ` · ${dev.model}` : ""}
                        </p>
                      </div>
                      {connected && <Check size={14} strokeWidth={2.4} className="shrink-0 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-1 py-3 text-[11.5px] leading-relaxed text-white/55">
                暂未发现局域网 DLNA 设备。请确保电视 / 投影仪 / 盒子与电脑在同一 Wi-Fi，且已开启
                <strong className="font-medium text-white/80">「DLNA 投屏 / 乐播投屏 / Kodi UPnP」</strong>。
              </div>
            )}

            {/* 手动输入设备描述地址 */}
            <div className="mt-2 border-t border-white/10 pt-2">
              {!showManual ? (
                <button
                  type="button"
                  onClick={() => setShowManual(true)}
                  className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white/80"
                >
                  <Plus size={11.5} />
                  路由器拦截扫描？手动输入设备描述地址
                </button>
              ) : (
                <form onSubmit={handleAddManual} className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    placeholder="http://192.168.x.x:port/description.xml"
                    className="h-7 min-w-0 flex-1 rounded-md border border-white/20 bg-black/40 px-2 font-mono text-[11px] text-white outline-none placeholder:text-white/35 focus:border-accent"
                  />
                  <button
                    type="submit"
                    disabled={addingManual || !manualUrl.trim()}
                    className="h-7 shrink-0 rounded-md bg-accent px-2.5 text-[11px] font-medium text-white disabled:opacity-45"
                  >
                    {addingManual ? "…" : "添加"}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* 兼容转码开关 + AirPlay */}
          <div className="mt-2.5 flex flex-col gap-2">
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-white/90">兼容转码投屏（H.264 / MP4）</p>
                <p className="text-[10.5px] text-white/45">
                  {autoTranscode
                    ? "当前为 RMVB 等非原生格式，已自动启用转码"
                    : "若电视无法解码 MKV / HEVC，开启后实时转码推送"}
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoTranscode || forceTranscode}
                disabled={autoTranscode}
                onChange={(e) => onToggleForceTranscode(e.target.checked)}
                className="size-4 shrink-0 accent-accent"
              />
            </label>

            {canAirPlay && (
              <button
                type="button"
                onClick={() => {
                  onOpenAirPlay();
                  setOpen(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-[10px] border border-white/15 bg-white/10 px-3 py-2 text-[12px] font-medium text-white transition-colors hover:bg-white/15"
              >
                <Airplay size={14} />
                打开系统隔空播放（AirPlay）
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
