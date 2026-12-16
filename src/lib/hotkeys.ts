"use client";

import { useEffect, useRef } from "react";

/**
 * 全局快捷键管理 —— 中文 IME 安全。
 *
 * 规则：
 * 1. compositionstart → compositionend 期间（含 keyCode 229 / isComposing）
 *    不触发任何快捷动作，保证拼音输入 "命令" 时按逗号不误触。
 * 2. 组合键一律带 mod（Mac ⌘ / Win Ctrl），单键快捷（如 ?）仅非编辑态触发。
 */

export type HotkeyHandler = (e: KeyboardEvent) => void;

export interface HotkeyBinding {
  /** 形如 "mod+k" "mod+shift+a" "?" */
  combo: string;
  /** 允许在输入框/编辑器内触发（默认仅组合键允许） */
  inEditor?: boolean;
  handler: HotkeyHandler;
}

let composing = false;

if (typeof window !== "undefined") {
  window.addEventListener("compositionstart", () => {
    composing = true;
  });
  window.addEventListener("compositionend", () => {
    composing = false;
  });
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function matches(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split("+");
  const key = parts[parts.length - 1];
  const needMod = parts.includes("mod");
  const needShift = parts.includes("shift");
  const needAlt = parts.includes("alt");

  const mod = e.metaKey || e.ctrlKey;
  if (needMod !== mod) return false;
  if (needShift !== e.shiftKey) return false;
  if (needAlt !== e.altKey) return false;

  // e.key 在按下 shift 时是大写，统一小写比较
  const eKey = e.key.toLowerCase();
  if (eKey !== key) return false;
  // 修饰键单独按下时 e.key 是修饰键名本身，避免 "mod+shift" 匹配到 "mod+shift+shift"
  if (["shift", "control", "meta", "alt"].includes(eKey)) return false;
  return true;
}

export function useGlobalHotkeys(bindings: HotkeyBinding[]): void {
  const ref = useRef(bindings);
  ref.current = bindings;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // IME 组合输入保护
      if (composing || e.isComposing || e.keyCode === 229) return;
      if (e.defaultPrevented) return;

      for (const b of ref.current) {
        if (!matches(e, b.combo)) continue;
        const editable = isEditable(e.target);
        const hasMod = e.metaKey || e.ctrlKey;
        if (editable && !b.inEditor && !hasMod) continue;
        e.preventDefault();
        b.handler(e);
        return;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
