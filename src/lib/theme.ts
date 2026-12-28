/**
 * 主题偏好（客户端）。存储在 localStorage，首屏由 layout 的内联脚本
 * 在绘制前落到 <html data-theme>，避免闪错色。
 * 深色是默认值；其余主题通过 tokens.css 的 html[data-theme="…"] 覆写生效。
 *
 * 主题集：
 * - 典藏双境 · 宋窑：tenmoku（曜夜建盏 · 深）/ celadon（天青汝窑 · 浅）/ song-system（宋窑昼夜随系统）
 * - 经典外观：dark（深色，默认）/ light（浅色）/ nebula（暖星云）/ sakura（樱花粉）/ system（跟随系统）
 */

export type ResolvedTheme = "dark" | "light" | "nebula" | "sakura" | "tenmoku" | "celadon";
export type ThemePref = ResolvedTheme | "system" | "song-system";

export const THEME_KEY = "inkwell.theme";

export const THEME_PREFS: ReadonlyArray<{ value: ThemePref; label: string }> = [
  { value: "dark", label: "深色" },
  { value: "light", label: "浅色" },
  { value: "nebula", label: "暖星云" },
  { value: "sakura", label: "樱花粉" },
  { value: "tenmoku", label: "曜夜建盏" },
  { value: "celadon", label: "天青汝窑" },
  { value: "system", label: "跟随系统" },
  { value: "song-system", label: "宋窑 · 随系统" },
];

export const RESOLVED_THEME_LABEL: Record<ResolvedTheme, string> = {
  dark: "深色",
  light: "浅色",
  nebula: "暖星云",
  sakura: "樱花粉",
  tenmoku: "曜夜建盏",
  celadon: "天青汝窑",
};

const VALID_PREFS = new Set<string>([
  "dark",
  "light",
  "nebula",
  "sakura",
  "tenmoku",
  "celadon",
  "system",
  "song-system",
]);

/** 存储值归一化：非法/缺失一律回默认深色 */
export function normalizeThemePref(v: string | null | undefined): ThemePref {
  if (typeof v === "string" && VALID_PREFS.has(v)) {
    return v as ThemePref;
  }
  return "dark";
}

/** 偏好 → 生效主题（纯函数，便于单测；systemDark 由调用方传入） */
export function resolveTheme(pref: ThemePref, systemDark: boolean): ResolvedTheme {
  if (pref === "system") return systemDark ? "dark" : "light";
  if (pref === "song-system") return systemDark ? "tenmoku" : "celadon";
  return pref;
}

/** 当前系统是否偏好深色（非浏览器环境返回 true，与默认深色一致） */
export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** 把生效主题写到 <html data-theme>（变量层换肤，组件零改动） */
export function applyResolvedTheme(resolved: ResolvedTheme): void {
  document.documentElement.setAttribute("data-theme", resolved);
}

/** 应用一个偏好：解析并写 DOM。返回生效主题。 */
export function applyThemePref(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref, systemPrefersDark());
  applyResolvedTheme(resolved);
  return resolved;
}
