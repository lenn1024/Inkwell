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
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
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
