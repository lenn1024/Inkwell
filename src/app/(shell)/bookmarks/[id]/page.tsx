import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getBookmarkById } from "@/lib/bookmarks";
import { displayBookmarkTitle } from "@/lib/bookmarks-core";
import { ReadingNotesEditor } from "@/components/bookmarks/ReadingNotesEditor";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const bookmark = getBookmarkById(id);
  return {
    title: bookmark ? `${displayBookmarkTitle(bookmark.title, bookmark.url)} · 阅读笔记` : "阅读笔记",
  };
}

export default async function ReadingNotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bookmark = getBookmarkById(id);
  if (!bookmark) notFound();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-[44rem]">
        <div className="mb-5 flex items-center justify-between">
          <Link
            href="/bookmarks"
            className="flex h-8 items-center gap-1.5 rounded-btn px-2.5 text-[13px] text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <ArrowLeft size={14} />
            返回收藏
          </Link>
          <span className="text-xs text-ink-subtle">阅读笔记</span>
        </div>
        <ReadingNotesEditor
          bookmark={{
            id: bookmark.id,
            title: bookmark.title,
            url: bookmark.url,
            description: bookmark.description,
            status: bookmark.status,
            tags: bookmark.tags,
            created_at: bookmark.created_at,
          }}
          initialNotes={bookmark.reading_notes ?? ""}
        />
      </div>
    </div>
  );
}
