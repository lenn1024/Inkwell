import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { listNotes } from "@/lib/indexer";
import { NotesBrowser } from "@/components/notes/NotesBrowser";

export const metadata: Metadata = { title: "笔记" };

export default function NotesPage() {
  const notes = listNotes();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-medium text-ink">
              <NotebookPen size={18} strokeWidth={1.5} className="text-ink-tertiary" />
              笔记
            </h1>
            <p className="mt-1 text-xs text-ink-tertiary">
              共 {notes.length} 篇 · 按更新时间排序，置顶优先
            </p>
          </div>
        </header>

        <NotesBrowser notes={notes} />
      </div>
    </div>
  );
}
