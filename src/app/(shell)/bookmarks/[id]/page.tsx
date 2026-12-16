import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBookmarkById } from "@/lib/bookmarks";
import { ReadingNotesEditor } from "@/components/bookmarks/ReadingNotesEditor";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const bookmark = getBookmarkById(id);
  return { title: bookmark ? `${bookmark.title} · 阅读笔记` : "阅读笔记" };
}

export default async function ReadingNotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bookmark = getBookmarkById(id);
  if (!bookmark) notFound();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas p-4">
      <div className="mx-auto w-full max-w-[42rem]">
        <div className="mb-4 flex items-center justify-between px-1">
          <Link
            href="/bookmarks"
            className="text-xs text-ink-tertiary transition-colors hover:text-ink"
          >
            ← 返回收藏
          </Link>
          <span className="text-xs text-ink-tertiary">阅读笔记</span>
        </div>
        <ReadingNotesEditor
          bookmark={{
            id: bookmark.id,
            title: bookmark.title,
            url: bookmark.url,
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
