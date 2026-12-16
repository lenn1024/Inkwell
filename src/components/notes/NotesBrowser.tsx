"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pin, PinOff, Plus } from "lucide-react";
import { createNote, setNotePinned } from "@/lib/actions/notes";
import { useToast } from "@/components/ui/Toast";
import type { NoteListRow } from "@/lib/indexer";

export interface NotesBrowserProps {
  notes: NoteListRow[];
}

/** 笔记浏览：标签筛选（URL ?tag=）+ 列表（置顶优先/更新倒序）+ 新建 */
export function NotesBrowser({ notes }: NotesBrowserProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [creating, setCreating] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const allTags = React.useMemo(
    () =>
      [...new Set(notes.flatMap((n) => n.tags.split(",").map((t) => t.trim()).filter(Boolean)))].sort((a, b) =>
        a.localeCompare(b, "zh-Hans-CN"),
      ),
    [notes],
  );

  const activeTag = useActiveTag();

  const visible = React.useMemo(
    () => (activeTag ? notes.filter((n) => splitTags(n.tags).includes(activeTag)) : notes),
    [notes, activeTag],
  );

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

  return (
    <div>
      {/* 标签栏 */}
      {allTags.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <TagFilterChip label="全部" active={activeTag === null} href="/notes" />
          {allTags.map((t) => (
            <TagFilterChip
              key={t}
              label={t}
              active={activeTag === t}
              href={activeTag === t ? "/notes" : `/notes?tag=${encodeURIComponent(t)}`}
            />
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-10 text-center">
          <p className="text-sm text-ink-muted">{notes.length === 0 ? "还没有笔记" : "此标签下暂无笔记"}</p>
          <p className="mt-1 text-xs text-ink-tertiary">
            {notes.length === 0 ? "点击右上角「新笔记」开始" : "试试其他标签"}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((note) => (
            <li
              key={note.id}
              className="group flex items-center gap-3 rounded-card border border-hairline bg-surface px-4 py-3 transition-colors hover:border-accent/50"
            >
              <Link href={noteHref(note.path)} className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{note.title}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-tertiary">
                  {note.updated_at}
                  {splitTags(note.tags).length > 0 && (
                    <span className="ml-2 text-ink-tertiary">
                      {splitTags(note.tags).map((t) => `#${t}`).join(" ")}
                    </span>
                  )}
                </span>
              </Link>
              <button
                type="button"
                title={note.pinned ? "取消置顶" : "置顶"}
                disabled={busy === note.id}
                onClick={() => void onTogglePin(note)}
                className={`shrink-0 rounded-btn p-1.5 transition-colors ${
                  note.pinned
                    ? "text-accent"
                    : "text-ink-tertiary opacity-0 group-hover:opacity-100 hover:bg-surface-3 hover:text-ink-muted"
                } disabled:opacity-40`}
              >
                {note.pinned ? <Pin size={13} strokeWidth={1.5} /> : <PinOff size={13} strokeWidth={1.5} />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* 新建按钮（列表右侧固定角） */}
      <button
        type="button"
        onClick={() => void onNew()}
        disabled={creating}
        className="fixed bottom-6 right-6 flex h-10 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-lg transition-colors hover:bg-accent-hover disabled:opacity-40"
      >
        <Plus size={15} strokeWidth={1.5} />
        新笔记
      </button>
    </div>
  );
}

function TagFilterChip({ label, active, href }: { label: string; active: boolean; href: string }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-1 rounded-chip border px-2.5 py-1 text-xs transition-colors ${
        active
          ? "border-accent/60 bg-accent/10 text-ink"
          : "border-hairline bg-surface text-ink-tertiary hover:border-accent/40 hover:text-ink-muted"
      }`}
    >
      {label}
    </Link>
  );
}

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
