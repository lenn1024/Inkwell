"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";

/** 应用级错误边界：安静提示 + 重试（根布局内渲染） */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-canvas px-4 text-center">
      <TriangleAlert size={20} strokeWidth={1.5} className="text-warning" aria-hidden />
      <p className="text-[15px] font-medium text-ink">出了点问题</p>
      <p className="max-w-md text-[13px] leading-5 text-ink-tertiary">
        {error.digest ? `错误代码 ${error.digest}` : error.message || "页面加载失败"}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-1 flex h-8 items-center gap-2 rounded-btn border border-hairline bg-surface-2 px-3 text-[13px] text-ink-subtle transition-colors duration-150 hover:border-hairline-strong hover:text-ink"
      >
        <RotateCcw size={13} strokeWidth={1.5} aria-hidden />
        重试
      </button>
    </div>
  );
}
