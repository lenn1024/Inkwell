"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";
import { ALL_NAV_ITEMS } from "./nav";
import { Kbd } from "@/components/ui/Kbd";
import { useSaveIndicator } from "@/lib/save-indicator";

export function Topbar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const pathname = usePathname();
  const current = ALL_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/"),
  );
  const save = useSaveIndicator();

  return (
    <header
      className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline bg-surface/60 px-4 backdrop-blur-sm"
      style={{ height: "var(--tl-topbar-h)" }}
    >
      {/* 面包屑 */}
      <nav aria-label="面包屑" className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden className="text-[13px] text-ink-tertiary">
          Isle
        </span>
        <span aria-hidden className="text-ink-tertiary">
          <ChevronRight size={12} strokeWidth={1.5} />
        </span>
        <Link
          href={current?.href ?? "/journal"}
          className="truncate text-[13px] font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
        >
          {current?.crumb ?? "日记"}
        </Link>
      </nav>

      <div className="flex-1" />

      {/* 保存状态点（编辑器 autosave 驱动） */}
      {save !== "idle" && (
        <span
          className="flex items-center gap-1.5 text-[11px] tabular-nums"
          aria-live="polite"
        >
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${
              save === "saving"
                ? "animate-pulse bg-warning"
                : save === "dirty"
                  ? "bg-warning"
                  : "bg-success"
            }`}
          />
          <span
            className={
              save === "saved" ? "text-ink-tertiary" : "text-ink-subtle"
            }
          >
            {save === "saving" ? "保存中" : save === "dirty" ? "未保存" : "已保存"}
          </span>
        </span>
      )}

      {/* ⌘K 搜索入口 */}
      <button
        type="button"
        onClick={onOpenPalette}
        className="flex h-7 items-center gap-2 rounded-btn border border-hairline bg-surface-2 px-2.5 text-[12px] text-ink-tertiary transition-colors duration-150 hover:border-hairline-strong hover:text-ink-subtle"
      >
        <Search size={13} strokeWidth={1.5} />
        <span>搜索…</span>
        <span className="flex items-center gap-0.5">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
    </header>
  );
}
