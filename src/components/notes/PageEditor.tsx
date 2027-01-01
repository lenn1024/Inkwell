"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "tiptap-markdown";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronLeft,
  Clock,
  Link2,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { WikiLink } from "@/lib/markdown/Wikilink";
import { Highlight } from "@/lib/markdown/Highlight";
import { PaperUnderline } from "@/lib/markdown/Underline";
import { ImageUpload } from "@/lib/markdown/ImageUpload";
import { updatePage, deletePage } from "@/lib/actions/pages";
import { createNote, setNotePinned, setNoteTags } from "@/lib/actions/notes";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { useToast } from "@/components/ui/Toast";
import { contentHref } from "@/lib/routes";
import { fmtDateTime, fmtWhen } from "@/lib/format";
import {
  attachmentDownloadHref,
  attachmentInlineHref,
  getAttachmentPreviewMode,
  type NoteAttachment,
} from "@/lib/attachments-core";
import type { PageRef, PageData } from "./types";
import { WikilinkSuggest } from "./WikilinkSuggest";
import { EditorToolbar } from "./EditorToolbar";
import { NoteAttachmentsPanel } from "./NoteAttachmentsPanel";

const AUTOSAVE_DELAY = 800;

function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

export interface NoteBacklinkRef {
  id: string;
  title: string;
  path: string;
  updatedAt: string;
}

export interface PageEditorProps {
  page: PageData;
  pages: PageRef[];
  docTitle?: string;
  metaEditable?: boolean;
  pinned?: boolean;
  initialMode?: "read" | "edit";
  initialAttachments?: NoteAttachment[];
  backlinks?: NoteBacklinkRef[];
}

export function PageEditor({
  page,
  pages,
  docTitle,
  metaEditable = false,
  pinned = false,
  initialMode = "edit",
  initialAttachments = [],
  backlinks = [],
}: PageEditorProps) {
  const router = useRouter();
  const { toast } = useToast();
  const initialRef = React.useRef(page.body);
  const [mode, setMode] = React.useState<"read" | "edit">(metaEditable ? initialMode : "edit");
  const isEditing = !metaEditable || mode === "edit";
  const isEditingRef = React.useRef(isEditing);
  isEditingRef.current = isEditing;

  const [suggest, setSuggest] = React.useState<{ from: number; query: string } | null>(null);
  const [wordCount, setWordCount] = React.useState(page.wordCount);
  const [updatedAt, setUpdatedAt] = React.useState(page.updatedAt);
  React.useEffect(() => setUpdatedAt(page.updatedAt), [page.updatedAt]);
  const [isEmptyBody, setIsEmptyBody] = React.useState(() => page.body.trim().length === 0);
  const [isPinned, setIsPinned] = React.useState(pinned);
  const [pinBusy, setPinBusy] = React.useState(false);

  const [title, setTitle] = React.useState(page.title);
  React.useEffect(() => setTitle(page.title), [page.title]);

  const [tags, setTags] = React.useState<string[]>(page.tags);
  React.useEffect(() => setTags(page.tags), [page.tags]);
  const [addingTag, setAddingTag] = React.useState(false);

  const [attachments, setAttachments] = React.useState<NoteAttachment[]>(initialAttachments);
  React.useEffect(() => setAttachments(initialAttachments), [initialAttachments]);
  const [attaching, setAttaching] = React.useState(false);
  const [attachProgress, setAttachProgress] = React.useState<{
    done: number;
    total: number;
    name: string;
  } | null>(null);

  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  React.useEffect(() => {
    if (!confirmingDelete) return;
    const t = window.setTimeout(() => setConfirmingDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmingDelete]);

  React.useEffect(() => resetSaveIndicator, []);

  const editor = useEditor({
    immediatelyRender: false,
    editable: isEditing,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, underline: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "开始书写… 输入 [[ 可插入双链" }),
      WikiLink,
      Highlight,
      PaperUnderline,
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
        const el = event.target as HTMLElement | null;
        const anchor = el?.closest?.("a[href]") as HTMLAnchorElement | null;
        const href = anchor?.getAttribute("href") ?? "";
        if (href) {
          if (href.startsWith("/api/notes/attachments/")) {
            window.open(href, "_blank", "noopener,noreferrer");
            return true;
          }
          if (!isEditingRef.current) {
            if (/^https?:\/\//i.test(href) || href.startsWith("mailto:")) {
              window.open(href, "_blank", "noopener,noreferrer");
              return true;
            }
            if (href.startsWith("/")) {
              router.push(href);
              return true;
            }
          }
        }
        const target = el?.closest?.("[data-wikilink]");
        if (!target) return false;
        const wikilink = target.getAttribute("data-wikilink") ?? "";
        if (!wikilink) return false;

        const existing = pages.find((p) => p.title === wikilink);
        if (existing) {
          router.push(contentHref(existing.path));
        } else {
          void createNote({ title: wikilink }).then((res) => {
            if (res.ok && res.data) router.push(`${contentHref(res.data.path)}?edit=1`);
          });
        }
        return true;
      },
    },
  });

  // 切换阅读详情 / 编辑模式时实时同步 TipTap editable 状态
  React.useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(isEditing);
    if (!isEditing) {
      setSuggest(null);
      resetSaveIndicator();
    }
  }, [editor, isEditing]);

  // 「[[」触发补全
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

  // 双链解析态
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
    const handler = () => {
      const len = (editor.getText().trim() || "").length;
      setWordCount(len);
      const md = getMarkdown(editor);
      setIsEmptyBody((md ?? "").trim().length === 0 && len === 0);
    };
    editor.on("update", handler);
    return () => {
      editor.off("update", handler);
    };
  }, [editor]);

  // ⌘S 立即保存；详情页按 E 快速进入编辑
  const saveNowRef = React.useRef<() => Promise<void>>(async () => {});
  const enterEditMode = React.useCallback(() => {
    if (!metaEditable) return;
    setMode("edit");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.get("edit") !== "1") {
        url.searchParams.set("edit", "1");
        window.history.replaceState(null, "", url.pathname + url.search);
      }
    }
    window.setTimeout(() => editor?.commands.focus("end"), 30);
  }, [editor, metaEditable]);

  const exitEditMode = React.useCallback(async () => {
    if (!metaEditable) return;
    await saveNowRef.current();
    setMode("read");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("edit")) {
        url.searchParams.delete("edit");
        window.history.replaceState(null, "", url.pathname + url.search);
      }
    }
    router.refresh();
  }, [metaEditable, router]);

  useGlobalHotkeys([
    { combo: "mod+s", inEditor: true, handler: () => void saveNowRef.current() },
    {
      combo: "e",
      handler: () => {
        if (metaEditable && !isEditingRef.current) enterEditMode();
      },
    },
  ]);

  // autosave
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
      const res = await updatePage({ id: page.id, body: markdown });
      if (disposed || editor.isDestroyed) return;
      if (res.ok) {
        initialRef.current = markdown;
        setUpdatedAt(new Date().toISOString().slice(0, 16).replace("T", " "));
        setSaveIndicator("saved");
        const stamp = ++idleToken;
        window.setTimeout(() => {
          if (stamp === idleToken) setSaveIndicator("idle");
        }, 3000);
      } else {
        setSaveIndicator("dirty");
      }
    };
    saveNowRef.current = saveNow;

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

  async function commitTitle(next: string) {
    const t = next.trim();
    if (!t || t === page.title) {
      setTitle(page.title);
      return;
    }
    const res = await updatePage({ id: page.id, title: t });
    if (res.ok) {
      setTitle(t);
      setUpdatedAt(new Date().toISOString().slice(0, 16).replace("T", " "));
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
      editor?.commands.focus("start");
    } else if (e.key === "Escape") {
      e.preventDefault();
      setTitle(page.title);
      e.currentTarget.blur();
    }
  }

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

  async function onTogglePin() {
    if (pinBusy) return;
    setPinBusy(true);
    const next = !isPinned;
    const res = await setNotePinned({ id: page.id, pinned: next });
    setPinBusy(false);
    if (res.ok) {
      setIsPinned(next);
      toast({ title: next ? "已置顶笔记" : "已取消置顶", variant: "success", duration: 2000 });
      router.refresh();
    } else {
      toast({ title: "操作失败", description: res.error, variant: "error" });
    }
  }

  async function onDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setConfirmingDelete(false);
    const res = await deletePage({ id: page.id });
    if (res.ok) {
      toast({ title: "已删除笔记", variant: "success" });
      router.push("/notes");
    } else {
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  function insertLink(target: string, alias?: string) {
    if (!editor || !suggest) return;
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

  async function uploadAttachments(files: File[]) {
    if (files.length === 0 || attaching) return;
    setAttaching(true);
    let okCount = 0;
    let lastError = "";
    const added: NoteAttachment[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setAttachProgress({ done: i, total: files.length, name: file.name });
        try {
          const fd = new FormData();
          fd.set("pageId", page.id);
          fd.set("file", file);
          const res = await fetch("/api/notes/attachments", { method: "POST", body: fd });
          const json = (await res.json().catch(() => null)) as
            | { ok: true; data: { attachment: NoteAttachment } }
            | { ok: false; error?: string }
            | null;
          if (res.ok && json && json.ok) {
            added.push(json.data.attachment);
            okCount++;
          } else {
            lastError = json && !json.ok ? (json.error ?? "上传失败") : `上传失败（${res.status}）`;
          }
        } catch {
          lastError = "网络异常";
        }
      }
    } finally {
      setAttaching(false);
      setAttachProgress(null);
    }

    if (added.length > 0) {
      setAttachments((prev) => [...added.reverse(), ...prev]);
      router.refresh();
    }

    if (okCount > 0) {
      toast({
        title: okCount === 1 ? `已添加附件「${added[0].filename}」` : `已添加 ${okCount} 个附件`,
        description:
          okCount < files.length ? `另有 ${files.length - okCount} 个文件未上传（${lastError}）` : undefined,
        variant: "success",
      });
    } else {
      toast({ title: "附件上传失败", description: lastError || "请检查文件大小（上限 100MB）", variant: "error" });
    }
  }

  function insertAttachmentLink(att: NoteAttachment) {
    if (!editor) return;
    const previewable = getAttachmentPreviewMode(att.filename, att.mime_type) !== null;
    const href = previewable ? attachmentInlineHref(att.id) : attachmentDownloadHref(att.id);
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: "text",
          text: `📎 ${att.filename}`,
          marks: [{ type: "link", attrs: { href, target: "_blank" } }],
        },
        { type: "text", text: " " },
      ])
      .run();
    toast({ title: "已插入附件链接到正文", variant: "success", duration: 1600 });
  }

  function handlePaperDragOver(e: React.DragEvent<HTMLElement>) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  }

  function handlePaperDrop(e: React.DragEvent<HTMLElement>) {
    if (e.defaultPrevented) return;
    const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
    if (dropped.length === 0) return;
    // 纯图片拖入编辑器由 ImageUpload 扩展直接插图；非图片文件作为笔记附件上传
    const nonImages = dropped.filter((f) => !f.type.startsWith("image/"));
    if (nonImages.length === 0) return;
    e.preventDefault();
    void uploadAttachments(nonImages);
  }

  const displayTitle = metaEditable ? title : docTitle ?? page.title;
  const readMinutes = Math.max(1, Math.ceil(wordCount / 360));

  return (
    <div className="mx-auto w-full max-w-[48rem] pb-12">
      {/* 纸面上方统一控制栏 */}
      {metaEditable && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/notes"
            className="inline-flex h-8 items-center gap-1 rounded-btn pr-3 pl-1.5 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
            全部笔记
          </Link>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-tertiary">
            <span className="hidden font-mono tabular-nums sm:inline" title={`创建时间：${fmtDateTime(page.createdAt)}`}>
              创建 {fmtDateTime(page.createdAt)}
            </span>
            <span aria-hidden className="hidden sm:inline">·</span>
            <span className="font-mono tabular-nums" title={`最后编辑：${fmtDateTime(updatedAt)}`}>
              最后编辑 {fmtDateTime(updatedAt)}
            </span>
            <span aria-hidden>·</span>
            <span className="font-mono tabular-nums">{wordCount} 字</span>
            {attachments.length > 0 && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-0.5 font-mono tabular-nums">
                  <Paperclip size={11} strokeWidth={1.8} aria-hidden />
                  {attachments.length}
                </span>
              </>
            )}
            <span aria-hidden className="mx-1 h-3.5 w-px bg-hairline-strong" />
            {isEditing ? (
              <button
                type="button"
                onClick={() => void exitEditMode()}
                className="inline-flex h-7.5 items-center gap-1 rounded-btn bg-accent px-2.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-accent-hover"
              >
                <Check size={13} strokeWidth={2.2} aria-hidden />
                完成编辑
              </button>
            ) : (
              <button
                type="button"
                onClick={enterEditMode}
                title="编辑笔记（快捷键 E）"
                className="inline-flex h-7.5 items-center gap-1 rounded-btn bg-accent px-2.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-accent-hover"
              >
                <Pencil size={12.5} strokeWidth={2} aria-hidden />
                编辑
              </button>
            )}
            <button
              type="button"
              disabled={pinBusy}
              onClick={() => void onTogglePin()}
              title={isPinned ? "取消置顶" : "置顶笔记"}
              className={`inline-flex h-7.5 items-center gap-1 rounded-btn px-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                isPinned
                  ? "bg-accent/15 text-accent"
                  : "text-ink-subtle hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {isPinned ? <Pin size={13} strokeWidth={1.85} /> : <PinOff size={13} strokeWidth={1.75} />}
              {isPinned ? "已置顶" : "置顶"}
            </button>
            <button
              type="button"
              title={confirmingDelete ? "再点一次确认删除" : "删除这篇笔记"}
              onClick={() => void onDelete()}
              className={`inline-flex h-7.5 items-center gap-1 rounded-btn px-2 text-xs font-medium transition-colors ${
                confirmingDelete
                  ? "bg-error/15 text-error"
                  : "text-ink-tertiary hover:bg-error/12 hover:text-error"
              }`}
            >
              <Trash2 size={13} strokeWidth={1.75} aria-hidden />
              {confirmingDelete ? "确认删除？" : "删除"}
            </button>
          </div>
        </div>
      )}

      {/* 宣纸阅读 / 写作区 */}
      <article
        onDragOver={metaEditable && isEditing ? handlePaperDragOver : undefined}
        onDrop={metaEditable && isEditing ? handlePaperDrop : undefined}
        className="paper-sheet relative rounded-paper border border-paper-hairline-strong/80 bg-paper-bg px-6 py-10 shadow-paper sm:px-12 sm:py-12"
      >
        {metaEditable && isEditing ? (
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
          displayTitle && (
            <h1 className="paper-doc-title flex items-center gap-2.5">
              <span>{displayTitle}</span>
              {isPinned && metaEditable && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-chip bg-paper-accent/12 px-2 py-0.5 text-[11px] font-medium tracking-normal text-paper-accent">
                  <Pin size={11} strokeWidth={2} />
                  置顶
                </span>
              )}
            </h1>
          )
        )}

        {/* 详情页元信息与标签行 */}
        {metaEditable && !isEditing && (
          <div className="mb-7 border-b border-paper-hairline pb-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-paper-ink-subtle">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CalendarPlus size={12} strokeWidth={1.75} aria-hidden />
                创建于 {fmtDateTime(page.createdAt)}
              </span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock size={12} strokeWidth={1.75} aria-hidden />
                最后编辑 {fmtDateTime(updatedAt)}
              </span>
              <span aria-hidden>·</span>
              <span className="font-mono tabular-nums">{wordCount} 字</span>
              {wordCount > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span>约 {readMinutes} 分钟阅读</span>
                </>
              )}
              {attachments.length > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Paperclip size={11.5} strokeWidth={1.8} aria-hidden />
                    {attachments.length} 个附件
                  </span>
                </>
              )}
            </div>

            {tags.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {tags.map((t) => (
                  <Link
                    key={t}
                    href={`/notes?tag=${encodeURIComponent(t)}`}
                    className="paper-tag-chip transition-colors hover:border-paper-accent/60 hover:text-paper-accent"
                  >
                    #{t}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 编辑模式标签编辑行 */}
        {metaEditable && isEditing && (
          <div className="mb-6 flex flex-wrap items-center gap-1.5">
            {tags.map((t) => (
              <span key={t} className="paper-tag-chip">
                #{t}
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
                className="flex h-[25px] items-center gap-1 rounded-chip border border-dashed border-paper-hairline-strong px-2 text-[12px] text-paper-ink-subtle transition-colors hover:border-paper-accent/60 hover:text-paper-accent"
              >
                <Plus size={11} strokeWidth={2.25} aria-hidden />
                添加标签
              </button>
            )}
          </div>
        )}

        {isEditing && (
          <EditorToolbar
            editor={editor}
            onAttachFiles={metaEditable ? (files) => void uploadAttachments(files) : undefined}
            attaching={attaching}
          />
        )}

        {!isEditing && isEmptyBody ? (
          <div className="rounded-[12px] border border-dashed border-paper-hairline-strong/80 bg-paper-tint/35 px-6 py-12 text-center">
            <p className="text-[14px] text-paper-ink-subtle">这篇笔记还没有正文内容</p>
            <button
              type="button"
              onClick={enterEditMode}
              className="mt-4 inline-flex h-8.5 items-center gap-1.5 rounded-btn bg-paper-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <Pencil size={13} strokeWidth={2} />
              开始书写
            </button>
          </div>
        ) : (
          <EditorContent editor={editor} />
        )}

        {isEditing && editor && suggest && (
          <WikilinkSuggest
            editor={editor}
            from={suggest.from}
            query={suggest.query}
            pages={pages}
            onPick={insertLink}
            onClose={() => setSuggest(null)}
          />
        )}

        {(isEditing ? metaEditable || attachments.length > 0 : attachments.length > 0) && (
          <NoteAttachmentsPanel
            attachments={attachments}
            readOnly={!isEditing}
            uploading={attaching}
            uploadProgress={attachProgress}
            onPickFiles={(files) => void uploadAttachments(files)}
            onInsertLink={isEditing ? insertAttachmentLink : undefined}
            onRenamed={(id, filename) => {
              setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, filename } : a)));
            }}
            onDeleted={(id) => {
              setAttachments((prev) => prev.filter((a) => a.id !== id));
              router.refresh();
            }}
          />
        )}
      </article>

      {/* 反向链接（详情页阅读时展示引用了当前笔记的其他笔记） */}
      {metaEditable && !isEditing && backlinks.length > 0 && (
        <section aria-label="反向链接" className="studio-card mt-5 p-4.5">
          <h2 className="mb-2.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-muted">
            <Link2 size={13.5} strokeWidth={1.85} className="text-accent" aria-hidden />
            反向链接
            <span className="font-mono text-[11px] font-normal text-ink-tertiary">{backlinks.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {backlinks.map((item) => (
              <li key={item.id}>
                <Link
                  href={contentHref(item.path)}
                  className="group flex items-center justify-between gap-2 rounded-btn border border-hairline bg-surface-2/60 px-3 py-2 text-[13px] transition-colors hover:border-accent/50 hover:bg-surface-2"
                >
                  <span className="truncate font-medium text-ink group-hover:text-accent">{item.title}</span>
                  <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-ink-tertiary">
                    {fmtWhen(item.updatedAt, false)}
                    <ArrowUpRight size={12} className="opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!metaEditable && (
        <footer className="mt-4 flex flex-wrap items-center gap-3 text-[12.5px] text-ink-subtle">
          <span className="font-mono tabular-nums">创建于 {fmtDateTime(page.createdAt)}</span>
          <span aria-hidden>·</span>
          <span className="font-mono tabular-nums">最后编辑 {fmtDateTime(updatedAt)}</span>
          <span aria-hidden>·</span>
          <span>{wordCount} 字</span>
          {page.tags.length > 0 && (
            <span className="ml-auto flex items-center gap-1.5">
              {page.tags.map((t) => (
                <span key={t} className="rounded-chip border border-hairline px-2 py-0.5 text-[11px] text-ink-subtle">
                  #{t}
                </span>
              ))}
            </span>
          )}
        </footer>
      )}
    </div>
  );
}
