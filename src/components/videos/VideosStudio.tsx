"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  Film,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  NotebookPen,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatDuration } from "@/lib/music-core";
import { tagsFromString } from "@/lib/bookmarks-core";
import {
  calcWatchProgress,
  formatResolutionBadge,
  formatVideoSize,
  isInProgressVideo,
  isSupportedVideoFile,
  srtToWebVtt,
  videoPosterHref,
  type VideoFolderRow,
  type VideoRow,
} from "@/lib/videos-core";
import {
  deleteVideoAction,
  fetchVideoLibraryAction,
  rescanVideoFolderAction,
  toggleVideoFavorite,
} from "@/lib/actions/videos";
import { VideoCinemaPlayer } from "./VideoCinemaPlayer";
import { VideoImportModal } from "./VideoImportModal";
import { captureAndPersistVideoPoster } from "./poster-capture";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type FilterKey = "all" | "continue" | "favorites" | `folder:${string}`;
type SortKey = "watched" | "newest" | "title" | "duration" | "size";
type ViewMode = "grid" | "list";

interface DropEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: () => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: DropEntryLike[]) => void, err?: () => void) => void;
  };
}

async function readDroppedEntries(items: DataTransferItemList): Promise<{ files: File[]; folderName?: string }> {
  const files: File[] = [];
  let folderName: string | undefined;

  async function walk(entry: DropEntryLike): Promise<void> {
    if (entry.isFile && entry.file) {
      await new Promise<void>((resolve) => {
        entry.file!(
          (f) => {
            files.push(f);
            resolve();
          },
          () => resolve(),
        );
      });
      return;
    }
    if (entry.isDirectory && entry.createReader) {
      if (!folderName) folderName = entry.name;
      const reader = entry.createReader();
      while (true) {
        const batch = await new Promise<DropEntryLike[]>((resolve) => {
          reader.readEntries(
            (res) => resolve(res),
            () => resolve([]),
          );
        });
        if (batch.length === 0) break;
        for (const child of batch) {
          await walk(child);
        }
      }
    }
  }

  const entries: DropEntryLike[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const webkitGetAsEntry = (it as DataTransferItem & { webkitGetAsEntry?: () => DropEntryLike | null })
      .webkitGetAsEntry;
    const entry = webkitGetAsEntry?.call(it);
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    for (const e of entries) await walk(e);
    return { files, folderName };
  }

  for (let i = 0; i < items.length; i++) {
    const f = items[i].getAsFile();
    if (f) files.push(f);
  }
  return { files };
}

function fileStemLower(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .trim()
    .toLowerCase();
}

export function VideosStudio({
  initialFolders,
  initialVideos,
  suggestedDirs,
  initialPlayId,
  initialOpenImport = false,
}: {
  initialFolders: VideoFolderRow[];
  initialVideos: VideoRow[];
  suggestedDirs: Array<{ label: string; dirPath: string }>;
  initialPlayId?: string;
  initialOpenImport?: boolean;
}) {
  const { toast } = useToast();
  const [folders, setFolders] = React.useState<VideoFolderRow[]>(initialFolders);
  const [videos, setVideos] = React.useState<VideoRow[]>(initialVideos);

  const [filter, setFilter] = React.useState<FilterKey>("all");
  const [sortBy, setSortBy] = React.useState<SortKey>("watched");
  const [viewMode, setViewMode] = React.useState<ViewMode>("grid");
  const [search, setSearch] = React.useState("");

  const [activeVideoId, setActiveVideoId] = React.useState<string | null>(initialPlayId ?? null);
  const [importOpen, setImportOpen] = React.useState(initialOpenImport);
  const [importTab, setImportTab] = React.useState<"local" | "upload" | "manage">("local");

  const [quickLinkingPath, setQuickLinkingPath] = React.useState<string | null>(null);
  const [rescanningFolderId, setRescanningFolderId] = React.useState<string | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<{ done: number; total: number; current: string } | null>(
    null,
  );
  const [capturingIds, setCapturingIds] = React.useState<Set<string>>(() => new Set());

  const dragDepthRef = React.useRef(0);
  const unmountedRef = React.useRef(false);
  const attemptedCaptureRef = React.useRef<Set<string>>(new Set());
  const captureRunningRef = React.useRef(false);
  const pendingCaptureQueueRef = React.useRef<Array<{ id: string; format: string }>>([]);

  React.useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // 后台离屏自动截帧（并发 2 路），补全没有海报或精确时长/分辨率的视频；
  // 使用 unmountedRef + 持久队列，避免某个视频更新 state 时打断其余视频的截帧。
  const drainPosterQueue = React.useCallback(() => {
    if (captureRunningRef.current || unmountedRef.current) return;
    if (pendingCaptureQueueRef.current.length === 0) return;
    captureRunningRef.current = true;

    const worker = async () => {
      while (!unmountedRef.current) {
        const nextItem = pendingCaptureQueueRef.current.shift();
        if (!nextItem) break;
        const { id: nextId, format: nextFormat } = nextItem;
        setCapturingIds((prev) => {
          const next = new Set(prev);
          next.add(nextId);
          return next;
        });
        try {
          const captured = await captureAndPersistVideoPoster(nextId, nextFormat);
          if (!unmountedRef.current && captured) {
            setVideos((prev) =>
              prev.map((v) =>
                v.id === nextId
                  ? {
                      ...v,
                      poster_path: captured.posterPath ?? v.poster_path,
                      duration: captured.duration ?? v.duration,
                      width: captured.width ?? v.width,
                      height: captured.height ?? v.height,
                    }
                  : v,
              ),
            );
          }
        } finally {
          if (!unmountedRef.current) {
            setCapturingIds((prev) => {
              if (!prev.has(nextId)) return prev;
              const next = new Set(prev);
              next.delete(nextId);
              return next;
            });
          }
        }
      }
    };

    void Promise.all([worker(), worker()]).finally(() => {
      captureRunningRef.current = false;
      if (!unmountedRef.current && pendingCaptureQueueRef.current.length > 0) {
        drainPosterQueue();
      }
    });
  }, []);

  React.useEffect(() => {
    let added = false;
    for (const v of videos) {
      if (v.poster_path && v.duration) continue;
      if (attemptedCaptureRef.current.has(v.id)) continue;
      attemptedCaptureRef.current.add(v.id);
      pendingCaptureQueueRef.current.push({ id: v.id, format: v.format });
      added = true;
    }
    if (added) drainPosterQueue();
  }, [videos, drainPosterQueue]);

  // 若选中的文件夹被删除，自动回退到「全部」
  React.useEffect(() => {
    if (filter.startsWith("folder:")) {
      const fid = filter.slice("folder:".length);
      if (!folders.some((f) => f.id === fid)) {
        setFilter("all");
      }
    }
  }, [filter, folders]);

  const folderMap = React.useMemo(() => {
    const map = new Map<string, VideoFolderRow>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const inProgressVideos = React.useMemo(
    () =>
      videos
        .filter((v) => isInProgressVideo(v))
        .sort((a, b) => (b.last_watched_at ?? "").localeCompare(a.last_watched_at ?? "")),
    [videos],
  );

  const favoriteCount = React.useMemo(() => videos.filter((v) => v.favorite === 1).length, [videos]);
  const totalBytes = React.useMemo(() => videos.reduce((acc, v) => acc + (v.size_bytes || 0), 0), [videos]);

  const visibleVideos = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = videos.filter((v) => {
      if (filter === "continue" && !isInProgressVideo(v)) return false;
      if (filter === "favorites" && v.favorite !== 1) return false;
      if (filter.startsWith("folder:") && v.folder_id !== filter.slice("folder:".length)) return false;
      if (q) {
        const hay = `${v.title} ${v.tags} ${v.notes} ${v.format} ${v.file_path}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === "watched") {
        const wa = a.last_watched_at ?? "";
        const wb = b.last_watched_at ?? "";
        if (wa !== wb) return wb.localeCompare(wa);
        return b.created_at.localeCompare(a.created_at);
      }
      if (sortBy === "newest") {
        return b.created_at.localeCompare(a.created_at);
      }
      if (sortBy === "title") {
        return a.title.localeCompare(b.title, "zh-CN");
      }
      if (sortBy === "duration") {
        return (b.duration ?? 0) - (a.duration ?? 0);
      }
      return (b.size_bytes ?? 0) - (a.size_bytes ?? 0);
    });

    return list;
  }, [videos, filter, search, sortBy]);

  const activeVideo = React.useMemo(
    () => (activeVideoId ? videos.find((v) => v.id === activeVideoId) ?? null : null),
    [activeVideoId, videos],
  );

  const activeNavList = React.useMemo(() => {
    if (!activeVideoId) return visibleVideos;
    return visibleVideos.some((v) => v.id === activeVideoId) ? visibleVideos : videos;
  }, [activeVideoId, visibleVideos, videos]);

  const activeIdx = activeVideoId ? activeNavList.findIndex((v) => v.id === activeVideoId) : -1;

  const activeFolderFilter = filter.startsWith("folder:") ? folderMap.get(filter.slice("folder:".length)) ?? null : null;

  function openImport(tab: "local" | "upload" | "manage" = "local") {
    setImportTab(tab);
    setImportOpen(true);
  }

  function handleLibraryChange(nextFolders: VideoFolderRow[], nextVideos: VideoRow[]) {
    setFolders(nextFolders);
    setVideos(nextVideos);
  }

  function handleVideoUpdated(patch: Partial<VideoRow> & { id: string }) {
    setVideos((prev) => prev.map((v) => (v.id === patch.id ? { ...v, ...patch } : v)));
  }

  async function handleToggleFavorite(video: VideoRow) {
    const nextFav = video.favorite === 1 ? 0 : 1;
    setVideos((prev) => prev.map((v) => (v.id === video.id ? { ...v, favorite: nextFav } : v)));
    const res = await toggleVideoFavorite({ id: video.id, favorite: nextFav === 1 });
    if (!res.ok) {
      setVideos((prev) => prev.map((v) => (v.id === video.id ? { ...v, favorite: video.favorite } : v)));
      toast({ title: "操作失败", description: res.error, variant: "error" });
    }
  }

  async function handleDeleteVideo(video: VideoRow) {
    const msg =
      video.source_type === "local"
        ? `确定从墨池移除「${video.title}」吗？\n\n仅移除索引记录，不会删除你电脑磁盘上的原始视频文件。`
        : `确定删除已上传的视频「${video.title}」吗？此操作无法撤销。`;
    if (!window.confirm(msg)) return;

    const res = await deleteVideoAction({ id: video.id });
    if (!res.ok) {
      toast({ title: "删除失败", description: res.error, variant: "error" });
      return;
    }
    if (activeVideoId === video.id) setActiveVideoId(null);
    const refreshed = await fetchVideoLibraryAction();
    if (refreshed.ok && refreshed.data) {
      handleLibraryChange(refreshed.data.folders, refreshed.data.videos);
    } else {
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
    }
    toast({ title: "已移除视频", variant: "success" });
  }

  async function handleQuickLinkDir(dirPath: string) {
    if (quickLinkingPath) return;
    setQuickLinkingPath(dirPath);
    try {
      const res = await fetch("/api/videos/import-folder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dirPath }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        data?: {
          folder: VideoFolderRow;
          added: number;
          total: number;
          folders: VideoFolderRow[];
          videos: VideoRow[];
        };
      };
      if (!json.ok || !json.data) {
        toast({ title: "关联失败", description: json.error ?? "请检查目录权限", variant: "error" });
        return;
      }
      handleLibraryChange(json.data.folders, json.data.videos);
      toast({
        title: `已关联「${json.data.folder.name}」`,
        description:
          json.data.total === 0
            ? "该目录中暂未发现视频文件"
            : `共索引 ${json.data.total} 部视频（新增 ${json.data.added} 部）`,
        variant: "success",
      });
    } catch {
      toast({ title: "关联失败", description: "网络或服务异常", variant: "error" });
    } finally {
      setQuickLinkingPath(null);
    }
  }

  async function handleRescanActiveFolder(folder: VideoFolderRow) {
    if (rescanningFolderId) return;
    setRescanningFolderId(folder.id);
    try {
      const res = await rescanVideoFolderAction({ folderId: folder.id });
      if (!res.ok || !res.data) {
        toast({ title: "重新扫描失败", description: res.error, variant: "error" });
        return;
      }
      handleLibraryChange(res.data.folders, res.data.videos);
      toast({
        title: `「${folder.name}」同步完成`,
        description: `共 ${res.data.total} 部（新增 ${res.data.added} · 更新 ${res.data.updated} · 移除 ${res.data.removed}）`,
        variant: "success",
      });
    } finally {
      setRescanningFolderId(null);
    }
  }

  async function handleUploadFiles(allFiles: File[], folderName?: string) {
    const videoFiles = allFiles.filter((f) => isSupportedVideoFile(f.name));
    if (videoFiles.length === 0) {
      toast({
        title: "未发现受支持的视频文件",
        description: "支持 MP4 / MOV / M4V / WEBM / MKV / RMVB / RM / AVI / WMV / FLV / OGV",
        variant: "error",
      });
      return;
    }

    // 匹配同名外挂字幕（.vtt / .srt）
    const subMap = new Map<string, File>();
    for (const f of allFiles) {
      const lower = f.name.toLowerCase();
      if (lower.endsWith(".vtt") || lower.endsWith(".srt")) {
        const stem = fileStemLower(f.name);
        if (!subMap.has(stem) || lower.endsWith(".vtt")) {
          subMap.set(stem, f);
        }
      }
    }

    let okCount = 0;
    let lastError = "";
    for (let i = 0; i < videoFiles.length; i++) {
      const file = videoFiles[i];
      setUploadProgress({ done: i, total: videoFiles.length, current: file.name });
      try {
        const fd = new FormData();
        fd.set("file", file);
        if (folderName) fd.set("folderName", folderName);

        const pairedSub = subMap.get(fileStemLower(file.name));
        if (pairedSub) {
          try {
            const rawSub = await pairedSub.text();
            fd.set("subtitle", srtToWebVtt(rawSub));
          } catch {
            /* 忽略字幕读取失败 */
          }
        }

        const res = await fetch("/api/videos/upload", { method: "POST", body: fd });
        const json = (await res.json()) as { ok: boolean; error?: string };
        if (json.ok) okCount++;
        else lastError = json.error ?? "上传失败";
      } catch {
        lastError = "网络异常";
      }
    }
    setUploadProgress(null);

    const refreshed = await fetchVideoLibraryAction();
    if (refreshed.ok && refreshed.data) {
      handleLibraryChange(refreshed.data.folders, refreshed.data.videos);
    }

    if (okCount > 0) {
      toast({
        title: `已上传 ${okCount} 部视频`,
        description:
          okCount < videoFiles.length
            ? `另有 ${videoFiles.length - okCount} 个文件未导入（${lastError}）`
            : "海报缩略图正在后台自动生成",
        variant: "success",
      });
    } else {
      toast({ title: "导入失败", description: lastError || "请检查视频格式与体积限制", variant: "error" });
    }
  }

  // 全页拖放导入（支持直接拖入本地视频或文件夹）
  function onDragEnter(e: React.DragEvent) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  }

  function onDragOver(e: React.DragEvent) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  }

  function onDragLeave(e: React.DragEvent) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  }

  async function onDrop(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    if (!e.dataTransfer?.items?.length) return;
    const { files, folderName } = await readDroppedEntries(e.dataTransfer.items);
    if (files.length > 0) {
      await handleUploadFiles(files, folderName);
    }
  }

  return (
    <div
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(e) => void onDrop(e)}
      className="relative min-h-full"
    >
      <div className="mx-auto w-full max-w-[1440px] px-5 py-6 sm:px-8 lg:px-10">
        {/* 顶部标题栏 */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
              <Film size={21} strokeWidth={1.75} className="text-accent" aria-hidden />
              视频
            </h1>
            <span className="text-xs text-ink-tertiary">
              {videos.length > 0
                ? `${videos.length} 部影片 · ${folders.length} 个目录 · 共 ${formatVideoSize(totalBytes)}`
                : "关联本地视频文件夹 · 影院级直连播放"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeFolderFilter && activeFolderFilter.source_type === "local" && (
              <button
                type="button"
                disabled={Boolean(rescanningFolderId)}
                onClick={() => void handleRescanActiveFolder(activeFolderFilter)}
                className="flex h-9 items-center gap-1.5 rounded-btn border border-hairline bg-surface px-3 text-[12.5px] font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-50"
              >
                <RefreshCw
                  size={13.5}
                  className={rescanningFolderId === activeFolderFilter.id ? "animate-spin text-accent" : undefined}
                />
                重新扫描
              </button>
            )}

            <button
              type="button"
              onClick={() => openImport("manage")}
              className="flex h-9 items-center gap-1.5 rounded-btn border border-hairline bg-surface px-3 text-[12.5px] font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink"
            >
              <FolderOpen size={14} strokeWidth={1.7} />
              文件夹
              {folders.length > 0 && (
                <span className="rounded-chip bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-subtle">
                  {folders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openImport("local")}
              className="flex h-9 items-center gap-1.5 rounded-btn bg-accent px-3.5 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover"
            >
              <FolderPlus size={15} strokeWidth={1.85} />
              关联视频文件夹
            </button>
          </div>
        </header>

        {/* 空状态：影院引导页 */}
        {videos.length === 0 ? (
          <section className="studio-card relative overflow-hidden px-6 py-14 text-center sm:px-10">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[460px] -translate-x-1/2 rounded-full bg-accent/12 blur-3xl"
            />
            <div className="relative mx-auto max-w-xl">
              <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent shadow-card">
                <Film size={28} strokeWidth={1.6} />
              </div>
              <h2 className="mt-5 text-[20px] font-semibold tracking-tight text-ink">
                把你的本地影片库搬进私人影院
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-subtle">
                零拷贝直连磁盘文件夹，支持 4K 与多 GB 大文件流式拖拽秒播、自动截取海报与时长、
                同名 <code className="font-mono text-ink-muted">.srt / .vtt</code> 字幕自动挂载、断点续播与观影笔记。
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openImport("local")}
                  className="flex h-10 items-center gap-2 rounded-btn bg-accent px-5 text-[13.5px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover"
                >
                  <FolderPlus size={16} strokeWidth={1.85} />
                  关联本地视频文件夹
                </button>
                <button
                  type="button"
                  onClick={() => openImport("upload")}
                  className="flex h-10 items-center gap-2 rounded-btn border border-hairline-strong bg-surface-2 px-4 text-[13.5px] font-medium text-ink transition-colors hover:border-accent/50"
                >
                  <Upload size={15} strokeWidth={1.75} />
                  上传 / 拖放视频
                </button>
              </div>

              {suggestedDirs.length > 0 && (
                <div className="mt-8 border-t border-hairline pt-6">
                  <p className="mb-2.5 text-[11.5px] text-ink-tertiary">检测到本机常用视频目录，点击一键关联：</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {suggestedDirs.map((d) => {
                      const busy = quickLinkingPath === d.dirPath;
                      return (
                        <button
                          key={d.dirPath}
                          type="button"
                          disabled={Boolean(quickLinkingPath)}
                          onClick={() => void handleQuickLinkDir(d.dirPath)}
                          className="flex items-center gap-1.5 rounded-chip border border-hairline bg-surface-2 px-3 py-1.5 text-[12px] text-ink-muted transition-colors hover:border-accent/50 hover:text-ink disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 size={12.5} className="animate-spin text-accent" />
                          ) : (
                            <HardDrive size={12.5} className="text-accent/80" />
                          )}
                          <span className="font-medium">{d.label}</span>
                          <span className="max-w-[180px] truncate font-mono text-[10.5px] text-ink-tertiary">
                            {d.dirPath}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
            {/* 继续观看横排精选带 */}
            {filter === "all" && !search.trim() && inProgressVideos.length > 0 && (
              <section className="mb-7">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                    <Clock size={14.5} className="text-accent" />
                    继续观看
                    <span className="font-mono text-[11.5px] font-normal text-ink-tertiary">
                      {inProgressVideos.length}
                    </span>
                  </h2>
                </div>
                <div className="-mx-1 flex gap-3.5 overflow-x-auto px-1 pb-2">
                  {inProgressVideos.slice(0, 10).map((video) => {
                    const poster = videoPosterHref(video.poster_path);
                    const pct = calcWatchProgress(video.last_position, video.duration);
                    const remaining =
                      video.duration && video.duration > video.last_position
                        ? Math.max(0, video.duration - video.last_position)
                        : null;
                    return (
                      <button
                        key={video.id}
                        type="button"
                        onClick={() => setActiveVideoId(video.id)}
                        className="group relative w-[268px] shrink-0 overflow-hidden rounded-card border border-hairline bg-surface text-left transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-card"
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
                          {poster ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={poster}
                              alt={video.title}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                          ) : (
                            <PosterFallback format={video.format} capturing={capturingIds.has(video.id)} />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                            <span className="flex size-11 items-center justify-center rounded-full bg-accent text-white shadow-lg">
                              <Play size={18} className="ml-0.5 fill-current" />
                            </span>
                          </div>
                          <div className="absolute right-2 bottom-2.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] text-white/95 backdrop-blur-sm">
                            {remaining !== null ? `剩余 ${formatDuration(remaining)}` : `已看 ${formatDuration(video.last_position)}`}
                          </div>
                          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                            <div className="h-full bg-accent" style={{ width: `${Math.max(4, pct)}%` }} />
                          </div>
                        </div>
                        <div className="px-3 py-2.5">
                          <p className="truncate text-[13px] font-medium text-ink">{video.title}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-tertiary">
                            <span>已看 {pct}%</span>
                            <span>·</span>
                            <span>{formatDuration(video.last_position)}</span>
                            {video.duration ? <span>/ {formatDuration(video.duration)}</span> : null}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 筛选标签行 + 搜索/排序/视图切换工具栏 */}
            <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <FilterPill
                  active={filter === "all"}
                  label="全部"
                  count={videos.length}
                  onClick={() => setFilter("all")}
                />
                {inProgressVideos.length > 0 && (
                  <FilterPill
                    active={filter === "continue"}
                    label="继续观看"
                    count={inProgressVideos.length}
                    onClick={() => setFilter("continue")}
                  />
                )}
                <FilterPill
                  active={filter === "favorites"}
                  label="收藏"
                  count={favoriteCount}
                  onClick={() => setFilter("favorites")}
                />
                {folders.map((folder) => {
                  const key: FilterKey = `folder:${folder.id}`;
                  return (
                    <FilterPill
                      key={folder.id}
                      active={filter === key}
                      label={folder.name}
                      count={folder.video_count}
                      icon={folder.source_type === "local" ? HardDrive : Upload}
                      onClick={() => setFilter(key)}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:w-[230px] sm:flex-none">
                  <Search
                    size={14}
                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-tertiary"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索片名、标签、笔记…"
                    className="h-8.5 w-full rounded-btn border border-hairline bg-surface pr-7 pl-8 text-[12.5px] text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="清空搜索"
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-ink-tertiary hover:text-ink"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <select
                  aria-label="排序方式"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="h-8.5 rounded-btn border border-hairline bg-surface px-2.5 text-[12.5px] text-ink-muted outline-none transition-colors hover:border-hairline-strong focus:border-accent"
                >
                  <option value="watched">最近观看</option>
                  <option value="newest">最新导入</option>
                  <option value="title">按片名</option>
                  <option value="duration">按时长</option>
                  <option value="size">按文件大小</option>
                </select>

                <div className="flex h-8.5 items-center rounded-btn border border-hairline bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    title="海报墙视图"
                    aria-label="海报墙视图"
                    className={cn(
                      "flex size-7 items-center justify-center rounded-[5px] transition-colors",
                      viewMode === "grid" ? "bg-surface-2 text-accent" : "text-ink-tertiary hover:text-ink",
                    )}
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    title="列表视图"
                    aria-label="列表视图"
                    className={cn(
                      "flex size-7 items-center justify-center rounded-[5px] transition-colors",
                      viewMode === "list" ? "bg-surface-2 text-accent" : "text-ink-tertiary hover:text-ink",
                    )}
                  >
                    <List size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* 筛选后空结果 */}
            {visibleVideos.length === 0 ? (
              <div className="studio-card py-14 text-center">
                <p className="text-[14.5px] text-ink-muted">当前筛选条件下没有视频</p>
                <p className="mt-1 text-[12.5px] text-ink-subtle">试试切换文件夹、清除搜索词，或关联新的本地目录</p>
                {(search || filter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setFilter("all");
                    }}
                    className="mt-4 rounded-btn border border-hairline bg-surface-2 px-3.5 py-1.5 text-[12.5px] text-ink-muted hover:text-ink"
                  >
                    显示全部视频
                  </button>
                )}
              </div>
            ) : viewMode === "grid" ? (
              /* 海报墙视图 */
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleVideos.map((video) => {
                  const poster = videoPosterHref(video.poster_path);
                  const resBadge = formatResolutionBadge(video.width, video.height);
                  const pct = calcWatchProgress(video.last_position, video.duration);
                  const watchedDone = pct >= 96;
                  const folderName = video.folder_id ? folderMap.get(video.folder_id)?.name : null;
                  const tags = tagsFromString(video.tags);

                  return (
                    <article
                      key={video.id}
                      onClick={() => setActiveVideoId(video.id)}
                      className="group studio-card flex cursor-pointer flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-card"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
                        {poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={poster}
                            alt={video.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <PosterFallback format={video.format} capturing={capturingIds.has(video.id)} />
                        )}

                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25 opacity-80 transition-opacity group-hover:opacity-100" />

                        {/* 左上画质 / 格式 / 字幕徽标 */}
                        <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
                          {resBadge && (
                            <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-amber-300 backdrop-blur-sm">
                              {resBadge}
                            </span>
                          )}
                          <span className="rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-white/90 backdrop-blur-sm">
                            {video.format}
                          </span>
                          {video.subtitle_path && (
                            <span
                              title="已自动挂载伴生字幕"
                              className="flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-emerald-300 backdrop-blur-sm"
                            >
                              <Subtitles size={10} />
                              字幕
                            </span>
                          )}
                        </div>

                        {/* 右上悬浮快捷操作 */}
                        <div
                          className={cn(
                            "absolute top-2 right-2 flex items-center gap-1 transition-opacity",
                            video.favorite === 1 ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title={video.favorite === 1 ? "取消收藏" : "收藏"}
                            onClick={() => void handleToggleFavorite(video)}
                            className={cn(
                              "flex size-7 items-center justify-center rounded-full backdrop-blur-md transition-colors",
                              video.favorite === 1
                                ? "bg-black/70 text-rose-400"
                                : "bg-black/60 text-white/85 hover:bg-black/80 hover:text-rose-300",
                            )}
                          >
                            <Heart size={13.5} className={video.favorite === 1 ? "fill-current" : undefined} />
                          </button>
                          <button
                            type="button"
                            title="移除视频"
                            onClick={() => void handleDeleteVideo(video)}
                            className="flex size-7 items-center justify-center rounded-full bg-black/60 text-white/80 opacity-0 backdrop-blur-md transition-all group-hover:opacity-100 hover:bg-rose-500/80 hover:text-white"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {/* 中央播放按钮 */}
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-200 group-hover:opacity-100">
                          <span className="flex size-12 scale-90 items-center justify-center rounded-full bg-accent/95 text-white shadow-xl transition-transform duration-200 group-hover:scale-100">
                            <Play size={20} className="ml-0.5 fill-current" />
                          </span>
                        </div>

                        {/* 右下时长 / 已看完标记 */}
                        <div className="absolute right-2 bottom-2 flex items-center gap-1">
                          {watchedDone && (
                            <span className="flex items-center gap-0.5 rounded bg-emerald-500/85 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                              <CheckCircle2 size={10} />
                              已看
                            </span>
                          )}
                          {video.duration ? (
                            <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] text-white backdrop-blur-sm">
                              {formatDuration(video.duration)}
                            </span>
                          ) : null}
                        </div>

                        {/* 底部观看进度条 */}
                        {pct > 0 && (
                          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                            <div
                              className={cn("h-full", watchedDone ? "bg-emerald-400" : "bg-accent")}
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* 卡片文字区 */}
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <h3 className="line-clamp-2 text-[13.5px] leading-snug font-medium text-ink transition-colors group-hover:text-accent">
                          {video.title}
                        </h3>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-ink-tertiary">
                          <div className="flex min-w-0 items-center gap-1.5 truncate">
                            <span className="font-mono">{formatVideoSize(video.size_bytes)}</span>
                            {folderName && (
                              <>
                                <span>·</span>
                                <span className="truncate">{folderName}</span>
                              </>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {video.notes && (
                              <span title="含观影笔记" className="text-accent">
                                <NotebookPen size={11.5} />
                              </span>
                            )}
                            {video.play_count > 0 && (
                              <span className="font-mono text-[10.5px]">{video.play_count} 次</span>
                            )}
                          </div>
                        </div>

                        {tags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-chip bg-surface-2 px-1.5 py-0.5 text-[10.5px] text-ink-subtle"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              /* 列表视图 */
              <div className="studio-card overflow-hidden">
                <ul className="divide-y divide-hairline">
                  {visibleVideos.map((video) => {
                    const poster = videoPosterHref(video.poster_path);
                    const resBadge = formatResolutionBadge(video.width, video.height);
                    const pct = calcWatchProgress(video.last_position, video.duration);
                    const folderName = video.folder_id ? folderMap.get(video.folder_id)?.name : null;

                    return (
                      <li
                        key={video.id}
                        onClick={() => setActiveVideoId(video.id)}
                        className="group flex cursor-pointer items-center gap-3.5 px-3.5 py-2.5 transition-colors hover:bg-surface-2/70"
                      >
                        <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-btn bg-surface-2">
                          {poster ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={poster} alt={video.title} loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <PosterFallback format={video.format} compact capturing={capturingIds.has(video.id)} />
                          )}
                          <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play size={16} className="fill-current text-white" />
                          </div>
                          {pct > 0 && (
                            <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/25">
                              <div className="h-full bg-accent" style={{ width: `${Math.max(4, pct)}%` }} />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[13.5px] font-medium text-ink group-hover:text-accent">
                              {video.title}
                            </p>
                            {video.subtitle_path && (
                              <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500">
                                字幕
                              </span>
                            )}
                            {video.notes && <NotebookPen size={12} className="shrink-0 text-accent" />}
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-tertiary">
                            {folderName && <span>{folderName}</span>}
                            {resBadge && <span className="font-mono text-ink-subtle">{resBadge}</span>}
                            <span className="font-mono">{video.format}</span>
                            <span className="font-mono">{formatVideoSize(video.size_bytes)}</span>
                            {pct > 0 && <span className="text-accent">已看 {pct}%</span>}
                          </p>
                        </div>

                        <div className="hidden shrink-0 font-mono text-xs text-ink-subtle sm:block">
                          {video.duration ? formatDuration(video.duration) : "—"}
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title={video.favorite === 1 ? "取消收藏" : "收藏"}
                            onClick={() => void handleToggleFavorite(video)}
                            className={cn(
                              "flex size-8 items-center justify-center rounded-btn transition-colors",
                              video.favorite === 1
                                ? "text-rose-500 hover:bg-rose-500/10"
                                : "text-ink-tertiary hover:bg-surface-3 hover:text-ink",
                            )}
                          >
                            <Heart size={14} className={video.favorite === 1 ? "fill-current" : undefined} />
                          </button>
                          <button
                            type="button"
                            title="移除视频"
                            onClick={() => void handleDeleteVideo(video)}
                            className="flex size-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {/* 全页拖拽导入遮罩 */}
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-accent bg-surface/95 px-12 py-10 text-center shadow-2xl">
            <Sparkles size={32} className="text-accent" />
            <p className="text-[16px] font-semibold text-ink">松开鼠标，立即导入视频到墨池影院</p>
            <p className="text-[12.5px] text-ink-subtle">
              支持 MP4 / MOV / MKV / RMVB / AVI / WEBM 及文件夹；同目录的 .srt / .vtt 字幕会自动配对
            </p>
          </div>
        </div>
      )}

      {/* 上传进度浮标 */}
      {uploadProgress && (
        <div className="fixed right-5 bottom-5 z-40 flex items-center gap-3 rounded-card border border-hairline-strong bg-surface-3 px-4 py-3 shadow-xl">
          <Loader2 size={16} className="animate-spin text-accent" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-ink">
              正在上传视频 ({uploadProgress.done + 1}/{uploadProgress.total})
            </p>
            <p className="max-w-[240px] truncate text-[11px] text-ink-subtle">{uploadProgress.current}</p>
          </div>
        </div>
      )}

      {/* 文件夹关联与导入弹窗 */}
      <VideoImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        folders={folders}
        suggestedDirs={suggestedDirs}
        initialTab={importTab}
        onLibraryChange={handleLibraryChange}
        onUploadFiles={handleUploadFiles}
      />

      {/* 影院播放器全屏浮层 */}
      {activeVideo && (
        <VideoCinemaPlayer
          video={activeVideo}
          hasPrev={activeIdx > 0}
          hasNext={activeIdx >= 0 && activeIdx < activeNavList.length - 1}
          onPrev={() => {
            if (activeIdx > 0) setActiveVideoId(activeNavList[activeIdx - 1].id);
          }}
          onNext={() => {
            if (activeIdx >= 0 && activeIdx < activeNavList.length - 1) {
              setActiveVideoId(activeNavList[activeIdx + 1].id);
            }
          }}
          onClose={() => setActiveVideoId(null)}
          onVideoUpdated={handleVideoUpdated}
          onToggleFavorite={(v) => void handleToggleFavorite(v)}
        />
      )}
    </div>
  );
}

function FilterPill({
  active,
  label,
  count,
  icon: Icon,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-chip border px-3 text-[12.5px] transition-colors",
        active
          ? "border-accent/60 bg-accent/12 font-medium text-accent"
          : "border-hairline bg-surface text-ink-muted hover:border-hairline-strong hover:text-ink",
      )}
    >
      {Icon && <Icon size={12.5} className={active ? "text-accent" : "text-ink-tertiary"} />}
      <span className="max-w-[140px] truncate">{label}</span>
      <span
        className={cn(
          "font-mono text-[11px]",
          active ? "text-accent/80" : "text-ink-tertiary",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function PosterFallback({
  format,
  compact = false,
  capturing = false,
}: {
  format: string;
  compact?: boolean;
  capturing?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-surface-2 via-surface-3 to-surface-2 text-ink-tertiary",
        capturing && "animate-pulse",
      )}
    >
      <Film size={compact ? 18 : 28} strokeWidth={1.4} className="opacity-55" />
      {!compact && (
        <span className="mt-1.5 font-mono text-[10.5px] tracking-wider uppercase opacity-65">
          {capturing ? "生成海报中…" : format}
        </span>
      )}
    </div>
  );
}
