"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, NotebookPen, ListTodo, Bookmark, Quote, FolderGit2, Images, Disc3, Film, Feather, Loader2 } from "lucide-react";
import { ALL_NAV_ITEMS } from "@/components/shell/nav";
import { Kbd } from "@/components/ui/Kbd";
import { searchContent } from "@/lib/actions/search";
import { contentHref } from "@/lib/routes";
import type { SearchHit } from "@/lib/search";

export interface PaletteAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  kbd?: string[];
  run: () => void;
}

const SEARCH_DEBOUNCE = 150;

const HIT_ICON = {
  note: NotebookPen,
  poetry: Feather,
  task: ListTodo,
  bookmark: Bookmark,
  quote: Quote,
  project: FolderGit2,
  gallery: Images,
  music: Disc3,
  video: Film,
} as const;

const HIT_LABEL = {
  note: "笔记",
  poetry: "诗词歌赋",
  task: "任务",
  bookmark: "收藏",
  quote: "金词金句",
  project: "开源项目",
  gallery: "画廊",
  music: "音乐",
  video: "视频",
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

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setHits([]);
      lastQueryRef.current = "";
    }
  }, [open]);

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
    if (composingRef.current) return;
    timerRef.current = window.setTimeout(() => runSearch(value), SEARCH_DEBOUNCE);
  }

  function onCompositionEnd() {
    composingRef.current = false;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => runSearch(query), 0);
  }

  const hasQuery = query.trim().length > 0;
  const grouped = React.useMemo(() => groupByType(hits), [hits]);
  const visibleActions = React.useMemo(
    () => (hasQuery ? actions.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase())) : actions),
    [actions, hasQuery, query],
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/55 backdrop-blur-[3px]" />
        <Dialog.Content
          aria-label="全局搜索与命令面板"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const input = document.querySelector<HTMLInputElement>("[cmdk-input]");
            input?.focus();
          }}
          className="fixed top-[15vh] left-1/2 z-50 w-[min(620px,calc(100vw-28px))] -translate-x-1/2 animate-panel-in overflow-hidden rounded-card border border-hairline-strong bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <Dialog.Title className="sr-only">全局搜索与命令面板</Dialog.Title>
          <Command label="全局搜索" className="flex flex-col" shouldFilter={!hasQuery}>
            <div className="flex items-center gap-3 border-b border-hairline px-4">
              {searching ? (
                <Loader2 size={16} strokeWidth={1.75} className="shrink-0 animate-spin text-accent" />
              ) : (
                <Search size={16} strokeWidth={1.75} className="shrink-0 text-ink-tertiary" />
              )}
              <Command.Input
                autoFocus
                value={query}
                onValueChange={onQueryChange}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={onCompositionEnd}
                placeholder="搜索笔记、诗词歌赋、音乐、视频、画廊、项目、金句、任务、收藏…"
                className="h-13 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-tertiary"
              />
              <Kbd>Esc</Kbd>
            </div>

            <Command.List className="max-h-[min(420px,56vh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="py-10 text-center text-sm text-ink-subtle">
                {hasQuery ? "没有匹配的结果" : "输入关键词开始搜索"}
              </Command.Empty>

              {visibleActions.length > 0 && (
                <Command.Group heading="快速操作">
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
                </Command.Group>
              )}

              {!hasQuery && (
                <Command.Group heading="前往">
                  {ALL_NAV_ITEMS.map((item) => (
                    <PaletteRow
                      key={item.id}
                      value={`nav:${item.id}`}
                      label={item.label}
                      icon={<item.icon size={16} strokeWidth={1.6} />}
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
                                : hit.type === "quote"
                                  ? navigate("/quotes")
                                  : hit.type === "project"
                                    ? navigate(`/projects/${hit.id}`)
                                    : hit.type === "gallery"
                                      ? navigate(`/gallery?open=${encodeURIComponent(hit.id)}`)
                                      : hit.type === "music"
                                        ? navigate(`/music?play=${encodeURIComponent(hit.id)}`)
                                        : hit.type === "video"
                                          ? navigate(`/videos?play=${encodeURIComponent(hit.id)}`)
                                          : hit.type === "poetry"
                                            ? navigate(`/poetry?id=${encodeURIComponent(hit.id)}`)
                                            : navigate(contentHref(hit.path))
                          }
                        />
                      ))}
                    </Command.Group>
                  ))}
                  {hits.length === 0 && !searching && (
                    <p className="py-6 text-center text-[13px] text-ink-subtle">
                      没有内容命中，试试换个关键词
                    </p>
                  )}
                </>
              )}
            </Command.List>

            <div className="flex items-center justify-between border-t border-hairline bg-surface-2/60 px-4 py-2 text-[11px] text-ink-tertiary">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> 选择
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>↵</Kbd> 打开
                </span>
              </div>
              <span>全文即时检索</span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function groupByType(hits: SearchHit[]): { type: keyof typeof HIT_LABEL; hits: SearchHit[] }[] {
  const order: (keyof typeof HIT_LABEL)[] = ["note", "poetry", "music", "video", "gallery", "project", "task", "bookmark", "quote"];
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
      className="flex h-10 cursor-pointer items-center gap-2.5 rounded-btn px-2.5 text-[13.5px] text-ink-muted outline-none transition-colors duration-100 data-[selected=true]:bg-surface-4 data-[selected=true]:text-ink"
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

function PaletteHitRow({ hit, onSelect }: { hit: SearchHit; onSelect: () => void }) {
  const Icon = HIT_ICON[hit.type];
  const crumbs = hit.path
    ? hit.path.replace(/\.md$/, "").split("/").filter(Boolean)
    : hit.type === "bookmark"
      ? ["稍后读"]
      : hit.type === "quote"
        ? ["金词金句"]
        : hit.type === "project"
          ? ["开源项目"]
          : hit.type === "gallery"
            ? ["画廊"]
            : hit.type === "music"
              ? ["音乐 · 点击播放"]
              : hit.type === "video"
                ? ["视频 · 点击播放"]
                : hit.type === "poetry"
                  ? ["诗词歌赋"]
                  : ["任务"];
  return (
    <Command.Item
      value={`${hit.type}:${hit.title}:${hit.id}`}
      onSelect={onSelect}
      className="flex h-11 cursor-pointer items-center gap-2.5 rounded-btn px-2.5 outline-none transition-colors duration-100 data-[selected=true]:bg-surface-4"
    >
      <span className="shrink-0 text-accent/80 [&>svg]:size-4">
        <Icon size={16} strokeWidth={1.6} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-ink">{hit.title}</span>
        <span className="block truncate text-[11.5px] text-ink-subtle">{crumbs.join(" / ")}</span>
      </span>
      <span className="shrink-0 rounded-chip bg-surface-2 px-1.5 py-0.5 text-[10.5px] text-ink-tertiary">
        {HIT_LABEL[hit.type]}
      </span>
    </Command.Item>
  );
}
