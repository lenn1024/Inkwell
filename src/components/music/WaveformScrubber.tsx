"use client";

import * as React from "react";
import { formatDuration, generateWaveformBars } from "@/lib/music-core";
import { cn } from "@/lib/utils";

/**
 * 精致流光进度条（支持 slim 极简磁吸轨 & waveform 精细声波两种模式）：
 * - slim（默认底栏用）：如 Apple Music / Tidal 般纤细凌厉，悬停丝滑增粗并浮出光点游标与时间预览气泡
 * - waveform（沉浸全屏用）：72 根超细声波微柱，兼具律动感与克制高级感
 */
export function WaveformScrubber({
  trackId,
  currentTime,
  duration,
  palette,
  onSeek,
  variant = "slim",
  showTimes = false,
  className,
}: {
  trackId: string;
  currentTime: number;
  duration: number;
  palette: [string, string, string];
  onSeek: (seconds: number) => void;
  variant?: "slim" | "waveform";
  showTimes?: boolean;
  className?: string;
}) {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [hoverRatio, setHoverRatio] = React.useState<number | null>(null);
  const [dragRatio, setDragRatio] = React.useState<number | null>(null);

  const bars = React.useMemo(() => generateWaveformBars(trackId, 72), [trackId]);
  const [c1, c2] = palette;

  const liveRatio =
    dragRatio !== null
      ? dragRatio
      : duration > 0
        ? Math.min(1, Math.max(0, currentTime / duration))
        : 0;

  function ratioFromClientX(clientX: number): number {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!duration) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = ratioFromClientX(e.clientX);
    setDragging(true);
    setDragRatio(r);
    setHoverRatio(r);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const r = ratioFromClientX(e.clientX);
    setHoverRatio(r);
    if (dragging) setDragRatio(r);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const r = ratioFromClientX(e.clientX);
    setDragging(false);
    setDragRatio(null);
    if (duration > 0) onSeek(r * duration);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!duration) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSeek(Math.min(duration, currentTime + 5));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - 5));
    }
  }

  const displayTime = dragRatio !== null ? dragRatio * duration : currentTime;

  if (variant === "slim") {
    return (
      <div className={cn("w-full select-none", className)}>
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(displayTime)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            setDragging(false);
            setDragRatio(null);
          }}
          onPointerLeave={() => {
            if (!dragging) setHoverRatio(null);
          }}
          onKeyDown={handleKeyDown}
          className="group relative flex h-5 cursor-pointer items-center outline-none"
        >
          {/* 悬停时间预览气泡 */}
          {hoverRatio !== null && duration > 0 && (
            <div
              aria-hidden
              className="pointer-events-none absolute -top-7 z-20 -translate-x-1/2 rounded-full border border-hairline-strong bg-surface-3/95 px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-ink shadow-md backdrop-blur-md"
              style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
            >
              {formatDuration(hoverRatio * duration)}
            </div>
          )}

          {/* 背景轨道 */}
          <div className="relative h-[4px] w-full overflow-hidden rounded-full bg-hairline-strong/80 transition-[height] duration-150 group-hover:h-[6px]">
            {/* 悬停预亮区 */}
            {hoverRatio !== null && (
              <div
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-full opacity-30"
                style={{ width: `${hoverRatio * 100}%`, background: c1 }}
              />
            )}
            {/* 已播放渐变光轨 */}
            <div
              className={cn(
                "absolute inset-y-0 left-0 rounded-full",
                !dragging && "transition-[width] duration-100 ease-linear",
              )}
              style={{
                width: `${liveRatio * 100}%`,
                background: `linear-gradient(90deg, ${c1}, ${c2})`,
                boxShadow: `0 0 12px ${c1}88`,
              }}
            />
          </div>

          {/* 磁吸圆点手柄 */}
          {duration > 0 && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md transition-transform duration-150",
                dragging
                  ? "scale-125 opacity-100"
                  : "scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100",
              )}
              style={{
                left: `${liveRatio * 100}%`,
                boxShadow: `0 0 12px ${c1}, 0 2px 6px rgba(0,0,0,0.45)`,
              }}
            />
          )}
        </div>

        {showTimes && (
          <div className="mt-0.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-ink-tertiary">
            <span className="text-ink-subtle">{formatDuration(displayTime)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cn("w-full select-none", className)}>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(displayTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDragging(false);
          setDragRatio(null);
        }}
        onPointerLeave={() => {
          if (!dragging) setHoverRatio(null);
        }}
        onKeyDown={handleKeyDown}
        className="group relative flex h-9 cursor-pointer items-center gap-[2px] py-1 outline-none"
      >
        {hoverRatio !== null && duration > 0 && (
          <div
            aria-hidden
            className="pointer-events-none absolute -top-7 z-20 -translate-x-1/2 rounded-full border border-hairline-strong bg-surface-3/95 px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-ink shadow-md backdrop-blur-md"
            style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
          >
            {formatDuration(hoverRatio * duration)}
          </div>
        )}

        {bars.map((amp, i) => {
          const barPos = (i + 0.5) / bars.length;
          const isPlayed = barPos <= liveRatio;
          const isHovered =
            hoverRatio !== null &&
            ((barPos <= hoverRatio && barPos > liveRatio) || (barPos > hoverRatio && barPos <= liveRatio));
          const pctHeight = Math.round(amp * 100);

          return (
            <span key={i} className="relative flex h-full flex-1 items-center">
              <span
                className={cn(
                  "block w-full rounded-full transition-all duration-150",
                  dragging && "transition-none",
                  isHovered && "scale-y-115",
                )}
                style={{
                  height: `${pctHeight}%`,
                  background: isPlayed
                    ? `linear-gradient(180deg, ${c2}, ${c1})`
                    : isHovered
                      ? `${c1}66`
                      : "var(--tl-hairline-strong)",
                }}
              />
            </span>
          );
        })}

        {duration > 0 && (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-0.5 bottom-0.5 w-[2px] -translate-x-1/2 rounded-full transition-opacity duration-150",
              dragging || hoverRatio !== null ? "opacity-100" : "opacity-75 group-hover:opacity-100",
            )}
            style={{
              left: `${liveRatio * 100}%`,
              background: "#ffffff",
              boxShadow: `0 0 10px ${c1}`,
            }}
          />
        )}
      </div>

      {showTimes && (
        <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-ink-tertiary">
          <span className="text-ink-subtle">{formatDuration(displayTime)}</span>
          <span>{formatDuration(duration)}</span>
        </div>
      )}
    </div>
  );
}
