"use client";

import * as React from "react";
import { Check, Droplets, Eclipse, Flower2, Monitor, Moon, Sparkles, Sun, SunMoon } from "lucide-react";
import {
  applyThemePref,
  normalizeThemePref,
  resolveTheme,
  RESOLVED_THEME_LABEL,
  systemPrefersDark,
  THEME_KEY,
  type ThemePref,
} from "@/lib/theme";
import { saveThemePrefAction } from "@/lib/actions/settings";
import { cn } from "@/lib/utils";

type ClassicPref = "dark" | "light" | "nebula" | "sakura" | "system";
type SongPairPref = "tenmoku" | "celadon";

const SONG_PAIR_META: ReadonlyArray<{
  value: SongPairPref;
  label: string;
  en: string;
  modeTag: string;
  desc: string;
  icon: React.ReactNode;
  swatches: [string, string, string, string];
  preview: {
    canvas: string;
    glow: string;
    sidebar: string;
    sidebarBorder: string;
    rail: string;
    card: string;
    cardBorder: string;
    paper: string;
    paperBorder: string;
    paperInk: string;
    paperMuted: string;
    accent: string;
    accentGlow: string;
    gold: string;
    seal: string;
  };
}> = [
  {
    value: "tenmoku",
    label: "曜夜建盏",
    en: "Tenmoku",
    modeTag: "深境",
    desc: "建窑玄铁黑釉 · 磁青玄笺 · 鎏金微芒",
    icon: <Eclipse size={14} strokeWidth={1.7} aria-hidden />,
    swatches: ["#070c0d", "#0e1719", "#1b857a", "#d9ae64"],
    preview: {
      canvas: "#070c0d",
      glow: "radial-gradient(68% 68% at 24% 0%, rgba(42,168,152,0.34), transparent 70%), radial-gradient(56% 56% at 90% 8%, rgba(217,174,100,0.22), transparent 68%)",
      sidebar: "linear-gradient(180deg, #0d1618 0%, #070c0d 100%)",
      sidebarBorder: "rgba(206, 226, 218, 0.14)",
      rail: "linear-gradient(180deg, #62dcd0 0%, #d9ae64 100%)",
      card: "#0f181a",
      cardBorder: "rgba(217, 174, 100, 0.22)",
      paper: "#0e1719",
      paperBorder: "rgba(217, 174, 100, 0.34)",
      paperInk: "#f2ede2",
      paperMuted: "rgba(142, 164, 159, 0.65)",
      accent: "linear-gradient(180deg, #249b8e 0%, #16756b 100%)",
      accentGlow: "0 2px 10px rgba(36, 155, 142, 0.55)",
      gold: "#d9ae64",
      seal: "#c94a36",
    },
  },
  {
    value: "celadon",
    label: "天青汝窑",
    en: "Celadon",
    modeTag: "浅境",
    desc: "雨过天青瓷雾 · 澄心素宣 · 开片金丝",
    icon: <Droplets size={14} strokeWidth={1.7} aria-hidden />,
    swatches: ["#e6eeec", "#fcf9f1", "#176e67", "#b07f2e"],
    preview: {
      canvas: "#e6eeec",
      glow: "radial-gradient(66% 64% at 22% 0%, rgba(42,148,138,0.20), transparent 68%), radial-gradient(56% 56% at 88% 4%, rgba(206,162,86,0.24), transparent 68%)",
      sidebar: "linear-gradient(180deg, #f3f8f6 0%, #e5eeec 100%)",
      sidebarBorder: "rgba(20, 56, 54, 0.13)",
      rail: "linear-gradient(180deg, #1a7c74 0%, #b88838 100%)",
      card: "#f8fbfa",
      cardBorder: "rgba(20, 56, 54, 0.12)",
      paper: "#fcf9f1",
      paperBorder: "rgba(176, 127, 46, 0.34)",
      paperInk: "#162220",
      paperMuted: "rgba(79, 105, 102, 0.55)",
      accent: "linear-gradient(180deg, #1d7f76 0%, #135c56 100%)",
      accentGlow: "0 2px 8px rgba(23, 110, 103, 0.35)",
      gold: "#b07f2e",
      seal: "#b83b2a",
    },
  },
];

const CLASSIC_PREFS: ReadonlyArray<{
  value: ClassicPref;
  label: string;
  desc: string;
  icon: React.ReactNode;
  bg: string;
  card: string;
  accent: string;
}> = [
  {
    value: "dark",
    label: "深色",
    desc: "石墨深色",
    icon: <Moon size={14} strokeWidth={1.7} aria-hidden />,
    bg: "#0b0c10",
    card: "#181b22",
    accent: "#6875e2",
  },
  {
    value: "light",
    label: "浅色",
    desc: "宣纸暖白",
    icon: <Sun size={14} strokeWidth={1.7} aria-hidden />,
    bg: "#f4f3ef",
    card: "#ffffff",
    accent: "#5864ce",
  },
  {
    value: "nebula",
    label: "暖星云",
    desc: "日落暖杏",
    icon: <Sparkles size={14} strokeWidth={1.7} aria-hidden />,
    bg: "#faf2e8",
    card: "#fffdf9",
    accent: "#d46022",
  },
  {
    value: "sakura",
    label: "樱花粉",
    desc: "粉雾玫瑰",
    icon: <Flower2 size={14} strokeWidth={1.7} aria-hidden />,
    bg: "#f8eff3",
    card: "#ffffff",
    accent: "#bd3f74",
  },
  {
    value: "system",
    label: "跟随系统",
    desc: "自动深浅",
    icon: <Monitor size={14} strokeWidth={1.7} aria-hidden />,
    bg: "linear-gradient(135deg, #0b0c10 50%, #f4f3ef 50%)",
    card: "#6875e2",
    accent: "#6875e2",
  },
];

export function ThemeSelector() {
  const [pref, setPref] = React.useState<ThemePref>("dark");
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    const sync = () => {
      const stored = normalizeThemePref(window.localStorage.getItem(THEME_KEY));
      setPref(stored);
      applyThemePref(stored);
    };
    sync();
    setHydrated(true);

    // 侧栏快捷换肤时同步设置页选中态
    const observer = new MutationObserver(() => {
      const stored = normalizeThemePref(window.localStorage.getItem(THEME_KEY));
      setPref(stored);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  const systemDark = hydrated ? systemPrefersDark() : true;

  React.useEffect(() => {
    if ((pref !== "system" && pref !== "song-system") || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemePref(pref);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  function select(next: ThemePref) {
    setPref(next);
    window.localStorage.setItem(THEME_KEY, next);
    applyThemePref(next);
    void saveThemePrefAction(next);
  }

  const songAutoActive = hydrated && pref === "song-system";
  const songAutoResolved = resolveTheme("song-system", systemDark);

  return (
    <div role="radiogroup" aria-label="主题" className="mt-4 flex flex-col gap-5">
      {/* ========== 典藏双境 · 宋窑（成对深浅双模式展台） ========== */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-[13px] font-semibold tracking-[0.04em] text-ink">
              典藏双境 · 宋窑
            </span>
            <span className="text-[11.5px] text-ink-tertiary">
              建盏玄釉与汝窑天青，一暗一明互为镜像
            </span>
          </div>

          <button
            type="button"
            role="radio"
            aria-checked={songAutoActive}
            title={`随系统昼夜自动切换（当前：${RESOLVED_THEME_LABEL[songAutoResolved]}）`}
            onClick={() => select("song-system")}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-all duration-150",
              songAutoActive
                ? "border-accent bg-accent/14 text-accent shadow-xs"
                : "border-hairline bg-surface-2/70 text-ink-subtle hover:border-hairline-strong hover:text-ink",
            )}
          >
            <SunMoon size={12.5} strokeWidth={1.75} aria-hidden />
            <span>随系统昼夜切换</span>
            {songAutoActive && (
              <span className="ml-0.5 rounded-full bg-accent/18 px-1.5 py-0.5 text-[10px] leading-none">
                {RESOLVED_THEME_LABEL[songAutoResolved]}
              </span>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SONG_PAIR_META.map((item) => {
            const active = hydrated && pref === item.value;
            const autoMatched = songAutoActive && songAutoResolved === item.value;
            const p = item.preview;

            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => select(item.value)}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-[15px] border p-3 text-left transition-all duration-200",
                  active
                    ? "border-accent bg-accent/10 shadow-sm ring-1 ring-accent/25"
                    : autoMatched
                      ? "border-accent/45 bg-surface-2/75 hover:border-accent/70"
                      : "border-hairline bg-surface-2/55 hover:border-hairline-strong hover:bg-surface-2/85",
                )}
              >
                {/* 迷你书房微缩画境预览 */}
                <div
                  aria-hidden
                  className="relative flex h-[96px] w-full overflow-hidden rounded-[10px] border border-black/15"
                  style={{ backgroundColor: p.canvas, backgroundImage: p.glow }}
                >
                  {/* 迷你侧栏 */}
                  <div
                    className="relative flex w-[28%] shrink-0 flex-col justify-between p-2"
                    style={{
                      backgroundImage: p.sidebar,
                      borderRight: `1px solid ${p.sidebarBorder}`,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="flex size-3.5 items-center justify-center rounded-[3.5px] font-serif text-[7.5px] font-semibold text-white"
                        style={{
                          backgroundImage: p.accent,
                          boxShadow: `inset 0 0 0 0.75px ${p.gold}`,
                        }}
                      >
                        墨
                      </span>
                      <span
                        className="h-1.5 w-7 rounded-full opacity-75"
                        style={{ backgroundColor: p.paperInk }}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <div className="relative flex items-center gap-1 pl-1.5">
                        <span
                          className="absolute inset-y-0 left-0 w-[2px] rounded-full"
                          style={{ backgroundImage: p.rail }}
                        />
                        <span
                          className="h-1.5 w-9 rounded-full"
                          style={{ backgroundColor: p.paperInk, opacity: 0.85 }}
                        />
                      </div>
                      <span
                        className="ml-1.5 h-1.5 w-7 rounded-full"
                        style={{ backgroundColor: p.paperMuted, opacity: 0.55 }}
                      />
                      <span
                        className="ml-1.5 h-1.5 w-8 rounded-full"
                        style={{ backgroundColor: p.paperMuted, opacity: 0.4 }}
                      />
                    </div>
                  </div>

                  {/* 迷你主工作区：左卡 + 右展宣纸页 */}
                  <div className="relative flex flex-1 items-center gap-2 p-2.5">
                    {/* 迷你列表卡片 + 宝石主按钮 */}
                    <div className="flex w-[44%] flex-col gap-1.5">
                      <div
                        className="flex h-3.5 w-11 items-center justify-center rounded-[4px]"
                        style={{ backgroundImage: p.accent, boxShadow: p.accentGlow }}
                      >
                        <span className="h-1 w-6 rounded-full bg-white/85" />
                      </div>
                      <div
                        className="flex flex-col gap-1 rounded-[6px] p-1.5"
                        style={{
                          backgroundColor: p.card,
                          border: `1px solid ${p.cardBorder}`,
                        }}
                      >
                        <span
                          className="h-1.5 w-10 rounded-full opacity-80"
                          style={{ backgroundColor: p.paperInk }}
                        />
                        <span
                          className="h-1 w-7 rounded-full opacity-55"
                          style={{ backgroundColor: p.paperMuted }}
                        />
                      </div>
                      <div
                        className="flex flex-col gap-1 rounded-[6px] p-1.5"
                        style={{
                          backgroundColor: p.card,
                          border: `1px solid ${p.cardBorder}`,
                        }}
                      >
                        <span
                          className="h-1.5 w-8 rounded-full opacity-75"
                          style={{ backgroundColor: p.paperInk }}
                        />
                        <span
                          className="h-1 w-11 rounded-full opacity-45"
                          style={{ backgroundColor: p.paperMuted }}
                        />
                      </div>
                    </div>

                    {/* 迷你宣纸 / 磁青玄笺浮页 */}
                    <div
                      className="relative flex h-full flex-1 flex-col justify-between rounded-[7px] p-2 shadow-sm"
                      style={{
                        backgroundColor: p.paper,
                        border: `1px solid ${p.paperBorder}`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="h-2 w-12 rounded-full opacity-90"
                          style={{ backgroundColor: p.paperInk }}
                        />
                        <span
                          className="size-2.5 rounded-[2px]"
                          style={{ backgroundColor: p.seal }}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <span
                          className="h-1 w-full rounded-full opacity-55"
                          style={{ backgroundColor: p.paperInk }}
                        />
                        <span
                          className="h-1 w-[82%] rounded-full opacity-45"
                          style={{ backgroundColor: p.paperInk }}
                        />
                        <div className="flex items-center gap-1 pt-0.5">
                          <span
                            className="h-3 w-[2px] rounded-full"
                            style={{ backgroundColor: p.gold }}
                          />
                          <span
                            className="h-1 w-[68%] rounded-full opacity-60"
                            style={{ backgroundColor: p.paperMuted }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 卡片底栏信息 + 四色矿物色珠 */}
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn(active ? "text-accent" : "text-ink-tertiary")}>
                        {item.icon}
                      </span>
                      <span className="font-serif text-[14px] font-semibold tracking-[0.02em] text-ink">
                        {item.label}
                      </span>
                      <span className="font-mono text-[10.5px] text-ink-tertiary">{item.en}</span>
                      <span className="rounded-full border border-hairline-strong bg-surface px-1.5 py-0.5 text-[10px] leading-none text-ink-subtle">
                        {item.modeTag}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-ink-tertiary">{item.desc}</p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {active ? (
                      <span className="flex size-4.5 items-center justify-center rounded-full bg-accent text-white">
                        <Check size={10.5} strokeWidth={2.6} />
                      </span>
                    ) : (
                      <span className="size-4.5" aria-hidden />
                    )}
                    <div className="flex items-center -space-x-1" aria-hidden>
                      {item.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="size-3 rounded-full border border-hairline-bright shadow-xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========== 经典外观 ========== */}
      <div>
        <p className="mb-2.5 text-[11.5px] font-medium tracking-[0.04em] text-ink-tertiary">
          经典外观
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {CLASSIC_PREFS.map((opt) => {
            const active = hydrated && pref === opt.value;
            const resolved = resolveTheme(opt.value, systemDark);
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                title={
                  opt.value === "system" ? `当前生效：${RESOLVED_THEME_LABEL[resolved]}` : undefined
                }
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
                  style={{ background: opt.bg }}
                >
                  {opt.value !== "system" && (
                    <span
                      className="h-5 w-8 rounded-[4px] border border-white/10"
                      style={{ background: opt.card }}
                    />
                  )}
                  <span
                    className="ml-auto size-3 rounded-full shadow-sm"
                    style={{ background: opt.accent }}
                  />
                </div>

                <div className="flex w-full items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                    <span className={cn(active ? "text-accent" : "text-ink-tertiary")}>
                      {opt.icon}
                    </span>
                    {opt.label}
                  </span>
                  {active && (
                    <span className="flex size-4 items-center justify-center rounded-full bg-accent text-white">
                      <Check size={10} strokeWidth={2.5} />
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-ink-tertiary">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
