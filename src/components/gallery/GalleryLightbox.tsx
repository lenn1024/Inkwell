"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Heart,
  Info,
  Maximize2,
  Plus,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  formatAspectRatio,
  formatFileSize,
  galleryImageHref,
  parsePalette,
  type GalleryImageRow,
} from "@/lib/gallery-core";
import { tagsFromString } from "@/lib/bookmarks-core";
import { fmtWhen } from "@/lib/format";
import { deleteGalleryImage, setGalleryFavorite, updateGalleryImage } from "@/lib/actions/gallery";
import { extractFromImageUrl } from "./palette";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

interface GalleryLightboxProps {
  images: GalleryImageRow[];
  activeId: string | null;
  onChangeActive: (id: string | null) => void;
  onMutated: () => void;
}

export function GalleryLightbox({
  images,
  activeId,
  onChangeActive,
  onMutated,
}: GalleryLightboxProps) {
  const { toast } = useToast();
  const activeIndex = React.useMemo(
    () => (activeId ? images.findIndex((img) => img.id === activeId) : -1),
    [images, activeId],
  );
  const current = activeIndex >= 0 ? images[activeIndex] : null;
  const open = Boolean(current);

  const [showInspector, setShowInspector] = React.useState(true);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const [panning, setPanning] = React.useState(false);
  const panStartRef = React.useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const [titleDraft, setTitleDraft] = React.useState("");
  const [notesDraft, setNotesDraft] = React.useState("");
  const [sourceDraft, setSourceDraft] = React.useState("");
  const [tagList, setTagList] = React.useState<string[]>([]);
  const [addingTag, setAddingTag] = React.useState(false);
  const [copiedHex, setCopiedHex] = React.useState<string | null>(null);
  const [copiedMd, setCopiedMd] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [livePalette, setLivePalette] = React.useState<string[]>([]);
  const filmstripActiveRef = React.useRef<HTMLButtonElement>(null);

  // 切换图片时重置缩放、平移与编辑草稿
  React.useEffect(() => {
    if (!current) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTitleDraft(current.title);
    setNotesDraft(current.notes ?? "");
    setSourceDraft(current.source_url ?? "");
    setTagList(tagsFromString(current.tags));
    setAddingTag(false);
    setConfirmDelete(false);
    setCopiedHex(null);
    setCopiedMd(false);
    setLivePalette(parsePalette(current.palette));
  }, [current]);

  // 胶片缩略图自动居中
  React.useEffect(() => {
    filmstripActiveRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeId]);

  // 若通过 URL 导入的图片尚未提取调色板，打开灯箱时自动补全并落库
  React.useEffect(() => {
    if (!current) return;
    const existing = parsePalette(current.palette);
    if (existing.length > 0) return;
    let cancelled = false;
    void extractFromImageUrl(galleryImageHref(current.file_path)).then((vis) => {
      if (cancelled || !vis || vis.palette.length === 0) return;
      setLivePalette(vis.palette);
      void updateGalleryImage({
        id: current.id,
        dominantColor: vis.dominantColor,
        palette: vis.palette,
        width: current.width ?? vis.width,
        height: current.height ?? vis.height,
      }).then(() => onMutated());
    });
    return () => {
      cancelled = true;
    };
  }, [current, onMutated]);

  // 两步删除超时自动复位
  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  const goPrev = React.useCallback(() => {
    if (images.length <= 1 || activeIndex < 0) return;
    const nextIdx = (activeIndex - 1 + images.length) % images.length;
    onChangeActive(images[nextIdx].id);
  }, [images, activeIndex, onChangeActive]);

  const goNext = React.useCallback(() => {
    if (images.length <= 1 || activeIndex < 0) return;
    const nextIdx = (activeIndex + 1) % images.length;
    onChangeActive(images[nextIdx].id);
  }, [images, activeIndex, onChangeActive]);

  const toggleFavorite = React.useCallback(async () => {
    if (!current || busy) return;
    setBusy(true);
    const next = !current.favorite;
    const res = await setGalleryFavorite({ id: current.id, favorite: next });
    setBusy(false);
    if (res.ok) {
      toast({ title: next ? "已加入星标收藏" : "已取消星标", variant: "success", duration: 1600 });
      onMutated();
    } else {
      toast({ title: "操作失败", description: res.error, variant: "error" });
    }
  }, [current, busy, toast, onMutated]);

  // 键盘导航（输入中不抢按键）
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const inInput =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLElement && el.isContentEditable);
      if (inInput) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setShowInspector((v) => !v);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void toggleFavorite();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      } else if (e.key === "-") {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(0.5, Number((z - 0.25).toFixed(2)));
          if (next <= 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, goPrev, goNext, toggleFavorite]);

  if (!current) return null;

  const src = galleryImageHref(current.file_path);
  const ambientColor = current.dominant_color ?? livePalette[0] ?? "#6875e2";

  async function commitTitle() {
    if (!current) return;
    const next = titleDraft.trim();
    if (!next || next === current.title) {
      setTitleDraft(current.title);
      return;
    }
    const res = await updateGalleryImage({ id: current.id, title: next });
    if (res.ok) onMutated();
    else {
      setTitleDraft(current.title);
      toast({ title: "重命名失败", description: res.error, variant: "error" });
    }
  }

  async function commitNotes() {
    if (!current) return;
    const next = notesDraft.trim() || null;
    if (next === (current.notes ?? null)) return;
    const res = await updateGalleryImage({ id: current.id, notes: next });
    if (res.ok) onMutated();
    else toast({ title: "备注保存失败", description: res.error, variant: "error" });
  }

  async function commitSource() {
    if (!current) return;
    const next = sourceDraft.trim() || null;
    if (next === (current.source_url ?? null)) return;
    const res = await updateGalleryImage({ id: current.id, sourceUrl: next });
    if (res.ok) onMutated();
    else {
      setSourceDraft(current.source_url ?? "");
      toast({ title: "出处保存失败", description: res.error, variant: "error" });
    }
  }

  async function commitTags(next: string[]) {
    if (!current) return;
    setTagList(next);
    const res = await updateGalleryImage({ id: current.id, tags: next.join(",") });
    if (res.ok) onMutated();
    else {
      setTagList(tagsFromString(current.tags));
      toast({ title: "标签保存失败", description: res.error, variant: "error" });
    }
  }

  function addTagFromInput(raw: string) {
    const parts = raw
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...tagList];
    for (const p of parts) {
      if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    void commitTags(next);
  }

  async function copyHex(hex: string) {
    try {
      await navigator.clipboard.writeText(hex.toUpperCase());
      setCopiedHex(hex);
      window.setTimeout(() => setCopiedHex((prev) => (prev === hex ? null : prev)), 1500);
      toast({ title: `已复制色值 ${hex.toUpperCase()}`, variant: "success", duration: 1600 });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  async function copyMarkdown() {
    if (!current) return;
    const md = `![${current.title}](${src})`;
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1800);
      toast({ title: "已复制 Markdown 图片语法", description: "可直接粘贴到笔记编辑器中", variant: "success" });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  async function handleDelete() {
    if (!current) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    setBusy(true);
    const nextAfter =
      images.length > 1 ? images[(activeIndex + 1) % images.length].id : null;
    const res = await deleteGalleryImage({ id: current.id });
    setBusy(false);
    if (res.ok) {
      toast({ title: "已删除图片", variant: "success" });
      onChangeActive(nextAfter === current.id ? null : nextAfter);
      onMutated();
    } else {
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  function onWheelStage(e: React.WheelEvent) {
    if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.18 : -0.18;
    setZoom((z) => {
      const next = Math.min(3, Math.max(0.5, Number((z + step).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function onPointerDownImg(e: React.PointerEvent) {
    if (zoom <= 1) return;
    e.preventDefault();
    setPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMoveImg(e: React.PointerEvent) {
    if (!panning || !panStartRef.current) return;
    setPan({
      x: panStartRef.current.px + (e.clientX - panStartRef.current.x),
      y: panStartRef.current.py + (e.clientY - panStartRef.current.y),
    });
  }

  function onPointerUpImg() {
    setPanning(false);
    panStartRef.current = null;
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onChangeActive(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-[#06070a]/92 backdrop-blur-md" />
        <Dialog.Content
          aria-label="图片品鉴灯箱"
          className="fixed inset-0 z-50 flex flex-col overflow-hidden text-[#f4f5f7] outline-none"
          style={{
            backgroundImage: `radial-gradient(58% 52% at 45% 48%, color-mix(in oklab, ${ambientColor} 16%, transparent), transparent 72%)`,
          }}
        >
          <Dialog.Title className="sr-only">{current.title}</Dialog.Title>

          {/* 顶部悬浮工具栏 */}
          <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0a0b0f]/75 px-4 backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-chip border border-white/10 bg-white/[0.06] px-2 py-0.5 font-mono text-[11.5px] tabular-nums text-white/70">
                {activeIndex + 1} / {images.length}
              </span>
              <span className="truncate text-[14px] font-medium text-white/95">{current.title}</span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => {
                    const next = Math.max(0.5, Number((z - 0.25).toFixed(2)));
                    if (next <= 1) setPan({ x: 0, y: 0 });
                    return next;
                  })
                }
                title="缩小（-）"
                aria-label="缩小"
                className="flex size-8 items-center justify-center rounded-btn text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ZoomOut size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title="重置缩放（0）"
                className="flex h-8 min-w-12 items-center justify-center rounded-btn px-1.5 font-mono text-[12px] tabular-nums text-white/75 transition-colors hover:bg-white/10 hover:text-white"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                title="放大（+）"
                aria-label="放大"
                className="flex size-8 items-center justify-center rounded-btn text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ZoomIn size={15} />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title="恢复适配"
                  aria-label="恢复适配"
                  className="flex size-8 items-center justify-center rounded-btn text-white/65 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw size={14} />
                </button>
              )}

              <span aria-hidden className="mx-1.5 h-4 w-px bg-white/12" />

              <button
                type="button"
                onClick={() => void toggleFavorite()}
                title={current.favorite ? "取消星标（F）" : "加入星标（F）"}
                aria-label={current.favorite ? "取消星标" : "加入星标"}
                className={cn(
                  "flex size-8 items-center justify-center rounded-btn transition-colors hover:bg-white/10",
                  current.favorite ? "text-rose-400" : "text-white/65 hover:text-white",
                )}
              >
                <Heart size={15.5} className={current.favorite ? "fill-current" : undefined} />
              </button>

              <button
                type="button"
                onClick={() => void copyMarkdown()}
                title="复制 Markdown 引用"
                aria-label="复制 Markdown 引用"
                className="flex size-8 items-center justify-center rounded-btn text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              >
                {copiedMd ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
              </button>

              <a
                href={src}
                download={current.title}
                title="下载原图"
                aria-label="下载原图"
                className="flex size-8 items-center justify-center rounded-btn text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Download size={15} />
              </a>

              <button
                type="button"
                onClick={() => setShowInspector((v) => !v)}
                title="显示/隐藏作品信息（I）"
                aria-label="显示或隐藏作品信息"
                className={cn(
                  "flex size-8 items-center justify-center rounded-btn transition-colors",
                  showInspector
                    ? "bg-white/14 text-white"
                    : "text-white/65 hover:bg-white/10 hover:text-white",
                )}
              >
                <Info size={15} />
              </button>

              <span aria-hidden className="mx-1.5 h-4 w-px bg-white/12" />

              <Dialog.Close asChild>
                <button
                  type="button"
                  title="关闭（Esc）"
                  aria-label="关闭灯箱"
                  className="flex size-8 items-center justify-center rounded-btn text-white/70 transition-colors hover:bg-white/12 hover:text-white"
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
          </header>

          {/* 主体：左/中舞台 + 右信息抽屉 */}
          <div className="flex min-h-0 flex-1">
            {/* 中央展台 + 底部胶片条 */}
            <div className="relative flex min-w-0 flex-1 flex-col">
              <div
                onWheel={onWheelStage}
                className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-5 sm:p-10"
              >
                {/* 左右切换悬浮按钮 */}
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="上一张"
                      title="上一张（←）"
                      className="absolute top-1/2 left-4 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white/80 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/70 hover:text-white"
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="下一张"
                      title="下一张（→）"
                      className="absolute top-1/2 right-4 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white/80 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/70 hover:text-white"
                    >
                      <ChevronRight size={20} />
                    </button>
                  </>
                )}

                {/* 主图像 */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={current.id}
                  src={src}
                  alt={current.title}
                  draggable={false}
                  onDoubleClick={() => {
                    if (zoom === 1) setZoom(1.85);
                    else {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }
                  }}
                  onPointerDown={onPointerDownImg}
                  onPointerMove={onPointerMoveImg}
                  onPointerUp={onPointerUpImg}
                  onPointerCancel={onPointerUpImg}
                  className={cn(
                    "max-h-full max-w-full rounded-[10px] object-contain shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)] select-none",
                    zoom > 1 ? (panning ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in transition-transform duration-200 ease-quiet",
                  )}
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  }}
                />
              </div>

              {/* 底部缩略图胶片条 */}
              {images.length > 1 && (
                <div className="z-10 flex shrink-0 items-center justify-center border-t border-white/[0.06] bg-[#0a0b0f]/65 px-4 py-2.5 backdrop-blur-md">
                  <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
                    {images.map((item) => {
                      const isActive = item.id === current.id;
                      return (
                        <button
                          key={item.id}
                          ref={isActive ? filmstripActiveRef : undefined}
                          type="button"
                          onClick={() => onChangeActive(item.id)}
                          title={item.title}
                          className={cn(
                            "relative h-11 w-14 shrink-0 overflow-hidden rounded-[6px] border transition-all duration-150",
                            isActive
                              ? "scale-105 border-accent opacity-100 ring-2 ring-accent/40"
                              : "border-white/10 opacity-45 hover:opacity-85",
                          )}
                          style={{ backgroundColor: item.dominant_color ?? "#181b22" }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={galleryImageHref(item.file_path)}
                            alt={item.title}
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 右侧作品信息抽屉 */}
            {showInspector && (
              <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-white/[0.08] bg-[#101218]/92 p-5 backdrop-blur-xl">
                {/* 标题 */}
                <label className="text-[11px] font-semibold tracking-[0.06em] text-white/40 uppercase">
                  作品标题
                </label>
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void commitTitle()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      setTitleDraft(current.title);
                      e.currentTarget.blur();
                    }
                  }}
                  aria-label="作品标题"
                  className="mt-1.5 h-9 w-full rounded-btn border border-white/10 bg-white/[0.04] px-2.5 text-[14px] font-medium text-white outline-none transition-colors focus:border-accent"
                />

                {/* 色彩提取板 */}
                {livePalette.length > 0 && (
                  <div className="mt-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold tracking-[0.06em] text-white/40 uppercase">
                        主色调色板
                      </span>
                      <span className="text-[10.5px] text-white/35">点击复制色值</span>
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {livePalette.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => void copyHex(hex)}
                          title={`复制 ${hex.toUpperCase()}`}
                          className="group flex flex-col items-center gap-1"
                        >
                          <span
                            className="flex h-8 w-full items-center justify-center rounded-[7px] border border-white/15 shadow-sm transition-transform group-hover:scale-105"
                            style={{ backgroundColor: hex }}
                          >
                            {copiedHex === hex && (
                              <Check size={12} className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                            )}
                          </span>
                          <span className="font-mono text-[9.5px] text-white/45 group-hover:text-white/85">
                            {hex.slice(1).toUpperCase()}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 标签 */}
                <div className="mt-5">
                  <span className="text-[11px] font-semibold tracking-[0.06em] text-white/40 uppercase">
                    标签
                  </span>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {tagList.map((t) => (
                      <span
                        key={t}
                        className="inline-flex h-6.5 items-center gap-1 rounded-chip border border-white/10 bg-white/[0.06] pr-1 pl-2 text-[11.5px] text-white/80"
                      >
                        #{t}
                        <button
                          type="button"
                          aria-label={`移除标签 ${t}`}
                          onClick={() => void commitTags(tagList.filter((item) => item !== t))}
                          className="flex size-4 items-center justify-center rounded-[4px] text-white/45 hover:bg-white/12 hover:text-rose-400"
                        >
                          <X size={10.5} />
                        </button>
                      </span>
                    ))}
                    {addingTag ? (
                      <input
                        autoFocus
                        type="text"
                        placeholder="回车添加"
                        onBlur={(e) => {
                          addTagFromInput(e.currentTarget.value);
                          setAddingTag(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "," || e.key === "，") {
                            e.preventDefault();
                            addTagFromInput(e.currentTarget.value);
                            e.currentTarget.value = "";
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setAddingTag(false);
                          }
                        }}
                        className="h-6.5 w-24 rounded-chip border border-accent bg-white/[0.06] px-2 text-[11.5px] text-white outline-none placeholder:text-white/35"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingTag(true)}
                        className="flex h-6.5 items-center gap-1 rounded-chip border border-dashed border-white/18 px-2 text-[11.5px] text-white/50 transition-colors hover:border-accent hover:text-white"
                      >
                        <Plus size={11} />
                        标签
                      </button>
                    )}
                  </div>
                </div>

                {/* 收藏备注 */}
                <div className="mt-5">
                  <label className="text-[11px] font-semibold tracking-[0.06em] text-white/40 uppercase">
                    灵感与备注
                  </label>
                  <textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onBlur={() => void commitNotes()}
                    rows={3}
                    placeholder="记下打动你的配色、构图或灵感…"
                    className="mt-1.5 w-full resize-y rounded-btn border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[13px] leading-relaxed text-white/90 outline-none placeholder:text-white/30 focus:border-accent"
                  />
                </div>

                {/* 出处链接 */}
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold tracking-[0.06em] text-white/40 uppercase">
                      来源链接
                    </label>
                    {current.source_url && (
                      <a
                        href={current.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                      >
                        打开原文
                        <ExternalLink size={10.5} />
                      </a>
                    )}
                  </div>
                  <input
                    type="text"
                    value={sourceDraft}
                    onChange={(e) => setSourceDraft(e.target.value)}
                    onBlur={() => void commitSource()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    placeholder="https://…（可选）"
                    className="mt-1.5 h-8.5 w-full rounded-btn border border-white/10 bg-white/[0.04] px-2.5 font-mono text-[11.5px] text-white/85 outline-none placeholder:text-white/30 focus:border-accent"
                  />
                </div>

                {/* 技术元信息 */}
                <dl className="mt-5 grid grid-cols-2 gap-2 rounded-btn border border-white/[0.07] bg-white/[0.03] p-3 text-[11.5px]">
                  <div>
                    <dt className="text-white/40">分辨率</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-white/85">
                      {current.width && current.height ? `${current.width} × ${current.height}` : "未知"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/40">画幅比例</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-white/85">
                      {formatAspectRatio(current.width, current.height)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/40">文件大小</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-white/85">
                      {formatFileSize(current.size_bytes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/40">格式</dt>
                    <dd className="mt-0.5 font-mono uppercase text-white/85">
                      {current.mime_type.replace("image/", "")}
                    </dd>
                  </div>
                  <div className="col-span-2 border-t border-white/[0.06] pt-2">
                    <dt className="text-white/40">收录于</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-white/75">
                      {fmtWhen(current.created_at, true)}
                    </dd>
                  </div>
                </dl>

                {/* 底部快捷动作（预留底部空间避免被右下角 Toast 遮挡） */}
                <div className="mt-5 flex flex-col gap-2 pb-14">
                  <button
                    type="button"
                    onClick={() => void copyMarkdown()}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-btn border border-white/12 bg-white/[0.06] text-[12.5px] font-medium text-white/90 transition-colors hover:bg-white/12"
                  >
                    {copiedMd ? <Check size={14} className="text-emerald-400" /> : <Maximize2 size={13.5} />}
                    {copiedMd ? "已复制 Markdown" : "复制 Markdown 插入笔记"}
                  </button>
                  <div className="flex items-center gap-2">
                    <a
                      href={src}
                      download={current.title}
                      className="flex h-8.5 flex-1 items-center justify-center gap-1.5 rounded-btn border border-white/10 bg-white/[0.04] text-[12px] text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <Download size={13.5} />
                      下载原图
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                      className={cn(
                        "flex h-8.5 items-center justify-center gap-1.5 rounded-btn px-3 text-[12px] font-medium transition-colors disabled:opacity-40",
                        confirmDelete
                          ? "bg-rose-500/20 text-rose-300"
                          : "border border-white/10 bg-white/[0.04] text-white/60 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300",
                      )}
                    >
                      <Trash2 size={13.5} />
                      {confirmDelete ? "确认删除" : "删除"}
                    </button>
                  </div>
                </div>
              </aside>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
