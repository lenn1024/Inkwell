"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Pencil, Pin, Quote, Search, Trash2, X } from "lucide-react";
import { createQuote, deleteQuote, setQuotePinned, updateQuote } from "@/lib/actions/quotes";
import { quoteCopyText, type QuoteRow } from "@/lib/quotes-core";
import { tagsFromString } from "@/lib/bookmarks-core";
import { fmtWhen } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

export function QuotesBoard({ quotes, focusNew }: { quotes: QuoteRow[]; focusNew: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const textRef = React.useRef<HTMLTextAreaElement>(null);
  const [text, setText] = React.useState("");
  const [source, setSource] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [composerOpen, setComposerOpen] = React.useState(focusNew);
  const [saving, setSaving] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeTag, setActiveTag] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (focusNew) {
      setComposerOpen(true);
      textRef.current?.focus();
    }
  }, [focusNew]);

  async function onCreate(e?: React.FormEvent) {
    e?.preventDefault();
    if (saving || !text.trim()) return;
    setSaving(true);
    const res = await createQuote({ text, source, tags });
    setSaving(false);
    if (res.ok) {
      setText("");
      setSource("");
      setTags("");
      setActiveTag(null);
      toast({ title: "已收入金句", variant: "success", duration: 2000 });
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  const allTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of quotes) {
      for (const t of tagsFromString(q.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"));
  }, [quotes]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes.filter((item) => {
      if (activeTag && !tagsFromString(item.tags).includes(activeTag)) return false;
      if (!q) return true;
      return (
        item.text.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.tags.toLowerCase().includes(q)
      );
    });
  }, [quotes, activeTag, query]);

  const showDetails = composerOpen || text.trim().length > 0 || source.trim().length > 0 || tags.trim().length > 0;

  return (
    <div className="w-full">
      {/* 紧凑页头 + 内联搜索 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">金词金句</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">
            {visible.length === quotes.length ? `${quotes.length} 条` : `${visible.length} / ${quotes.length} 条`}
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-tertiary"
            aria-hidden
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索正文、出处、标签…"
            aria-label="搜索金句"
            className="h-9 w-full rounded-btn border border-hairline bg-surface pr-8 pl-8.5 text-[13px] text-ink shadow-card placeholder:text-ink-tertiary transition-colors focus:border-accent/60 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="清除搜索"
              className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </header>

      {/* 随手摘录区：默认轻巧，聚焦展开出处与标签 */}
      <form
        onSubmit={onCreate}
        className="studio-card mb-5 p-4 transition-colors focus-within:border-accent/55"
      >
        <div className="flex items-start gap-3">
          <span aria-hidden className="mt-0.5 shrink-0 font-serif text-[26px] leading-none text-accent/65 select-none">
            “
          </span>
          <textarea
            ref={textRef}
            value={text}
            onFocus={() => setComposerOpen(true)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void onCreate();
            }}
            rows={showDetails ? 3 : 1}
            aria-label="金句正文"
            placeholder="记下一句打动你的话…（⌘/Ctrl + Enter 收下）"
            className="w-full resize-none bg-transparent font-serif text-[16px] leading-relaxed text-ink outline-none placeholder:font-sans placeholder:text-[13.5px] placeholder:text-ink-tertiary"
          />
        </div>

        {showDetails && (
          <div className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3 sm:flex-row sm:items-center">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="出处 / 作者（可选）"
              className="h-8.5 w-full rounded-btn border border-hairline bg-canvas/70 px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent/60 sm:flex-1"
            />
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="标签，逗号分隔（可选）"
              className="h-8.5 w-full rounded-btn border border-hairline bg-canvas/70 px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent/60 sm:w-52"
            />
            <button
              type="submit"
              disabled={saving || !text.trim()}
              className="flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98] disabled:opacity-40"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Quote size={14} />}
              {saving ? "收下中…" : "收下"}
            </button>
          </div>
        )}
      </form>

      {/* 标签过滤 */}
      {allTags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5" role="group" aria-label="标签过滤">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={cn(
              "flex h-7.5 items-center gap-1.5 rounded-chip border px-2.5 text-[12.5px] transition-colors",
              activeTag === null
                ? "border-accent/55 bg-accent/15 font-medium text-ink"
                : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
            )}
          >
            <span>全部</span>
            <span className={cn("font-mono text-[11px] tabular-nums", activeTag === null ? "text-accent" : "text-ink-tertiary")}>
              {quotes.length}
            </span>
          </button>
          {allTags.map(([t, count]) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTag(activeTag === t ? null : t)}
              className={cn(
                "flex h-7.5 items-center gap-1.5 rounded-chip border px-2.5 text-[12.5px] transition-colors",
                activeTag === t
                  ? "border-accent/55 bg-accent/15 font-medium text-ink"
                  : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
              )}
            >
              <span>#{t}</span>
              <span className={cn("font-mono text-[11px] tabular-nums", activeTag === t ? "text-accent" : "text-ink-tertiary")}>
                {count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 双栏文学摘录卡片墙 */}
      {visible.length === 0 ? (
        <div className="studio-card border-dashed px-6 py-14 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-card border border-hairline bg-surface-2">
            <Quote size={18} className="text-accent" aria-hidden />
          </div>
          <p className="mt-3.5 text-[15px] font-medium text-ink">
            {quotes.length === 0 ? "还没有金词金句" : "没有找到匹配的金句"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">
            {quotes.length === 0 ? "在上方记下第一句让你停下来的话。" : "试试换个关键词，或清除筛选条件。"}
          </p>
          {(activeTag || query) && (
            <button
              type="button"
              onClick={() => {
                setActiveTag(null);
                setQuery("");
              }}
              className="mt-3.5 inline-flex h-8 items-center rounded-btn border border-hairline bg-surface-2 px-3 text-[12.5px] text-ink-subtle hover:border-hairline-strong hover:text-ink"
            >
              清除筛选
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {visible.map((q) => (
            <QuoteCard
              key={q.id}
              quote={q}
              activeTag={activeTag}
              onPickTag={(t) => setActiveTag((prev) => (prev === t ? null : t))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- 单张文学摘录卡片 ---------------- */

function QuoteCard({
  quote,
  activeTag,
  onPickTag,
}: {
  quote: QuoteRow;
  activeTag: string | null;
  onPickTag: (tag: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [text, setText] = React.useState(quote.text);
  const [source, setSource] = React.useState(quote.source);
  const [tags, setTags] = React.useState(quote.tags);
  const tagList = tagsFromString(quote.tags);

  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  function startEdit() {
    setText(quote.text);
    setSource(quote.source);
    setTags(quote.tags);
    setEditing(true);
  }

  async function onSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    const res = await updateQuote({ id: quote.id, text, source, tags });
    setBusy(false);
    if (res.ok) {
      setEditing(false);
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  async function onPin() {
    if (busy) return;
    setBusy(true);
    const res = await setQuotePinned({ id: quote.id, pinned: !quote.pinned });
    setBusy(false);
    if (res.ok) router.refresh();
    else toast({ title: "更新失败", description: res.error, variant: "error" });
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(quoteCopyText(quote));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast({ title: "已复制到剪贴板", variant: "success", duration: 2000 });
    } catch {
      toast({ title: "复制失败", description: "浏览器不允许访问剪贴板", variant: "error" });
    }
  }

  async function onDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    if (busy) return;
    setBusy(true);
    const res = await deleteQuote({ id: quote.id });
    setBusy(false);
    if (res.ok) {
      toast({ title: "已删除金句", variant: "success" });
      router.refresh();
    } else {
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  return (
    <li
      className={cn(
        "studio-card group relative flex flex-col justify-between p-5 transition-all duration-150 hover:border-hairline-strong hover:bg-surface-2/70",
        Boolean(quote.pinned) && "border-accent/35",
      )}
    >
      {editing ? (
        <form onSubmit={onSaveEdit} className="flex flex-col gap-2.5">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            aria-label="金句正文"
            className="w-full resize-y rounded-btn border border-hairline bg-canvas/80 px-3 py-2 font-serif text-[15.5px] leading-relaxed text-ink outline-none focus:border-accent"
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="出处 / 作者（可选）"
              className="h-8.5 flex-1 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
            />
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="标签，逗号分隔"
              className="h-8.5 flex-1 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex h-7.5 items-center gap-1 rounded-btn border border-hairline px-2.5 text-xs text-ink-subtle hover:border-hairline-strong hover:text-ink"
            >
              <X size={12.5} aria-hidden />
              取消
            </button>
            <button
              type="submit"
              disabled={busy || !text.trim()}
              className="flex h-7.5 items-center gap-1 rounded-btn bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              {busy ? <Loader2 size={12.5} className="animate-spin" /> : <Check size={12.5} aria-hidden />}
              保存
            </button>
          </div>
        </form>
      ) : (
        <>
          <div>
            <div className="flex items-start justify-between gap-2">
              <span aria-hidden className="font-serif text-[26px] leading-none text-accent/55 select-none">
                “
              </span>
              <div
                className={cn(
                  "flex shrink-0 items-center gap-0.5 transition-opacity duration-150",
                  quote.pinned || confirmDelete || copied
                    ? "opacity-100"
                    : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
                )}
              >
                <button
                  type="button"
                  onClick={onPin}
                  disabled={busy}
                  title={quote.pinned ? "取消置顶" : "置顶"}
                  aria-label={quote.pinned ? "取消置顶" : "置顶"}
                  aria-pressed={Boolean(quote.pinned)}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-btn transition-colors hover:bg-surface-3 disabled:opacity-40",
                    quote.pinned ? "text-accent" : "text-ink-tertiary hover:text-ink",
                  )}
                >
                  <Pin size={13.5} className={quote.pinned ? "fill-current" : undefined} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={onCopy}
                  title="复制金句"
                  aria-label="复制金句"
                  className={cn(
                    "flex size-7 items-center justify-center rounded-btn transition-colors hover:bg-surface-3",
                    copied ? "text-success" : "text-ink-tertiary hover:text-ink",
                  )}
                >
                  {copied ? <Check size={13.5} aria-hidden /> : <Copy size={13.5} aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={startEdit}
                  disabled={busy}
                  title="编辑"
                  aria-label="编辑金句"
                  className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink disabled:opacity-40"
                >
                  <Pencil size={13.5} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={busy}
                  title={confirmDelete ? "再点一次确认删除" : "删除"}
                  aria-label={confirmDelete ? "确认删除金句" : "删除金句"}
                  className={cn(
                    "flex h-7 items-center justify-center rounded-btn text-[11.5px] font-medium transition-colors disabled:opacity-40",
                    confirmDelete
                      ? "bg-error/15 px-2 text-error"
                      : "size-7 text-ink-tertiary hover:bg-error/12 hover:text-error",
                  )}
                >
                  {confirmDelete ? "确认删除" : <Trash2 size={13.5} aria-hidden />}
                </button>
              </div>
            </div>

            <blockquote className="mt-1.5 font-serif text-[16.5px] leading-[1.78] whitespace-pre-wrap text-ink">
              {quote.text}
            </blockquote>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-hairline/70 pt-3">
            {quote.source && (
              <cite className="text-[12.5px] not-italic text-ink-subtle">—— {quote.source}</cite>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {tagList.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onPickTag(t)}
                  className={cn(
                    "rounded-chip px-1.5 py-0.5 text-[11px] transition-colors",
                    activeTag === t
                      ? "bg-accent/18 font-medium text-accent"
                      : "bg-surface-2 text-ink-subtle hover:bg-surface-3 hover:text-ink",
                  )}
                >
                  #{t}
                </button>
              ))}
              <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">
                {fmtWhen(quote.created_at, false)}
              </span>
            </div>
          </div>
        </>
      )}
    </li>
  );
}
