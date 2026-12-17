import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { listNotes } from "@/lib/indexer";
import { NotesBrowser } from "@/components/notes/NotesBrowser";

export const metadata: Metadata = { title: "笔记" };

export default function NotesPage() {
  const notes = listNotes();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-4xl px-6 py-8 lg:px-10">
        <header className="mb-6">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold text-ink">
            <NotebookPen size={22} strokeWidth={1.75} className="text-ink-tertiary" aria-hidden />
            笔记
          </h1>
          <p className="mt-1.5 text-[13px] text-ink-subtle">
            共 {notes.length} 篇{notes.length > 0 && " · 按更新时间排序，置顶优先"}
          </p>
        </header>

        <NotesBrowser notes={notes} />
      </div>
    </div>
  );
}
