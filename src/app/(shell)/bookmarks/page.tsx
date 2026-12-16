import type { Metadata } from "next";
import { listBookmarks } from "@/lib/bookmarks";
import { parseBookmarkStatus } from "@/lib/bookmarks-core";
import { BookmarksBoard } from "@/components/bookmarks/BookmarksBoard";

export const metadata: Metadata = { title: "收藏" };

export const dynamic = "force-dynamic";

export default async function BookmarksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; tag?: string; new?: string }>;
}) {
  const { view, tag, new: focusNew } = await searchParams;
  const bookmarks = listBookmarks();
  const statusView = parseBookmarkStatus(view);
  const activeTag = (tag ?? "").trim() || null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <header className="mb-5">
          <h1 className="text-lg font-medium text-ink">收藏</h1>
          <p className="mt-1 text-xs text-ink-tertiary">
            稍后读看板 · 粘贴链接即可保存，离线也不丢
          </p>
        </header>
        <BookmarksBoard
          bookmarks={bookmarks}
          view={statusView ?? "all"}
          activeTag={activeTag}
          focusNew={focusNew === "1"}
        />
      </div>
    </div>
  );
}
