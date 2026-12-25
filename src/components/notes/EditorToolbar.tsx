"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Strikethrough,
  Underline as UnderlineIcon,
  Code,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  SquareCheckBig,
  Quote,
  Minus,
  Undo2,
  Redo2,
  Highlighter,
  ImagePlus,
  Loader2,
  CalendarDays,
} from "lucide-react";
import { uploadImage } from "@/lib/image-upload";
import { insertDateText, todayStr } from "@/lib/dates";
import { useToast } from "@/components/ui/Toast";

/**
 * 编辑器工具条（纸面顶部，滚动时吸顶）：
 * - 全部按钮在光标处/选区上直接执行，不移动焦点（mousedown preventDefault）
 * - active 态：订阅 editor transaction 手动重渲（不用 useEditorState——
 *   其快照在 editor 异步创建（immediatelyRender:false）后仍持旧 editor:null，
 *   首次事务前 selector 不会重跑，工具条会一直不出现）
 * - 链接按钮弹小输入框确认 URL（空值 = 移除链接）
 * - 无障碍：toolbar role + aria-pressed + aria-label + 键盘可达（真 button）
 */
export function EditorToolbar({ editor }: { editor: Editor | null }) {
  const { toast } = useToast();
  const [linkEditing, setLinkEditing] = React.useState(false);
  const [linkDraft, setLinkDraft] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const [dateEditing, setDateEditing] = React.useState(false);
  const [dateDraft, setDateDraft] = React.useState(() => todayStr());

  // 事务驱动重渲：光标/格式/撤销栈任何变化都刷新按钮态
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    if (!editor) return;
    const fn = () => bump();
    editor.on("transaction", fn);
    return () => {
      editor.off("transaction", fn);
    };
  }, [editor]);

  // mousedown 不抢焦点：光标/选区保留在编辑区，命令作用在原选区上
  const onMouseDown = React.useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  function toggleLink() {
    if (!editor) return;
    setDateEditing(false);
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    if (editor.state.selection.empty) return; // 无选区：先选中文字再上链接
    const existing = editor.getAttributes("link").href as string | undefined;
    setLinkDraft(existing ?? "");
    setLinkEditing(true);
  }

  function applyLink() {
    if (!editor) return;
    const href = linkDraft.trim();
    if (href) {
      const url = /^(https?:\/\/|mailto:|\/|#)/i.test(href) ? href : `https://${href}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href: url, target: "_blank" }).run();
    } else {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    }
    setLinkEditing(false);
    setLinkDraft("");
  }

  async function onImagePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // 允许再次选择同一文件
    if (!file || !editor) return;
    setUploading(true);
    try {
      const res = await uploadImage(file);
      if (res.ok && res.url) {
        const alt = file.name.replace(/\.[^.]+$/, "");
        editor.chain().focus().setImage({ src: res.url, alt }).run();
      } else {
        toast({ title: "图片上传失败", description: res.error, variant: "error" });
      }
    } finally {
      setUploading(false);
    }
  }

  function toggleDate() {
    if (!editor) return;
    setLinkEditing(false);
    setDateEditing((v) => {
      if (!v) setDateDraft(todayStr());
      return !v;
    });
  }

  function applyDate() {
    if (!editor || !dateDraft) return;
    editor.chain().focus().insertContent(insertDateText(dateDraft)).run();
    setDateEditing(false);
  }

  if (!editor) return null;

  const st = {
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    underline: editor.isActive("underline"),
    strike: editor.isActive("strike"),
    code: editor.isActive("code"),
    highlight: editor.isActive("paperHighlight"),
    link: editor.isActive("link"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    taskList: editor.isActive("taskList"),
    blockquote: editor.isActive("blockquote"),
    codeBlock: editor.isActive("codeBlock"),
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
    inCode: editor.isActive("codeBlock") || editor.isActive("code"),
  };

  return (
    <div
      role="toolbar"
      aria-label="格式工具条"
      onMouseDown={onMouseDown}
      className="sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-0.5 rounded-btn border border-paper-hairline-strong bg-paper-bg/95 p-1 shadow-paper backdrop-blur-sm"
    >
      <ToolbarButton label="加粗（⌘B）" active={st.bold} disabled={st.inCode} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="斜体（⌘I）" active={st.italic} disabled={st.inCode} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="下划线（⌘U）" active={st.underline} disabled={st.inCode} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <UnderlineIcon size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="删除线" active={st.strike} disabled={st.inCode} onClick={() => editor.chain().focus().toggleStrike().run()}>
        <Strikethrough size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="行内代码" active={st.code} disabled={st.link} onClick={() => editor.chain().focus().toggleCode().run()}>
        <Code size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="高亮（⌘⇧H）" active={st.highlight} onClick={() => editor.chain().focus().togglePaperHighlight().run()}>
        <Highlighter size={14} strokeWidth={1.75} />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton label="链接" active={st.link} onClick={toggleLink}>
        {st.link ? <Link2Off size={14} strokeWidth={1.75} /> : <Link2 size={14} strokeWidth={1.75} />}
      </ToolbarButton>
      <ToolbarButton
        label={uploading ? "图片上传中…" : "添加图片（可粘贴或拖入）"}
        disabled={uploading}
        onClick={() => imageInputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
        ) : (
          <ImagePlus size={14} strokeWidth={1.75} />
        )}
      </ToolbarButton>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={onImagePicked}
      />
      <ToolbarButton label={dateEditing ? "选择日期…" : "插入日期"} active={dateEditing} onClick={toggleDate}>
        <CalendarDays size={14} strokeWidth={1.75} />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton label="无序列表" active={st.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="有序列表" active={st.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="任务清单" active={st.taskList} onClick={() => editor.chain().focus().toggleTaskList().run()}>
        <SquareCheckBig size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="引用" active={st.blockquote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="代码块" active={st.codeBlock} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
        <Code size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="分隔线" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
        <Minus size={14} strokeWidth={1.75} />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton label="撤销（⌘Z）" disabled={!st.canUndo} onClick={() => editor.chain().focus().undo().run()}>
        <Undo2 size={14} strokeWidth={1.75} />
      </ToolbarButton>
      <ToolbarButton label="重做（⌘⇧Z）" disabled={!st.canRedo} onClick={() => editor.chain().focus().redo().run()}>
        <Redo2 size={14} strokeWidth={1.75} />
      </ToolbarButton>

      {linkEditing && (
        <span className="ml-1 flex h-7 items-center gap-1.5 rounded-btn bg-paper-tint px-1.5">
          <input
            autoFocus
            type="text"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setLinkEditing(false);
                editor.commands.focus();
              }
            }}
            onBlur={() => setLinkEditing(false)}
            placeholder="https://…"
            aria-label="链接地址，回车应用"
            // mousedown 冒泡会被工具条拦截；这里放行并阻止冒泡，保输入框焦点
            onMouseDown={(e) => e.stopPropagation()}
            className="h-6 w-44 rounded-chip border border-paper-hairline bg-paper-bg px-2 text-[12px] text-paper-ink outline-none focus:border-paper-accent"
          />
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={applyLink}
            className="flex h-6 items-center rounded-chip bg-paper-accent px-2 text-[12px] font-medium text-white"
          >
            应用
          </button>
        </span>
      )}

      {dateEditing && (
        <span className="ml-1 flex h-7 items-center gap-1.5 rounded-btn bg-paper-tint px-1.5">
          <input
            autoFocus
            type="date"
            value={dateDraft}
            onChange={(e) => setDateDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyDate();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDateEditing(false);
                editor.commands.focus();
              }
            }}
            aria-label="选择要插入的日期"
            onMouseDown={(e) => e.stopPropagation()}
            className="h-6 rounded-chip border border-paper-hairline bg-paper-bg px-2 font-mono text-[12px] text-paper-ink outline-none focus:border-paper-accent"
          />
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={applyDate}
            className="flex h-6 items-center rounded-chip bg-paper-accent px-2 text-[12px] font-medium text-white"
          >
            插入
          </button>
        </span>
      )}
    </div>
  );
}

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ? true : undefined}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-7 items-center justify-center rounded-btn transition-colors disabled:pointer-events-none disabled:opacity-30 ${
        active ? "bg-paper-accent/12 text-paper-accent" : "text-paper-ink-subtle hover:bg-paper-tint hover:text-paper-ink"
      }`}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden className="mx-0.5 h-4 w-px bg-paper-hairline-strong" />;
}
