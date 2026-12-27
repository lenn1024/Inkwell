"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckSquare,
  Copy,
  Grid2x2,
  Grid3x3,
  Heart,
  ImagePlus,
  Images,
  LayoutDashboard,
  Link2,
  Loader2,
  Search,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  galleryImageHref,
  getOrientation,
  type GalleryImageRow,
  type GalleryOrientation,
} from "@/lib/gallery-core";
import { tagsFromString } from "@/lib/bookmarks-core";
import { batchDeleteGalleryImages, setGalleryFavorite } from "@/lib/actions/gallery";
import { extractFromFile } from "./palette";
import { GalleryLightbox } from "./GalleryLightbox";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type GalleryLayout = "masonry" | "grid" | "dense";

const LAYOUT_KEY = "inkwell.gallery.layout";

const ORIENTATION_TABS: Array<{ key: GalleryOrientation; label: string }> = [
  { key: "all", label: "全部画幅" },
  { key: "landscape", label: "横图" },
  { key: "portrait", label: "竖图" },
  { key: "square", label: "方图" },
];

export function GalleryBoard({
  images,
  initialOpenId,
  initialTag,
  focusNew,
}: {
  images: GalleryImageRow[];
  initialOpenId: string | null;
  initialTag: string | null;
  focusNew: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const urlInputRef = React.useRef<HTMLInputElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const [layout, setLayout] = React.useState<GalleryLayout>("masonry");
  const [colCount, setColCount] = React.useState(3);
  const [onlyFavorite, setOnlyFavorite] = React.useState(false);
  const [orientation, setOrientation] = React.useState<GalleryOrientation>("all");
  const [activeTag, setActiveTag] = React.useState<string | null>(initialTag);
  const [query, setQuery] = React.useState("");

  const [activeId, setActiveId] = React.useState<string | null>(initialOpenId);
  const [showUrlBar, setShowUrlBar] = React.useState(focusNew);
  const [importUrl, setImportUrl] = React.useState("");
  const [importTags, setImportTags] = React.useState("");
  const [importingUrl, setImportingUrl] = React.useState(false);

  const [uploadingCount, setUploadingCount] = React.useState(0);
  const [dragDepth, setDragDepth] = React.useState(0);

  const [selectMode, setSelectMode] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [confirmBatchDel, setConfirmBatchDel] = React.useState(false);
  const [batchBusy, setBatchBusy] = React.useState(false);

  // 读取持久化视图偏好
  React.useEffect(() => {
    const stored = window.localStorage.getItem(LAYOUT_KEY);
    if (stored === "masonry" || stored === "grid" || stored === "dense") setLayout(stored);
  }, []);

  React.useEffect(() => {
    if (initialOpenId) setActiveId(initialOpenId);
  }, [initialOpenId]);

  React.useEffect(() => {
    if (focusNew) {
      setShowUrlBar(true);
      urlInputRef.current?.focus();
    }
  }, [focusNew]);

  // 响应式计算真实瀑布流列数（与容器实宽联动，折叠侧栏时也无缝重排）
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const calc = (w: number) => {
      if (layout === "dense") {
        if (w >= 1120) setColCount(5);
        else if (w >= 820) setColCount(4);
        else if (w >= 540) setColCount(3);
        else setColCount(2);
      } else {
        if (w >= 1120) setColCount(4);
        else if (w >= 780) setColCount(3);
        else if (w >= 480) setColCount(2);
        else setColCount(1);
      }
    };
    calc(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) calc(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout]);

  function changeLayout(next: GalleryLayout) {
    setLayout(next);
    window.localStorage.setItem(LAYOUT_KEY, next);
  }

  // 上传多张本地图片（提取真实尺寸 + 5 色调色板 → 并发落盘）
  const uploadFiles = React.useCallback(
    async (files: FileList | File[]) => {
      const list = [...files].filter((f) => f.type.startsWith("image/"));
      if (list.length === 0) {
        toast({ title: "未检测到图片文件", description: "支持 PNG / JPEG / WebP / GIF / AVIF", variant: "error" });
        return;
      }

      setUploadingCount((n) => n + list.length);
      let okCount = 0;
      let lastError = "";

      await Promise.all(
        list.map(async (file) => {
          try {
            const visual = await extractFromFile(file);
            const fd = new FormData();
            fd.set("file", file);
            if (visual) {
              fd.set("width", String(visual.width));
              fd.set("height", String(visual.height));
              if (visual.dominantColor) fd.set("dominantColor", visual.dominantColor);
              if (visual.palette.length > 0) fd.set("palette", JSON.stringify(visual.palette));
            }
            const res = await fetch("/api/gallery/upload", { method: "POST", body: fd });
            const json = (await res.json().catch(() => null)) as
              | { ok: true; data: GalleryImageRow }
              | { ok: false; error?: string }
              | null;
            if (res.ok && json?.ok) okCount++;
            else lastError = (json && !json.ok && json.error) || `上传失败（${res.status}）`;
          } catch {
            lastError = "网络异常，上传中断";
          } finally {
            setUploadingCount((n) => Math.max(0, n - 1));
          }
        }),
      );

      if (okCount > 0) {
        toast({
          title: okCount === 1 ? "已收入画廊" : `已收入 ${okCount} 张图片`,
          description: okCount < list.length ? `另有 ${list.length - okCount} 张失败：${lastError}` : undefined,
          variant: "success",
        });
        router.refresh();
      } else {
        toast({ title: "上传失败", description: lastError || "请检查图片格式与大小", variant: "error" });
      }
    },
    [router, toast],
  );

  // 全局粘贴图片（Ctrl+V / ⌘V）
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (activeId) return;
      const el = document.activeElement;
      const inInput =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLElement && el.isContentEditable);
      if (inInput) return;

      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void uploadFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [activeId, uploadFiles]);

  // 通过 URL 导入远程图片到本地磁盘
  async function onImportUrl(e: React.FormEvent) {
    e.preventDefault();
    if (importingUrl || !importUrl.trim()) return;
    setImportingUrl(true);
    try {
      const res = await fetch("/api/gallery/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: importUrl.trim(), tags: importTags.trim() }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: GalleryImageRow }
        | { ok: false; error?: string }
        | null;
      if (res.ok && json?.ok) {
        toast({ title: "已下载并收入画廊", description: json.data.title, variant: "success" });
        setImportUrl("");
        setImportTags("");
        router.refresh();
      } else {
        toast({
          title: "导入失败",
          description: (json && !json.ok && json.error) || "无法解析该图片链接",
          variant: "error",
        });
      }
    } catch {
      toast({ title: "导入失败", description: "网络异常", variant: "error" });
    } finally {
      setImportingUrl(false);
    }
  }

  // 聚合标签
  const allTags = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const img of images) {
      for (const t of tagsFromString(img.tags)) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"));
  }, [images]);

  const favCount = React.useMemo(() => images.filter((i) => i.favorite > 0).length, [images]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return images.filter((img) => {
      if (onlyFavorite && !img.favorite) return false;
      if (orientation !== "all" && getOrientation(img.width, img.height) !== orientation) return false;
      if (activeTag && !tagsFromString(img.tags).includes(activeTag)) return false;
      if (!q) return true;
      return (
        img.title.toLowerCase().includes(q) ||
        img.tags.toLowerCase().includes(q) ||
        (img.notes ?? "").toLowerCase().includes(q) ||
        (img.source_url ?? "").toLowerCase().includes(q)
      );
    });
  }, [images, onlyFavorite, orientation, activeTag, query]);

  // 真实平衡瀑布流分列（按最小累计高宽比分配，时间顺序自然从左到右）
  const masonryColumns = React.useMemo(() => {
    const cols: GalleryImageRow[][] = Array.from({ length: colCount }, () => []);
    const heights = new Array<number>(colCount).fill(0);
    for (const img of visible) {
      let shortest = 0;
      for (let i = 1; i < colCount; i++) {
        if (heights[i] < heights[shortest]) shortest = i;
      }
      cols[shortest].push(img);
      const ratio = img.width && img.height ? Math.min(2.2, Math.max(0.45, img.height / img.width)) : 0.78;
      heights[shortest] += ratio;
    }
    return cols;
  }, [visible, colCount]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBatchDelete() {
    if (selectedIds.size === 0 || batchBusy) return;
    if (!confirmBatchDel) {
      setConfirmBatchDel(true);
      window.setTimeout(() => setConfirmBatchDel(false), 3000);
      return;
    }
    setConfirmBatchDel(false);
    setBatchBusy(true);
    const res = await batchDeleteGalleryImages({ ids: [...selectedIds] });
    setBatchBusy(false);
    if (res.ok) {
      toast({ title: `已删除 ${res.data?.deleted ?? selectedIds.size} 张图片`, variant: "success" });
      setSelectedIds(new Set());
      setSelectMode(false);
      router.refresh();
    } else {
      toast({ title: "批量删除失败", description: res.error, variant: "error" });
    }
  }

  // 全页拖拽事件
  const isDragging = dragDepth > 0;
  function onDragEnter(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragDepth((d) => d + 1);
  }
  function onDragOver(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
  }
  function onDragLeave(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragDepth((d) => Math.max(0, d - 1));
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragDepth(0);
    if (e.dataTransfer.files?.length) {
      void uploadFiles(e.dataTransfer.files);
    }
  }

  return (
    <div
      ref={containerRef}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className="relative min-h-[calc(100dvh-110px)] w-full pb-12"
    >
      {/* 全屏拖拽落盘蒙层 */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex animate-fade-in items-center justify-center bg-canvas/80 backdrop-blur-md">
          <div className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-accent bg-surface/90 px-12 py-10 shadow-overlay">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              <UploadCloud size={28} strokeWidth={1.75} />
            </div>
            <p className="text-[17px] font-semibold text-ink">松开即可收入画廊</p>
            <p className="text-[13px] text-ink-subtle">支持多图批量上传，自动提取分辨率与主色调色板</p>
          </div>
        </div>
      )}

      {/* 隐藏多图上传选择器 */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* 紧凑策展页头 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">画廊</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">
            {visible.length === images.length
              ? `${images.length} 张`
              : `${visible.length} / ${images.length} 张`}
          </span>
          {uploadingCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/14 px-2.5 py-0.5 text-xs font-medium text-accent">
              <Loader2 size={12} className="animate-spin" />
              正在收入 {uploadingCount} 张…
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 搜索 */}
          <div className="relative w-44 sm:w-52">
            <Search
              size={14}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-tertiary"
              aria-hidden
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题、标签、备注…"
              aria-label="搜索画廊图片"
              className="h-8.5 w-full rounded-btn border border-hairline bg-surface pr-7 pl-8.5 text-[13px] text-ink shadow-card placeholder:text-ink-tertiary transition-colors focus:border-accent/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清除搜索"
                className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* 视图切换：瀑布流 / 画幅网格 / 紧凑图墙 */}
          <div
            role="radiogroup"
            aria-label="画廊布局"
            className="hidden h-8.5 items-center rounded-btn border border-hairline bg-surface p-0.5 shadow-card sm:flex"
          >
            <button
              type="button"
              role="radio"
              aria-checked={layout === "masonry"}
              title="瀑布流（保持原始画幅）"
              aria-label="瀑布流视图"
              onClick={() => changeLayout("masonry")}
              className={cn(
                "flex size-7 items-center justify-center rounded-[6px] transition-colors",
                layout === "masonry" ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              <LayoutDashboard size={14} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={layout === "grid"}
              title="规整网格（4:3 统一画幅）"
              aria-label="规整网格视图"
              onClick={() => changeLayout("grid")}
              className={cn(
                "flex size-7 items-center justify-center rounded-[6px] transition-colors",
                layout === "grid" ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              <Grid2x2 size={14} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={layout === "dense"}
              title="高密度图墙"
              aria-label="高密度图墙"
              onClick={() => changeLayout("dense")}
              className={cn(
                "flex size-7 items-center justify-center rounded-[6px] transition-colors",
                layout === "dense" ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              <Grid3x3 size={14} strokeWidth={1.75} />
            </button>
          </div>

          {/* 批量管理 */}
          {images.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedIds(new Set());
                setConfirmBatchDel(false);
              }}
              className={cn(
                "flex h-8.5 items-center gap-1.5 rounded-btn border px-2.5 text-[12.5px] shadow-card transition-colors",
                selectMode
                  ? "border-accent/60 bg-accent/14 font-medium text-accent"
                  : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
              )}
            >
              <CheckSquare size={13.5} />
              {selectMode ? "完成" : "管理"}
            </button>
          )}

          {/* 导入链接 */}
          <button
            type="button"
            onClick={() => {
              setShowUrlBar((v) => !v);
              window.setTimeout(() => urlInputRef.current?.focus(), 40);
            }}
            className={cn(
              "flex h-8.5 items-center gap-1.5 rounded-btn border px-3 text-[12.5px] shadow-card transition-colors",
              showUrlBar
                ? "border-accent/55 bg-accent/12 text-ink"
                : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
            )}
          >
            <Link2 size={13.5} />
            链接导入
          </button>

          {/* 主动作：上传图片 */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-8.5 items-center gap-1.5 rounded-btn bg-accent px-3.5 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98]"
          >
            <ImagePlus size={14.5} strokeWidth={2} />
            上传图片
          </button>
        </div>
      </header>

      {/* 可折叠的网络图片 URL 导入栏 */}
      {showUrlBar && (
        <form
          onSubmit={onImportUrl}
          className="studio-card mb-5 flex animate-panel-in flex-col gap-2 p-2.5 transition-colors focus-within:border-accent/55 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
            <Link2 size={15} className="shrink-0 text-accent" />
            <input
              ref={urlInputRef}
              type="text"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="粘贴图片直链 https://…（自动下载到本地，永久保存）"
              className="h-8.5 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-tertiary"
            />
          </div>
          <div className="flex items-center gap-2 border-t border-hairline/70 pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-2.5">
            <input
              type="text"
              value={importTags}
              onChange={(e) => setImportTags(e.target.value)}
              placeholder="标签，逗号分隔"
              className="h-8.5 w-full bg-transparent px-1.5 text-[13px] text-ink outline-none placeholder:text-ink-tertiary sm:w-40"
            />
            <button
              type="submit"
              disabled={importingUrl || !importUrl.trim()}
              className="flex h-8.5 shrink-0 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm hover:bg-accent-hover disabled:opacity-40"
            >
              {importingUrl ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
              {importingUrl ? "下载中…" : "收入"}
            </button>
          </div>
        </form>
      )}

      {/* 筛选条：全部/星标 + 画幅比例 + 标签 */}
      {images.length > 0 && (
        <div className="mb-5 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-btn border border-hairline bg-surface p-0.5 shadow-card">
              <button
                type="button"
                onClick={() => setOnlyFavorite(false)}
                className={cn(
                  "flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] transition-colors",
                  !onlyFavorite ? "bg-surface-4 font-medium text-ink" : "text-ink-subtle hover:text-ink",
                )}
              >
                全部
                <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">{images.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setOnlyFavorite(true)}
                className={cn(
                  "flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] transition-colors",
                  onlyFavorite ? "bg-surface-4 font-medium text-ink" : "text-ink-subtle hover:text-ink",
                )}
              >
                <Heart size={12} className={onlyFavorite ? "fill-rose-400 text-rose-400" : undefined} />
                星标
                <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">{favCount}</span>
              </button>
            </div>

            <div className="inline-flex items-center rounded-btn border border-hairline bg-surface p-0.5 shadow-card">
              {ORIENTATION_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setOrientation(tab.key)}
                  className={cn(
                    "flex h-7.5 items-center rounded-[7px] px-2.5 text-[12px] transition-colors",
                    orientation === tab.key
                      ? "bg-surface-4 font-medium text-ink"
                      : "text-ink-subtle hover:text-ink",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(onlyFavorite || orientation !== "all" || activeTag || query) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyFavorite(false);
                  setOrientation("all");
                  setActiveTag(null);
                  setQuery("");
                }}
                className="flex h-7.5 items-center gap-1 rounded-btn px-2 text-xs text-ink-subtle hover:bg-surface-2 hover:text-ink"
              >
                <X size={12} />
                重置筛选
              </button>
            )}
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allTags.map(([t, count]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTag((prev) => (prev === t ? null : t))}
                  className={cn(
                    "flex h-7 items-center gap-1 rounded-chip border px-2.5 text-[12px] transition-colors",
                    activeTag === t
                      ? "border-accent/55 bg-accent/15 font-medium text-ink"
                      : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
                  )}
                >
                  <span>#{t}</span>
                  <span className="font-mono text-[10.5px] text-ink-tertiary">{count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 画廊主体 */}
      {visible.length === 0 ? (
        images.length === 0 ? (
          <div className="studio-card flex flex-col items-center justify-center border-dashed px-6 py-20 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl border border-hairline bg-surface-2 text-accent">
              <Images size={24} strokeWidth={1.6} />
            </div>
            <p className="mt-4 text-[16px] font-semibold text-ink">你的私人视觉灵感墙</p>
            <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-subtle">
              点击上传、直接拖入单张/多张图片，或按 <kbd className="kbd">⌘</kbd> <kbd className="kbd">V</kbd> 粘贴剪贴板截图。所有图片本地原图保存，并自动提取主色调色板。
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98]"
              >
                <ImagePlus size={15} />
                选择图片上传
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUrlBar(true);
                  window.setTimeout(() => urlInputRef.current?.focus(), 40);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink"
              >
                <Link2 size={14} />
                粘贴网络图片链接
              </button>
            </div>
          </div>
        ) : (
          <div className="studio-card border-dashed px-6 py-16 text-center">
            <p className="text-[15px] font-medium text-ink-muted">当前筛选下没有图片</p>
            <button
              type="button"
              onClick={() => {
                setOnlyFavorite(false);
                setOrientation("all");
                setActiveTag(null);
                setQuery("");
              }}
              className="mt-3 inline-flex h-8 items-center rounded-btn border border-hairline bg-surface-2 px-3 text-[12.5px] text-ink-subtle hover:border-hairline-strong hover:text-ink"
            >
              查看全部 {images.length} 张
            </button>
          </div>
        )
      ) : layout === "grid" ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((img) => (
            <GalleryTile
              key={img.id}
              image={img}
              uniform
              selectMode={selectMode}
              selected={selectedIds.has(img.id)}
              onOpen={() => (selectMode ? toggleSelect(img.id) : setActiveId(img.id))}
              onToggleSelect={() => toggleSelect(img.id)}
              onMutated={() => router.refresh()}
            />
          ))}
        </div>
      ) : (
        <div
          className={cn("grid items-start", layout === "dense" ? "gap-2.5" : "gap-3.5")}
          style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
        >
          {masonryColumns.map((col, idx) => (
            <div key={idx} className={cn("flex flex-col", layout === "dense" ? "gap-2.5" : "gap-3.5")}>
              {col.map((img) => (
                <GalleryTile
                  key={img.id}
                  image={img}
                  uniform={false}
                  dense={layout === "dense"}
                  selectMode={selectMode}
                  selected={selectedIds.has(img.id)}
                  onOpen={() => (selectMode ? toggleSelect(img.id) : setActiveId(img.id))}
                  onToggleSelect={() => toggleSelect(img.id)}
                  onMutated={() => router.refresh()}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* 批量管理底部悬浮条 */}
      {selectMode && selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 animate-toast-in items-center gap-3 rounded-full border border-hairline-strong bg-surface-3/95 px-4 py-2 shadow-overlay backdrop-blur-md">
          <span className="text-[13px] font-medium text-ink">已选 {selectedIds.size} 张</span>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="text-xs text-ink-subtle hover:text-ink"
          >
            清空
          </button>
          <span aria-hidden className="h-3.5 w-px bg-hairline-strong" />
          <button
            type="button"
            disabled={batchBusy}
            onClick={() => void handleBatchDelete()}
            className={cn(
              "flex h-7.5 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
              confirmBatchDel
                ? "bg-error text-white"
                : "bg-error/15 text-error hover:bg-error/25",
            )}
          >
            <Trash2 size={12.5} />
            {confirmBatchDel ? `确认删除 ${selectedIds.size} 张` : "批量删除"}
          </button>
        </div>
      )}

      {/* 沉浸式品鉴灯箱 */}
      <GalleryLightbox
        images={visible}
        activeId={activeId}
        onChangeActive={setActiveId}
        onMutated={() => router.refresh()}
      />
    </div>
  );
}

/* ---------------- 单张画廊展品卡片 ---------------- */

function GalleryTile({
  image,
  uniform,
  dense = false,
  selectMode,
  selected,
  onOpen,
  onToggleSelect,
  onMutated,
}: {
  image: GalleryImageRow;
  uniform: boolean;
  dense?: boolean;
  selectMode: boolean;
  selected: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
  onMutated: () => void;
}) {
  const { toast } = useToast();
  const [favBusy, setFavBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const src = galleryImageHref(image.file_path);
  const tags = tagsFromString(image.tags);

  const aspectRatio = uniform
    ? "4 / 3"
    : image.width && image.height
      ? `${image.width} / ${image.height}`
      : "4 / 3";

  async function onFavorite(e: React.MouseEvent) {
    e.stopPropagation();
    if (favBusy) return;
    setFavBusy(true);
    const res = await setGalleryFavorite({ id: image.id, favorite: !image.favorite });
    setFavBusy(false);
    if (res.ok) onMutated();
    else toast({ title: "操作失败", description: res.error, variant: "error" });
  }

  async function onCopyMd(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(`![${image.title}](${src})`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
      toast({ title: "已复制 Markdown 引用", variant: "success", duration: 1600 });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  return (
    <figure
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-[12px] border transition-all duration-200 focus-visible:outline-2",
        selected
          ? "border-accent ring-2 ring-accent/45"
          : "border-hairline hover:border-hairline-strong hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)]",
      )}
      style={{
        aspectRatio,
        backgroundColor: image.dominant_color ?? "var(--tl-surface-2)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={image.title}
        loading="lazy"
        className="size-full object-cover transition-transform duration-300 ease-quiet group-hover:scale-[1.03]"
      />

      {/* 左上角批量复选框 */}
      {selectMode && (
        <button
          type="button"
          aria-label={selected ? "取消选择" : "选择图片"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          className={cn(
            "absolute top-2.5 left-2.5 z-10 flex size-6 items-center justify-center rounded-full border shadow-sm transition-colors",
            selected
              ? "border-accent bg-accent text-white"
              : "border-white/50 bg-black/45 text-transparent backdrop-blur-sm hover:border-white",
          )}
        >
          <Check size={13} strokeWidth={2.5} />
        </button>
      )}

      {/* 右上角浮层快捷操作 */}
      {!selectMode && (
        <div
          className={cn(
            "absolute top-2.5 right-2.5 z-10 flex items-center gap-1 transition-opacity duration-150",
            image.favorite > 0 || copied
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
          )}
        >
          <button
            type="button"
            onClick={onCopyMd}
            title="复制 Markdown 插入笔记"
            aria-label="复制 Markdown"
            className="flex size-7 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 opacity-0 backdrop-blur-md transition-all group-hover:opacity-100 hover:bg-black/75 hover:text-white"
          >
            {copied ? <Check size={12.5} className="text-emerald-400" /> : <Copy size={12.5} />}
          </button>
          <button
            type="button"
            onClick={onFavorite}
            disabled={favBusy}
            title={image.favorite ? "取消星标" : "加入星标"}
            aria-label={image.favorite ? "取消星标" : "加入星标"}
            className={cn(
              "flex size-7 items-center justify-center rounded-full border border-white/15 bg-black/50 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/75",
              image.favorite ? "text-rose-400" : "text-white/85 hover:text-white",
            )}
          >
            <Heart size={13} className={image.favorite ? "fill-current" : undefined} />
          </button>
        </div>
      )}

      {/* 底部悬停渐隐展签（平时完全隐藏，让画作纯净呼吸） */}
      {!dense && (
        <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/78 via-black/32 to-transparent px-3 pt-10 pb-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <p className="truncate text-[13px] font-medium text-white drop-shadow-sm">{image.title}</p>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/75">
            {image.width && image.height && (
              <span className="font-mono tabular-nums">
                {image.width}×{image.height}
              </span>
            )}
            {tags.slice(0, 2).map((t) => (
              <span key={t} className="truncate text-white/80">
                #{t}
              </span>
            ))}
          </div>
        </figcaption>
      )}
    </figure>
  );
}
