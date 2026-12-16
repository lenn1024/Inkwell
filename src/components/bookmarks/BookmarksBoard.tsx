"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bookmark, Download, ExternalLink, Globe, Loader2, StickyNote, Trash2 } from "lucide-react";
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

/**
 * 收藏看板（§6.4）：
 * - 顶部粘贴 URL（+可选标签）保存，og 抓取失败静默降级
 * - 状态 tab（全部/收件箱/阅读中/已读/归档）+ 标签 chip 过滤，均 ?view= / ?tag= 驱动
 * - 卡片：favicon + 标题（外链）+ 域名 + 描述两行 + 标签 + 状态推进 + 笔记入口 + 删除
 */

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
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (focusNew) urlRef.current?.focus();
  }, [focusNew]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !url.trim()) return;
    setSaving(true);
    const res = await createBookmark({ url, tags: tagsInput });
    setSaving(false);
    if (res.ok) {
      toast({
        title: "已收藏",
        description: res.data?.fetched
          ? `网页元信息已抓取：${res.data?.title}`
          : "离线保存成功（未抓取元信息）",
        variant: "success",
      });
      setUrl("");
      setTagsInput("");
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  // ---- 过滤：状态 tab + 标签（client 侧，数据已全量在 props） ----
  const byStatus = view === "all" ? bookmarks : bookmarks.filter((b) => b.status === view);
  const visible = activeTag ? byStatus.filter((b) => tagsFromString(b.tags).includes(activeTag)) : byStatus;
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
    const q = params.toString();
    return q ? `/bookmarks?${q}` : "/bookmarks";
  }

  function tagHref(t: string): string {
    // 点击已选中的标签 = 取消过滤
    const targetTag = activeTag === t ? null : t;
    const params = new URLSearchParams();
    if (view !== "all") params.set("view", view);
    if (targetTag) params.set("tag", targetTag);
    const q = params.toString();
    return q ? `/bookmarks?${q}` : "/bookmarks";
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* 保存表单 */}
      <form onSubmit={onSave} className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={urlRef}
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="粘贴链接 https://…"
          className="h-9 flex-1 rounded-btn border border-hairline bg-canvas px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent"
        />
        <input
          type="text"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="标签（逗号分隔，可选）"
          className="h-9 w-full rounded-btn border border-hairline bg-canvas px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent sm:w-56"
        />
        <button
          type="submit"
          disabled={saving || !url.trim()}
          className="flex h-9 items-center justify-center gap-1.5 rounded-btn bg-accent px-4 text-sm font-medium text-canvas transition-opacity disabled:opacity-40"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Bookmark size={14} />}
          {saving ? "抓取中…" : "收藏"}
        </button>
      </form>
      <p className="mt-2 text-xs text-ink-tertiary">
        离线时仅保存链接，标题与图标将在联网后补抓。
      </p>

      {/* 状态 tab + 导出 */}
      <div className="mt-6 flex items-center justify-between gap-2">
        <nav className="flex items-center gap-1 text-sm" aria-label="状态过滤">
          {(["all", ...Object.keys(STATUS_LABEL)] as ("all" | BookmarkStatus)[]).map((v) => (
            <Link
              key={v}
              href={tabHref(v)}
              className={`rounded-chip px-2.5 py-1 transition-colors ${
                view === v
                  ? "bg-accent/10 font-medium text-accent"
                  : "text-ink-subtle hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {v === "all" ? `全部 ${counts.all}` : `${STATUS_LABEL[v]} ${counts[v]}`}
            </Link>
          ))}
        </nav>
        <a
          href="/api/bookmarks/export"
          download
          title="导出全部收藏为 JSON"
          className="flex h-8 items-center gap-1.5 rounded-btn border border-hairline px-2.5 text-xs text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Download size={13} />
          导出
        </a>
      </div>

      {/* 标签过滤 */}
      {allTags.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {allTags.map((t) => (
            <Link
              key={t}
              href={tagHref(t)}
              className={`rounded-chip border px-2 py-0.5 text-xs transition-colors ${
                activeTag === t
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-hairline text-ink-subtle hover:text-ink"
              }`}
            >
              {t}
            </Link>
          ))}
        </div>
      )}

      {/* 卡片列表 */}
      {visible.length === 0 ? (
        <div className="mt-8 rounded-panel border border-dashed border-hairline-strong px-6 py-10 text-center">
          <Bookmark size={20} className="mx-auto text-ink-tertiary" />
          <p className="mt-2 text-sm font-medium text-ink">还没有收藏</p>
          <p className="mt-1 text-xs text-ink-tertiary">在上方粘贴任意网页链接，稍后回来读。</p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {visible.map((b) => (
            <BookmarkCard key={b.id} bookmark={b} activeTag={activeTag} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- 单张卡片 ---------------- */

const STATUS_CHIP_CLASS: Record<BookmarkStatus, string> = {
  inbox: "border-hairline text-ink-subtle",
  reading: "border-accent/40 bg-accent/10 text-accent",
  done: "border-success/40 bg-success/10 text-success",
  archived: "border-hairline text-ink-tertiary",
};

function BookmarkCard({ bookmark, activeTag }: { bookmark: BookmarkRow; activeTag: string | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [advancePending, setAdvancePending] = React.useState(false);
  const [editingTags, setEditingTags] = React.useState(false);
  const [tagDraft, setTagDraft] = React.useState(bookmark.tags);
  const [deleting, setDeleting] = React.useState(false);

  const icon = faviconHref(bookmark.favicon);
  const notes = bookmark.reading_notes?.trim();
  const tagList = tagsFromString(bookmark.tags);

  async function advance() {
    setAdvancePending(true);
    const res = await setBookmarkStatus({ id: bookmark.id, status: nextStatus(bookmark.status) });
    setAdvancePending(false);
    if (res.ok) {
      toast({ title: `已${STATUS_LABEL[nextStatus(bookmark.status)]}`, variant: "success" });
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
    <li className="group rounded-panel border border-hairline bg-surface-1 px-4 py-3 transition-colors hover:border-hairline-strong">
      <div className="flex items-start gap-2">
        {/* favicon / 占位 globe */}
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element -- 本地 data 目录静态文件，非 Next 图像管线
          <img src={icon} alt="" width={16} height={16} className="mt-0.5 h-4 w-4 shrink-0 rounded-sm" />
        ) : (
          <Globe size={16} className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <a
              href={bookmark.url}
              target="_blank"
              rel="noreferrer"
              className="group/link flex min-w-0 items-center gap-1 text-sm font-medium text-ink hover:text-accent"
            >
              <span className="truncate">{bookmark.title}</span>
              <ExternalLink
                size={12}
                className="shrink-0 text-ink-tertiary opacity-0 transition-opacity group-hover/link:opacity-100"
              />
            </a>
            <span className="shrink-0 text-xs text-ink-tertiary">{hostOf(bookmark.url)}</span>
          </div>
          {bookmark.description && (
            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-subtle">
              {bookmark.description}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-chip border px-1.5 py-0.5 text-[10px] ${STATUS_CHIP_CLASS[bookmark.status]}`}
            >
              {STATUS_LABEL[bookmark.status]}
            </span>
            {tagList.map((t) => (
              <span
                key={t}
                className={`rounded-chip border px-1.5 py-0.5 text-[10px] ${
                  activeTag === t ? "border-accent bg-accent/10 text-accent" : "border-hairline text-ink-subtle"
                }`}
              >
                {t}
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setTagDraft(bookmark.tags);
                setEditingTags((v) => !v);
              }}
              title="编辑标签"
              className="rounded-chip border border-hairline px-1.5 py-0.5 text-[10px] text-ink-tertiary opacity-0 transition-opacity hover:text-ink group-hover:opacity-100"
            >
              + 标签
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
              placeholder="标签，逗号分隔"
              className="mt-2 h-7 w-64 rounded-btn border border-hairline bg-canvas px-2 text-xs text-ink outline-none focus:border-accent"
            />
          )}
        </div>

        {/* 右侧操作列 */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={advance}
            disabled={advancePending}
            className="flex h-6 items-center gap-1 rounded-btn border border-hairline px-2 text-[11px] text-ink-subtle transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
          >
            {nextStatusLabel(bookmark.status)}
          </button>
          <Link
            href={`/bookmarks/${bookmark.id}`}
            title={notes ? "阅读笔记" : "写阅读笔记"}
            aria-label={notes ? "阅读笔记" : "写阅读笔记"}
            className={`flex h-6 w-6 items-center justify-center rounded-btn transition-colors hover:bg-surface-2 ${
              notes ? "text-accent" : "text-ink-tertiary"
            }`}
          >
            <StickyNote size={13} />
          </Link>
          <button
            type="button"
            onClick={onDelete}
            title="删除收藏"
            aria-label="删除收藏"
            className="flex h-6 w-6 items-center justify-center rounded-btn text-ink-tertiary opacity-0 transition-all hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </li>
  );
}
