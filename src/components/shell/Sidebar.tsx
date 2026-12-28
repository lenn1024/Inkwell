"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Droplets, Eclipse, Flower2, Keyboard, Moon, Plus, Sparkles, Sun, X } from "lucide-react";
import { NAV_SECTIONS, NAV_SETTINGS, type NavItem } from "./nav";
import {
  applyThemePref,
  normalizeThemePref,
  RESOLVED_THEME_LABEL,
  THEME_KEY,
  type ResolvedTheme,
} from "@/lib/theme";
import { saveThemePrefAction } from "@/lib/actions/settings";
import { cn } from "@/lib/utils";

const THEME_CYCLE: ResolvedTheme[] = ["dark", "light", "nebula", "sakura", "tenmoku", "celadon"];

const THEME_ICON: Record<ResolvedTheme, React.ReactNode> = {
  dark: <Moon size={15} strokeWidth={1.6} aria-hidden />,
  light: <Sun size={15} strokeWidth={1.6} aria-hidden />,
  nebula: <Sparkles size={15} strokeWidth={1.6} aria-hidden />,
  sakura: <Flower2 size={15} strokeWidth={1.6} aria-hidden />,
  tenmoku: <Eclipse size={15} strokeWidth={1.6} aria-hidden />,
  celadon: <Droplets size={15} strokeWidth={1.6} aria-hidden />,
};

export function Sidebar({
  collapsed,
  mobileOpen,
  indexCount = 0,
  creatingNote = false,
  onNewNote,
  onCloseMobile,
  onOpenShortcuts,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  indexCount?: number;
  creatingNote?: boolean;
  onNewNote: () => void;
  onCloseMobile: () => void;
  onOpenShortcuts: () => void;
}) {
  const [resolvedTheme, setResolvedTheme] = React.useState<ResolvedTheme>("dark");

  React.useEffect(() => {
    const sync = () => {
      const pref = normalizeThemePref(window.localStorage.getItem(THEME_KEY));
      setResolvedTheme(applyThemePref(pref));
    };
    sync();
    // 监听其他标签页或设置页触发的属性变化
    const observer = new MutationObserver(() => {
      const attr = document.documentElement.getAttribute("data-theme") as ResolvedTheme | null;
      if (attr && THEME_CYCLE.includes(attr)) setResolvedTheme(attr);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  function cycleTheme() {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(resolvedTheme) + 1) % THEME_CYCLE.length];
    window.localStorage.setItem(THEME_KEY, next);
    applyThemePref(next);
    setResolvedTheme(next);
    void saveThemePrefAction(next);
  }

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "inkwell-sidebar fixed inset-y-0 left-0 z-40 flex h-full shrink-0 flex-col border-r border-hairline bg-sidebar transition-[width,transform] duration-200 ease-quiet md:relative md:z-20 md:translate-x-0",
        mobileOpen ? "translate-x-0 shadow-overlay" : "-translate-x-full",
      )}
      style={{
        width: collapsed ? "var(--tl-sidebar-w-collapsed)" : "var(--tl-sidebar-w)",
      }}
      aria-label="主导航"
    >
      {/* 品牌区 */}
      <div className="flex h-[var(--tl-topbar-h)] shrink-0 items-center justify-between px-3.5">
        <Link
          href="/notes"
          className={cn("flex min-w-0 items-center gap-2.5", collapsed && "mx-auto")}
          title={collapsed ? "墨池 Inkwell" : undefined}
        >
          <span
            aria-hidden
            className="inkwell-brand-seal flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-accent font-serif text-[13px] font-semibold text-white shadow-sm ring-1 ring-white/15"
          >
            墨
          </span>
          {!collapsed && (
            <span className="flex min-w-0 items-baseline gap-1.5 truncate">
              <span className="text-[14px] font-semibold tracking-tight text-ink">墨池</span>
              <span className="text-[11px] font-medium tracking-wide text-ink-tertiary">Inkwell</span>
            </span>
          )}
        </Link>

        {/* 移动端关闭按钮 */}
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="关闭导航"
          className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink md:hidden"
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>

      {/* 全局快捷新建笔记 */}
      <div className="px-2.5 pt-1 pb-3">
        <button
          type="button"
          onClick={onNewNote}
          disabled={creatingNote}
          title="新建笔记（⌘⌥N）"
          className={cn(
            "group flex h-9 w-full items-center gap-2 rounded-btn border border-hairline-strong bg-surface text-[13px] font-medium text-ink shadow-card transition-all duration-150 hover:border-accent/50 hover:bg-surface-2 active:scale-[0.99] disabled:opacity-50",
            collapsed ? "justify-center px-0" : "px-3",
          )}
        >
          <Plus size={15} strokeWidth={2} className="shrink-0 text-accent" aria-hidden />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-left">{creatingNote ? "创建中…" : "新建笔记"}</span>
              <span className="font-mono text-[10.5px] text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100">
                ⌘⌥N
              </span>
            </>
          )}
        </button>
      </div>

      {/* 导航节 */}
      <nav className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2.5 pb-3">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            {!collapsed && (
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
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

      {/* 底部：设置 + 快捷换肤 + 快捷键 + 索引状态 */}
      <div className="border-t border-hairline px-2.5 py-2.5">
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <ul className={cn("flex min-w-0 flex-1 flex-col gap-0.5", collapsed && "w-full")}>
            <SidebarLink item={NAV_SETTINGS} collapsed={collapsed} />
          </ul>
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`切换外观（当前：${RESOLVED_THEME_LABEL[resolvedTheme]}）`}
            title={`外观：${RESOLVED_THEME_LABEL[resolvedTheme]}（点击切换）`}
            className="flex size-8 shrink-0 items-center justify-center rounded-btn text-ink-tertiary transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
          >
            {THEME_ICON[resolvedTheme]}
          </button>
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="快捷键帮助（⌘⇧?）"
            title="快捷键帮助（⌘⇧?）"
            className="flex size-8 shrink-0 items-center justify-center rounded-btn text-ink-tertiary transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
          >
            <Keyboard size={15} strokeWidth={1.6} aria-hidden />
          </button>
        </div>

        {!collapsed && (
          <div className="mt-2 flex items-center justify-between px-2.5 text-[11.5px] text-ink-tertiary">
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "size-1.5 rounded-full",
                  indexCount > 0 ? "bg-success" : "bg-ink-tertiary",
                )}
              />
              {indexCount > 0 ? `已索引 ${indexCount} 页` : "索引未构建"}
            </span>
            <span className="text-[11px] opacity-75">本地存储</span>
          </div>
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
          "group relative flex h-9 items-center gap-2.5 rounded-btn px-2.5 text-[13.5px] transition-all duration-150",
          collapsed && "justify-center px-0",
          active
            ? "bg-surface-4/90 font-medium text-ink"
            : "text-ink-subtle hover:bg-surface-2/80 hover:text-ink",
        )}
      >
        {active && !collapsed && (
          <span
            aria-hidden
            className="inkwell-active-rail absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-accent"
          />
        )}
        <Icon
          size={16}
          strokeWidth={active ? 1.85 : 1.55}
          className={cn(
            "shrink-0 transition-colors",
            active ? "text-accent" : "text-ink-tertiary group-hover:text-ink-muted",
          )}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </Link>
    </li>
  );
}
