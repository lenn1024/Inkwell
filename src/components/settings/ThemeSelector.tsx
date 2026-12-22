"use client";

import * as React from "react";
import { Flower2, Monitor, Moon, Sparkles, Sun } from "lucide-react";
import {
  applyThemePref,
  normalizeThemePref,
  resolveTheme,
  RESOLVED_THEME_LABEL,
  systemPrefersDark,
  THEME_KEY,
  THEME_PREFS,
  type ThemePref,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

const PREF_ICON: Record<ThemePref, React.ReactNode> = {
  dark: <Moon size={15} strokeWidth={1.5} aria-hidden />,
  light: <Sun size={15} strokeWidth={1.5} aria-hidden />,
  nebula: <Sparkles size={15} strokeWidth={1.5} aria-hidden />,
  sakura: <Flower2 size={15} strokeWidth={1.5} aria-hidden />,
  system: <Monitor size={15} strokeWidth={1.5} aria-hidden />,
};

/**
 * 主题切换（设置页）。结构切换 → 中性选中态（bg-surface-4 + font-medium），
 * 遵循「accent 只留给主行动与内容筛选」的规则。
 */
export function ThemeSelector() {
  const [pref, setPref] = React.useState<ThemePref>("dark");
  const [hydrated, setHydrated] = React.useState(false);

  // 首帧从 localStorage 对齐（SSR 默认深色，避免服务端/客户端渲染不一致）
  React.useEffect(() => {
    setPref(normalizeThemePref(window.localStorage.getItem(THEME_KEY)));
    setHydrated(true);
  }, []);

  // system 的生效提示依赖 matchMedia：SSR/首帧用与服务器一致的值，挂载后才取真实值
  const systemDark = hydrated ? systemPrefersDark() : true;

  // 「跟随系统」时监听系统偏好变化，实时换肤
  React.useEffect(() => {
    if (pref !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemePref("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  function select(next: ThemePref) {
    setPref(next);
    window.localStorage.setItem(THEME_KEY, next);
    applyThemePref(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label="主题"
      className="mt-3 inline-flex max-w-full flex-wrap items-center gap-1 rounded-btn border border-hairline bg-surface-2 p-1"
    >
      {THEME_PREFS.map((opt) => {
        const active = hydrated && pref === opt.value;
        const resolved = resolveTheme(opt.value, systemDark);
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={opt.value === "system" ? `当前生效：${RESOLVED_THEME_LABEL[resolved]}` : undefined}
            onClick={() => select(opt.value)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-[13px] transition-colors duration-150",
              active
                ? "bg-surface-4 font-medium text-ink"
                : "text-ink-subtle hover:bg-surface-3 hover:text-ink",
            )}
          >
            {PREF_ICON[opt.value]}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
