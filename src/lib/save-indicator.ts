"use client";

import * as React from "react";

/**
 * 保存状态指示（PageEditor → Topbar）。
 * 极简外部 store：autosave 流程写入，顶栏订阅渲染状态点。
 * idle=无指示 / dirty=未保存 / saving=保存中(amber pulse) / saved=已保存(3s 后回 idle)
 */
export type SaveIndicatorState = "idle" | "dirty" | "saving" | "saved";

let state: SaveIndicatorState = "idle";
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setSaveIndicator(next: SaveIndicatorState) {
  if (next === state) return;
  state = next;
  emit();
}

/** 页面卸载时清零（导航到别的路由不留残影） */
export function resetSaveIndicator() {
  setSaveIndicator("idle");
}

export function useSaveIndicator(): SaveIndicatorState {
  return React.useSyncExternalStore(subscribe, () => state, () => state);
}
