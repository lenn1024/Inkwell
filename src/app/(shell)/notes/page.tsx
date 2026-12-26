import type { Metadata } from "next";
import { listNotes } from "@/lib/indexer";
import { NotesBrowser } from "@/components/notes/NotesBrowser";

export const metadata: Metadata = { title: "笔记" };
export const dynamic = "force-dynamic";

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string }>;
}) {
  const { tag } = await searchParams;
  const notes = listNotes();
  const activeTag = (tag ?? "").trim() || null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <NotesBrowser notes={notes} activeTag={activeTag} />
      </div>
    </div>
  );
}
