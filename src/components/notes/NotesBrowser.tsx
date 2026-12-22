"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NotebookPen, Pin, PinOff, Plus, Search, Trash2, X } from "lucide-react";
import { createNote, setNotePinned } from "@/lib/actions/notes";
import { deletePage } from "@/lib/actions/pages";
import { useToast } from "@/components/ui/Toast";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { fmtWhen } from "@/lib/format";
import type { NoteListRow } from "@/lib/indexer";

export interface NotesBrowserProps {
  notes: NoteListRow[];
}

type SortKey = "updated" | "title";

/**
 * 笔记浏览（重设计版）：
 * - 宽容器、大字号、行内摘要 —— 「看得舒服」
 * - 搜索（标题/摘要/标签，/ 聚焦，回车开首条）+ 排序切换 + 标签筛选 —— 「找得到」
 * - 置顶 / 删除直接在卡片上完成（两步确认，免误触）—— 「不用进编辑页」
 */
export function NotesBrowser({ notes }: NotesBrowserProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("updated");
  const [creating, setCreating] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  const activeTag = useActiveTag();

  const allTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of splitTags(n.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "zh-Hans-CN"));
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

  // 两步删除确认：3 秒不点自动取消
  React.useEffect(() => {
    if (!confirmingId) return;
    const t = window.setTimeout(() => setConfirmingId(null), 3000);
    return () => window.clearTimeout(t);
  }, [confirmingId]);

  // 「/」聚焦搜索（非编辑态；输入法组合期不触发）
  useGlobalHotkeys([{ combo: "/", handler: () => searchRef.current?.focus() }]);

  async function onNew() {
    if (creating) return;
    setCreating(true);
    const res = await createNote({});
    setCreating(false);
    if (res.ok && res.data) {
      router.push(`/notes/${encodeURIComponent(res.data.path.replace(/^notes\//, "").replace(/\.md$/, ""))}`);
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
    else router.refresh();
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const first = pinned[0] ?? rest[0];
    if (first) router.push(noteHref(first.path));
  }

  return (
    <div>
      {/* 工具栏：搜索 + 排序 + 新建 */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-56 flex-1">
          <Search size={15} strokeWidth={1.75} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-tertiary" aria-hidden />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="搜索标题、内容、标签…"
            aria-label="搜索笔记"
            className="h-10 w-full rounded-btn border border-hairline bg-surface pl-10 pr-9 text-sm text-ink placeholder:text-ink-tertiary transition-colors focus:border-hairline-bright focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink-subtle"
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="排序方式"
          className="flex h-10 items-center rounded-btn border border-hairline bg-surface p-1 text-[13px]"
        >
          <SortButton active={sort === "updated"} onClick={() => setSort("updated")}>最近更新</SortButton>
          <SortButton active={sort === "title"} onClick={() => setSort("title")}>标题</SortButton>
        </div>

        <button
          type="button"
          onClick={() => void onNew()}
          disabled={creating}
          title="新建笔记（⌘⌥N）"
          className="flex h-10 items-center gap-1.5 rounded-btn bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
        >
          <Plus size={16} strokeWidth={2} aria-hidden />
          新建笔记
        </button>
      </div>

      {/* 标签栏 */}
      {allTags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <TagChip label="全部" count={notes.length} active={activeTag === null} href="/notes" />
          {allTags.map(([t, n]) => (
            <TagChip
              key={t}
              label={t}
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
          <ul className={hasPinnedGroup ? "mb-6 space-y-2.5" : "space-y-2.5"}>
            {pinned.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                busy={busy === note.id}
                confirming={confirmingId === note.id}
                onTogglePin={onTogglePin}
                onDelete={onDelete}
              />
            ))}
          </ul>
          {hasPinnedGroup && <GroupLabel>其余 · {rest.length}</GroupLabel>}
          <ul className="space-y-2.5">
            {rest.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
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
  busy: boolean;
  confirming: boolean;
  onTogglePin: (note: NoteListRow) => void;
  onDelete: (note: NoteListRow) => void;
}

function NoteCard({ note, busy, confirming, onTogglePin, onDelete }: NoteCardProps) {
  const tags = splitTags(note.tags);
  const actionsVisible = note.pinned || busy || confirming;

  return (
    <li className="group relative flex items-start gap-2 rounded-card border border-hairline bg-surface py-4 pr-2 pl-5 transition-colors duration-150 hover:border-hairline-strong hover:bg-surface-2">
      <div className="min-w-0 flex-1 pt-0.5">
        {/* 标题 + 摘要：整块可点进笔记（prefetch：列表渲染时后台预取详情，点击即出） */}
        <Link href={noteHref(note.path)} prefetch={true} className="block min-w-0">
          <span className="block truncate text-[15.5px] font-medium leading-snug text-ink">
            {note.pinned > 0 && (
              <Pin size={13} strokeWidth={2} className="mr-1.5 inline-block -translate-y-0.5 text-accent" aria-hidden />
            )}
            {note.title}
          </span>
          {note.excerpt && (
            <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-subtle">{note.excerpt}</p>
          )}
        </Link>
        {/* meta 行不嵌在标题链接里（HTML 不允许 a 套 a）：时间/字数小链接 + 标签过滤链接 */}
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
          <Link href={noteHref(note.path)} prefetch={true} className="shrink-0 font-medium transition-colors hover:text-ink">
            {fmtWhen(note.updated_at, false)}
          </Link>
          {note.word_count > 0 && (
            <>
              <span aria-hidden className="text-ink-tertiary">·</span>
              <span>{note.word_count} 字</span>
            </>
          )}
          {tags.map((t) => (
            <Link
              key={t}
              href={`/notes?tag=${encodeURIComponent(t)}`}
              className="rounded-chip px-1.5 py-0.5 text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink"
            >
              #{t}
            </Link>
          ))}
        </p>
      </div>

      <div
        className={`flex shrink-0 items-center gap-1 pt-0.5 transition-opacity duration-150 ${
          actionsVisible ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <button
          type="button"
          title={note.pinned ? "取消置顶" : "置顶"}
          disabled={busy}
          onClick={() => onTogglePin(note)}
          className={`flex size-8 items-center justify-center rounded-btn transition-colors disabled:opacity-40 ${
            note.pinned
              ? "text-accent hover:bg-surface-3"
              : "text-ink-tertiary hover:bg-surface-3 hover:text-ink-subtle"
          }`}
        >
          {note.pinned ? <Pin size={15} strokeWidth={1.75} /> : <PinOff size={15} strokeWidth={1.75} />}
        </button>
        <button
          type="button"
          title={confirming ? "再点一次确认删除" : "删除笔记"}
          disabled={busy}
          onClick={() => onDelete(note)}
          className={`flex h-8 items-center justify-center rounded-btn text-xs font-medium transition-colors disabled:opacity-40 ${
            confirming
              ? "bg-error/12 px-2.5 text-error"
              : "size-8 text-ink-tertiary hover:bg-error/10 hover:text-error"
          }`}
        >
          {confirming ? "删除？" : <Trash2 size={15} strokeWidth={1.75} />}
        </button>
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
      className={`flex h-8 items-center rounded-[6px] px-3 transition-colors ${
        active ? "bg-surface-4 font-medium text-ink" : "text-ink-tertiary hover:text-ink-subtle"
      }`}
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
      className={`flex h-8 items-center gap-1.5 rounded-chip border px-3 text-[13px] transition-colors ${
        active
          ? "border-accent/60 bg-accent/15 font-medium text-ink"
          : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink-muted"
      }`}
    >
      {label}
      <span className={`text-xs ${active ? "text-ink-muted" : "text-ink-tertiary"}`}>{count}</span>
    </Link>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 mb-2 text-xs font-medium tracking-wide text-ink-subtle first:mt-0">{children}</p>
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
      <div className="rounded-card border border-dashed border-hairline-strong bg-surface/50 px-6 py-16 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-card border border-hairline bg-surface-2">
          <NotebookPen size={22} strokeWidth={1.5} className="text-ink-tertiary" aria-hidden />
        </div>
        <p className="mt-4 text-[15px] font-medium text-ink-muted">还没有笔记</p>
        <p className="mt-1 text-[13px] text-ink-tertiary">写下第一篇，或用 [[双链]] 把它们串起来</p>
        <button
          type="button"
          onClick={onNew}
          disabled={creating}
          className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-btn bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
        >
          <Plus size={16} strokeWidth={2} aria-hidden />
          新建第一篇笔记
        </button>
      </div>
    );
  }

  const filtered = Boolean(query.trim() || activeTag);
  return (
    <div className="rounded-card border border-dashed border-hairline-strong bg-surface/50 px-6 py-14 text-center">
      <p className="text-[15px] font-medium text-ink-muted">
        {query.trim() ? `没有匹配「${query.trim()}」的笔记` : `标签「${activeTag}」下暂无笔记`}
      </p>
      {filtered && (
        <button
          type="button"
          onClick={onClear}
          className="mt-3 inline-flex h-9 items-center rounded-btn border border-hairline bg-surface px-3.5 text-[13px] text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink"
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

function useActiveTag(): string | null {
  const [tag, setTag] = React.useState<string | null>(null);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTag(params.get("tag"));
  }, []);
  return tag;
}
