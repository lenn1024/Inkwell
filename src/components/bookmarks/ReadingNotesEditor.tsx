"use client";

import * as React from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "tiptap-markdown";
import { ExternalLink } from "lucide-react";
import { Highlight } from "@/lib/markdown/Highlight";
import { PaperUnderline } from "@/lib/markdown/Underline";
import { ImageUpload } from "@/lib/markdown/ImageUpload";
import { saveReadingNotes, updateBookmarkTitle } from "@/lib/actions/bookmarks";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { EditorToolbar } from "@/components/notes/EditorToolbar";
import { useToast } from "@/components/ui/Toast";
import { displayBookmarkTitle, type BookmarkRow } from "@/lib/bookmarks-core";

const AUTOSAVE_DELAY = 800;

function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

export function ReadingNotesEditor({
  bookmark,
  initialNotes,
}: {
  bookmark: Pick<BookmarkRow, "id" | "title" | "url" | "description" | "status" | "tags" | "created_at">;
  initialNotes: string;
}) {
  const initialRef = React.useRef(initialNotes);
  const { toast } = useToast();
  const displayTitle = displayBookmarkTitle(bookmark.title, bookmark.url);
  const [titleDraft, setTitleDraft] = React.useState(displayTitle);

  React.useEffect(() => resetSaveIndicator, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, underline: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "摘录、想法… 用 ==双等号== 标出高亮" }),
      Highlight,
      PaperUnderline,
      Image.configure({ inline: true }),
      ImageUpload.configure({
        onError: (message) => toast({ title: "图片上传失败", description: message, variant: "error" }),
      }),
      Markdown.configure({ html: false, breaks: false, linkify: false }),
    ],
    content: initialRef.current || "",
    editorProps: {
      attributes: { class: "tiptap-prose focus:outline-none" },
    },
  });

  const saveNowRef = React.useRef<() => void>(() => {});
  useGlobalHotkeys([{ combo: "mod+s", inEditor: true, handler: () => saveNowRef.current() }]);

  React.useEffect(() => {
    if (!editor) return;
    let timer: number | undefined;
    let disposed = false;
    let idleToken = 0;

    const saveNow = async () => {
      window.clearTimeout(timer);
      const markdown = getMarkdown(editor);
      if (markdown == null || markdown === initialRef.current) return;
      setSaveIndicator("saving");
      const res = await saveReadingNotes({ id: bookmark.id, notes: markdown });
      if (disposed || editor.isDestroyed) return;
      if (res.ok) {
        initialRef.current = markdown;
        setSaveIndicator("saved");
        const stamp = ++idleToken;
        window.setTimeout(() => {
          if (stamp === idleToken) setSaveIndicator("idle");
        }, 3000);
      } else {
        setSaveIndicator("dirty");
      }
    };
    saveNowRef.current = () => void saveNow();

    const handler = () => {
      const markdown = getMarkdown(editor);
      if (markdown != null && markdown !== initialRef.current) {
        setSaveIndicator("dirty");
        ++idleToken;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY);
    };

    editor.on("update", handler);
    editor.on("blur", () => void saveNow());
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [editor, bookmark.id]);

  async function saveTitle() {
    const title = titleDraft.trim();
    if (!title || title === displayTitle) {
      setTitleDraft(displayTitle);
      return;
    }
    await updateBookmarkTitle({ id: bookmark.id, title });
  }

  return (
    <div className="w-full pb-10">
      <article className="paper-sheet relative rounded-paper border border-paper-hairline-strong/80 bg-paper-bg px-6 py-10 shadow-paper sm:px-12 sm:py-12">
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={() => void saveTitle()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setTitleDraft(displayTitle);
              e.currentTarget.blur();
            }
          }}
          aria-label="收藏标题"
          className="paper-title-input"
        />

        <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-paper-ink-muted">
          <a
            href={bookmark.url}
            target="_blank"
            rel="noreferrer"
            title={bookmark.url}
            className="inline-flex items-center gap-1 rounded-chip bg-paper-tint px-2 py-0.5 text-[11.5px] text-paper-accent transition-colors hover:bg-paper-hairline"
          >
            访问原站
            <ExternalLink size={11} />
          </a>
          <span aria-hidden>·</span>
          <span>{bookmark.created_at.split(" ")[0]} 收藏</span>
        </div>

        {bookmark.description && (
          <p className="mb-6 rounded-[10px] border border-paper-hairline bg-paper-tint/70 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-paper-ink-muted">
            {bookmark.description}
          </p>
        )}

        <EditorToolbar editor={editor} />
        <EditorContent editor={editor} />
      </article>
    </div>
  );
}
