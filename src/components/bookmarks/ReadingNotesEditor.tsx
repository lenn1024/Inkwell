"use client";

import * as React from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "tiptap-markdown";
import { Highlight } from "@/lib/markdown/Highlight";
import { PaperUnderline } from "@/lib/markdown/Underline";
import { ImageUpload } from "@/lib/markdown/ImageUpload";
import { saveReadingNotes, updateBookmarkTitle } from "@/lib/actions/bookmarks";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { EditorToolbar } from "@/components/notes/EditorToolbar";
import { useToast } from "@/components/ui/Toast";
import type { BookmarkRow } from "@/lib/bookmarks-core";

const AUTOSAVE_DELAY = 800;

/** tiptap-markdown 的 storage 类型未公开导出，运行时取 getMarkdown */
function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

/**
 * 阅读笔记编辑器（§6.4）：纸面 + ==高亮== mark。
 * 复用 PageEditor 的 autosave 模式（去抖 800ms + blur 立即 + ⌘S）。
 */
export function ReadingNotesEditor({
  bookmark,
  initialNotes,
}: {
  bookmark: Pick<BookmarkRow, "id" | "title" | "url" | "status" | "tags" | "created_at">;
  initialNotes: string;
}) {
  const initialRef = React.useRef(initialNotes);
  const { toast } = useToast();
  const [editingTitle, setEditingTitle] = React.useState(false);
  const [titleDraft, setTitleDraft] = React.useState(bookmark.title);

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

  // ⌘S 立即保存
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
    setEditingTitle(false);
    const title = titleDraft.trim();
    if (!title || title === bookmark.title) {
      setTitleDraft(bookmark.title);
      return;
    }
    await updateBookmarkTitle({ id: bookmark.id, title });
  }

  return (
    <div className="w-full pb-8">
      <div className="paper-sheet relative rounded-paper border border-paper-hairline-strong bg-paper-bg px-8 py-12 shadow-paper md:px-16 md:py-14">
        {/* 标题（可改） + 来源外链 */}
        {editingTitle ? (
          <input
            autoFocus
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setTitleDraft(bookmark.title);
                setEditingTitle(false);
              }
            }}
            className="paper-doc-title w-full border-b border-paper-hairline bg-transparent outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            title="编辑标题"
            className="paper-doc-title block w-full text-left"
          >
            {bookmark.title}
          </button>
        )}
        <EditorToolbar editor={editor} />
        <EditorContent editor={editor} />
      </div>
      <footer className="mt-4 flex items-center gap-3 text-xs text-ink-subtle">
        <span>{bookmark.created_at.split(" ")[0]} 收藏</span>
        <span aria-hidden>·</span>
        <a
          href={bookmark.url}
          target="_blank"
          rel="noreferrer"
          className="truncate underline-offset-2 hover:text-ink hover:underline"
        >
          原文链接
        </a>
      </footer>
    </div>
  );
}
