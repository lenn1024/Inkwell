"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { ALL_NAV_ITEMS } from "./nav";
import { Kbd } from "@/components/ui/Kbd";
import { useSaveIndicator } from "@/lib/save-indicator";

export function Topbar({
  sidebarCollapsed,
  onToggleSidebar,
  onOpenMobileNav,
  onOpenPalette,
}: {
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobileNav: () => void;
  onOpenPalette: () => void;
}) {
  const pathname = usePathname();
  const current = ALL_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/"),
  );
  const save = useSaveIndicator();

  return (
    <header
      className="inkwell-topbar flex shrink-0 items-center gap-2 border-b border-hairline bg-canvas/75 px-3.5 backdrop-blur-md sm:px-5"
      style={{ height: "var(--tl-topbar-h)" }}
    >
      {/* 移动端抽屉触发 */}
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label="打开导航菜单"
        className="flex size-8 items-center justify-center rounded-btn text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink md:hidden"
      >
        <Menu size={17} strokeWidth={1.75} />
      </button>

      {/* 桌面端侧栏折叠按钮 */}
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label={sidebarCollapsed ? "展开侧栏（⌘B）" : "折叠侧栏（⌘B）"}
        title={sidebarCollapsed ? "展开侧栏（⌘B）" : "折叠侧栏（⌘B）"}
        className="hidden size-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-2 hover:text-ink md:flex"
      >
        {sidebarCollapsed ? (
          <PanelLeftOpen size={16} strokeWidth={1.6} />
        ) : (
          <PanelLeftClose size={16} strokeWidth={1.6} />
        )}
      </button>

      {/* 简洁当前位置 */}
      <nav aria-label="当前位置" className="flex min-w-0 items-center gap-1.5">
        <Link
          href={current?.href ?? "/notes"}
          className="truncate text-[13.5px] font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
        >
          {current?.crumb ?? "笔记"}
        </Link>
      </nav>

      <div className="flex-1" />

      {/* 保存状态徽标 */}
      {save !== "idle" && (
        <span
          className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 text-[11.5px] tabular-nums"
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
          <span className={save === "saved" ? "text-ink-subtle" : "text-ink-muted"}>
            {save === "saving" ? "保存中…" : save === "dirty" ? "未保存" : "已保存"}
          </span>
        </span>
      )}

      {/* ⌘K 全局命令面板入口 */}
      <button
        type="button"
        onClick={onOpenPalette}
        className="group flex h-8 items-center gap-2 rounded-btn border border-hairline bg-surface px-2.5 text-[12.5px] text-ink-subtle shadow-card transition-all duration-150 hover:border-hairline-strong hover:bg-surface-2 hover:text-ink sm:w-52 sm:px-3"
      >
        <Search size={13.5} strokeWidth={1.75} className="shrink-0 text-ink-tertiary group-hover:text-ink-subtle" />
        <span className="hidden flex-1 truncate text-left sm:inline">搜索或执行命令…</span>
        <span className="flex items-center gap-0.5">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
    </header>
  );
}
