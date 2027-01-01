"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Link2,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Presentation,
  Trash2,
  X,
} from "lucide-react";
import {
  attachmentDownloadHref,
  attachmentInlineHref,
  attachmentKindLabel,
  classifyAttachment,
  formatAttachmentSize,
  getAttachmentPreviewMode,
  type AttachmentKind,
  type NoteAttachment,
} from "@/lib/attachments-core";
import {
  deleteNoteAttachmentAction,
  renameNoteAttachmentAction,
} from "@/lib/actions/attachments";
import { useToast } from "@/components/ui/Toast";
import { fmtWhen } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND_STYLE: Record<
  AttachmentKind,
  { icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; badgeClass: string }
> = {
  pdf: { icon: FileText, badgeClass: "bg-rose-500/12 text-rose-500 border-rose-500/20" },
  image: { icon: FileImage, badgeClass: "bg-pink-500/12 text-pink-500 border-pink-500/20" },
  audio: { icon: FileAudio, badgeClass: "bg-violet-500/12 text-violet-500 border-violet-500/20" },
  video: { icon: FileVideo, badgeClass: "bg-indigo-500/12 text-indigo-500 border-indigo-500/20" },
  document: { icon: FileText, badgeClass: "bg-sky-500/12 text-sky-500 border-sky-500/20" },
  spreadsheet: { icon: FileSpreadsheet, badgeClass: "bg-emerald-500/12 text-emerald-600 border-emerald-500/20" },
  presentation: { icon: Presentation, badgeClass: "bg-orange-500/12 text-orange-500 border-orange-500/20" },
  archive: { icon: FileArchive, badgeClass: "bg-amber-500/12 text-amber-600 border-amber-500/20" },
  code: { icon: FileCode2, badgeClass: "bg-purple-500/12 text-purple-500 border-purple-500/20" },
  text: { icon: FileText, badgeClass: "bg-teal-500/12 text-teal-600 border-teal-500/20" },
  other: { icon: File, badgeClass: "bg-paper-tint text-paper-ink-muted border-paper-hairline-strong" },
};

export interface NoteAttachmentsPanelProps {
  attachments: NoteAttachment[];
  readOnly?: boolean;
  uploading?: boolean;
  uploadProgress?: { done: number; total: number; name: string } | null;
  onPickFiles?: (files: File[]) => void;
  onInsertLink?: (attachment: NoteAttachment) => void;
  onRenamed?: (id: string, filename: string) => void;
  onDeleted?: (id: string) => void;
}

export function NoteAttachmentsPanel({
  attachments,
  readOnly = false,
  uploading = false,
  uploadProgress,
  onPickFiles,
  onInsertLink,
  onRenamed,
  onDeleted,
}: NoteAttachmentsPanelProps) {
  const { toast } = useToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [previewItem, setPreviewItem] = React.useState<NoteAttachment | null>(null);

  React.useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  const totalBytes = React.useMemo(
    () => attachments.reduce((sum, a) => sum + (a.size_bytes || 0), 0),
    [attachments],
  );

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length > 0) onPickFiles?.(files);
  }

  function handleDrop(e: React.DragEvent) {
    if (readOnly || !e.dataTransfer?.files?.length) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onPickFiles?.(files);
  }

  function startRename(att: NoteAttachment) {
    setEditingId(att.id);
    setRenameDraft(att.filename);
  }

  async function commitRename(att: NoteAttachment) {
    const next = renameDraft.trim();
    setEditingId(null);
    if (!next || next === att.filename) return;
    setBusyId(att.id);
    try {
      const res = await renameNoteAttachmentAction({ id: att.id, filename: next });
      if (res.ok && res.data) {
        onRenamed?.(att.id, res.data.filename);
        toast({ title: "附件已重命名", variant: "success", duration: 1800 });
      } else {
        toast({ title: "重命名失败", description: res.error, variant: "error" });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(att: NoteAttachment) {
    if (confirmDeleteId !== att.id) {
      setConfirmDeleteId(att.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyId(att.id);
    try {
      const res = await deleteNoteAttachmentAction({ id: att.id });
      if (res.ok) {
        if (previewItem?.id === att.id) setPreviewItem(null);
        onDeleted?.(att.id);
        toast({ title: "已删除附件", variant: "success", duration: 1800 });
      } else {
        toast({ title: "删除失败", description: res.error, variant: "error" });
      }
    } finally {
      setBusyId(null);
    }
  }

  if (readOnly && attachments.length === 0) return null;

  return (
    <section
      aria-label="笔记附件"
      onDragOver={
        readOnly
          ? undefined
          : (e) => {
              if (!e.dataTransfer?.types?.includes("Files")) return;
              e.preventDefault();
              setDragOver(true);
            }
      }
      onDragLeave={readOnly ? undefined : () => setDragOver(false)}
      onDrop={readOnly ? undefined : handleDrop}
      className={cn(
        "mt-10 border-t border-paper-hairline pt-6 transition-colors",
        dragOver && "rounded-xl border border-dashed border-paper-accent bg-paper-accent/5 px-4 pb-4",
      )}
    >
      {!readOnly && (
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />
      )}

      {attachments.length === 0 && !uploading ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-dashed border-paper-hairline-strong/80 bg-paper-tint/45 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-[12.5px] text-paper-ink-subtle">
            <Paperclip size={14} strokeWidth={1.8} className="shrink-0 opacity-75" />
            <span>可为本笔记添加附件（PDF、Office 文档、压缩包、代码、音视频等，或直接拖放文件至此）</span>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] border border-paper-hairline-strong bg-paper-card px-2.5 text-[12px] font-medium text-paper-ink transition-colors hover:border-paper-accent/60 hover:text-paper-accent"
          >
            <Plus size={12.5} strokeWidth={2} />
            添加附件
          </button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-paper-ink">
                <Paperclip size={14} strokeWidth={1.85} className="text-paper-accent" />
                附件
              </h2>
              <span className="rounded-chip bg-paper-tint px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-paper-ink-subtle">
                {attachments.length}
              </span>
              {totalBytes > 0 && (
                <span className="font-mono text-[11px] text-paper-ink-subtle">
                  共 {formatAttachmentSize(totalBytes)}
                </span>
              )}
            </div>

            {!readOnly && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className="inline-flex h-7.5 items-center gap-1 rounded-[7px] border border-paper-hairline-strong bg-paper-card px-2.5 text-[12px] font-medium text-paper-ink transition-colors hover:border-paper-accent/60 hover:text-paper-accent disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 size={12.5} className="animate-spin text-paper-accent" />
                ) : (
                  <Plus size={12.5} strokeWidth={2} />
                )}
                {uploading && uploadProgress
                  ? `上传中 (${uploadProgress.done + 1}/${uploadProgress.total})…`
                  : "添加附件"}
              </button>
            )}
          </div>

          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {attachments.map((att) => {
              const kind = classifyAttachment(att.filename, att.mime_type);
              const style = KIND_STYLE[kind];
              const Icon = style.icon;
              const previewMode = getAttachmentPreviewMode(att.filename, att.mime_type);
              const isEditing = editingId === att.id;
              const isConfirming = confirmDeleteId === att.id;
              const isBusy = busyId === att.id;

              return (
                <li
                  key={att.id}
                  className="group flex items-center gap-3 rounded-[10px] border border-paper-hairline bg-paper-card/80 p-2.5 transition-colors hover:border-paper-hairline-strong"
                >
                  {/* 类型图标或图片微缩图 */}
                  <button
                    type="button"
                    onClick={() => {
                      if (previewMode) setPreviewItem(att);
                      else window.open(attachmentDownloadHref(att.id), "_blank", "noopener,noreferrer");
                    }}
                    title={previewMode ? "点击预览附件" : "点击下载附件"}
                    className={cn(
                      "relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[8px] border transition-transform group-hover:scale-[1.03]",
                      style.badgeClass,
                    )}
                  >
                    {previewMode === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={attachmentInlineHref(att.id)}
                        alt={att.filename}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Icon size={18} strokeWidth={1.75} />
                    )}
                  </button>

                  {/* 文件名与元信息 */}
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void commitRename(att)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void commitRename(att);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingId(null);
                          }
                        }}
                        aria-label="重命名附件"
                        className="h-6 w-full rounded-[5px] border border-paper-accent bg-paper-bg px-1.5 text-[12.5px] text-paper-ink outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (previewMode) setPreviewItem(att);
                          else window.open(attachmentDownloadHref(att.id), "_blank", "noopener,noreferrer");
                        }}
                        title={att.filename}
                        className="block max-w-full truncate text-left text-[13px] font-medium text-paper-ink transition-colors hover:text-paper-accent"
                      >
                        {att.filename}
                      </button>
                    )}

                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-paper-ink-subtle">
                      <span className="font-mono uppercase">{attachmentKindLabel(kind, att.filename)}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatAttachmentSize(att.size_bytes)}</span>
                      <span className="hidden sm:inline">·</span>
                      <span className="hidden font-mono sm:inline">{fmtWhen(att.created_at, false)}</span>
                    </div>
                  </div>

                  {/* 操作按钮组 */}
                  <div className="flex shrink-0 items-center gap-0.5">
                    {previewMode && (
                      <button
                        type="button"
                        title="在线预览"
                        aria-label="在线预览"
                        onClick={() => setPreviewItem(att)}
                        className="flex size-7 items-center justify-center rounded-[6px] text-paper-ink-subtle transition-colors hover:bg-paper-tint hover:text-paper-accent"
                      >
                        <Eye size={13.5} strokeWidth={1.8} />
                      </button>
                    )}

                    {!readOnly && onInsertLink && (
                      <button
                        type="button"
                        title="插入链接到正文光标处"
                        aria-label="插入链接到正文"
                        onClick={() => onInsertLink(att)}
                        className="flex size-7 items-center justify-center rounded-[6px] text-paper-ink-subtle transition-colors hover:bg-paper-tint hover:text-paper-accent"
                      >
                        <Link2 size={13.5} strokeWidth={1.8} />
                      </button>
                    )}

                    <a
                      href={attachmentDownloadHref(att.id)}
                      download={att.filename}
                      title="下载原文件"
                      aria-label={`下载 ${att.filename}`}
                      className="flex size-7 items-center justify-center rounded-[6px] text-paper-ink-subtle transition-colors hover:bg-paper-tint hover:text-paper-ink"
                    >
                      <Download size={13.5} strokeWidth={1.8} />
                    </a>

                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          title="重命名"
                          aria-label="重命名附件"
                          disabled={isBusy}
                          onClick={() => startRename(att)}
                          className="hidden size-7 items-center justify-center rounded-[6px] text-paper-ink-subtle transition-colors hover:bg-paper-tint hover:text-paper-ink sm:flex"
                        >
                          <Pencil size={13} strokeWidth={1.75} />
                        </button>

                        <button
                          type="button"
                          title={isConfirming ? "再点一次确认删除" : "删除附件"}
                          aria-label={isConfirming ? "确认删除附件" : "删除附件"}
                          disabled={isBusy}
                          onClick={() => void handleDelete(att)}
                          className={cn(
                            "flex h-7 items-center justify-center rounded-[6px] text-[11px] font-medium transition-colors disabled:opacity-40",
                            isConfirming
                              ? "bg-error/15 px-1.5 text-error"
                              : "size-7 text-paper-ink-subtle hover:bg-error/12 hover:text-error",
                          )}
                        >
                          {isConfirming ? "确认?" : <Trash2 size={13.5} strokeWidth={1.75} />}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* 附件在线预览浮层 */}
      <AttachmentPreviewDialog attachment={previewItem} onClose={() => setPreviewItem(null)} />
    </section>
  );
}

function AttachmentPreviewDialog({
  attachment,
  onClose,
}: {
  attachment: NoteAttachment | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [textContent, setTextContent] = React.useState<string | null>(null);
  const [textLoading, setTextLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const mode = attachment ? getAttachmentPreviewMode(attachment.filename, attachment.mime_type) : null;

  React.useEffect(() => {
    if (!attachment || mode !== "text") {
      setTextContent(null);
      return;
    }
    let cancelled = false;
    setTextLoading(true);
    setTextContent(null);
    fetch(attachmentInlineHref(attachment.id))
      .then((r) => r.text())
      .then((txt) => {
        if (cancelled) return;
        const limit = 200_000;
        setTextContent(txt.length > limit ? `${txt.slice(0, limit)}\n\n…（文件较大，预览已截断，请下载查看完整内容）` : txt);
      })
      .catch(() => {
        if (!cancelled) setTextContent("无法加载文本预览，请下载后查看。");
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attachment, mode]);

  async function copyText() {
    if (!textContent) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      toast({ title: "已复制文本内容", variant: "success", duration: 1600 });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  return (
    <Dialog.Root open={Boolean(attachment)} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/65 backdrop-blur-xs" />
        <Dialog.Content
          aria-label="附件预览"
          className="fixed top-1/2 left-1/2 z-50 flex h-[min(86vh,820px)] w-[min(960px,calc(100vw-28px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-card border border-hairline-strong bg-surface-3 shadow-2xl outline-none"
        >
          {attachment && (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
                <div className="min-w-0">
                  <Dialog.Title className="truncate text-[14px] font-semibold text-ink">
                    {attachment.filename}
                  </Dialog.Title>
                  <p className="mt-0.5 font-mono text-[11px] text-ink-tertiary">
                    {formatAttachmentSize(attachment.size_bytes)} · {fmtWhen(attachment.created_at)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {mode === "text" && textContent && (
                    <button
                      type="button"
                      onClick={() => void copyText()}
                      className="flex h-8 items-center gap-1 rounded-btn border border-hairline bg-surface-2 px-2.5 text-xs text-ink-muted hover:text-ink"
                    >
                      {copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      {copied ? "已复制" : "复制"}
                    </button>
                  )}
                  <a
                    href={attachmentInlineHref(attachment.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-8 items-center gap-1 rounded-btn border border-hairline bg-surface-2 px-2.5 text-xs text-ink-muted hover:text-ink"
                  >
                    <ExternalLink size={13} />
                    新标签打开
                  </a>
                  <a
                    href={attachmentDownloadHref(attachment.id)}
                    download={attachment.filename}
                    className="flex h-8 items-center gap-1 rounded-btn bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    <Download size={13} />
                    下载
                  </a>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label="关闭预览"
                      className="flex size-8 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
                    >
                      <X size={15} />
                    </button>
                  </Dialog.Close>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-canvas/80 p-4">
                {mode === "pdf" && (
                  <iframe
                    src={attachmentInlineHref(attachment.id)}
                    title={attachment.filename}
                    className="h-full w-full rounded-btn border border-hairline bg-white"
                  />
                )}
                {mode === "image" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={attachmentInlineHref(attachment.id)}
                    alt={attachment.filename}
                    className="max-h-full max-w-full rounded-btn object-contain shadow-lg"
                  />
                )}
                {mode === "audio" && (
                  <div className="w-full max-w-lg rounded-card border border-hairline bg-surface p-6 text-center">
                    <FileAudio size={36} className="mx-auto mb-4 text-accent" />
                    <p className="mb-4 truncate text-sm font-medium text-ink">{attachment.filename}</p>
                    <audio controls autoPlay src={attachmentInlineHref(attachment.id)} className="w-full" />
                  </div>
                )}
                {mode === "video" && (
                  <video
                    controls
                    autoPlay
                    src={attachmentInlineHref(attachment.id)}
                    className="max-h-full max-w-full rounded-btn bg-black shadow-lg"
                  />
                )}
                {mode === "text" && (
                  <div className="h-full w-full overflow-auto rounded-btn border border-hairline bg-surface p-4">
                    {textLoading ? (
                      <div className="flex h-full items-center justify-center gap-2 text-xs text-ink-subtle">
                        <Loader2 size={15} className="animate-spin text-accent" />
                        加载预览中…
                      </div>
                    ) : (
                      <pre className="font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-words text-ink">
                        {textContent}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
