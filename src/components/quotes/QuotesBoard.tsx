"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Pencil, Pin, Quote, Trash2, X } from "lucide-react";
import { createQuote, deleteQuote, setQuotePinned, updateQuote } from "@/lib/actions/quotes";
import { quoteCopyText, type QuoteRow } from "@/lib/quotes-core";
import { tagsFromString } from "@/lib/bookmarks-core";
import { fmtWhen } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

/**
 * 金词金句看板：
 * - 顶部随手记：正文 + 出处 + 标签（⌘/Ctrl+Enter 收下）
 * - 标签 chip 过滤（client 侧，数据已全量在 props）
 * - 卡片：衬线引文 + 出处 + 标签 + 日期；置顶 / 复制 / 编辑 / 删除
 */

export function QuotesBoard({ quotes, focusNew }: { quotes: QuoteRow[]; focusNew: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const textRef = React.useRef<HTMLTextAreaElement>(null);
  const [text, setText] = React.useState("");
  const [source, setSource] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [activeTag, setActiveTag] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (focusNew) textRef.current?.focus();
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
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  const allTags = React.useMemo(
    () => [...new Set(quotes.flatMap((q) => tagsFromString(q.tags)))].sort(),
    [quotes],
  );
  const visible = activeTag ? quotes.filter((q) => tagsFromString(q.tags).includes(activeTag)) : quotes;

  return (
    <div className="w-full">
      {/* 随手记表单 */}
      <form onSubmit={onCreate} className="rounded-panel border border-hairline bg-surface p-4">
        <textarea
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void onCreate();
          }}
          rows={3}
          aria-label="金句正文"
          placeholder="记下一句打动你的话…（⌘/Ctrl + Enter 收下）"
          className="w-full resize-y bg-transparent font-serif text-[16px] leading-relaxed text-ink outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-ink-tertiary"
        />
        <div className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="出处 / 作者（可选）"
            className="h-9 w-full rounded-btn border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent sm:flex-1"
          />
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="标签，逗号分隔（可选）"
            className="h-9 w-full rounded-btn border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent sm:w-56"
          />
          <button
            type="submit"
            disabled={saving || !text.trim()}
            className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-btn bg-accent px-4 text-sm font-medium text-white transition-opacity disabled:opacity-40"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Quote size={15} />}
            {saving ? "收下中…" : "收下"}
          </button>
        </div>
      </form>

      {/* 标签过滤 */}
      {allTags.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-1.5" role="group" aria-label="标签过滤">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={cn(
              "flex h-8 items-center rounded-chip border px-3 text-[13px] transition-colors",
              activeTag === null
                ? "border-accent/60 bg-accent/15 font-medium text-ink"
                : "border-hairline text-ink-subtle hover:border-hairline-strong hover:text-ink-muted",
            )}
          >
            全部 {quotes.length}
          </button>
          {allTags.map((t) => {
            const count = quotes.filter((q) => tagsFromString(q.tags).includes(t)).length;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTag(activeTag === t ? null : t)}
                className={cn(
                  "flex h-8 items-center rounded-chip border px-3 text-[13px] transition-colors",
                  activeTag === t
                    ? "border-accent/60 bg-accent/15 font-medium text-ink"
                    : "border-hairline text-ink-subtle hover:border-hairline-strong hover:text-ink-muted",
                )}
              >
                {t} {count}
              </button>
            );
          })}
        </div>
      )}

      {/* 卡片列表 */}
      {visible.length === 0 ? (
        <div className="mt-8 rounded-panel border border-dashed border-hairline-strong px-6 py-10 text-center">
          <Quote size={20} className="mx-auto text-ink-tertiary" aria-hidden />
          <p className="mt-2 text-[15px] font-medium text-ink">
            {quotes.length === 0 ? "还没有金词金句" : "这个标签下还没有金句"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">
            {quotes.length === 0
              ? "在上方记下第一句让你停下来的话。"
              : "换一个标签，或者取消筛选看看全部。"}
          </p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2.5">
          {visible.map((q) => (
            <QuoteCard key={q.id} quote={q} activeTag={activeTag} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- 单张卡片 ---------------- */

function QuoteCard({ quote, activeTag }: { quote: QuoteRow; activeTag: string | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(quote.text);
  const [source, setSource] = React.useState(quote.source);
  const [tags, setTags] = React.useState(quote.tags);
  const tagList = tagsFromString(quote.tags);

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
      toast({ title: "已复制", variant: "success" });
    } catch {
      toast({ title: "复制失败", description: "浏览器不允许访问剪贴板", variant: "error" });
    }
  }

  async function onDelete() {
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
    <li className="group rounded-panel border border-hairline bg-surface px-5 py-4 transition-colors hover:border-hairline-strong">
      {editing ? (
        <form onSubmit={onSaveEdit} className="flex flex-col gap-2">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            aria-label="金句正文"
            className="w-full resize-y rounded-btn border border-hairline bg-canvas px-3 py-2 font-serif text-[16px] leading-relaxed text-ink outline-none focus:border-accent"
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="出处 / 作者（可选）"
              className="h-9 flex-1 rounded-btn border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
            />
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="标签，逗号分隔（可选）"
              className="h-9 flex-1 rounded-btn border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex h-8 items-center gap-1 rounded-btn border border-hairline px-3 text-xs text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink"
            >
              <X size={13} aria-hidden />
              取消
            </button>
            <button
              type="submit"
              disabled={busy || !text.trim()}
              className="flex h-8 items-center gap-1 rounded-btn bg-accent px-3 text-xs font-medium text-white transition-opacity disabled:opacity-40"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} aria-hidden />}
              保存
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-3">
          <span aria-hidden className="mt-0.5 shrink-0 font-serif text-[24px] leading-none text-accent/60">
            “
          </span>
          <div className="min-w-0 flex-1">
            <blockquote className="font-serif text-[16px] leading-relaxed whitespace-pre-wrap text-ink">
              {quote.text}
            </blockquote>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {quote.source && (
                <cite className="text-[13px] not-italic text-ink-subtle">—— {quote.source}</cite>
              )}
              {tagList.map((t) => (
                <span
                  key={t}
                  className={cn(
                    "rounded-chip px-2 py-[3px] text-[11px]",
                    activeTag === t ? "bg-accent/15 text-ink" : "bg-surface-2 text-ink-subtle",
                  )}
                >
                  {t}
                </span>
              ))}
              <span className="text-[11px] text-ink-tertiary">{fmtWhen(quote.created_at, false)}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onPin}
              disabled={busy}
              title={quote.pinned ? "取消置顶" : "置顶"}
              aria-label={quote.pinned ? "取消置顶" : "置顶"}
              aria-pressed={Boolean(quote.pinned)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-btn transition-colors hover:bg-surface-3 disabled:opacity-40",
                quote.pinned ? "text-accent" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              <Pin size={15} className={quote.pinned ? "fill-current" : undefined} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onCopy}
              title="复制"
              aria-label="复制金句"
              className="flex h-8 w-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink-subtle"
            >
              <Copy size={15} aria-hidden />
            </button>
            <button
              type="button"
              onClick={startEdit}
              disabled={busy}
              title="编辑"
              aria-label="编辑金句"
              className="flex h-8 w-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink-subtle disabled:opacity-40"
            >
              <Pencil size={15} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              title="删除"
              aria-label="删除金句"
              className="flex h-8 w-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-error/10 hover:text-error disabled:opacity-40"
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
