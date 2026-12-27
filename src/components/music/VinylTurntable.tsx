"use client";

import * as React from "react";
import { Disc3, Music2 } from "lucide-react";
import { musicCoverHref, type MusicTrackRow } from "@/lib/music-core";
import { cn } from "@/lib/utils";

/**
 * 博物馆级 Hi-Fi 黑胶唱盘 & 3D 浮动专辑封面舞台：
 * - vinyl 模式：大尺寸精密同心纹黑胶碟片（暂停定格角度不回跳）+ 柔和声场呼吸光环 + 流畅机械唱臂
 * - cover 模式：Apple Music 级大尺寸悬浮专辑封面 + 3D 跟随视差倾角与镜面柔光
 */
export function VinylTurntable({
  track,
  isPlaying,
  palette,
  mode = "vinyl",
  size = "lg",
  onTogglePlay,
}: {
  track: MusicTrackRow | null;
  isPlaying: boolean;
  palette: [string, string, string];
  mode?: "vinyl" | "cover";
  size?: "md" | "lg" | "xl";
  onTogglePlay: () => void;
}) {
  const [c1, c2, c3] = palette;
  const coverUrl = musicCoverHref(track?.cover_path);
  const [tilt, setTilt] = React.useState({ rx: 0, ry: 0, gx: 50, gy: 50 });

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (mode !== "cover") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 12,
      ry: (px - 0.5) * 12,
      gx: px * 100,
      gy: py * 100,
    });
  }

  function resetTilt() {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  }

  const dimClass =
    size === "xl"
      ? "size-[300px] sm:size-[360px] xl:size-[390px]"
      : size === "lg"
        ? "size-[250px] sm:size-[310px] xl:size-[340px]"
        : "size-[220px] sm:size-[250px]";

  const armClass =
    size === "xl"
      ? "h-[195px] w-[82px]"
      : size === "lg"
        ? "h-[172px] w-[74px]"
        : "h-[140px] w-[62px]";

  if (mode === "cover") {
    return (
      <div className="relative flex items-center justify-center py-2" style={{ perspective: 1100 }}>
        {/* 柔光漫射投影 */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute rounded-[36px] blur-[54px] transition-all duration-700",
            dimClass,
            isPlaying ? "scale-[0.96] opacity-55" : "scale-[0.86] opacity-28",
          )}
          style={{
            background: `radial-gradient(circle at 30% 30%, ${c1}, ${c2} 58%, ${c3})`,
          }}
        />

        <button
          type="button"
          onClick={onTogglePlay}
          onPointerMove={handlePointerMove}
          onPointerLeave={resetTilt}
          aria-label={isPlaying ? "暂停播放" : "开始播放"}
          className={cn(
            "group relative overflow-hidden rounded-[24px] transition-transform duration-500 ease-out focus-visible:outline-none",
            dimClass,
          )}
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${isPlaying ? 1 : 0.94})`,
            boxShadow: isPlaying
              ? `0 36px 76px -18px ${c1}66, 0 18px 36px -14px rgba(0,0,0,0.58)`
              : `0 18px 42px -16px rgba(0,0,0,0.48)`,
          }}
        >
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt={track?.title ?? "专辑封面"} className="size-full object-cover" />
          ) : (
            <div
              className="relative flex size-full flex-col items-center justify-center p-8 text-white"
              style={{
                background: `linear-gradient(145deg, ${c1} 0%, ${c2} 56%, #0f1117 100%)`,
              }}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 22% 18%, rgba(255,255,255,0.5) 0%, transparent 46%), radial-gradient(circle at 82% 82%, rgba(0,0,0,0.55) 0%, transparent 52%)",
                }}
              />
              <Music2 size={size === "xl" ? 72 : 58} strokeWidth={1.25} className="relative opacity-90 drop-shadow-lg" />
              <p className="relative mt-5 line-clamp-2 text-center font-serif text-[20px] font-semibold tracking-wide drop-shadow">
                {track?.title ?? "墨池留声"}
              </p>
              {track?.artist && (
                <p className="relative mt-1.5 truncate text-[13px] text-white/80">{track.artist}</p>
              )}
            </div>
          )}

          {/* 随光标移动的玻璃镜面反射 */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            style={{
              background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.24), transparent 55%)`,
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[24px] ring-1 ring-inset ring-white/20"
          />
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center py-2 select-none">
      {/* 唱片外围流动光环 */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute rounded-full blur-[46px] transition-all duration-700",
          dimClass,
          isPlaying ? "music-aura-pulse scale-105 opacity-50" : "scale-90 opacity-22",
        )}
        style={{
          background: `conic-gradient(from 120deg, ${c1}bb, ${c2}99, ${c3}88, ${c1}bb)`,
        }}
      />

      {/* 精密金属唱盘座 */}
      <div className="relative">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? "暂停黑胶唱盘" : "开始播放黑胶唱盘"}
          className={cn(
            "group relative flex items-center justify-center rounded-full p-[9px] transition-transform duration-300 active:scale-[0.985]",
            dimClass,
          )}
          style={{
            background: "linear-gradient(145deg, rgba(255,255,255,0.16), rgba(255,255,255,0.03) 45%, rgba(0,0,0,0.48))",
            boxShadow: `0 34px 72px -18px rgba(0,0,0,0.72), 0 0 0 1px rgba(255,255,255,0.09), 0 0 56px -16px ${c1}55`,
          }}
        >
          {/* 黑胶碟片（暂停定格角度） */}
          <div
            className="music-spin-vinyl relative flex size-full items-center justify-center overflow-hidden rounded-full"
            style={{
              animationPlayState: isPlaying ? "running" : "paused",
              background:
                "repeating-radial-gradient(circle at center, #111217 0px, #111217 2px, #1c1f29 2.55px, #0e0f14 4px)",
              boxShadow: "inset 0 0 36px rgba(0,0,0,0.88)",
            }}
          >
            {/* 真实黑胶十字光泽反射 */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full opacity-30"
              style={{
                background:
                  "conic-gradient(from 20deg, transparent 0deg, rgba(255,255,255,0.34) 22deg, transparent 54deg, transparent 180deg, rgba(255,255,255,0.28) 202deg, transparent 236deg)",
              }}
            />

            {/* 音轨分区细环 */}
            <div aria-hidden className="pointer-events-none absolute inset-[12%] rounded-full border border-white/[0.06]" />
            <div aria-hidden className="pointer-events-none absolute inset-[23%] rounded-full border border-white/[0.05]" />

            {/* 中心圆标（专辑封面或谐波艺术标贴） */}
            <div
              className="relative flex size-[48%] items-center justify-center overflow-hidden rounded-full shadow-xl ring-[4px] ring-black/80"
              style={{
                background: coverUrl
                  ? undefined
                  : `linear-gradient(135deg, ${c1}, ${c2} 62%, ${c3})`,
              }}
            >
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverUrl} alt={track?.title ?? ""} className="size-full object-cover" />
              ) : (
                <div className="flex flex-col items-center justify-center px-3 text-center text-white/95">
                  <Disc3 size={size === "xl" ? 32 : 26} strokeWidth={1.5} className="opacity-90" />
                  <span className="mt-1.5 line-clamp-1 max-w-full font-serif text-[10.5px] font-semibold tracking-widest uppercase opacity-85">
                    {track?.format || "HI-FI"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 固定镜面玻璃光泽层 */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-[9px] rounded-full opacity-35"
            style={{
              background:
                "linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 40%, transparent 66%, rgba(255,255,255,0.08) 100%)",
            }}
          />

          {/* 精密金属中心轴 */}
          <span
            aria-hidden
            className="pointer-events-none absolute flex size-7 items-center justify-center rounded-full border border-white/30 bg-gradient-to-br from-zinc-100 via-zinc-400 to-zinc-700 shadow-md"
          >
            <span className="size-2.5 rounded-full bg-canvas shadow-inner" />
          </span>
        </button>

        {/* 机械唱臂 */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute -top-2 -right-4 origin-[28px_28px] transition-transform duration-700",
            armClass,
          )}
          style={{
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            transform: isPlaying ? "rotate(21deg)" : "rotate(-5deg)",
          }}
        >
          <svg viewBox="0 0 74 176" fill="none" className="size-full drop-shadow-[0_8px_16px_rgba(0,0,0,0.48)]">
            <defs>
              <linearGradient id="inkwell-arm-metal" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#f3f4f6" />
                <stop offset="50%" stopColor="#9ca3af" />
                <stop offset="100%" stopColor="#4b5563" />
              </linearGradient>
              <radialGradient id="inkwell-arm-pivot" cx="40%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#f9fafb" />
                <stop offset="55%" stopColor="#6b7280" />
                <stop offset="100%" stopColor="#1f2937" />
              </radialGradient>
            </defs>
            <circle cx="28" cy="28" r="17" fill="#161820" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
            <circle cx="28" cy="28" r="10.5" fill="url(#inkwell-arm-pivot)" />
            <circle cx="28" cy="28" r="3.8" fill={isPlaying ? c1 : "#9ca3af"} />
            <rect x="23" y="4" width="10" height="12" rx="2.5" fill="url(#inkwell-arm-metal)" />
            <path
              d="M28 34 L28 110 Q28 128 16 142 L10 150"
              stroke="url(#inkwell-arm-metal)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <g transform="translate(8, 148) rotate(32)">
              <rect x="-5.5" y="-2" width="11.5" height="18" rx="2.5" fill="#1e222e" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
              <rect x="-2" y="13" width="5" height="3.5" rx="1" fill={isPlaying ? c2 : "#6b7280"} />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
