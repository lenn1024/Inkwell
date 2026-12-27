"use client";

import * as React from "react";
import { CloudDownload, FileText, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { findActiveLyricIndex, parseLrcLyrics } from "@/lib/music-core";
import { cn } from "@/lib/utils";

/**
 * Apple Music / 网易云音乐桌面级大字同步歌词舞台：
 * - 默认左对齐杂志排版，占满右侧主舞台高度，大字号清晰易读
 * - 远景歌词带轻微景深柔化（悬停即时清晰），当前行醒目放大带主色柔光，点击任意行直接跳转播放进度
 * - 支持自动联网检索加载态、一键下载 / 重新匹配歌词、手动导入 .lrc
 */
export function LyricsStage({
  lyrics,
  currentTime,
  palette,
  onSeek,
  onEditLyrics,
  onFetchLyrics,
  fetching = false,
  align = "left",
  className,
}: {
  lyrics: string | null;
  currentTime: number;
  palette: [string, string, string];
  onSeek: (seconds: number) => void;
  onEditLyrics?: () => void;
  onFetchLyrics?: () => void;
  fetching?: boolean;
  align?: "left" | "center";
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const lineRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const synced = React.useMemo(() => parseLrcLyrics(lyrics), [lyrics]);
  const activeIdx = React.useMemo(() => findActiveLyricIndex(synced, currentTime), [synced, currentTime]);
  const [c1, c2] = palette;

  React.useEffect(() => {
    if (activeIdx < 0) return;
    const container = containerRef.current;
    const target = lineRefs.current[activeIdx];
    if (!container || !target) return;
    const top = target.offsetTop - container.clientHeight * 0.36 + target.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [activeIdx]);

  if (fetching && (!lyrics || !lyrics.trim())) {
    return (
      <div
        className={cn(
          "flex h-full min-h-[280px] flex-col items-center justify-center px-6 text-center",
          className,
        )}
      >
        <div
          className="flex size-14 items-center justify-center rounded-full border border-hairline-strong bg-surface/65 backdrop-blur-md"
          style={{ boxShadow: `0 0 36px -6px ${c1}77` }}
        >
          <Loader2 size={24} strokeWidth={1.8} className="animate-spin" style={{ color: c1 }} />
        </div>
        <p className="mt-4 text-[15px] font-medium text-ink">正在自动搜寻并下载同步歌词…</p>
        <p className="mt-1.5 text-[12.5px] text-ink-tertiary">
          匹配成功后将自动缓存到本地曲库并保存同名 .lrc
        </p>
      </div>
    );
  }

  if (!lyrics || !lyrics.trim()) {
    return (
      <div
        className={cn(
          "flex h-full min-h-[280px] flex-col items-center justify-center px-6 text-center",
          className,
        )}
      >
        <div
          className="flex size-14 items-center justify-center rounded-full border border-hairline-strong bg-surface/65 backdrop-blur-md"
          style={{ boxShadow: `0 0 32px -6px ${c1}55` }}
        >
          <Sparkles size={22} strokeWidth={1.6} style={{ color: c1 }} />
        </div>
        <p className="mt-4 font-serif text-[18px] font-semibold text-ink-muted">暂无同步歌词</p>
        <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-ink-tertiary">
          播放时会自动联网下载同步歌词，也可手动触发重新匹配或载入本地{" "}
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[11.5px]">.lrc</code>。
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {onFetchLyrics && (
            <button
              type="button"
              disabled={fetching}
              onClick={onFetchLyrics}
              className="flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium text-white shadow-md transition-all hover:brightness-110 disabled:opacity-50"
              style={{
                background: `linear-gradient(135deg, ${c1}, ${c2})`,
                boxShadow: `0 8px 20px -5px ${c1}88`,
              }}
            >
              <CloudDownload size={14} strokeWidth={1.85} />
              自动下载歌词
            </button>
          )}
          {onEditLyrics && (
            <button
              type="button"
              onClick={onEditLyrics}
              className="flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface/60 px-4 text-[12.5px] font-medium text-ink-muted backdrop-blur-md transition-colors hover:border-accent/60 hover:text-ink"
            >
              <FileText size={13.5} strokeWidth={1.7} />
              手动粘贴 / 载入
            </button>
          )}
        </div>
      </div>
    );
  }

  const refetchOverlay = onFetchLyrics && (
    <button
      type="button"
      disabled={fetching}
      onClick={onFetchLyrics}
      title="重新联网匹配并更新歌词"
      className="absolute top-2 right-2 z-10 flex h-7 items-center gap-1 rounded-full border border-hairline bg-surface/75 px-2.5 text-[11px] font-medium text-ink-subtle opacity-0 backdrop-blur-md transition-all group-hover/lyrics:opacity-100 hover:border-hairline-strong hover:text-ink disabled:opacity-70"
    >
      <RefreshCw size={11.5} className={fetching ? "animate-spin text-accent" : undefined} />
      <span>{fetching ? "匹配中…" : "重新匹配"}</span>
    </button>
  );

  // 纯文本歌词
  if (synced.length === 0) {
    const plainLines = lyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return (
      <div className={cn("group/lyrics relative h-full min-h-0", className)}>
        {refetchOverlay}
        <div
          className={cn(
            "h-full overflow-y-auto px-2 py-12",
            align === "center" ? "text-center" : "text-left",
          )}
          style={{
            maskImage: "linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)",
          }}
        >
          <div className={cn("flex flex-col gap-4", align === "center" && "mx-auto max-w-xl")}>
            {plainLines.map((line, i) => (
              <p key={i} className="font-serif text-[18px] leading-relaxed text-ink-muted">
                {line}
              </p>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("group/lyrics relative h-full min-h-0", className)}>
      {refetchOverlay}
      <div
        ref={containerRef}
        className="h-full overflow-y-auto px-1 py-28"
        style={{
          maskImage: "linear-gradient(to bottom, transparent 0%, black 16%, black 82%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 16%, black 82%, transparent 100%)",
        }}
      >
        <div
          className={cn(
            "flex flex-col gap-5",
            align === "center" ? "mx-auto max-w-2xl items-center text-center" : "items-start text-left",
          )}
        >
          {synced.map((line, idx) => {
            const isActive = idx === activeIdx;
            const distance = activeIdx >= 0 ? Math.abs(idx - activeIdx) : 1;
            const shouldSoftBlur = !isActive && distance >= 2;
            return (
              <button
                key={`${line.time}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSeek(line.time)}
                className={cn(
                  "cursor-pointer rounded-xl px-2 py-1 font-serif leading-[1.45] tracking-[-0.01em] transition-all duration-300 ease-out hover:opacity-100! hover:blur-none!",
                  align === "center" ? "origin-center text-center" : "origin-left text-left",
                  isActive
                    ? "scale-[1.03] text-[24px] font-semibold text-ink sm:text-[27px]"
                    : "text-[17px] font-medium text-ink-subtle sm:text-[19px]",
                  shouldSoftBlur && "blur-[0.65px]",
                )}
                style={{
                  opacity: isActive ? 1 : Math.max(0.22, 0.64 - distance * 0.11),
                  textShadow: isActive ? `0 0 28px ${c1}55, 0 0 12px ${c2}28` : undefined,
                }}
              >
                {line.text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
