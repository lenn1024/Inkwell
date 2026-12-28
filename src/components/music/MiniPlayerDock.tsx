"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cast, Disc3, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useMusicPlayer } from "./MusicPlayerContext";
import { formatDuration, musicCoverHref } from "@/lib/music-core";
import { cn } from "@/lib/utils";

/**
 * 跨页面悬浮迷你播放胶囊：
 * - 在笔记、任务、画廊等任意页面浏览时，音乐持续播放不中断
 * - 磨砂玻璃 + 当前唱片主色动态微光 + 迷你黑胶自转 + 底部交互式细进度条
 */
export function MiniPlayerDock() {
  const pathname = usePathname();
  const {
    currentTrack,
    dockDismissed,
    isPlaying,
    currentTime,
    duration,
    activePalette,
    activeDlnaDevice,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    dismissPlayer,
  } = useMusicPlayer();

  // 在 /music 页面已有完整舞台，或用户主动关闭迷你浮层/冷启动尚未开始播放时隐藏
  if (!currentTrack || dockDismissed || pathname === "/music" || pathname.startsWith("/music/")) {
    return null;
  }

  const coverUrl = musicCoverHref(currentTrack.cover_path);
  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const [c1, c2] = activePalette;

  function handleProgressClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seek(ratio * duration);
  }

  return (
    <aside
      aria-label="正在播放"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      <div
        className="group pointer-events-auto relative flex w-full max-w-[440px] animate-toast-in items-center gap-3 overflow-hidden rounded-[18px] border border-hairline-strong bg-surface-3/88 px-3 py-2.5 backdrop-blur-xl transition-all duration-200 hover:border-hairline-bright"
        style={{
          boxShadow: `var(--tl-shadow-overlay), 0 0 32px -10px ${c1}55, inset 0 1px 0 var(--tl-overlay-highlight)`,
        }}
      >
        {/* 左侧微妙唱片主色光晕 */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-10 -left-10 size-32 rounded-full opacity-25 blur-2xl transition-colors duration-700"
          style={{ background: `radial-gradient(circle, ${c1}, ${c2} 70%, transparent)` }}
        />

        {/* 旋转迷你唱片封面 → 点击返回音乐舞台 */}
        <Link
          href="/music"
          title="打开音乐舞台"
          className="relative flex size-10 shrink-0 items-center justify-center rounded-full shadow-md ring-1 ring-white/15 transition-transform duration-200 hover:scale-105"
          style={{
            background: coverUrl
              ? undefined
              : `conic-gradient(from 40deg, ${c1}, ${c2}, #181b22, ${c1})`,
          }}
        >
          <div
            className="music-spin-slow relative size-full overflow-hidden rounded-full"
            style={{ animationPlayState: isPlaying ? "running" : "paused" }}
          >
            {coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl} alt="" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center bg-black/25 text-white/90">
                <Disc3 size={18} strokeWidth={1.6} />
              </div>
            )}
          </div>
          {/* 迷你唱针中心孔 */}
          <span
            aria-hidden
            className="pointer-events-none absolute size-2.5 rounded-full border border-white/30 bg-canvas/90"
          />
        </Link>

        {/* 曲名与歌手 */}
        <Link href="/music" className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[13px] font-semibold text-ink">{currentTrack.title}</p>
            {isPlaying && (
              <span aria-hidden className="flex h-3 shrink-0 items-end gap-[2px]">
                <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c1, animationDelay: "0ms" }} />
                <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c2, animationDelay: "180ms" }} />
                <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c1, animationDelay: "340ms" }} />
              </span>
            )}
          </div>
          <p className="flex items-center gap-1.5 truncate text-[11.5px] text-ink-subtle">
            {activeDlnaDevice && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-[1px] text-[10px] font-medium"
                style={{ background: `${c1}22`, color: c1 }}
              >
                <Cast size={10} />
                {activeDlnaDevice.name}
              </span>
            )}
            <span className="truncate">{currentTrack.artist || currentTrack.album || "本地曲库"}</span>
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums opacity-75">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </p>
        </Link>

        {/* 播放控制 */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={prevTrack}
            aria-label="上一首"
            className="flex size-7 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <SkipBack size={14} strokeWidth={1.85} />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "暂停" : "播放"}
            className="flex size-8 items-center justify-center rounded-full text-white shadow-sm transition-transform duration-150 hover:scale-105 active:scale-95"
            style={{
              background: `linear-gradient(135deg, ${c1}, ${c2})`,
              boxShadow: `0 4px 14px -3px ${c1}88`,
            }}
          >
            {isPlaying ? (
              <Pause size={14} strokeWidth={2.2} fill="currentColor" />
            ) : (
              <Play size={14} strokeWidth={2.2} fill="currentColor" className="translate-x-[0.5px]" />
            )}
          </button>
          <button
            type="button"
            onClick={nextTrack}
            aria-label="下一首"
            className="flex size-7 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <SkipForward size={14} strokeWidth={1.85} />
          </button>
          <button
            type="button"
            onClick={dismissPlayer}
            aria-label="关闭迷你播放器"
            title="停止播放并关闭"
            className={cn(
              "ml-0.5 flex size-6 items-center justify-center rounded-full text-ink-tertiary transition-all hover:bg-surface-2 hover:text-ink",
              "opacity-60 group-hover:opacity-100",
            )}
          >
            <X size={13} strokeWidth={1.75} />
          </button>
        </div>

        {/* 底部细微进度条（可点击定位） */}
        <div
          role="slider"
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleProgressClick}
          className="absolute inset-x-0 bottom-0 h-[3px] cursor-pointer bg-hairline transition-[height] duration-150 hover:h-[5px]"
        >
          <div
            className="h-full transition-[width] duration-150 ease-linear"
            style={{
              width: `${progress}%`,
              background: `linear-gradient(90deg, ${c1}, ${c2})`,
            }}
          />
        </div>
      </div>
    </aside>
  );
}
