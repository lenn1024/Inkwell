"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 朱砂印章（宋式书画落款印）：
 * - solid（白文阴刻）：朱砂底白字，厚重古雅，常用于体裁标印与卷尾落款
 * - outline（朱文阳刻）：透明底朱砂双框红字，清雅灵动，常用于宣纸留白处
 */
export function SealStamp({
  text,
  variant = "solid",
  size = "md",
  className,
}: {
  text: string;
  variant?: "solid" | "outline";
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeCls =
    size === "xs"
      ? "size-5 text-[10.5px] rounded-[4px]"
      : size === "sm"
        ? "size-6 text-[11.5px] rounded-[5px]"
        : size === "lg"
          ? "size-11 text-[18px] rounded-[7px]"
          : "size-8 text-[14px] rounded-[6px]";

  const isMulti = [...text].length > 1;

  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center font-serif font-semibold leading-none select-none",
        sizeCls,
        variant === "solid"
          ? "bg-[#b83b2a] text-[#fdf7f2] shadow-[0_2px_8px_rgba(184,59,42,0.28)]"
          : "border-[1.5px] border-[#b83b2a]/85 bg-[#b83b2a]/[0.05] text-[#b83b2a]",
        className,
      )}
    >
      {/* 内嵌极细篆框 */}
      <span
        className={cn(
          "pointer-events-none absolute inset-[2px] rounded-[3px] border",
          variant === "solid" ? "border-[#fdf7f2]/35" : "border-[#b83b2a]/35",
        )}
      />
      <span
        className={cn(
          "relative",
          isMulti && "text-[0.68em] tracking-[-0.04em]",
        )}
        style={isMulti ? { writingMode: "vertical-rl" } : undefined}
      >
        {text}
      </span>
    </span>
  );
}

/**
 * 淡墨远山与轻烟意境水墨画境（纯 SVG，极低透明度，自动随四套主题呼吸融合）
 */
export function InkLandscapeBackdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden select-none", className)}
    >
      {/* 顶部极轻朱砂晨雾 / 月华微光 */}
      <div
        className="absolute -top-24 left-1/3 h-64 w-[540px] -translate-x-1/2 rounded-full opacity-[0.09] blur-[90px]"
        style={{ background: "radial-gradient(circle, #b83b2a, transparent 70%)" }}
      />
      <div
        className="absolute top-12 right-[10%] h-72 w-96 rounded-full opacity-[0.07] blur-[100px]"
        style={{ background: "radial-gradient(circle, var(--tl-accent), transparent 72%)" }}
      />

      {/* 底部宋式淡墨远山重峦 */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-[220px] w-full text-ink opacity-[0.055]"
      >
        {/* 远峰一层 */}
        <path
          fill="currentColor"
          fillOpacity="0.45"
          d="M0,224 C160,168 290,118 440,148 C590,178 720,92 910,122 C1100,152 1260,84 1440,136 L1440,320 L0,320 Z"
        />
        {/* 中峰二层 */}
        <path
          fill="currentColor"
          fillOpacity="0.62"
          d="M0,256 C210,196 360,218 540,178 C720,138 860,192 1040,164 C1220,136 1330,178 1440,196 L1440,320 L0,320 Z"
        />
        {/* 近山轻岚三层 */}
        <path
          fill="currentColor"
          fillOpacity="0.85"
          d="M0,284 C260,248 450,276 690,236 C930,196 1160,244 1440,218 L1440,320 L0,320 Z"
        />
      </svg>
    </div>
  );
}
