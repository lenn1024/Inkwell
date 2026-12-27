"use client";

import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Airplay,
  Bluetooth,
  Cast,
  Check,
  Laptop,
  Loader2,
  Plus,
  RefreshCw,
  Speaker,
  Wifi,
} from "lucide-react";
import type { DlnaDevice } from "@/lib/dlna";
import { useMusicPlayer } from "./MusicPlayerContext";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

/**
 * 音箱与输出设备选择器：
 * - 上半区：本机音频输出（支持直接路由到已配对的蓝牙小爱音箱 / 耳机 / 扬声器，Safari 支持原生 AirPlay）
 * - 下半区：局域网 DLNA 投屏（自动发现同一 Wi-Fi 下开启 DLNA 的小爱音箱与其他音箱，免登录直推）
 */
export function OutputDevicePopover({
  accentColor,
}: {
  accentColor: string;
}) {
  const { toast } = useToast();
  const {
    activeDlnaDevice,
    dlnaConnecting,
    audioOutputs,
    activeSinkId,
    activeSinkLabel,
    canSelectSink,
    canAirPlay,
    connectDlnaDevice,
    disconnectDlnaDevice,
    refreshAudioOutputs,
    selectAudioOutput,
    openAirPlayPicker,
  } = useMusicPlayer();

  const [open, setOpen] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [dlnaDevices, setDlnaDevices] = React.useState<DlnaDevice[]>([]);
  const [scannedOnce, setScannedOnce] = React.useState(false);
  const [showManual, setShowManual] = React.useState(false);
  const [manualUrl, setManualUrl] = React.useState("");
  const [addingManual, setAddingManual] = React.useState(false);

  const scanDlna = React.useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/music/dlna/discover");
      const json = (await res.json()) as { ok: boolean; devices?: DlnaDevice[]; error?: string };
      if (json.ok && Array.isArray(json.devices)) {
        setDlnaDevices(json.devices);
      } else if (json.error) {
        toast({ title: "扫描局域网音箱失败", description: json.error, variant: "error" });
      }
    } catch {
      toast({ title: "扫描局域网音箱失败", variant: "error" });
    } finally {
      setScanning(false);
      setScannedOnce(true);
    }
  }, [toast]);

  // 首次打开弹窗时自动刷新本机音频设备并扫描一次局域网 DLNA 音箱
  React.useEffect(() => {
    if (!open) return;
    void refreshAudioOutputs(false);
    if (!scannedOnce) {
      void scanDlna();
    }
  }, [open, refreshAudioOutputs, scanDlna, scannedOnce]);

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    const url = manualUrl.trim();
    if (!url) return;
    setAddingManual(true);
    try {
      const res = await fetch("/api/music/dlna/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locationUrl: url }),
      });
      const json = (await res.json()) as { ok: boolean; device?: DlnaDevice; error?: string };
      if (json.ok && json.device) {
        const added = json.device;
        setDlnaDevices((prev) =>
          prev.some((d) => d.id === added.id) ? prev : [added, ...prev],
        );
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

  const isCasting = Boolean(activeDlnaDevice);
  const isCustomSink = !isCasting && Boolean(activeSinkId && activeSinkId !== "default");
  const labelsHidden =
    audioOutputs.length > 0 && audioOutputs.every((d) => /^音频输出设备 \d+$/.test(d.label) || d.label === "系统默认输出");

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={
            isCasting
              ? `正在投屏至：${activeDlnaDevice?.name}`
              : isCustomSink
                ? `音频输出：${activeSinkLabel}`
                : "选择播放设备 / 小爱音箱投屏"
          }
          className={cn(
            "flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-all",
            isCasting || isCustomSink
              ? "border-accent/55 bg-accent/15 text-ink"
              : "border-hairline bg-surface-2/70 text-ink-subtle hover:border-hairline-strong hover:text-ink",
          )}
        >
          <span className="relative flex items-center justify-center">
            {isCasting ? (
              <Cast size={13.5} style={{ color: accentColor }} />
            ) : (
              <Speaker size={13.5} style={isCustomSink ? { color: accentColor } : undefined} />
            )}
            {isCasting && (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-0.5 size-1.5 animate-pulse rounded-full"
                style={{ background: accentColor }}
              />
            )}
          </span>
          <span className="hidden max-w-[92px] truncate sm:inline">
            {isCasting ? activeDlnaDevice?.name : isCustomSink ? activeSinkLabel : "音箱"}
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={10}
          className="z-50 w-[332px] animate-panel-in overflow-hidden rounded-[16px] border border-hairline-strong bg-surface-3 p-3 shadow-overlay outline-none"
        >
          {/* 头部 */}
          <div className="mb-2.5 flex items-center justify-between px-1">
            <div>
              <p className="text-[13px] font-semibold text-ink">播放设备 · 小爱音箱</p>
              <p className="text-[11px] text-ink-tertiary">
                支持蓝牙/AirPlay 本机输出与局域网 DLNA 投屏
              </p>
            </div>
            {isCasting && (
              <button
                type="button"
                onClick={() => void disconnectDlnaDevice()}
                className="rounded-full border border-hairline-strong bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
              >
                切回本机
              </button>
            )}
          </div>

          {/* 区块 1：局域网 DLNA 投屏（小爱音箱 Wi-Fi 直推） */}
          <div className="rounded-[12px] border border-hairline bg-surface-2/55 p-2.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-muted">
                <Wifi size={12.5} style={{ color: accentColor }} />
                局域网 DLNA 音箱（Wi-Fi 直推）
              </span>
              <button
                type="button"
                disabled={scanning}
                onClick={() => void scanDlna()}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/10 disabled:opacity-50"
              >
                <RefreshCw size={11} className={scanning ? "animate-spin" : undefined} />
                {scanning ? "扫描中…" : "重新扫描"}
              </button>
            </div>

            {scanning && dlnaDevices.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-4 text-[12px] text-ink-subtle">
                <Loader2 size={14} className="animate-spin text-accent" />
                正在搜寻局域网内的小爱音箱…
              </div>
            ) : dlnaDevices.length > 0 ? (
              <div className="flex flex-col gap-1">
                {dlnaDevices.map((dev) => {
                  const connected = activeDlnaDevice?.id === dev.id;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      disabled={dlnaConnecting}
                      onClick={() =>
                        connected ? void disconnectDlnaDevice() : void connectDlnaDevice(dev)
                      }
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                        connected
                          ? "bg-surface-4 text-ink"
                          : "hover:bg-surface-3 text-ink-muted hover:text-ink",
                      )}
                    >
                      <span
                        className="flex size-7 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{
                          background: dev.isXiaoAi
                            ? `linear-gradient(135deg, ${accentColor}, #f08c4b)`
                            : "var(--tl-surface-4)",
                        }}
                      >
                        <Speaker size={13.5} className={dev.isXiaoAi ? "text-white" : "text-ink-subtle"} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-medium text-ink">
                            {dev.name}
                          </span>
                          {dev.isXiaoAi && (
                            <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-[1px] text-[9.5px] font-semibold text-accent">
                              小爱
                            </span>
                          )}
                        </div>
                        <p className="truncate font-mono text-[10.5px] text-ink-tertiary">
                          {dev.host}
                          {dev.model ? ` · ${dev.model}` : ""}
                        </p>
                      </div>
                      {connected && (
                        <Check size={14} strokeWidth={2.3} style={{ color: accentColor }} className="shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-1 py-2 text-[11.5px] leading-relaxed text-ink-tertiary">
                暂未发现 DLNA 音箱。请在<strong className="font-medium text-ink-subtle">米家 App → 小爱音箱设置</strong>中开启
                「DLNA 投屏」并确保与电脑同 Wi-Fi；或直接使用下方蓝牙/AirPlay 连接。
              </div>
            )}

            {/* 手动添加设备 XML 地址（部分路由器禁用 UDP 组播时兜底） */}
            <div className="mt-2 border-t border-hairline/70 pt-2">
              {!showManual ? (
                <button
                  type="button"
                  onClick={() => setShowManual(true)}
                  className="flex items-center gap-1 text-[11px] text-ink-tertiary hover:text-ink-subtle"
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
                    className="h-7 min-w-0 flex-1 rounded-md border border-hairline-strong bg-surface px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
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

          {/* 区块 2：本机音频输出（蓝牙已连的小爱音箱 / 耳机 / AirPlay） */}
          <div className="mt-2.5 rounded-[12px] border border-hairline bg-surface-2/55 p-2.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-muted">
                <Bluetooth size={12.5} style={{ color: accentColor }} />
                本机输出（蓝牙小爱 / AirPlay）
              </span>
              {canSelectSink && (
                <button
                  type="button"
                  onClick={() => void refreshAudioOutputs(true)}
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/10"
                >
                  {labelsHidden ? "读取设备名" : "刷新列表"}
                </button>
              )}
            </div>

            {canAirPlay && (
              <button
                type="button"
                onClick={() => {
                  openAirPlayPicker();
                  setOpen(false);
                }}
                className="mb-1.5 flex w-full items-center gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-2 text-left text-[12.5px] font-medium text-ink transition-colors hover:border-accent/55"
              >
                <Airplay size={14} style={{ color: accentColor }} />
                <span>打开隔空播放 / 蓝牙音箱选择器</span>
              </button>
            )}

            {canSelectSink ? (
              <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
                {audioOutputs.length === 0 ? (
                  <p className="px-1 py-2 text-[11.5px] text-ink-tertiary">
                    将小爱音箱通过系统蓝牙配对连接后，点击右上角「读取设备名」即可选择。
                  </p>
                ) : (
                  audioOutputs.map((out) => {
                    const selected =
                      !isCasting &&
                      (out.deviceId === activeSinkId ||
                        (!activeSinkId && out.deviceId === "default"));
                    const looksXiaoAi = /小爱|xiaoai|mi|xiaomi/i.test(out.label);
                    return (
                      <button
                        key={out.deviceId}
                        type="button"
                        onClick={() => void selectAudioOutput(out.deviceId, out.label)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors",
                          selected
                            ? "bg-surface-4 font-medium text-ink"
                            : "text-ink-subtle hover:bg-surface-3 hover:text-ink",
                        )}
                      >
                        {looksXiaoAi ? (
                          <Speaker size={13.5} style={{ color: accentColor }} className="shrink-0" />
                        ) : (
                          <Laptop size={13.5} className="shrink-0 text-ink-tertiary" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{out.label}</span>
                        {selected && (
                          <Check size={13.5} strokeWidth={2.3} style={{ color: accentColor }} className="shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            ) : !canAirPlay ? (
              <p className="px-1 py-1 text-[11.5px] text-ink-tertiary">
                在系统蓝牙连接小爱音箱后，浏览器将自动通过小爱音箱发声（Chrome / Edge 支持页内单独指定输出设备）。
              </p>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
