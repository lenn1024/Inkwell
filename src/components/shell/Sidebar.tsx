"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Keyboard } from "lucide-react";
import { NAV_SECTIONS, NAV_SETTINGS, type NavItem } from "./nav";
import { cn } from "@/lib/utils";

export function Sidebar({
  collapsed,
  indexCount = 0,
  onOpenShortcuts,
}: {
  collapsed: boolean;
  indexCount?: number;
  onOpenShortcuts: () => void;
}) {
  return (
    <aside
      data-collapsed={collapsed}
      className="relative z-20 flex h-full shrink-0 flex-col border-r border-hairline bg-surface transition-[width] duration-200 ease-quiet"
      style={{ width: collapsed ? "var(--tl-sidebar-w-collapsed)" : "var(--tl-sidebar-w)" }}
      aria-label="主导航"
    >
      {/* 品牌区 */}
      <Link
        href="/journal"
        className="flex h-14 items-center gap-2.5 px-4"
        title={collapsed ? "Isle 屿" : undefined}
      >
        <span
          aria-hidden
          className="flex size-6 shrink-0 items-center justify-center rounded-chip bg-accent text-[12px] font-semibold text-canvas"
          style={{ color: "#fff" }}
        >
          屿
        </span>
        {!collapsed && (
          <span className="text-[14px] font-semibold tracking-tight text-ink">Isle 屿</span>
        )}
      </Link>

      {/* 导航节 */}
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            {!collapsed && (
              <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-ink-tertiary">
                {section.title}
              </p>
            )}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => (
                <SidebarLink key={item.id} item={item} collapsed={collapsed} />
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* 底部：索引状态 + 设置 + 快捷键帮助 */}
      <div className="border-t border-hairline px-2 py-2">
        <div className="flex items-center gap-1">
          <ul className="flex min-w-0 flex-1 flex-col gap-0.5">
            <SidebarLink item={NAV_SETTINGS} collapsed={collapsed} />
          </ul>
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="快捷键帮助（⌘⇧?）"
            title="快捷键帮助（⌘⇧?）"
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-btn text-ink-tertiary transition-colors duration-150 hover:bg-surface-2 hover:text-ink-subtle",
              collapsed && "mx-auto",
            )}
          >
            <Keyboard size={15} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        {!collapsed && (
          <p className="mt-2 flex items-center gap-1.5 px-2 text-[11px] text-ink-tertiary">
            <span
              aria-hidden
              className={
                indexCount > 0
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-ink-tertiary"
              }
            />
            {indexCount > 0 ? `索引就绪 · ${indexCount} 页` : "索引未构建"}
          </p>
        )}
      </div>
    </aside>
  );
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const pathname = usePathname();
  const Icon = item.icon;
  const active = pathname === item.href || pathname.startsWith(item.href + "/");

  return (
    <li>
      <Link
        href={item.href}
        title={collapsed ? item.label : undefined}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-8 items-center gap-2.5 rounded-btn px-2 text-[13px] text-ink-subtle transition-colors duration-150",
          collapsed && "justify-center px-0",
          active
            ? "bg-surface-4 text-ink"
            : "hover:bg-surface-2 hover:text-ink-muted",
        )}
      >
        <Icon
          size={16}
          strokeWidth={1.5}
          className={cn("shrink-0", active ? "text-ink" : "text-ink-tertiary group-hover:text-ink-subtle")}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </Link>
    </li>
  );
}
