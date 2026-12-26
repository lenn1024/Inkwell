"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bookmark, Download, ExternalLink, Globe, Link2, Loader2, Search, StickyNote, Tag, Trash2, X } from "lucide-react";
import { createBookmark, deleteBookmark, setBookmarkStatus, setBookmarkTags } from "@/lib/actions/bookmarks";
import {
  faviconHref,
  hostOf,
  nextStatus,
  nextStatusLabel,
  STATUS_LABEL,
  tagsFromString,
  type BookmarkRow,
  type BookmarkStatus,
} from "@/lib/bookmarks-core";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

export function BookmarksBoard({
  bookmarks,
  view,
  activeTag,
  focusNew,
}: {
  bookmarks: BookmarkRow[];
  view: "all" | BookmarkStatus;
  activeTag: string | null;
  focusNew: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const urlRef = React.useRef<HTMLInputElement>(null);
  const [url, setUrl] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (focusNew) urlRef.current?.focus();
  }, [focusNew]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    const raw = url.trim();
    if (saving || !raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setSaving(true);
    const res = await createBookmark({ url: normalized, tags: tagsInput });
    setSaving(false);
    if (res.ok) {
      toast({
        title: "已加入收藏",
        description: res.data?.fetched
          ? `已自动抓取：${res.data?.title}`
          : "已离线保存（未抓取网页元信息）",
        variant: "success",
      });
      setUrl("");
      setTagsInput("");
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  const byStatus = view === "all" ? bookmarks : bookmarks.filter((b) => b.status === view);
  const byTag = activeTag ? byStatus.filter((b) => tagsFromString(b.tags).includes(activeTag)) : byStatus;
  const q = query.trim().toLowerCase();
  const visible = q
    ? byTag.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.url.toLowerCase().includes(q) ||
          (b.description ?? "").toLowerCase().includes(q) ||
          b.tags.toLowerCase().includes(q),
      )
    : byTag;

  const allTags = [...new Set(bookmarks.flatMap((b) => tagsFromString(b.tags)))]
    .filter((t) => (view === "all" ? true : bookmarks.some((b) => b.status === view && tagsFromString(b.tags).includes(t))))
    .sort();

  const counts: Record<"all" | BookmarkStatus, number> = {
    all: bookmarks.length,
    inbox: 0,
    reading: 0,
    done: 0,
    archived: 0,
  };
  for (const b of bookmarks) counts[b.status]++;

  function tabHref(v: "all" | BookmarkStatus, tag: string | null = activeTag): string {
    const params = new URLSearchParams();
    if (v !== "all") params.set("view", v);
    if (tag) params.set("tag", tag);
    const qs = params.toString();
    return qs ? `/bookmarks?${qs}` : "/bookmarks";
  }

  function tagHref(t: string): string {
    const targetTag = activeTag === t ? null : t;
    const params = new URLSearchParams();
    if (view !== "all") params.set("view", view);
    if (targetTag) params.set("tag", targetTag);
    const qs = params.toString();
    return qs ? `/bookmarks?${qs}` : "/bookmarks";
  }

  return (
    <div className="w-full">
      {/* 紧凑页头 + 导出 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">收藏</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">
            {visible.length === bookmarks.length ? `${bookmarks.length} 条` : `${visible.length} / ${bookmarks.length} 条`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-48 sm:w-56">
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
              placeholder="筛选收藏…"
              aria-label="筛选收藏"
              className="h-8.5 w-full rounded-btn border border-hairline bg-surface pr-7 pl-8.5 text-[13px] text-ink shadow-card placeholder:text-ink-tertiary transition-colors focus:border-accent/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清除搜索"
                className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>
          <a
            href="/api/bookmarks/export"
            download
            title="导出全部收藏为 JSON"
            className="flex h-8.5 items-center gap-1.5 rounded-btn border border-hairline bg-surface px-3 text-[12.5px] text-ink-subtle shadow-card transition-colors hover:border-hairline-strong hover:text-ink"
          >
            <Download size={13.5} />
            导出
          </a>
        </div>
      </header>

      {/* 快速粘贴收藏栏 */}
      <form
        onSubmit={onSave}
        className="studio-card mb-5 flex flex-col gap-2 p-2.5 transition-colors focus-within:border-accent/55 sm:flex-row sm:items-center"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
          <Link2 size={15} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden />
          <input
            ref={urlRef}
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="粘贴网页链接 https://…（断网也能存）"
            className="h-8.5 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-tertiary"
          />
        </div>
        <div className="flex items-center gap-2 border-t border-hairline/70 pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-2.5">
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="标签，逗号分隔"
            className="h-8.5 w-full bg-transparent px-1.5 text-[13px] text-ink outline-none placeholder:text-ink-tertiary sm:w-44"
          />
          <button
            type="submit"
            disabled={saving || !url.trim()}
            className="flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98] disabled:opacity-40"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Bookmark size={14} />}
            {saving ? "抓取中…" : "收藏"}
          </button>
        </div>
      </form>

      {/* 状态分段标签 */}
      <nav
        className="mb-3.5 inline-flex flex-wrap items-center gap-0.5 rounded-btn border border-hairline bg-surface p-0.5 shadow-card"
        aria-label="状态过滤"
      >
        {(["all", ...Object.keys(STATUS_LABEL)] as ("all" | BookmarkStatus)[]).map((v) => (
          <Link
            key={v}
            href={tabHref(v)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[13px] transition-colors",
              view === v
                ? "bg-surface-4 font-medium text-ink"
                : "text-ink-subtle hover:text-ink",
            )}
          >
            <span>{v === "all" ? "全部" : STATUS_LABEL[v]}</span>
            <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">{counts[v]}</span>
          </Link>
        ))}
      </nav>

      {/* 标签过滤 */}
      {allTags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {allTags.map((t) => (
            <Link
              key={t}
              href={tagHref(t)}
              className={cn(
                "flex h-7 items-center rounded-chip border px-2.5 text-[12px] transition-colors",
                activeTag === t
                  ? "border-accent/55 bg-accent/15 font-medium text-ink"
                  : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
              )}
            >
              #{t}
            </Link>
          ))}
        </div>
      )}

      {/* 卡片列表 */}
      {visible.length === 0 ? (
        <div className="studio-card border-dashed px-6 py-14 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-card border border-hairline bg-surface-2">
            <Bookmark size={18} className="text-accent" aria-hidden />
          </div>
          <p className="mt-3.5 text-[15px] font-medium text-ink">
            {bookmarks.length === 0 ? "还没有收藏" : "当前筛选下暂无收藏"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">
            {bookmarks.length === 0 ? "在上方粘贴任意网页链接，稍后回来静心阅读。" : "切换状态或清除关键词看看全部。"}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((b) => (
            <BookmarkCard key={b.id} bookmark={b} activeTag={activeTag} tagHref={tagHref} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- 单张卡片 ---------------- */

const STATUS_CHIP_CLASS: Record<BookmarkStatus, string> = {
  inbox: "border-hairline bg-surface-2 text-ink-subtle",
  reading: "border-accent/40 bg-accent/14 text-accent",
  done: "border-success/35 bg-success/12 text-success",
  archived: "border-hairline bg-surface-2 text-ink-tertiary",
};

function BookmarkCard({
  bookmark,
  activeTag,
  tagHref,
}: {
  bookmark: BookmarkRow;
  activeTag: string | null;
  tagHref: (t: string) => string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [advancePending, setAdvancePending] = React.useState(false);
  const [editingTags, setEditingTags] = React.useState(false);
  const [tagDraft, setTagDraft] = React.useState(bookmark.tags);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const icon = faviconHref(bookmark.favicon);
  const notes = bookmark.reading_notes?.trim();
  const tagList = tagsFromString(bookmark.tags);

  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  async function advance() {
    setAdvancePending(true);
    const next = nextStatus(bookmark.status);
    const res = await setBookmarkStatus({ id: bookmark.id, status: next });
    setAdvancePending(false);
    if (res.ok) {
      toast({ title: `已标记为「${STATUS_LABEL[next]}」`, variant: "success", duration: 2000 });
      router.refresh();
    }
  }

  async function saveTags() {
    if (tagDraft === bookmark.tags) {
      setEditingTags(false);
      return;
    }
    const res = await setBookmarkTags({ id: bookmark.id, tags: tagDraft });
    if (res.ok) {
      setEditingTags(false);
      router.refresh();
    } else {
      toast({ title: "保存标签失败", variant: "error" });
    }
  }

  async function onDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    if (deleting) return;
    setDeleting(true);
    const res = await deleteBookmark({ id: bookmark.id });
    if (res.ok) {
      toast({ title: "已删除收藏", variant: "success" });
      router.refresh();
    } else {
      setDeleting(false);
      toast({ title: "删除失败", variant: "error" });
    }
  }

  return (
    <li className="studio-card group px-4.5 py-4 transition-all duration-150 hover:border-hairline-strong hover:bg-surface-2/70">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {/* favicon 容器 */}
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px] border border-hairline bg-surface-2">
            {icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={icon} alt="" width={18} height={18} className="size-[18px] rounded-[3px]" />
            ) : (
              <Globe size={16} className="text-ink-tertiary" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <a
                href={bookmark.url}
                target="_blank"
                rel="noreferrer"
                className="group/link inline-flex max-w-full items-center gap-1.5 text-[15px] font-semibold tracking-tight text-ink transition-colors hover:text-accent"
              >
                <span className="truncate">{bookmark.title}</span>
                <ExternalLink
                  size={12.5}
                  className="shrink-0 text-ink-tertiary opacity-60 transition-opacity group-hover/link:opacity-100"
                />
              </a>
              <span className="shrink-0 font-mono text-[11.5px] text-ink-tertiary">{hostOf(bookmark.url)}</span>
            </div>

            {bookmark.description && (
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-subtle">
                {bookmark.description}
              </p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "rounded-chip border px-2 py-0.5 text-[11px] font-medium",
                  STATUS_CHIP_CLASS[bookmark.status],
                )}
              >
                {STATUS_LABEL[bookmark.status]}
              </span>
              {tagList.map((t) => (
                <Link
                  key={t}
                  href={tagHref(t)}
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
              <button
                type="button"
                onClick={() => {
                  setTagDraft(bookmark.tags);
                  setEditingTags((v) => !v);
                }}
                title="编辑标签"
                className={cn(
                  "inline-flex items-center gap-1 rounded-chip px-1.5 py-0.5 text-[11px] text-ink-tertiary transition-all hover:bg-surface-3 hover:text-ink",
                  editingTags ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100",
                )}
              >
                <Tag size={10.5} />
                编辑标签
              </button>
            </div>

            {editingTags && (
              <input
                autoFocus
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onBlur={saveTags}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setTagDraft(bookmark.tags);
                    setEditingTags(false);
                  }
                }}
                placeholder="标签，逗号分隔，回车保存"
                className="mt-2.5 h-8 w-full max-w-xs rounded-btn border border-accent/60 bg-canvas px-2.5 text-[12.5px] text-ink outline-none"
              />
            )}
          </div>
        </div>

        {/* 右侧操作列 */}
        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:pt-0.5">
          <button
            type="button"
            onClick={advance}
            disabled={advancePending}
            className="flex h-8 items-center gap-1 rounded-btn border border-hairline-strong bg-surface-2 px-2.5 text-[12px] font-medium text-ink-muted transition-colors hover:border-accent/55 hover:bg-surface-3 hover:text-ink disabled:opacity-40"
          >
            {nextStatusLabel(bookmark.status)}
          </button>
          <Link
            href={`/bookmarks/${bookmark.id}`}
            title={notes ? "查看阅读笔记" : "写阅读笔记"}
            aria-label={notes ? "查看阅读笔记" : "写阅读笔记"}
            className={cn(
              "relative flex size-8 items-center justify-center rounded-btn transition-colors hover:bg-surface-3",
              notes ? "bg-accent/12 text-accent" : "text-ink-subtle hover:text-ink",
            )}
          >
            <StickyNote size={14.5} />
          </Link>
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            title={confirmDelete ? "再点一次确认删除" : "删除收藏"}
            aria-label={confirmDelete ? "确认删除收藏" : "删除收藏"}
            className={cn(
              "flex h-8 items-center justify-center rounded-btn text-[11.5px] font-medium transition-colors disabled:opacity-40",
              confirmDelete
                ? "bg-error/15 px-2 text-error"
                : "size-8 text-ink-tertiary hover:bg-error/12 hover:text-error",
            )}
          >
            {confirmDelete ? "确认删除" : <Trash2 size={14.5} />}
          </button>
        </div>
      </div>
    </li>
  );
}
