import { describe, expect, it } from "vitest";
import { normalizeThemePref, resolveTheme, THEME_PREFS } from "../src/lib/theme";

describe("normalizeThemePref（存储值归一化）", () => {
  it("合法值直通（含暖星云/樱花粉与宋窑双境）", () => {
    expect(normalizeThemePref("dark")).toBe("dark");
    expect(normalizeThemePref("light")).toBe("light");
    expect(normalizeThemePref("nebula")).toBe("nebula");
    expect(normalizeThemePref("sakura")).toBe("sakura");
    expect(normalizeThemePref("tenmoku")).toBe("tenmoku");
    expect(normalizeThemePref("celadon")).toBe("celadon");
    expect(normalizeThemePref("system")).toBe("system");
    expect(normalizeThemePref("song-system")).toBe("song-system");
  });

  it("非法/缺失回默认深色", () => {
    expect(normalizeThemePref(null)).toBe("dark");
    expect(normalizeThemePref(undefined)).toBe("dark");
    expect(normalizeThemePref("")).toBe("dark");
    expect(normalizeThemePref("Dark")).toBe("dark"); // 大小写敏感
    expect(normalizeThemePref("Nebula")).toBe("dark");
    expect(normalizeThemePref("Tenmoku")).toBe("dark");
    expect(normalizeThemePref("Celadon")).toBe("dark");
    expect(normalizeThemePref("auto")).toBe("dark");
    expect(normalizeThemePref("__proto__")).toBe("dark");
  });
});

describe("resolveTheme（偏好 → 生效主题）", () => {
  it("显式偏好不看系统，品牌色原样生效", () => {
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("nebula", true)).toBe("nebula");
    expect(resolveTheme("nebula", false)).toBe("nebula");
    expect(resolveTheme("sakura", true)).toBe("sakura");
    expect(resolveTheme("sakura", false)).toBe("sakura");
    expect(resolveTheme("tenmoku", true)).toBe("tenmoku");
    expect(resolveTheme("tenmoku", false)).toBe("tenmoku");
    expect(resolveTheme("celadon", true)).toBe("celadon");
    expect(resolveTheme("celadon", false)).toBe("celadon");
  });

  it("跟随系统按系统偏好解析，只在深/浅之间", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("宋窑昼夜跟随系统在曜夜建盏与天青汝窑之间切换", () => {
    expect(resolveTheme("song-system", true)).toBe("tenmoku");
    expect(resolveTheme("song-system", false)).toBe("celadon");
  });

  it("选项集合与类型一一对应", () => {
    expect(THEME_PREFS.map((p) => p.value)).toEqual([
      "dark",
      "light",
      "nebula",
      "sakura",
      "tenmoku",
      "celadon",
      "system",
      "song-system",
    ]);
  });
});
