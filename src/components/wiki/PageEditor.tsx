"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Markdown } from "tiptap-markdown";
import { SlidersHorizontal } from "lucide-react";
import { WikiLink } from "@/lib/markdown/Wikilink";
import { updatePage, createGhostPage } from "@/lib/actions/pages";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { contentHref } from "@/lib/routes";
import type { PageRef, WikiPageData } from "./types";
import { WikilinkSuggest } from "./WikilinkSuggest";
import { PageProperties } from "./PageProperties";

const AUTOSAVE_DELAY = 800;

/** tiptap-markdown 的 storage 类型未公开导出，运行时取 getMarkdown */
function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

export interface PageEditorProps {
  page: WikiPageData;
  pages: PageRef[];
  /** 页面标题不在正文里时（日记/笔记）由外部传入，渲染在编辑区上方 */
  docTitle?: string;
}

export function PageEditor({ page, pages, docTitle }: PageEditorProps) {
  const router = useRouter();
  const initialRef = React.useRef(page.body);
  const [suggest, setSuggest] = React.useState<{ from: number; query: string } | null>(null);
  const [propsOpen, setPropsOpen] = React.useState(false);
  const [wordCount, setWordCount] = React.useState(page.wordCount);

  // 离开页面时清掉顶栏保存指示
  React.useEffect(() => resetSaveIndicator, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "开始书写…" }),
      WikiLink,
      Markdown.configure({ html: false, breaks: false, linkify: false }),
    ],
    content: initialRef.current,
    editorProps: {
      attributes: { class: "tiptap-prose focus:outline-none" },
      handleClick: (view, pos, event) => {
        // wikilink 点击：已解析 → 跳转；未解析 → 幽灵页创建
        const target = (event.target as HTMLElement | null)?.closest?.("[data-wikilink]");
        if (!target) return false;
        const wikilink = target.getAttribute("data-wikilink") ?? "";
        if (!wikilink) return false;

        const existing = pages.find((p) => p.title === wikilink);
        if (existing) {
          router.push(contentHref(existing.path));
        } else {
          void createGhostPage({ title: wikilink }).then((res) => {
            if (res.ok && res.data) router.push(contentHref(res.data.path));
          });
        }
        return true;
      },
    },
  });

  // 「[[」触发补全：捕获文字输入
  React.useEffect(() => {
    if (!editor) return;
    const handler = () => {
      const { state } = editor;
      const { $head } = state.selection;
      const parent = $head.parent;
      if (!parent.isTextblock) {
        setSuggest(null);
        return;
      }
      const textBefore = parent.textBetween(0, $head.parentOffset, undefined, "\ufffc");
      const m = /\[\[([^\[\]]*)$/.exec(textBefore);
      if (m) {
        setSuggest({ from: $head.pos - m[1].length, query: m[1] });
      } else {
        setSuggest(null);
      }
    };
    editor.on("update", handler);
    return () => {
      editor.off("update", handler);
    };
  }, [editor]);

  // 双链解析态：resolved（实色）/ ghost（灰虚线，点击即建）
  React.useEffect(() => {
    if (!editor) return;
    const sync = () => {
      for (const el of editor.view.dom.querySelectorAll<HTMLElement>("[data-wikilink]")) {
        const t = el.getAttribute("data-wikilink") ?? "";
        const resolved = pages.some((p) => p.title === t);
        el.setAttribute("data-resolved", resolved ? "resolved" : "ghost");
      }
    };
    sync();
    editor.on("update", sync);
    return () => {
      editor.off("update", sync);
    };
  }, [editor, pages]);

  // 字数实时更新
  React.useEffect(() => {
    if (!editor) return;
    const handler = () => setWordCount((editor.getText().trim() || "").length);
    editor.on("update", handler);
    return () => {
      editor.off("update", handler);
    };
  }, [editor]);

  // ⌘S/Ctrl+S 立即保存（调 autosave 的 saveNow）
  const saveNowRef = React.useRef<() => void>(() => {});
  useGlobalHotkeys([{ combo: "mod+s", inEditor: true, handler: () => saveNowRef.current() }]);

  // ---- autosave：去抖 800ms + blur 立即 ----
  React.useEffect(() => {
    if (!editor) return;
    let timer: number | undefined;
    let disposed = false;
    // 「已保存 → idle」3s 定时器的世代令牌：期间再输入则作废
    let idleToken = 0;

    const saveNow = async () => {
      window.clearTimeout(timer);
      const markdown = getMarkdown(editor);
      if (markdown == null || markdown === initialRef.current) return;
      setSaveIndicator("saving");
      const res = await updatePage({ id: page.id, body: markdown });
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
  }, [editor, page.id]);

  function insertLink(target: string, alias?: string) {
    if (!editor || !suggest) return;
    // 替换整个 `[[query` 区间（光标即区间终点），而不是在 `[[` 处插入——
    // 否则原文残留（已踩坑：[[项目 + 链接并存）。
    const to = Math.max(editor.state.selection.to, suggest.from);
    const range = { from: Math.max(suggest.from - 2, 0), to };
    editor
      .chain()
      .focus()
      .insertContentAt(range, {
        type: "wikiLink",
        attrs: { target, alias: alias ?? null },
      })
      .run();
    setSuggest(null);
  }

  return (
    <div className="mx-auto w-full max-w-[42rem] pb-8">
      <div className="paper-sheet relative rounded-paper border border-paper-hairline-strong bg-paper-bg px-8 py-12 shadow-paper md:px-16 md:py-14">
        <button
          type="button"
          onClick={() => setPropsOpen(true)}
          title="页面属性"
          aria-label="页面属性"
          className="absolute right-3 top-3 z-10 rounded-btn p-1.5 text-paper-ink-subtle transition-colors hover:bg-paper-tint hover:text-paper-ink-muted"
        >
          <SlidersHorizontal size={14} strokeWidth={1.5} />
        </button>
        {docTitle && <h1 className="paper-doc-title">{docTitle}</h1>}
        <EditorContent editor={editor} />
        {editor && suggest && (
          <WikilinkSuggest
            editor={editor}
            from={suggest.from}
            query={suggest.query}
            pages={pages}
            onPick={insertLink}
            onClose={() => setSuggest(null)}
          />
        )}
      </div>
      {propsOpen && <PageProperties page={page} onDone={() => setPropsOpen(false)} />}
      <footer className="mt-4 flex items-center gap-3 text-xs text-ink-tertiary">
        <span>{page.updatedAt}</span>
        <span aria-hidden>·</span>
        <span>{wordCount} 字</span>
        {page.tags.length > 0 && (
          <span className="ml-auto flex items-center gap-1">
            {page.tags.map((t) => (
              <span
                key={t}
                className="rounded-chip border border-hairline px-2 py-0.5 text-[10px] text-ink-subtle"
              >
                {t}
              </span>
            ))}
          </span>
        )}
      </footer>
    </div>
  );
}
