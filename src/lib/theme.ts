/**
 * 主题偏好（客户端）。存储在 localStorage，首屏由 layout 的内联脚本
 * 在绘制前落到 <html data-theme>，避免闪错色。
 * 深色是默认值；浅色通过 tokens.css 的 html[data-theme="light"] 覆写生效。
 */

export type ThemePref = "dark" | "light" | "system";

export const THEME_KEY = "isle.theme";

export const THEME_PREFS: ReadonlyArray<{ value: ThemePref; label: string }> = [
  { value: "dark", label: "深色" },
  { value: "light", label: "浅色" },
  { value: "system", label: "跟随系统" },
];

/** 存储值归一化：非法/缺失一律回默认深色 */
export function normalizeThemePref(v: string | null | undefined): ThemePref {
  return v === "light" || v === "system" ? v : "dark";
}

/** 偏好 → 生效主题（纯函数，便于单测；systemDark 由调用方传入） */
export function resolveTheme(pref: ThemePref, systemDark: boolean): "dark" | "light" {
  if (pref === "system") return systemDark ? "dark" : "light";
  return pref;
}

/** 当前系统是否偏好深色（非浏览器环境返回 true，与默认深色一致） */
export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** 把生效主题写到 <html data-theme>（变量层换肤，组件零改动） */
export function applyResolvedTheme(resolved: "dark" | "light"): void {
  document.documentElement.setAttribute("data-theme", resolved);
}

/** 应用一个偏好：解析并写 DOM。返回生效主题。 */
export function applyThemePref(pref: ThemePref): "dark" | "light" {
  const resolved = resolveTheme(pref, systemPrefersDark());
  applyResolvedTheme(resolved);
  return resolved;
}
