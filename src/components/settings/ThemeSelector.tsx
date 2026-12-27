"use client";

import * as React from "react";
import { Check, Flower2, Monitor, Moon, Sparkles, Sun } from "lucide-react";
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
import { saveThemePrefAction } from "@/lib/actions/settings";
import { cn } from "@/lib/utils";

const PREF_META: Record<
  ThemePref,
  {
    icon: React.ReactNode;
    desc: string;
    bg: string;
    card: string;
    accent: string;
  }
> = {
  dark: {
    icon: <Moon size={14} strokeWidth={1.7} aria-hidden />,
    desc: "石墨深色",
    bg: "#0b0c10",
    card: "#181b22",
    accent: "#6875e2",
  },
  light: {
    icon: <Sun size={14} strokeWidth={1.7} aria-hidden />,
    desc: "宣纸暖白",
    bg: "#f4f3ef",
    card: "#ffffff",
    accent: "#5864ce",
  },
  nebula: {
    icon: <Sparkles size={14} strokeWidth={1.7} aria-hidden />,
    desc: "日落暖杏",
    bg: "#faf2e8",
    card: "#fffdf9",
    accent: "#d46022",
  },
  sakura: {
    icon: <Flower2 size={14} strokeWidth={1.7} aria-hidden />,
    desc: "粉雾玫瑰",
    bg: "#f8eff3",
    card: "#ffffff",
    accent: "#bd3f74",
  },
  system: {
    icon: <Monitor size={14} strokeWidth={1.7} aria-hidden />,
    desc: "自动深浅",
    bg: "linear-gradient(135deg, #0b0c10 50%, #f4f3ef 50%)",
    card: "#6875e2",
    accent: "#6875e2",
  },
};

export function ThemeSelector() {
  const [pref, setPref] = React.useState<ThemePref>("dark");
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    const initial = normalizeThemePref(window.localStorage.getItem(THEME_KEY));
    setPref(initial);
    applyThemePref(initial);
    setHydrated(true);
  }, []);

  const systemDark = hydrated ? systemPrefersDark() : true;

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
    void saveThemePrefAction(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label="主题"
      className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5"
    >
      {THEME_PREFS.map((opt) => {
        const active = hydrated && pref === opt.value;
        const resolved = resolveTheme(opt.value, systemDark);
        const meta = PREF_META[opt.value];
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={opt.value === "system" ? `当前生效：${RESOLVED_THEME_LABEL[resolved]}` : undefined}
            onClick={() => select(opt.value)}
            className={cn(
              "group relative flex flex-col items-start gap-2.5 rounded-card border p-2.5 text-left transition-all duration-150",
              active
                ? "border-accent bg-accent/10 shadow-sm"
                : "border-hairline bg-surface-2/60 hover:border-hairline-strong hover:bg-surface-2",
            )}
          >
            {/* 迷你色板预览 */}
            <div
              aria-hidden
              className="relative flex h-11 w-full items-end justify-between overflow-hidden rounded-[8px] border border-black/15 p-1.5"
              style={{ background: meta.bg }}
            >
              {opt.value !== "system" && (
                <span
                  className="h-5 w-8 rounded-[4px] border border-white/10"
                  style={{ background: meta.card }}
                />
              )}
              <span
                className="ml-auto size-3 rounded-full shadow-sm"
                style={{ background: meta.accent }}
              />
            </div>

            <div className="flex w-full items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                <span className={cn(active ? "text-accent" : "text-ink-tertiary")}>{meta.icon}</span>
                {opt.label}
              </span>
              {active && (
                <span className="flex size-4 items-center justify-center rounded-full bg-accent text-white">
                  <Check size={10} strokeWidth={2.5} />
                </span>
              )}
            </div>
            <span className="text-[11px] text-ink-tertiary">{meta.desc}</span>
          </button>
        );
      })}
    </div>
  );
}
