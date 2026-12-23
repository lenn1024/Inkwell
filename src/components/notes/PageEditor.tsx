"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "tiptap-markdown";
import { Plus, Trash2, X } from "lucide-react";
import { WikiLink } from "@/lib/markdown/Wikilink";
import { Highlight } from "@/lib/markdown/Highlight";
import { PaperUnderline } from "@/lib/markdown/Underline";
import { ImageUpload } from "@/lib/markdown/ImageUpload";
import { updatePage, deletePage } from "@/lib/actions/pages";
import { createNote, setNoteTags } from "@/lib/actions/notes";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { useToast } from "@/components/ui/Toast";
import { contentHref } from "@/lib/routes";
import { fmtWhen } from "@/lib/format";
import type { PageRef, PageData } from "./types";
import { WikilinkSuggest } from "./WikilinkSuggest";
import { EditorToolbar } from "./EditorToolbar";

const AUTOSAVE_DELAY = 800;

/** tiptap-markdown 的 storage 类型未公开导出，运行时取 getMarkdown */
function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

export interface PageEditorProps {
  page: PageData;
  pages: PageRef[];
  /** 页面标题不在正文里时由外部传入，渲染在编辑区上方 */
  docTitle?: string;
  /** 笔记元数据编辑：标题就地改名 + 标签增删 + 删除笔记 */
  metaEditable?: boolean;
}

export function PageEditor({ page, pages, docTitle, metaEditable = false }: PageEditorProps) {
  const router = useRouter();
  const { toast } = useToast();
  const initialRef = React.useRef(page.body);
  const [suggest, setSuggest] = React.useState<{ from: number; query: string } | null>(null);
  const [wordCount, setWordCount] = React.useState(page.wordCount);

  // ---- 标题（就地改名，metaEditable 时启用）----
  const [title, setTitle] = React.useState(page.title);
  React.useEffect(() => setTitle(page.title), [page.title]);

  // ---- 标签（就地增删，metaEditable 时启用）----
  const [tags, setTags] = React.useState<string[]>(page.tags);
  React.useEffect(() => setTags(page.tags), [page.tags]);
  const [addingTag, setAddingTag] = React.useState(false);

  // ---- 删除（两步确认）----
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  React.useEffect(() => {
    if (!confirmingDelete) return;
    const t = window.setTimeout(() => setConfirmingDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmingDelete]);

  // 离开页面时清掉顶栏保存指示
  React.useEffect(() => resetSaveIndicator, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      // link: 开启链接 mark（工具条 + tiptap-markdown 序列化 [text](url)）
      // underline: false → 换 PaperUnderline（原生版无 markdown 持久化，存盘即丢）
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, underline: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "开始书写…" }),
      WikiLink,
      Highlight,
      PaperUnderline,
      // 图片：inline 节点 → 段落内 ![alt](src) 序列化（block 节点在 PM serializer 无 closeBlock，段间会粘连）
      Image.configure({ inline: true }),
      ImageUpload.configure({
        onError: (message) => toast({ title: "图片上传失败", description: message, variant: "error" }),
      }),
      Markdown.configure({ html: false, breaks: false, linkify: false }),
    ],
    content: initialRef.current,
    editorProps: {
      attributes: { class: "tiptap-prose focus:outline-none" },
      handleClick: (view, pos, event) => {
        // wikilink 点击：已解析 → 跳转；未解析 → 以该标题新建笔记
        const target = (event.target as HTMLElement | null)?.closest?.("[data-wikilink]");
        if (!target) return false;
        const wikilink = target.getAttribute("data-wikilink") ?? "";
        if (!wikilink) return false;

        const existing = pages.find((p) => p.title === wikilink);
        if (existing) {
          router.push(contentHref(existing.path));
        } else {
          void createNote({ title: wikilink }).then((res) => {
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

  // ---- 标题就地改名 ----
  async function commitTitle(next: string) {
    const t = next.trim();
    if (!t || t === page.title) {
      setTitle(page.title);
      return;
    }
    const res = await updatePage({ id: page.id, title: t });
    if (res.ok) {
      setTitle(t);
      router.refresh();
    } else {
      setTitle(page.title);
      toast({ title: "重命名失败", description: res.error, variant: "error" });
    }
  }

  function onTitleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setTitle(page.title);
      e.currentTarget.blur();
    }
  }

  // ---- 标签就地增删 ----
  async function commitTags(next: string[]) {
    setTags(next);
    const res = await setNoteTags({ id: page.id, tags: next });
    if (!res.ok) {
      setTags(page.tags);
      toast({ title: "标签保存失败", description: res.error, variant: "error" });
    }
  }

  function addTagFromInput(raw: string) {
    const parts = raw
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...tags];
    for (const p of parts) {
      if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    void commitTags(next);
  }

  function removeTag(tag: string) {
    void commitTags(tags.filter((t) => t !== tag));
  }

  function onTagInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === "," || e.key === "，") {
      e.preventDefault();
      addTagFromInput(e.currentTarget.value);
      e.currentTarget.value = "";
    } else if (e.key === "Escape") {
      e.preventDefault();
      setAddingTag(false);
    } else if (e.key === "Backspace" && e.currentTarget.value === "" && tags.length > 0) {
      e.preventDefault();
      removeTag(tags[tags.length - 1]);
    }
  }

  // ---- 删除笔记 ----
  async function onDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setConfirmingDelete(false);
    const res = await deletePage({ id: page.id });
    if (res.ok) router.push("/notes");
    else toast({ title: "删除失败", description: res.error, variant: "error" });
  }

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

  const displayTitle = metaEditable ? title : docTitle ?? page.title;

  return (
    <div className="mx-auto w-full max-w-[46rem] pb-10">
      <div className="paper-sheet relative rounded-paper border border-paper-hairline-strong bg-paper-bg px-7 py-11 shadow-paper md:px-12 md:py-14">
        {metaEditable ? (
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void commitTitle(title)}
            onKeyDown={onTitleKeyDown}
            placeholder="无标题"
            aria-label="笔记标题（回车保存）"
            className="paper-title-input"
          />
        ) : (
          displayTitle && <h1 className="paper-doc-title">{displayTitle}</h1>
        )}

        {metaEditable && (
          <div className="mb-7 flex flex-wrap items-center gap-1.5">
            {tags.map((t) => (
              <span key={t} className="paper-tag-chip">
                {t}
                <button
                  type="button"
                  aria-label={`移除标签 ${t}`}
                  onClick={() => removeTag(t)}
                  className="flex size-4 items-center justify-center rounded-[4px] text-paper-ink-subtle transition-colors hover:bg-paper-hairline-strong/50 hover:text-error"
                >
                  <X size={11} strokeWidth={2.25} />
                </button>
              </span>
            ))}
            {addingTag ? (
              <input
                type="text"
                autoFocus
                placeholder="标签名，回车添加"
                onBlur={(e) => {
                  addTagFromInput(e.currentTarget.value);
                  setAddingTag(false);
                }}
                onKeyDown={onTagInputKeyDown}
                className="paper-tag-input"
              />
            ) : (
              <button
                type="button"
                onClick={() => setAddingTag(true)}
                className="flex h-6 items-center gap-1 rounded-chip border border-dashed border-paper-hairline-strong px-2 text-[12px] text-paper-ink-subtle transition-colors hover:border-paper-accent/60 hover:text-paper-accent"
              >
                <Plus size={11} strokeWidth={2.25} aria-hidden />
                标签
              </button>
            )}
          </div>
        )}

        <EditorToolbar editor={editor} />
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
      <footer className="mt-4 flex items-center gap-3 text-[13px] text-ink-subtle">
        <span>{fmtWhen(page.updatedAt)}</span>
        <span aria-hidden>·</span>
        <span>{wordCount} 字</span>
        {metaEditable ? (
          <button
            type="button"
            title={confirmingDelete ? "再点一次确认删除" : "删除这篇笔记"}
            onClick={() => void onDelete()}
            className={`ml-auto flex h-8 items-center gap-1.5 rounded-btn text-[13px] font-medium transition-colors ${
              confirmingDelete
                ? "bg-error/12 px-2.5 text-error"
                : "px-2.5 text-ink-tertiary hover:bg-error/10 hover:text-error"
            }`}
          >
            <Trash2 size={14} strokeWidth={1.75} aria-hidden />
            {confirmingDelete ? "确认删除？" : "删除"}
          </button>
        ) : (
          page.tags.length > 0 && (
            <span className="ml-auto flex items-center gap-1.5">
              {page.tags.map((t) => (
                <span key={t} className="rounded-chip border border-hairline px-2 py-0.5 text-[11px] text-ink-subtle">
                  {t}
                </span>
              ))}
            </span>
          )
        )}
      </footer>
    </div>
  );
}
