"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, Search, NotebookPen, ListTodo, Bookmark } from "lucide-react";
import { ALL_NAV_ITEMS } from "@/components/shell/nav";
import { Kbd } from "@/components/ui/Kbd";
import { searchContent } from "@/lib/actions/search";
import { contentHref } from "@/lib/routes";
import { todayStr } from "@/lib/dates";
import type { SearchHit } from "@/lib/search";

export interface PaletteAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  kbd?: string[];
  run: () => void;
}

/** 150ms 去抖：输入即查（§6.5），IME 组合期不查询 */
const SEARCH_DEBOUNCE = 150;

const HIT_ICON = {
  note: NotebookPen,
  journal: CalendarDays,
  task: ListTodo,
  bookmark: Bookmark,
} as const;

const HIT_LABEL = {
  note: "笔记",
  journal: "日记",
  task: "任务",
  bookmark: "收藏",
} as const;

export function CommandPalette({
  open,
  onOpenChange,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: PaletteAction[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const timerRef = React.useRef<number | undefined>(undefined);
  const composingRef = React.useRef(false);
  const lastQueryRef = React.useRef("");

  // 打开时清空上次的查询
  React.useEffect(() => {
    if (open) {
      setQuery("");
      setHits([]);
      lastQueryRef.current = "";
    }
  }, [open]);

  // 关闭后丢弃挂起的请求
  React.useEffect(() => () => window.clearTimeout(timerRef.current), []);

  function navigate(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  function runSearch(q: string) {
    const trimmed = q.trim();
    if (!trimmed) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    void searchContent(trimmed)
      .then((result) => {
        // 迟到结果丢弃（用户已改词）
        if (lastQueryRef.current === trimmed) {
          setHits(result);
          setSearching(false);
        }
      })
      .catch(() => {
        if (lastQueryRef.current === trimmed) setSearching(false);
      });
  }

  function onQueryChange(value: string) {
    setQuery(value);
    lastQueryRef.current = value;
    window.clearTimeout(timerRef.current);
    // IME 组合期间不查询（keyup 后的最终文本会在 compositionend 后的下一次 change 里触发）
    if (composingRef.current) return;
    timerRef.current = window.setTimeout(() => runSearch(value), SEARCH_DEBOUNCE);
  }

  function onCompositionEnd() {
    composingRef.current = false;
    // 组合结束：立即对最终文本补一次查询
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => runSearch(query), 0);
  }

  const hasQuery = query.trim().length > 0;
  const grouped = React.useMemo(() => groupByType(hits), [hits]);
  // 有查询时，操作仍按子串过滤显示在顶部（内容命中之外保留命令入口）
  const visibleActions = React.useMemo(
    () => (hasQuery ? actions.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase())) : actions),
    [actions, hasQuery, query],
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-[rgba(2,3,5,0.55)]" />
        <Dialog.Content
          aria-label="全局搜索"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const input = document.querySelector<HTMLInputElement>("[cmdk-input]");
            input?.focus();
          }}
          className="fixed top-[18vh] left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 animate-panel-in rounded-card border border-hairline bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <Command label="全局搜索" className="flex flex-col" shouldFilter={!hasQuery}>
            <div className="flex items-center gap-2.5 border-b border-hairline px-4">
              <Search size={15} strokeWidth={1.5} className="shrink-0 text-ink-tertiary" />
              <Command.Input
                autoFocus
                value={query}
                onValueChange={onQueryChange}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={onCompositionEnd}
                placeholder="搜索笔记、日记、任务、收藏…"
                className="h-12 w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-tertiary"
              />
              {searching ? (
                <span className="shrink-0 text-[11px] text-ink-tertiary">搜索中…</span>
              ) : (
                <Kbd>Esc</Kbd>
              )}
            </div>

            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="py-8 text-center text-[13px] text-ink-tertiary">
                {hasQuery ? "没有匹配的结果" : "输入关键词开始搜索"}
              </Command.Empty>

              {visibleActions.length > 0 && (
                <Command.Group heading={hasQuery ? "操作" : "操作"}>
                  {visibleActions.map((action) => (
                    <PaletteRow
                      key={action.id}
                      value={`action:${action.id}`}
                      label={action.label}
                      icon={action.icon}
                      kbd={action.kbd}
                      onSelect={() => {
                        onOpenChange(false);
                        action.run();
                      }}
                    />
                  ))}
                  {!hasQuery && (
                    <PaletteRow
                      value="action:journal-today"
                      label="打开今天的日记"
                      icon={<CalendarDays size={16} strokeWidth={1.5} />}
                      kbd={["日记"]}
                      onSelect={() => navigate(`/journal/${todayStr()}`)}
                    />
                  )}
                </Command.Group>
              )}

              {!hasQuery && (
                <Command.Group heading="页面">
                  {ALL_NAV_ITEMS.map((item) => (
                    <PaletteRow
                      key={item.id}
                      value={`nav:${item.id}`}
                      label={item.label}
                      icon={<item.icon size={16} strokeWidth={1.5} />}
                      onSelect={() => navigate(item.href)}
                    />
                  ))}
                </Command.Group>
              )}

              {hasQuery && (
                <>
                  {grouped.map((group) => (
                    <Command.Group key={group.type} heading={HIT_LABEL[group.type]}>
                      {group.hits.map((hit) => (
                        <PaletteHitRow
                          key={`${hit.type}:${hit.id}`}
                          hit={hit}
                          onSelect={() =>
                            hit.type === "task"
                              ? navigate("/tasks")
                              : hit.type === "bookmark"
                                ? navigate(`/bookmarks/${hit.id}`)
                                : navigate(contentHref(hit.path))
                          }
                        />
                      ))}
                    </Command.Group>
                  ))}
                  {hits.length === 0 && !searching && (
                    <p className="py-4 text-center text-[12px] text-ink-tertiary">
                      没有内容命中 · 尝试其他关键词
                    </p>
                  )}
                </>
              )}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function groupByType(hits: SearchHit[]): { type: keyof typeof HIT_LABEL; hits: SearchHit[] }[] {
  const order: (keyof typeof HIT_LABEL)[] = ["note", "journal", "task", "bookmark"];
  const map = new Map<keyof typeof HIT_LABEL, SearchHit[]>();
  for (const hit of hits) {
    const arr = map.get(hit.type) ?? [];
    arr.push(hit);
    map.set(hit.type, arr);
  }
  return order.filter((t) => map.has(t)).map((t) => ({ type: t, hits: map.get(t)! }));
}

function PaletteRow({
  value,
  label,
  icon,
  kbd,
  onSelect,
}: {
  value: string;
  label: string;
  icon: React.ReactNode;
  kbd?: string[];
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-10 items-center gap-2.5 rounded-btn px-2 text-[13px] text-ink-muted outline-none transition-colors duration-100 data-[selected=true]:bg-surface-4 data-[selected=true]:text-ink"
    >
      <span className="shrink-0 text-ink-tertiary [&>svg]:size-4">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {kbd && (
        <span className="flex items-center gap-0.5">
          {kbd.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </span>
      )}
    </Command.Item>
  );
}

/** 内容命中行：标题 + 路径面包屑 */
function PaletteHitRow({ hit, onSelect }: { hit: SearchHit; onSelect: () => void }) {
  const Icon = HIT_ICON[hit.type];
  const crumbs = hit.path
    ? hit.path.replace(/\.md$/, "").split("/").filter(Boolean)
    : hit.type === "bookmark"
      ? ["稍后读"]
      : ["任务"];
  return (
    <Command.Item
      value={`${hit.type}:${hit.title}:${hit.id}`}
      onSelect={onSelect}
      className="flex h-11 items-center gap-2.5 rounded-btn px-2 outline-none transition-colors duration-100 data-[selected=true]:bg-surface-4"
    >
      <span className="shrink-0 text-ink-tertiary [&>svg]:size-4">
        <Icon size={16} strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink">{hit.title}</span>
        <span className="block truncate text-[11px] text-ink-tertiary">{crumbs.join(" / ")}</span>
      </span>
      <span className="shrink-0 text-[10px] uppercase tracking-[0.4px] text-ink-tertiary">
        {HIT_LABEL[hit.type]}
      </span>
    </Command.Item>
  );
}
