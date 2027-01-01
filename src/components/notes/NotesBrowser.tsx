"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGrid, List, NotebookPen, Paperclip, Pencil, Pin, PinOff, Plus, Search, Trash2, X } from "lucide-react";
import { createNote, setNotePinned } from "@/lib/actions/notes";
import { deletePage } from "@/lib/actions/pages";
import { useToast } from "@/components/ui/Toast";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { fmtDateTime, fmtWhen } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NoteListRow } from "@/lib/indexer";

export interface NotesBrowserProps {
  notes: NoteListRow[];
  activeTag: string | null;
}

type SortKey = "updated" | "title";
type LayoutMode = "grid" | "list";

const LAYOUT_KEY = "inkwell.notes.layout";

export function NotesBrowser({ notes, activeTag }: NotesBrowserProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("updated");
  const [layout, setLayout] = React.useState<LayoutMode>("grid");
  const [creating, setCreating] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const stored = window.localStorage.getItem(LAYOUT_KEY);
    if (stored === "list" || stored === "grid") setLayout(stored);
  }, []);

  function changeLayout(next: LayoutMode) {
    setLayout(next);
    window.localStorage.setItem(LAYOUT_KEY, next);
  }

  const allTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of splitTags(n.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"));
  }, [notes]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = notes;
    if (activeTag) list = list.filter((n) => splitTags(n.tags).includes(activeTag));
    if (q) {
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.tags.toLowerCase().includes(q) ||
          n.excerpt.toLowerCase().includes(q),
      );
    }
    const sorted = [...list];
    if (sort === "title") {
      sorted.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"));
    } else {
      sorted.sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
    }
    return sorted;
  }, [notes, query, activeTag, sort]);

  const pinned = visible.filter((n) => n.pinned);
  const rest = visible.filter((n) => !n.pinned);
  const hasPinnedGroup = pinned.length > 0;

  React.useEffect(() => {
    if (!confirmingId) return;
    const t = window.setTimeout(() => setConfirmingId(null), 3000);
    return () => window.clearTimeout(t);
  }, [confirmingId]);

  useGlobalHotkeys([{ combo: "/", handler: () => searchRef.current?.focus() }]);

  async function onNew() {
    if (creating) return;
    setCreating(true);
    const res = await createNote({});
    setCreating(false);
    if (res.ok && res.data) {
      router.push(`/notes/${encodeURIComponent(res.data.path.replace(/^notes\//, "").replace(/\.md$/, ""))}?edit=1`);
    } else {
      toast({ title: "新建失败", description: res.error, variant: "error" });
    }
  }

  async function onTogglePin(note: NoteListRow) {
    if (busy) return;
    setBusy(note.id);
    const res = await setNotePinned({ id: note.id, pinned: !note.pinned });
    setBusy(null);
    if (!res.ok) toast({ title: "置顶失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  async function onDelete(note: NoteListRow) {
    if (confirmingId !== note.id) {
      setConfirmingId(note.id);
      return;
    }
    setConfirmingId(null);
    if (busy) return;
    setBusy(note.id);
    const res = await deletePage({ id: note.id });
    setBusy(null);
    if (!res.ok) toast({ title: "删除失败", description: res.error, variant: "error" });
    else {
      toast({ title: "已删除笔记", variant: "success" });
      router.refresh();
    }
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setQuery("");
      e.currentTarget.blur();
      return;
    }
    if (e.key !== "Enter") return;
    const first = pinned[0] ?? rest[0];
    if (first) router.push(noteHref(first.path));
  }

  const listGridClass =
    layout === "grid"
      ? "grid grid-cols-1 gap-3 md:grid-cols-2"
      : "flex flex-col gap-2";

  return (
    <div>
      {/* 紧凑页头：标题 + 计数 + 主动作 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">笔记</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">
            {visible.length === notes.length ? `${notes.length} 篇` : `${visible.length} / ${notes.length} 篇`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void onNew()}
          disabled={creating}
          title="新建笔记（⌘⌥N）"
          className="flex h-9 items-center gap-1.5 rounded-btn bg-accent px-3.5 text-[13.5px] font-medium text-white shadow-sm transition-all duration-150 hover:bg-accent-hover active:scale-[0.98] disabled:opacity-40"
        >
          <Plus size={15} strokeWidth={2.2} aria-hidden />
          {creating ? "创建中…" : "新建笔记"}
        </button>
      </header>

      {/* 工具栏：搜索 + 排序 + 视图切换 */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search
            size={14.5}
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-tertiary"
            aria-hidden
          />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="搜索标题、正文、标签…"
            aria-label="搜索笔记"
            className="h-9 w-full rounded-btn border border-hairline bg-surface pr-9 pl-9 text-[13.5px] text-ink shadow-card placeholder:text-ink-tertiary transition-colors focus:border-accent/60 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          ) : (
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-[4px] border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-tertiary"
            >
              /
            </span>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="排序方式"
          className="flex h-9 items-center rounded-btn border border-hairline bg-surface p-0.5 text-[12.5px] shadow-card"
        >
          <SortButton active={sort === "updated"} onClick={() => setSort("updated")}>
            最近更新
          </SortButton>
          <SortButton active={sort === "title"} onClick={() => setSort("title")}>
            标题
          </SortButton>
        </div>

        <div
          role="radiogroup"
          aria-label="视图布局"
          className="hidden h-9 items-center rounded-btn border border-hairline bg-surface p-0.5 shadow-card md:flex"
        >
          <button
            type="button"
            role="radio"
            aria-checked={layout === "grid"}
            title="双栏卡片视图"
            aria-label="双栏卡片视图"
            onClick={() => changeLayout("grid")}
            className={cn(
              "flex size-7 items-center justify-center rounded-[6px] transition-colors",
              layout === "grid" ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink-subtle",
            )}
          >
            <LayoutGrid size={14} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={layout === "list"}
            title="单栏列表视图"
            aria-label="单栏列表视图"
            onClick={() => changeLayout("list")}
            className={cn(
              "flex size-7 items-center justify-center rounded-[6px] transition-colors",
              layout === "list" ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink-subtle",
            )}
          >
            <List size={14} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* 标签栏 */}
      {allTags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <TagChip label="全部" count={notes.length} active={activeTag === null} href="/notes" />
          {allTags.map(([t, n]) => (
            <TagChip
              key={t}
              label={`#${t}`}
              count={n}
              active={activeTag === t}
              href={activeTag === t ? "/notes" : `/notes?tag=${encodeURIComponent(t)}`}
            />
          ))}
        </div>
      )}

      {/* 列表 */}
      {visible.length === 0 ? (
        <EmptyState
          query={query}
          activeTag={activeTag}
          onClear={() => {
            setQuery("");
            if (activeTag) router.push("/notes");
          }}
          onNew={() => void onNew()}
          hasNotes={notes.length > 0}
          creating={creating}
        />
      ) : (
        <>
          {hasPinnedGroup && <GroupLabel>置顶 · {pinned.length}</GroupLabel>}
          {hasPinnedGroup && (
            <ul className={cn(listGridClass, "mb-6")}>
              {pinned.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  layout={layout}
                  activeTag={activeTag}
                  busy={busy === note.id}
                  confirming={confirmingId === note.id}
                  onTogglePin={onTogglePin}
                  onDelete={onDelete}
                />
              ))}
            </ul>
          )}
          {hasPinnedGroup && rest.length > 0 && <GroupLabel>全部 · {rest.length}</GroupLabel>}
          <ul className={listGridClass}>
            {rest.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                layout={layout}
                activeTag={activeTag}
                busy={busy === note.id}
                confirming={confirmingId === note.id}
                onTogglePin={onTogglePin}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------------- 卡片 ---------------- */

interface NoteCardProps {
  note: NoteListRow;
  layout: LayoutMode;
  activeTag: string | null;
  busy: boolean;
  confirming: boolean;
  onTogglePin: (note: NoteListRow) => void;
  onDelete: (note: NoteListRow) => void;
}

function NoteCard({ note, layout, activeTag, busy, confirming, onTogglePin, onDelete }: NoteCardProps) {
  const tags = splitTags(note.tags);
  const actionsVisible = note.pinned > 0 || busy || confirming;

  return (
    <li
      className={cn(
        "studio-card group relative flex flex-col justify-between transition-all duration-150 hover:border-hairline-strong hover:bg-surface-2/80",
        layout === "grid" ? "min-h-[144px] p-4.5" : "px-4.5 py-3.5",
      )}
    >
      <div className="flex items-start gap-2">
        <Link href={noteHref(note.path)} prefetch={true} className="block min-w-0 flex-1">
          <h2 className="truncate text-[15.5px] font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
            {note.pinned > 0 && (
              <Pin
                size={13}
                strokeWidth={2}
                className="mr-1.5 inline-block -translate-y-0.5 text-accent"
                aria-hidden
              />
            )}
            {note.title}
          </h2>
          {note.excerpt ? (
            <p
              className={cn(
                "mt-1.5 text-[13px] leading-relaxed text-ink-subtle",
                layout === "grid" ? "line-clamp-3" : "line-clamp-1",
              )}
            >
              {note.excerpt}
            </p>
          ) : (
            <p className="mt-1.5 text-[12.5px] text-ink-tertiary italic">暂无正文</p>
          )}
        </Link>

        {/* 右上操作区 */}
        <div
          className={cn(
            "flex shrink-0 items-center gap-0.5 transition-opacity duration-150",
            actionsVisible ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
          )}
        >
          <Link
            href={`${noteHref(note.path)}?edit=1`}
            title="直接编辑"
            aria-label="直接编辑笔记"
            className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <Pencil size={13.5} strokeWidth={1.75} />
          </Link>
          <button
            type="button"
            title={note.pinned ? "取消置顶" : "置顶"}
            aria-label={note.pinned ? "取消置顶" : "置顶"}
            disabled={busy}
            onClick={() => onTogglePin(note)}
            className={cn(
              "flex size-7 items-center justify-center rounded-btn transition-colors disabled:opacity-40",
              note.pinned
                ? "text-accent hover:bg-surface-3"
                : "text-ink-tertiary hover:bg-surface-3 hover:text-ink",
            )}
          >
            {note.pinned ? <Pin size={14} strokeWidth={1.85} /> : <PinOff size={14} strokeWidth={1.75} />}
          </button>
          <button
            type="button"
            title={confirming ? "再点一次确认删除" : "删除笔记"}
            aria-label={confirming ? "确认删除笔记" : "删除笔记"}
            disabled={busy}
            onClick={() => onDelete(note)}
            className={cn(
              "flex h-7 items-center justify-center rounded-btn text-[11.5px] font-medium transition-colors disabled:opacity-40",
              confirming
                ? "bg-error/15 px-2 text-error"
                : "size-7 text-ink-tertiary hover:bg-error/12 hover:text-error",
            )}
          >
            {confirming ? "确认删除" : <Trash2 size={14} strokeWidth={1.75} />}
          </button>
        </div>
      </div>

      {/* 底部元信息行 */}
      <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11.5px] text-ink-tertiary">
        <span
          title={`创建时间：${fmtDateTime(note.created_at)}`}
          className="font-mono tabular-nums text-ink-tertiary"
        >
          创建 {fmtWhen(note.created_at, true)}
        </span>
        <span aria-hidden>·</span>
        <span
          title={`最后编辑：${fmtDateTime(note.updated_at)}`}
          className="font-mono tabular-nums text-ink-subtle"
        >
          编辑 {fmtWhen(note.updated_at, true)}
        </span>
        {note.word_count > 0 && (
          <>
            <span aria-hidden>·</span>
            <span className="font-mono tabular-nums">{note.word_count} 字</span>
          </>
        )}
        {note.attachment_count > 0 && (
          <>
            <span aria-hidden>·</span>
            <span
              title={`${note.attachment_count} 个附件`}
              className="inline-flex items-center gap-0.5 font-mono tabular-nums text-ink-subtle"
            >
              <Paperclip size={11} strokeWidth={1.85} aria-hidden />
              {note.attachment_count}
            </span>
          </>
        )}
        {tags.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {tags.map((t) => (
              <Link
                key={t}
                href={activeTag === t ? "/notes" : `/notes?tag=${encodeURIComponent(t)}`}
                className={cn(
                  "rounded-chip px-1.5 py-0.5 text-[11px] transition-colors",
                  activeTag === t
                    ? "bg-accent/18 font-medium text-accent"
                    : "bg-surface-2 text-ink-subtle hover:bg-surface-3 hover:text-ink",
                )}
              >
                #{t}
              </Link>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/* ---------------- 小件 ---------------- */

function SortButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-7.5 items-center rounded-[7px] px-2.5 transition-colors",
        active ? "bg-surface-4 font-medium text-ink" : "text-ink-tertiary hover:text-ink-subtle",
      )}
    >
      {children}
    </button>
  );
}

function TagChip({ label, count, active, href }: { label: string; count: number; active: boolean; href: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-7.5 items-center gap-1.5 rounded-chip border px-2.5 text-[12.5px] transition-all duration-150",
        active
          ? "border-accent/55 bg-accent/15 font-medium text-ink"
          : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
      )}
    >
      <span>{label}</span>
      <span className={cn("font-mono text-[11px] tabular-nums", active ? "text-accent" : "text-ink-tertiary")}>
        {count}
      </span>
    </Link>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 mb-2.5 text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase first:mt-0">
      {children}
    </p>
  );
}

function EmptyState({
  query,
  activeTag,
  onClear,
  onNew,
  hasNotes,
  creating,
}: {
  query: string;
  activeTag: string | null;
  onClear: () => void;
  onNew: () => void;
  hasNotes: boolean;
  creating: boolean;
}) {
  if (!hasNotes) {
    return (
      <div className="studio-card border-dashed px-6 py-16 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-card border border-hairline bg-surface-2">
          <NotebookPen size={20} strokeWidth={1.6} className="text-accent" aria-hidden />
        </div>
        <p className="mt-4 text-[15px] font-medium text-ink">还没有笔记</p>
        <p className="mt-1 text-[13px] text-ink-subtle">写下第一篇，用 [[双链]] 让想法彼此相连</p>
        <button
          type="button"
          onClick={onNew}
          disabled={creating}
          className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
        >
          <Plus size={15} strokeWidth={2} aria-hidden />
          新建第一篇笔记
        </button>
      </div>
    );
  }

  const filtered = Boolean(query.trim() || activeTag);
  return (
    <div className="studio-card border-dashed px-6 py-14 text-center">
      <p className="text-[15px] font-medium text-ink-muted">
        {query.trim() ? `没有匹配「${query.trim()}」的笔记` : `标签「#${activeTag}」下暂无笔记`}
      </p>
      {filtered && (
        <button
          type="button"
          onClick={onClear}
          className="mt-3 inline-flex h-8 items-center rounded-btn border border-hairline bg-surface-2 px-3 text-[12.5px] text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink"
        >
          清除筛选
        </button>
      )}
    </div>
  );
}

/* ---------------- 工具 ---------------- */

function noteHref(path: string): string {
  return `/notes/${encodeURIComponent(path.replace(/^notes\//, "").replace(/\.md$/, ""))}`;
}

function splitTags(csv: string): string[] {
  return csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
