"use client";

import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Activity,
  AudioLines,
  Disc3,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  ListMusic,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  EQ_PRESETS,
  formatDuration,
  isSupportedAudioFile,
  musicCoverHref,
  resolveTrackPalette,
  type MusicFolderRow,
  type MusicTrackRow,
  type VisualizerStyle,
} from "@/lib/music-core";
import {
  deleteMusicTrack,
  fetchMusicLibraryAction,
  rescanMusicFolderAction,
  toggleTrackFavorite,
} from "@/lib/actions/music";
import { useMusicPlayer } from "./MusicPlayerContext";
import { VinylTurntable } from "./VinylTurntable";
import { AudioVisualizer } from "./AudioVisualizer";
import { WaveformScrubber } from "./WaveformScrubber";
import { LyricsStage } from "./LyricsStage";
import { ImportFolderModal } from "./ImportFolderModal";
import { TrackEditModal } from "./TrackEditModal";
import { OutputDevicePopover } from "./OutputDevicePopover";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type WorkspaceTab = "stage" | "library" | "albums";
type RightPanelMode = "lyrics" | "queue";
type LibraryFilter = "all" | "favorites" | string;
type SortMode = "default" | "title" | "artist" | "plays" | "recent";
type VizOption = VisualizerStyle | "off";

const SPEED_STEPS = [0.75, 1, 1.25, 1.5] as const;

export function MusicStudio({
  initialFolders,
  initialTracks,
  suggestedDirs,
  initialPlayId,
  initialOpenImport = false,
}: {
  initialFolders: MusicFolderRow[];
  initialTracks: MusicTrackRow[];
  suggestedDirs: Array<{ label: string; dirPath: string }>;
  initialPlayId?: string;
  initialOpenImport?: boolean;
}) {
  const { toast } = useToast();
  const {
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    playbackRate,
    eqPreset,
    activePalette,
    fetchingLyricsTrackId,
    activeDlnaDevice,
    disconnectDlnaDevice,
    playTrack,
    setQueue,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setPlaybackRate,
    setEqPreset,
    syncTrack,
    syncTracksBatch,
    fetchLyricsForTrack,
    fetchCoverForTrack,
    removeTrackFromQueue,
  } = useMusicPlayer();

  const [folders, setFolders] = React.useState<MusicFolderRow[]>(initialFolders);
  const [tracks, setTracks] = React.useState<MusicTrackRow[]>(initialTracks);

  // 主流桌面音乐布局：默认即「正在播放」大舞台，可随时切到「曲库」或「专辑」
  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>("stage");
  const [rightPanel, setRightPanel] = React.useState<RightPanelMode>("lyrics");
  const [artMode, setArtMode] = React.useState<"vinyl" | "cover">("vinyl");
  const [mobileShowLyrics, setMobileShowLyrics] = React.useState(false);
  const [vizMode, setVizMode] = React.useState<VizOption>("wave");
  const [immersive, setImmersive] = React.useState(false);

  const [filter, setFilter] = React.useState<LibraryFilter>("all");
  const [selectedAlbum, setSelectedAlbum] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<SortMode>("default");

  const [rescanningFolderId, setRescanningFolderId] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(initialOpenImport);
  const [importTab, setImportTab] = React.useState<"local" | "upload" | "manage">("local");
  const [editingTrack, setEditingTrack] = React.useState<MusicTrackRow | null>(null);

  const [dragActive, setDragActive] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [fetchingAlbums, setFetchingAlbums] = React.useState<Set<string>>(() => new Set());
  const attemptedAlbumsRef = React.useRef<Set<string>>(new Set());
  const dragDepthRef = React.useRef(0);
  const autoPlayedRef = React.useRef(false);

  React.useEffect(() => {
    if (tracks.length > 0) setQueue(tracks);
  }, [tracks, setQueue]);

  React.useEffect(() => {
    if (!currentTrack) return;
    setTracks((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.id !== currentTrack.id) {
          // 同步同专辑已下载好的封面
          if (
            currentTrack.cover_path &&
            !t.cover_path &&
            currentTrack.album &&
            t.album === currentTrack.album
          ) {
            changed = true;
            return { ...t, cover_path: currentTrack.cover_path, dominant_color: null, palette: "[]" };
          }
          return t;
        }
        if (
          t.lyrics === currentTrack.lyrics &&
          t.duration === currentTrack.duration &&
          t.cover_path === currentTrack.cover_path
        ) {
          return t;
        }
        changed = true;
        return {
          ...t,
          lyrics: currentTrack.lyrics,
          duration: currentTrack.duration,
          cover_path: currentTrack.cover_path,
        };
      });
      return changed ? next : prev;
    });
  }, [currentTrack]);

  React.useEffect(() => {
    if (!initialPlayId || autoPlayedRef.current) return;
    const target = tracks.find((t) => t.id === initialPlayId);
    if (target) {
      autoPlayedRef.current = true;
      playTrack(target, tracks);
    }
  }, [initialPlayId, playTrack, tracks]);

  // 快捷键：Space 播放/暂停，F 全屏沉浸，Esc 退出全屏
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const editable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (editable) return;

      if (e.key === "Escape" && immersive) {
        e.preventDefault();
        setImmersive(false);
        return;
      }
      if (e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (!currentTrack && tracks.length > 0) playTrack(tracks[0], tracks);
        else togglePlay();
        return;
      }
      if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey && !e.altKey && (currentTrack || tracks.length > 0)) {
        e.preventDefault();
        setImmersive((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentTrack, immersive, playTrack, togglePlay, tracks]);

  const visibleTracks = React.useMemo(() => {
    let list = tracks;
    if (filter === "favorites") {
      list = list.filter((t) => t.favorite === 1);
    } else if (filter !== "all") {
      list = list.filter((t) => t.folder_id === filter);
    }
    if (selectedAlbum !== null) {
      list = list.filter((t) => (t.album || "未分类专辑") === selectedAlbum);
    }
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.format.toLowerCase().includes(q),
      );
    }
    if (sortMode === "default") return list;
    const copy = [...list];
    if (sortMode === "title") copy.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
    else if (sortMode === "artist") copy.sort((a, b) => (a.artist || "zzz").localeCompare(b.artist || "zzz", "zh-CN"));
    else if (sortMode === "plays") copy.sort((a, b) => b.play_count - a.play_count);
    else if (sortMode === "recent") copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return copy;
  }, [filter, query, selectedAlbum, sortMode, tracks]);

  const albums = React.useMemo(() => {
    const map = new Map<
      string,
      { name: string; artist: string; cover: string | null; tracks: MusicTrackRow[]; lead: MusicTrackRow }
    >();
    for (const t of tracks) {
      const key = t.album || "未分类专辑";
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(t);
        if (!existing.cover && t.cover_path) existing.cover = t.cover_path;
      } else {
        map.set(key, {
          name: key,
          artist: t.artist || "本地曲库",
          cover: t.cover_path,
          tracks: [t],
          lead: t,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.tracks.length - a.tracks.length);
  }, [tracks]);

  const favCount = React.useMemo(() => tracks.filter((t) => t.favorite === 1).length, [tracks]);

  const stageTrack = currentTrack ?? visibleTracks[0] ?? tracks[0] ?? null;
  const stagePalette = currentTrack ? activePalette : resolveTrackPalette(stageTrack);
  const stageCoverUrl = musicCoverHref(stageTrack?.cover_path);
  const [c1, c2, c3] = stagePalette;
  const activeEq = EQ_PRESETS.find((p) => p.id === eqPreset) ?? EQ_PRESETS[0];

  // 为单个专辑下载真实高清封面并同步更新该专辑下全部曲目
  const downloadAlbumCover = React.useCallback(
    async (
      albumInfo: { name: string; lead: MusicTrackRow },
      opts?: { force?: boolean; silent?: boolean },
    ) => {
      const key = albumInfo.name;
      setFetchingAlbums((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      try {
        const res = await fetchCoverForTrack(albumInfo.lead, {
          force: opts?.force,
          silent: opts?.silent ?? true,
        });
        if (res) {
          const idSet = new Set(res.updatedTrackIds);
          setTracks((prev) =>
            prev.map((t) =>
              idSet.has(t.id) || (albumInfo.lead.album && t.album === albumInfo.lead.album && (opts?.force || !t.cover_path))
                ? { ...t, cover_path: res.coverPath, dominant_color: null, palette: "[]" }
                : t,
            ),
          );
          syncTracksBatch(res.updatedTrackIds, {
            cover_path: res.coverPath,
            dominant_color: null,
            palette: "[]",
          });
        }
      } finally {
        setFetchingAlbums((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [fetchCoverForTrack, syncTracksBatch],
  );

  // 首屏/切换曲目时，若当前舞台曲目无真实封面，自动静默补齐高清封面
  React.useEffect(() => {
    if (!stageTrack || stageTrack.cover_path) return;
    const key = stageTrack.album || stageTrack.id;
    if (attemptedAlbumsRef.current.has(key)) return;
    attemptedAlbumsRef.current.add(key);
    void downloadAlbumCover({ name: key, lead: stageTrack }, { silent: true });
  }, [downloadAlbumCover, stageTrack]);

  const unmountedRef = React.useRef(false);
  React.useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // 切换到「专辑」展示页时，自动批量下载所有缺失真实封面的专辑（并发限制为 3，不因单张完成而中断后续任务）
  React.useEffect(() => {
    if (activeTab !== "albums" || albums.length === 0) return;
    const missing = albums.filter(
      (a) => !a.cover && !attemptedAlbumsRef.current.has(a.name),
    );
    if (missing.length === 0) return;

    for (const a of missing) attemptedAlbumsRef.current.add(a.name);

    let cursor = 0;
    const concurrency = Math.min(3, missing.length);

    async function worker() {
      while (!unmountedRef.current && cursor < missing.length) {
        const target = missing[cursor++];
        if (!target) break;
        await downloadAlbumCover(target, { silent: true });
      }
    }

    void Promise.all(Array.from({ length: concurrency }, () => worker()));
  }, [activeTab, albums, downloadAlbumCover]);

  async function handleToggleFavorite(track: MusicTrackRow, e?: React.MouseEvent) {
    e?.stopPropagation();
    const nextFav = track.favorite === 1 ? 0 : 1;
    setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, favorite: nextFav } : t)));
    syncTrack({ id: track.id, favorite: nextFav });
    const res = await toggleTrackFavorite({ id: track.id, favorite: nextFav === 1 });
    if (!res.ok) {
      setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, favorite: track.favorite } : t)));
      syncTrack({ id: track.id, favorite: track.favorite });
      toast({ title: "操作失败", description: res.error, variant: "error" });
    }
  }

  const activeLocalFolder = React.useMemo(() => {
    const f = folders.find((item) => item.id === filter);
    return f && f.source_type === "local" ? f : null;
  }, [filter, folders]);

  async function handleRescanFolder(folder: MusicFolderRow) {
    if (rescanningFolderId || folder.source_type !== "local") return;
    setRescanningFolderId(folder.id);
    try {
      const res = await rescanMusicFolderAction({ folderId: folder.id });
      if (res.ok && res.data) {
        setFolders(res.data.folders);
        setTracks(res.data.tracks);
        toast({
          title: `「${folder.name}」已同步`,
          description: `新增 ${res.data.added} 首 · 移除 ${res.data.removed} 首 · 共 ${res.data.total} 首`,
          variant: "success",
        });
      } else {
        toast({ title: "扫描失败", description: res.error, variant: "error" });
      }
    } finally {
      setRescanningFolderId(null);
    }
  }

  async function handleDeleteTrack(track: MusicTrackRow, e: React.MouseEvent) {
    e.stopPropagation();
    setTracks((prev) => prev.filter((t) => t.id !== track.id));
    removeTrackFromQueue(track.id);
    const res = await deleteMusicTrack({ id: track.id });
    if (res.ok) {
      toast({ title: `已移除「${track.title}」`, variant: "default", duration: 2200 });
      const lib = await fetchMusicLibraryAction();
      if (lib.ok && lib.data) {
        setFolders(lib.data.folders);
        setTracks(lib.data.tracks);
      }
    } else {
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  async function handleUploadFiles(allFiles: File[], folderName?: string) {
    const lrcMap = new Map<string, File>();
    const audioFiles: File[] = [];
    for (const file of allFiles) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".lrc")) lrcMap.set(lower.replace(/\.lrc$/, ""), file);
      else if (isSupportedAudioFile(file.name)) audioFiles.push(file);
    }
    if (audioFiles.length === 0) {
      toast({ title: "未发现受支持的音频文件", variant: "error" });
      return;
    }

    setUploadProgress({ done: 0, total: audioFiles.length });
    let imported = 0;
    const newTracks: MusicTrackRow[] = [];

    for (let i = 0; i < audioFiles.length; i++) {
      const file = audioFiles[i];
      const fd = new FormData();
      fd.set("file", file);
      if (folderName) fd.set("folderName", folderName);
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      if (rel && rel.includes("/")) {
        const parts = rel.split("/");
        if (parts.length >= 2) fd.set("albumHint", parts[parts.length - 2]);
      }
      const stem = file.name.toLowerCase().replace(/\.[^.]+$/, "");
      const lrcFile = lrcMap.get(stem);
      if (lrcFile) {
        try {
          fd.set("lyrics", await lrcFile.text());
        } catch {
          /* ignore */
        }
      }
      try {
        const res = await fetch("/api/music/upload", { method: "POST", body: fd });
        const json = (await res.json()) as { ok: boolean; data?: { track: MusicTrackRow } };
        if (json.ok && json.data?.track) {
          imported++;
          newTracks.push(json.data.track);
        }
      } catch {
        /* continue */
      }
      setUploadProgress({ done: i + 1, total: audioFiles.length });
    }

    setUploadProgress(null);
    const lib = await fetchMusicLibraryAction();
    if (lib.ok && lib.data) {
      setFolders(lib.data.folders);
      setTracks(lib.data.tracks);
      if (!currentTrack && newTracks.length > 0) {
        playTrack(newTracks[0], lib.data.tracks);
      }
    }
    toast({
      title: `成功导入 ${imported} 首曲目`,
      description: imported < audioFiles.length ? `跳过 ${audioFiles.length - imported} 个不支持或过大文件` : undefined,
      variant: imported > 0 ? "success" : "error",
    });
  }

  function handleDragEnter(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current++;
    if (e.dataTransfer.types.includes("Files")) setDragActive(true);
  }
  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
  }
  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current--;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setDragActive(false);
    }
  }
  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);

    const items = e.dataTransfer.items;
    const collected: File[] = [];
    let droppedFolderName: string | undefined;

    if (items && items.length > 0) {
      const entries: FileSystemEntry[] = [];
      for (let i = 0; i < items.length; i++) {
        const entry = items[i].webkitGetAsEntry?.();
        if (entry) {
          if (entry.isDirectory && !droppedFolderName) droppedFolderName = entry.name;
          entries.push(entry);
        }
      }
      for (const entry of entries) {
        await collectFilesFromEntry(entry, collected);
      }
    }
    if (collected.length === 0 && e.dataTransfer.files.length > 0) {
      collected.push(...Array.from(e.dataTransfer.files));
    }
    if (collected.length > 0) {
      await handleUploadFiles(collected, droppedFolderName);
    }
  }

  function handlePlayAll(shuffled = false) {
    const pool = visibleTracks.length > 0 ? visibleTracks : tracks;
    if (pool.length === 0) return;
    if (shuffled && !shuffle) toggleShuffle();
    const start = shuffled ? pool[Math.floor(Math.random() * pool.length)] : pool[0];
    playTrack(start, pool);
    setActiveTab("stage");
  }

  function handlePrimaryTogglePlay() {
    if (!currentTrack && stageTrack) {
      playTrack(stageTrack, visibleTracks.length > 0 ? visibleTracks : tracks);
    } else {
      togglePlay();
    }
  }

  function cycleVizMode() {
    setVizMode((m) => (m === "wave" ? "bars" : m === "bars" ? "radial" : m === "radial" ? "off" : "wave"));
  }

  const vizLabel = vizMode === "wave" ? "声波" : vizMode === "bars" ? "频谱" : vizMode === "radial" ? "极光" : "关闭";

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(e) => void handleDrop(e)}
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
    >
      {/* ========== 全屏流光氛围背景（真实专辑封面超柔弥散 + 调色板光晕） ========== */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        {stageCoverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={stageCoverUrl}
            alt=""
            className="absolute inset-0 size-full scale-125 object-cover opacity-[0.22] blur-[90px] saturate-150 transition-all duration-1000"
          />
        )}
        <div
          className="music-aura-drift absolute -top-28 left-[8%] h-[58%] w-[52%] rounded-full opacity-[0.22] blur-[120px] transition-colors duration-1000"
          style={{ background: `radial-gradient(circle, ${c1}, transparent 70%)` }}
        />
        <div
          className="music-aura-drift absolute right-[4%] bottom-[6%] h-[54%] w-[48%] rounded-full opacity-[0.18] blur-[120px] transition-colors duration-1000"
          style={{
            background: `radial-gradient(circle, ${c2}, ${c3} 45%, transparent 72%)`,
            animationDelay: "-6s",
          }}
        />
        {/* 主题安全柔雾遮罩：确保深色/浅色/暖星云/樱花粉全部保持高可读对比度 */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, color-mix(in oklab, var(--tl-canvas) 66%, transparent) 0%, color-mix(in oklab, var(--tl-canvas) 76%, transparent) 60%, color-mix(in oklab, var(--tl-canvas) 88%, transparent) 100%)",
          }}
        />
      </div>

      {/* 全页面拖拽导入浮层 */}
      {dragActive && (
        <div className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-canvas/80 p-6 backdrop-blur-md">
          <div
            className="flex max-w-md flex-col items-center rounded-[24px] border-2 border-dashed px-10 py-12 text-center shadow-2xl"
            style={{
              borderColor: c1,
              background: `radial-gradient(circle at top, ${c1}22, var(--tl-surface-3) 70%)`,
            }}
          >
            <span
              className="flex size-16 items-center justify-center rounded-2xl text-white shadow-lg"
              style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
            >
              <FolderPlus size={28} strokeWidth={1.8} />
            </span>
            <p className="mt-4 text-[18px] font-semibold text-ink">松开以导入音乐文件夹</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">
              自动递归读取全部音频文件、内嵌专辑封面与同名 .lrc 歌词
            </p>
          </div>
        </div>
      )}

      {/* 上传进度浮条 */}
      {uploadProgress && (
        <div className="fixed right-5 bottom-24 z-50 flex items-center gap-3 rounded-[14px] border border-hairline-strong bg-surface-3/95 px-4 py-3 shadow-overlay backdrop-blur-xl">
          <Loader2 size={16} className="animate-spin text-accent" />
          <div>
            <p className="text-[12.5px] font-medium text-ink">
              正在导入音乐 {uploadProgress.done} / {uploadProgress.total}
            </p>
            <div className="mt-1.5 h-1.5 w-44 overflow-hidden rounded-full bg-surface-4">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                  background: `linear-gradient(90deg, ${c1}, ${c2})`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ========== 顶部悬浮极简导航栏 ========== */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2 sm:px-8">
        {/* 左侧：主流分段视图胶囊（正在播放 / 曲库 / 专辑） */}
        {tracks.length > 0 ? (
          <nav
            aria-label="音乐视图切换"
            className="flex items-center gap-1 rounded-full border border-hairline bg-surface/65 p-1 backdrop-blur-xl"
          >
            {(
              [
                { id: "stage", label: "正在播放", icon: Disc3 },
                { id: "library", label: `曲库 (${tracks.length})`, icon: ListMusic },
                { id: "albums", label: `专辑 (${albums.length})`, icon: LayoutGrid },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition-all duration-200",
                    active
                      ? "bg-surface-4 text-ink shadow-sm"
                      : "text-ink-subtle hover:text-ink",
                  )}
                >
                  <Icon size={13.5} strokeWidth={active ? 2 : 1.7} style={active ? { color: c1 } : undefined} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-serif text-[22px] font-semibold tracking-tight text-ink">留声</h1>
            <span className="text-[12.5px] text-ink-tertiary">本地无损音乐工作台</span>
          </div>
        )}

        {/* 右侧：轻量化投屏状态、文件夹管理与导入入口 */}
        <div className="flex items-center gap-2">
          {activeDlnaDevice && (
            <button
              type="button"
              onClick={() => void disconnectDlnaDevice()}
              title="点击断开小爱音箱投屏并切回本机"
              className="flex h-8.5 items-center gap-1.5 rounded-full border border-accent/45 bg-accent/15 px-3 text-[12px] font-medium text-ink backdrop-blur-xl transition-colors hover:bg-accent/25"
            >
              <span className="size-1.5 animate-pulse rounded-full" style={{ background: c1 }} />
              <span className="max-w-[140px] truncate">投屏中：{activeDlnaDevice.name}</span>
              <span className="text-[11px] opacity-65">×</span>
            </button>
          )}
          {activeLocalFolder && (
            <button
              type="button"
              disabled={Boolean(rescanningFolderId)}
              onClick={() => void handleRescanFolder(activeLocalFolder)}
              title={`重新扫描本地目录：${activeLocalFolder.dir_path}`}
              className="flex h-8.5 items-center gap-1.5 rounded-full border border-hairline bg-surface/60 px-3 text-[12px] font-medium text-ink-subtle backdrop-blur-xl transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                strokeWidth={1.75}
                className={rescanningFolderId === activeLocalFolder.id ? "animate-spin text-accent" : undefined}
              />
              <span className="hidden sm:inline">重新扫描</span>
            </button>
          )}
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setImportTab("manage");
                setImportOpen(true);
              }}
              className="flex h-8.5 items-center gap-1.5 rounded-full border border-hairline bg-surface/60 px-3 text-[12px] font-medium text-ink-subtle backdrop-blur-xl transition-colors hover:border-hairline-strong hover:text-ink"
            >
              <FolderOpen size={13.5} strokeWidth={1.75} />
              <span className="hidden sm:inline">文件夹 ({folders.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setImportTab("local");
              setImportOpen(true);
            }}
            className="flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium text-white shadow-sm transition-all hover:brightness-110 active:scale-[0.98]"
            style={{
              background: `linear-gradient(135deg, ${c1}, ${c2})`,
              boxShadow: `0 6px 20px -6px ${c1}88`,
            }}
          >
            <FolderPlus size={14} strokeWidth={1.9} />
            <span>关联文件夹</span>
          </button>
        </div>
      </header>

      {/* ========== 主内容区（空态 / 正在播放大舞台 / 曲库 / 专辑墙） ========== */}
      {tracks.length === 0 ? (
        <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8">
          <div className="mx-auto grid w-full max-w-4xl grid-cols-1 items-center gap-10 md:grid-cols-2">
            <div className="flex justify-center">
              <VinylTurntable
                track={null}
                isPlaying={false}
                palette={stagePalette}
                mode="vinyl"
                size="lg"
                onTogglePlay={() => {
                  setImportTab("local");
                  setImportOpen(true);
                }}
              />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[11.5px] font-medium text-accent">
                <Sparkles size={12} />
                墨池 · 本地 Hi-Fi 留声机
              </span>
              <h2 className="mt-4 font-serif text-[28px] leading-snug font-semibold text-ink">
                把你的本地音乐文件夹，搬进静谧书房
              </h2>
              <p className="mt-3 text-[13.5px] leading-relaxed text-ink-subtle">
                支持 MP3、FLAC、WAV、M4A、OGG、OPUS 无损直出，播放时自动同步下载歌词与识别内嵌封面。切换到笔记或任务时，音乐在底部黑胶胶囊中持续伴奏。
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setImportTab("local");
                    setImportOpen(true);
                  }}
                  className="flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-medium text-white shadow-md transition-all hover:brightness-110"
                  style={{
                    background: `linear-gradient(135deg, ${c1}, ${c2})`,
                    boxShadow: `0 10px 26px -8px ${c1}99`,
                  }}
                >
                  <FolderPlus size={16} strokeWidth={1.9} />
                  关联本地音乐文件夹
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportTab("upload");
                    setImportOpen(true);
                  }}
                  className="flex h-10 items-center gap-2 rounded-full border border-hairline-strong bg-surface/65 px-4 text-[13px] font-medium text-ink-muted backdrop-blur-md transition-colors hover:border-accent/55 hover:text-ink"
                >
                  <FolderOpen size={15} strokeWidth={1.75} />
                  拖放或上传文件夹
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="relative z-10 min-h-0 flex-1 overflow-hidden">
            {/* ==================== 视图 1：正在播放大舞台（绝对视觉主角！） ==================== */}
            {activeTab === "stage" && stageTrack && (
              <div className="mx-auto grid h-full max-w-[1260px] grid-cols-1 items-center gap-6 px-6 py-4 sm:px-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-12 xl:gap-16">
                {/* 左半壁：博物馆级黑胶唱盘 / 3D 专辑大封面 + 曲目标题信息 */}
                <div className="flex h-full min-h-0 flex-col items-center justify-center">
                  {mobileShowLyrics ? (
                    <div className="h-[340px] w-full max-w-md lg:hidden">
                      <LyricsStage
                        lyrics={stageTrack.lyrics}
                        currentTime={currentTrack ? currentTime : 0}
                        palette={stagePalette}
                        onSeek={(sec) => {
                          if (!currentTrack && stageTrack) {
                            playTrack(stageTrack, visibleTracks.length > 0 ? visibleTracks : tracks);
                            window.setTimeout(() => seek(sec), 180);
                          } else {
                            seek(sec);
                          }
                        }}
                        onEditLyrics={() => setEditingTrack(stageTrack)}
                        onFetchLyrics={() => void fetchLyricsForTrack(stageTrack, { force: true })}
                        fetching={fetchingLyricsTrackId === stageTrack.id}
                        align="center"
                      />
                    </div>
                  ) : null}

                  <div className={cn(mobileShowLyrics && "hidden lg:block")}>
                    <VinylTurntable
                      track={stageTrack}
                      isPlaying={Boolean(currentTrack && isPlaying)}
                      palette={stagePalette}
                      mode={artMode}
                      size="lg"
                      onTogglePlay={handlePrimaryTogglePlay}
                    />
                  </div>

                  {/* 简洁黑胶/封面形态切换 + 曲目标题 */}
                  <div className="mt-5 flex w-full max-w-[380px] flex-col items-center text-center">
                    <div className="mb-3 inline-flex items-center gap-0.5 rounded-full border border-hairline bg-surface/55 p-0.5 backdrop-blur-md">
                      <button
                        type="button"
                        onClick={() => {
                          setArtMode("vinyl");
                          setMobileShowLyrics(false);
                        }}
                        className={cn(
                          "flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors",
                          !mobileShowLyrics && artMode === "vinyl"
                            ? "bg-surface-4 text-ink"
                            : "text-ink-tertiary hover:text-ink",
                        )}
                      >
                        <Disc3 size={11.5} />
                        黑胶唱盘
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setArtMode("cover");
                          setMobileShowLyrics(false);
                        }}
                        className={cn(
                          "flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors",
                          !mobileShowLyrics && artMode === "cover"
                            ? "bg-surface-4 text-ink"
                            : "text-ink-tertiary hover:text-ink",
                        )}
                      >
                        <ImageIcon size={11.5} />
                        3D 封面
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileShowLyrics(true)}
                        className={cn(
                          "flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors lg:hidden",
                          mobileShowLyrics ? "bg-surface-4 text-ink" : "text-ink-tertiary hover:text-ink",
                        )}
                      >
                        <AudioLines size={11.5} />
                        歌词
                      </button>
                    </div>

                    <div className="flex max-w-full items-center justify-center gap-2">
                      <h2 className="truncate font-serif text-[26px] leading-tight font-semibold tracking-tight text-ink sm:text-[30px]">
                        {stageTrack.title}
                      </h2>
                    </div>

                    <p className="mt-1.5 flex max-w-full flex-wrap items-center justify-center gap-2 text-[14px] text-ink-subtle">
                      <span className="truncate font-medium text-ink-muted">
                        {stageTrack.artist || "未知艺术家"}
                      </span>
                      {stageTrack.album && (
                        <>
                          <span className="opacity-40">·</span>
                          <span className="truncate">{stageTrack.album}</span>
                        </>
                      )}
                      {stageTrack.format && (
                        <span
                          className="rounded-full border px-2 py-[1px] font-mono text-[10px] font-semibold tracking-wider"
                          style={{
                            borderColor: `${c1}55`,
                            background: `${c1}18`,
                            color: c1,
                          }}
                        >
                          {stageTrack.format}
                        </span>
                      )}
                    </p>

                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => void handleToggleFavorite(stageTrack, e)}
                        className={cn(
                          "flex h-8 items-center gap-1.5 rounded-full border border-hairline bg-surface/55 px-3 text-[12px] font-medium backdrop-blur-md transition-all hover:border-hairline-strong",
                          stageTrack.favorite === 1 ? "text-rose-500" : "text-ink-subtle hover:text-ink",
                        )}
                      >
                        <Heart
                          size={13.5}
                          strokeWidth={1.85}
                          fill={stageTrack.favorite === 1 ? "currentColor" : "none"}
                        />
                        {stageTrack.favorite === 1 ? "已收藏" : "喜欢"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTrack(stageTrack)}
                        className="flex h-8 items-center gap-1.5 rounded-full border border-hairline bg-surface/55 px-3 text-[12px] font-medium text-ink-subtle backdrop-blur-md transition-colors hover:border-hairline-strong hover:text-ink"
                      >
                        <Pencil size={12.5} />
                        信息与歌词
                      </button>
                    </div>
                  </div>
                </div>

                {/* 右半壁：大字影院同步歌词 / 极简半透明待播队列 */}
                <div className="hidden h-full min-h-0 flex-col lg:flex">
                  {/* 右侧极简切换标签 */}
                  <div className="mb-2 flex shrink-0 items-center justify-between">
                    <div className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface/50 p-0.5 backdrop-blur-md">
                      <button
                        type="button"
                        onClick={() => setRightPanel("lyrics")}
                        className={cn(
                          "flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-all",
                          rightPanel === "lyrics" ? "bg-surface-4 text-ink shadow-xs" : "text-ink-subtle hover:text-ink",
                        )}
                      >
                        <AudioLines size={12.5} style={rightPanel === "lyrics" ? { color: c1 } : undefined} />
                        同步歌词
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightPanel("queue")}
                        className={cn(
                          "flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-all",
                          rightPanel === "queue" ? "bg-surface-4 text-ink shadow-xs" : "text-ink-subtle hover:text-ink",
                        )}
                      >
                        <ListMusic size={12.5} style={rightPanel === "queue" ? { color: c1 } : undefined} />
                        待播队列 · {visibleTracks.length}
                      </button>
                    </div>
                  </div>

                  {/* 右侧主体：铺满整个高度，大气舒展 */}
                  <div className="min-h-0 flex-1">
                    {rightPanel === "lyrics" ? (
                      <LyricsStage
                        lyrics={stageTrack.lyrics}
                        currentTime={currentTrack ? currentTime : 0}
                        palette={stagePalette}
                        onSeek={(sec) => {
                          if (!currentTrack && stageTrack) {
                            playTrack(stageTrack, visibleTracks.length > 0 ? visibleTracks : tracks);
                            window.setTimeout(() => seek(sec), 180);
                          } else {
                            seek(sec);
                          }
                        }}
                        onEditLyrics={() => setEditingTrack(stageTrack)}
                        onFetchLyrics={() => void fetchLyricsForTrack(stageTrack, { force: true })}
                        fetching={fetchingLyricsTrackId === stageTrack.id}
                        align="left"
                      />
                    ) : (
                      <div className="h-full overflow-y-auto pr-1">
                        <div className="flex flex-col gap-1 py-2">
                          {visibleTracks.map((track, idx) => {
                            const active = currentTrack?.id === track.id;
                            const playingThis = active && isPlaying;
                            const cover = musicCoverHref(track.cover_path);
                            const pal = resolveTrackPalette(track);
                            return (
                              <div
                                key={track.id}
                                onClick={() => {
                                  if (active) togglePlay();
                                  else playTrack(track, visibleTracks);
                                }}
                                className={cn(
                                  "group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-all duration-150",
                                  active
                                    ? "bg-surface/85 shadow-sm ring-1 ring-hairline-strong backdrop-blur-md"
                                    : "hover:bg-surface/50",
                                )}
                              >
                                <div className="flex w-5 shrink-0 items-center justify-center">
                                  {playingThis ? (
                                    <span aria-hidden className="flex h-3.5 items-end gap-[2px]">
                                      <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c1, animationDelay: "0ms" }} />
                                      <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c2, animationDelay: "160ms" }} />
                                      <span className="music-eq-bar w-[2px] rounded-full" style={{ background: c1, animationDelay: "320ms" }} />
                                    </span>
                                  ) : (
                                    <>
                                      <span className="font-mono text-[11px] tabular-nums text-ink-tertiary group-hover:hidden">
                                        {String(idx + 1).padStart(2, "0")}
                                      </span>
                                      <Play size={12.5} fill="currentColor" className="hidden text-ink group-hover:block" />
                                    </>
                                  )}
                                </div>

                                <div
                                  className="size-9 shrink-0 overflow-hidden rounded-lg border border-white/10"
                                  style={{ background: cover ? undefined : `linear-gradient(135deg, ${pal[0]}, ${pal[1]})` }}
                                >
                                  {cover ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
                                  ) : (
                                    <div className="flex size-full items-center justify-center text-white/90">
                                      <Disc3 size={15} strokeWidth={1.6} />
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p
                                    className="truncate text-[13.5px] font-medium text-ink"
                                    style={active ? { color: c1 } : undefined}
                                  >
                                    {track.title}
                                  </p>
                                  <p className="truncate text-[11.5px] text-ink-subtle">
                                    {track.artist || "未知艺术家"}
                                  </p>
                                </div>

                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-tertiary">
                                  {formatDuration(track.duration)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 视图 2：轻盈通透曲库列表 ==================== */}
            {activeTab === "library" && (
              <div className="h-full overflow-y-auto px-5 py-3 sm:px-8">
                <div className="mx-auto max-w-[1160px] pb-6">
                  {/* 筛选与搜索工具条（轻磨砂，无重框） */}
                  <div className="mb-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <FilterPill
                        active={filter === "all" && selectedAlbum === null}
                        onClick={() => {
                          setFilter("all");
                          setSelectedAlbum(null);
                        }}
                        label={`全部 (${tracks.length})`}
                      />
                      <FilterPill
                        active={filter === "favorites"}
                        onClick={() => {
                          setFilter("favorites");
                          setSelectedAlbum(null);
                        }}
                        icon={
                          <Heart
                            size={12}
                            className={filter === "favorites" ? "text-rose-500" : undefined}
                            fill={filter === "favorites" ? "currentColor" : "none"}
                          />
                        }
                        label={`红心收藏 (${favCount})`}
                      />
                      {folders.map((folder) => (
                        <FilterPill
                          key={folder.id}
                          active={filter === folder.id}
                          onClick={() => {
                            setFilter(folder.id);
                            setSelectedAlbum(null);
                          }}
                          icon={
                            folder.source_type === "local" ? (
                              <HardDrive size={12} />
                            ) : (
                              <FolderOpen size={12} />
                            )
                          }
                          title={
                            folder.source_type === "local"
                              ? `已关联本地目录：${folder.dir_path}`
                              : "已上传托管目录"
                          }
                          label={`${folder.name} (${folder.track_count})`}
                        />
                      ))}
                      {selectedAlbum && (
                        <button
                          type="button"
                          onClick={() => setSelectedAlbum(null)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-3 text-[12px] font-medium text-accent"
                        >
                          专辑：{selectedAlbum} ×
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-[200px] flex-1 max-w-md">
                        <Search
                          size={14}
                          strokeWidth={1.75}
                          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-tertiary"
                        />
                        <input
                          type="search"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="搜索歌名、歌手、专辑或格式…"
                          className="h-9 w-full rounded-full border border-hairline bg-surface/65 pr-4 pl-9 text-[13px] text-ink backdrop-blur-md outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent"
                        />
                      </div>

                      <select
                        aria-label="排序方式"
                        value={sortMode}
                        onChange={(e) => setSortMode(e.target.value as SortMode)}
                        className="h-9 rounded-full border border-hairline bg-surface/65 px-3 text-[12.5px] text-ink-muted backdrop-blur-md outline-none focus:border-accent"
                      >
                        <option value="default">默认顺序</option>
                        <option value="title">按歌名</option>
                        <option value="artist">按歌手</option>
                        <option value="plays">按常听</option>
                        <option value="recent">最新导入</option>
                      </select>

                      <div className="flex-1" />

                      <button
                        type="button"
                        disabled={visibleTracks.length === 0}
                        onClick={() => handlePlayAll(false)}
                        className="flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium text-white shadow-sm transition-all hover:brightness-110 disabled:opacity-40"
                        style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
                      >
                        <Play size={13} fill="currentColor" />
                        播放全部
                      </button>
                      <button
                        type="button"
                        disabled={visibleTracks.length === 0}
                        onClick={() => handlePlayAll(true)}
                        className="flex h-9 items-center gap-1.5 rounded-full border border-hairline bg-surface/65 px-3.5 text-[12.5px] text-ink-muted backdrop-blur-md transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-40"
                      >
                        <Radio size={13.5} />
                        随机漫游
                      </button>
                    </div>
                  </div>

                  {/* 无边框通透列表 */}
                  {visibleTracks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                      <Music2 size={30} strokeWidth={1.4} className="text-ink-tertiary" />
                      <p className="mt-3 text-[14px] font-medium text-ink-muted">当前筛选下没有曲目</p>
                    </div>
                  ) : (
                    <div>
                      <div className="grid grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1fr)_64px_64px_92px] items-center gap-3 border-b border-hairline px-3 pb-2 text-[11px] font-medium tracking-wider text-ink-tertiary uppercase">
                        <span className="text-center">#</span>
                        <span>曲目</span>
                        <span className="hidden md:block">专辑</span>
                        <span className="hidden text-center sm:block">格式</span>
                        <span className="text-right">时长</span>
                        <span />
                      </div>

                      <div className="mt-1 flex flex-col gap-0.5">
                        {visibleTracks.map((track, idx) => {
                          const active = currentTrack?.id === track.id;
                          const playingThis = active && isPlaying;
                          const cover = musicCoverHref(track.cover_path);
                          const pal = resolveTrackPalette(track);

                          return (
                            <div
                              key={track.id}
                              onClick={() => {
                                if (active) togglePlay();
                                else playTrack(track, visibleTracks);
                              }}
                              className={cn(
                                "group grid cursor-pointer grid-cols-[36px_minmax(0,1fr)_64px_92px] items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-150 sm:grid-cols-[36px_minmax(0,1.6fr)_64px_64px_92px] md:grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1fr)_64px_64px_92px]",
                                active
                                  ? "bg-surface/80 shadow-xs ring-1 ring-hairline-strong backdrop-blur-md"
                                  : "hover:bg-surface/55",
                              )}
                            >
                              <div className="flex items-center justify-center">
                                {playingThis ? (
                                  <span aria-hidden className="flex h-3.5 items-end gap-[2.5px]">
                                    <span className="music-eq-bar w-[2.5px] rounded-full" style={{ background: c1, animationDelay: "0ms" }} />
                                    <span className="music-eq-bar w-[2.5px] rounded-full" style={{ background: c2, animationDelay: "160ms" }} />
                                    <span className="music-eq-bar w-[2.5px] rounded-full" style={{ background: c1, animationDelay: "320ms" }} />
                                  </span>
                                ) : (
                                  <>
                                    <span className="font-mono text-[12px] tabular-nums text-ink-tertiary group-hover:hidden">
                                      {String(idx + 1).padStart(2, "0")}
                                    </span>
                                    <Play size={14} fill="currentColor" className="hidden text-ink group-hover:block" />
                                  </>
                                )}
                              </div>

                              <div className="flex min-w-0 items-center gap-3">
                                <div
                                  className="size-10 shrink-0 overflow-hidden rounded-lg border border-white/10 shadow-xs"
                                  style={{ background: cover ? undefined : `linear-gradient(135deg, ${pal[0]}, ${pal[1]})` }}
                                >
                                  {cover ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
                                  ) : (
                                    <div className="flex size-full items-center justify-center text-white/90">
                                      <Disc3 size={16} strokeWidth={1.6} />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p
                                    className="truncate text-[14px] font-medium text-ink"
                                    style={active ? { color: c1 } : undefined}
                                  >
                                    {track.title}
                                  </p>
                                  <p className="truncate text-[12px] text-ink-subtle">
                                    {track.artist || "未知艺术家"}
                                  </p>
                                </div>
                              </div>

                              <p className="hidden truncate text-[12.5px] text-ink-subtle md:block">
                                {track.album || "—"}
                              </p>

                              <div className="hidden justify-center sm:flex">
                                <span className="rounded-full border border-hairline bg-surface-2/80 px-2 py-0.5 font-mono text-[10px] font-medium text-ink-tertiary">
                                  {track.format || "AUDIO"}
                                </span>
                              </div>

                              <span className="text-right font-mono text-[12px] tabular-nums text-ink-tertiary">
                                {formatDuration(track.duration)}
                              </span>

                              <div className="flex items-center justify-end gap-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => void handleToggleFavorite(track, e)}
                                  aria-label={track.favorite === 1 ? "取消红心" : "加入红心"}
                                  className={cn(
                                    "flex size-7 items-center justify-center rounded-full transition-all hover:bg-surface-3",
                                    track.favorite === 1
                                      ? "text-rose-500 opacity-100"
                                      : "text-ink-tertiary opacity-0 group-hover:opacity-100 hover:text-ink",
                                  )}
                                >
                                  <Heart size={13.5} fill={track.favorite === 1 ? "currentColor" : "none"} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingTrack(track);
                                  }}
                                  aria-label="编辑"
                                  className="flex size-7 items-center justify-center rounded-full text-ink-tertiary opacity-0 transition-all group-hover:opacity-100 hover:bg-surface-3 hover:text-ink"
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => void handleDeleteTrack(track, e)}
                                  aria-label="移除"
                                  className="flex size-7 items-center justify-center rounded-full text-ink-tertiary opacity-0 transition-all group-hover:opacity-100 hover:bg-error/15 hover:text-error"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== 视图 3：黑胶专辑陈列墙 ==================== */}
            {activeTab === "albums" && (
              <div className="h-full overflow-y-auto px-5 py-4 sm:px-8">
                <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-6 pb-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {albums.map((album) => {
                    const cover = musicCoverHref(album.cover);
                    const pal = resolveTrackPalette(album.lead);
                    const isFetchingCover = fetchingAlbums.has(album.name);
                    const isAlbumPlaying = Boolean(
                      currentTrack && isPlaying && album.tracks.some((t) => t.id === currentTrack.id),
                    );
                    return (
                      <div
                        key={album.name}
                        onClick={() => {
                          setSelectedAlbum(album.name);
                          setActiveTab("library");
                        }}
                        className="group relative cursor-pointer transition-transform duration-300 hover:-translate-y-1"
                      >
                        <div className="relative mb-3 pr-5">
                          <div
                            aria-hidden
                            className={cn(
                              "pointer-events-none absolute top-[6%] right-0 aspect-square w-[84%] rounded-full shadow-xl transition-transform duration-500 ease-out",
                              isAlbumPlaying
                                ? "translate-x-1 rotate-45"
                                : "-translate-x-5 group-hover:translate-x-0.5 group-hover:rotate-45",
                            )}
                            style={{
                              background:
                                "repeating-radial-gradient(circle at center, #121318 0px, #121318 2px, #212430 2.6px, #0f1016 4px)",
                            }}
                          >
                            <span
                              className="absolute inset-[34%] overflow-hidden rounded-full border-2 border-black/65"
                              style={{ background: cover ? undefined : `linear-gradient(135deg, ${pal[0]}, ${pal[1]})` }}
                            >
                              {cover && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={cover} alt="" className="size-full object-cover opacity-85" />
                              )}
                            </span>
                          </div>

                          <div className="relative aspect-square w-full overflow-hidden rounded-[16px] border border-white/10 shadow-lg">
                            {cover ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={cover}
                                alt={album.name}
                                className="size-full animate-fade-in object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            ) : (
                              <div
                                className="flex size-full flex-col items-center justify-center p-4 text-white"
                                style={{ background: `linear-gradient(135deg, ${pal[0]}, ${pal[1]} 65%, #12141a)` }}
                              >
                                {isFetchingCover ? (
                                  <>
                                    <Loader2 size={28} className="animate-spin opacity-90" />
                                    <span className="mt-2 rounded-full bg-black/30 px-2.5 py-0.5 text-[10.5px] font-medium backdrop-blur-sm">
                                      下载高清封面…
                                    </span>
                                  </>
                                ) : (
                                  <Disc3 size={38} strokeWidth={1.35} className="opacity-85" />
                                )}
                              </div>
                            )}

                            {/* 右上角：手动刷新真实封面 */}
                            <button
                              type="button"
                              disabled={isFetchingCover}
                              title="重新联网匹配高清封面"
                              aria-label={`刷新专辑 ${album.name} 的封面`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void downloadAlbumCover(album, { force: true, silent: false });
                              }}
                              className="absolute top-2.5 right-2.5 flex size-7 items-center justify-center rounded-full bg-black/45 text-white/90 opacity-0 backdrop-blur-md transition-all group-hover:opacity-100 hover:bg-black/70 disabled:opacity-70"
                            >
                              <RefreshCw size={12.5} className={isFetchingCover ? "animate-spin" : undefined} />
                            </button>

                            <button
                              type="button"
                              aria-label={`播放专辑 ${album.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                playTrack(album.tracks[0], album.tracks);
                                setActiveTab("stage");
                              }}
                              className="absolute right-3 bottom-3 flex size-11 translate-y-2 items-center justify-center rounded-full text-white opacity-0 shadow-xl transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 hover:scale-105"
                              style={{ background: `linear-gradient(135deg, ${pal[0]}, ${pal[1]})` }}
                            >
                              <Play size={17} fill="currentColor" className="translate-x-[1px]" />
                            </button>
                          </div>
                        </div>

                        <p className="truncate text-[14px] font-semibold text-ink">{album.name}</p>
                        <p className="mt-0.5 flex items-center justify-between gap-2 text-[12px] text-ink-subtle">
                          <span className="truncate">{album.artist}</span>
                          <span className="shrink-0 font-mono text-[11px] text-ink-tertiary">
                            {album.tracks.length} 首
                          </span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ========== 底部全宽 Hi-Fi 控制台（Apple Music / 网易云桌面级停靠底栏） ========== */}
          <footer className="relative z-20 shrink-0 border-t border-hairline bg-surface/72 backdrop-blur-2xl">
            {/* 无边框地平线声波可视化（柔和贴合在控台上方边缘） */}
            {vizMode !== "off" && (
              <div className="pointer-events-none absolute inset-x-0 -top-9 h-9 overflow-hidden opacity-85">
                <AudioVisualizer style={vizMode} height={36} />
              </div>
            )}

            {/* 顶部全宽极细磁吸进度条 */}
            <div className="px-4 pt-1 sm:px-6">
              <WaveformScrubber
                trackId={stageTrack?.id ?? "idle"}
                currentTime={currentTrack ? currentTime : 0}
                duration={currentTrack ? duration : stageTrack?.duration ?? 0}
                palette={stagePalette}
                variant="slim"
                onSeek={(sec) => {
                  if (!currentTrack && stageTrack) {
                    playTrack(stageTrack, visibleTracks.length > 0 ? visibleTracks : tracks);
                    window.setTimeout(() => seek(sec), 180);
                  } else {
                    seek(sec);
                  }
                }}
              />
            </div>

            {/* 三段均衡主控行 */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 pt-1 pb-3.5 sm:px-6">
              {/* 左区：当前曲目迷你封面 + 标题 + 时间 */}
              <div className="flex min-w-0 items-center gap-3">
                {stageTrack && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab(activeTab === "stage" ? "library" : "stage")}
                      title={activeTab === "stage" ? "查看曲库列表" : "回到正在播放舞台"}
                      className="group relative size-11 shrink-0 overflow-hidden rounded-[10px] border border-white/10 shadow-md transition-transform hover:scale-105"
                      style={{ background: stageCoverUrl ? undefined : `linear-gradient(135deg, ${c1}, ${c2})` }}
                    >
                      {stageCoverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={stageCoverUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <div className="flex size-full items-center justify-center text-white/90">
                          <Disc3 size={18} strokeWidth={1.6} />
                        </div>
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveTab("stage")}
                          className="truncate text-left text-[13.5px] font-semibold text-ink hover:underline"
                        >
                          {stageTrack.title}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => void handleToggleFavorite(stageTrack, e)}
                          aria-label={stageTrack.favorite === 1 ? "取消喜欢" : "喜欢"}
                          className={cn(
                            "shrink-0 transition-transform active:scale-90",
                            stageTrack.favorite === 1 ? "text-rose-500" : "text-ink-tertiary hover:text-ink",
                          )}
                        >
                          <Heart size={13.5} fill={stageTrack.favorite === 1 ? "currentColor" : "none"} />
                        </button>
                      </div>
                      <p className="flex items-center gap-2 truncate text-[11.5px] text-ink-subtle">
                        <span className="truncate">{stageTrack.artist || "未知艺术家"}</span>
                        <span className="hidden shrink-0 font-mono text-[11px] tabular-nums text-ink-tertiary sm:inline">
                          {formatDuration(currentTrack ? currentTime : 0)} /{" "}
                          {formatDuration(currentTrack ? duration : stageTrack.duration)}
                        </span>
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* 中区：黄金居中主控键 */}
              <div className="flex items-center gap-2 sm:gap-3.5">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="随机播放"
                  title={shuffle ? "随机播放：开" : "随机播放：关"}
                  className={cn(
                    "hidden size-8 items-center justify-center rounded-full transition-colors sm:flex",
                    shuffle ? "bg-surface-4 text-accent" : "text-ink-tertiary hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Shuffle size={15} strokeWidth={1.8} />
                </button>

                <button
                  type="button"
                  onClick={prevTrack}
                  aria-label="上一首"
                  className="flex size-9 items-center justify-center rounded-full text-ink-muted transition-all hover:bg-surface-2 hover:text-ink active:scale-95"
                >
                  <SkipBack size={18} strokeWidth={1.9} />
                </button>

                <button
                  type="button"
                  onClick={handlePrimaryTogglePlay}
                  aria-label={isPlaying ? "暂停" : "播放"}
                  className="flex size-11 items-center justify-center rounded-full text-white transition-all duration-150 hover:scale-105 active:scale-95"
                  style={{
                    background: `linear-gradient(135deg, ${c1}, ${c2})`,
                    boxShadow: `0 8px 22px -5px ${c1}aa, inset 0 1px 1px rgba(255,255,255,0.35)`,
                  }}
                >
                  {isLoading ? (
                    <Loader2 size={19} className="animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={19} strokeWidth={2.2} fill="currentColor" />
                  ) : (
                    <Play size={19} strokeWidth={2.2} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="下一首"
                  className="flex size-9 items-center justify-center rounded-full text-ink-muted transition-all hover:bg-surface-2 hover:text-ink active:scale-95"
                >
                  <SkipForward size={18} strokeWidth={1.9} />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label="循环模式"
                  title={repeat === "all" ? "列表循环" : repeat === "one" ? "单曲循环" : "顺序播放"}
                  className={cn(
                    "hidden size-8 items-center justify-center rounded-full transition-colors sm:flex",
                    repeat !== "off" ? "bg-surface-4 text-accent" : "text-ink-tertiary hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {repeat === "one" ? <Repeat1 size={15.5} strokeWidth={1.85} /> : <Repeat size={15} strokeWidth={1.8} />}
                </button>
              </div>

              {/* 右区：声波 / EQ / 倍速 / 音量 / 队列 / 全屏 */}
              <div className="flex items-center justify-end gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={cycleVizMode}
                  title={`实时声波效果：${vizLabel}（点击切换）`}
                  className={cn(
                    "hidden h-7.5 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors md:flex",
                    vizMode !== "off"
                      ? "border-hairline-strong bg-surface-2/80 text-ink-muted hover:text-ink"
                      : "border-hairline bg-transparent text-ink-tertiary hover:text-ink",
                  )}
                >
                  <Activity size={12} style={vizMode !== "off" ? { color: c1 } : undefined} />
                  <span>{vizLabel}</span>
                </button>

                {/* EQ 均衡器弹窗 */}
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      title={`声场均衡器：${activeEq.label}`}
                      className={cn(
                        "hidden h-7.5 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors xl:flex",
                        eqPreset !== "flat"
                          ? "border-accent/45 bg-accent/15 text-accent"
                          : "border-hairline bg-surface-2/70 text-ink-subtle hover:border-hairline-strong hover:text-ink",
                      )}
                    >
                      <Sliders size={12} />
                      <span>{activeEq.label}</span>
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      side="top"
                      align="end"
                      sideOffset={10}
                      className="z-50 w-56 animate-panel-in rounded-[14px] border border-hairline-strong bg-surface-3 p-2 shadow-overlay outline-none"
                    >
                      <p className="px-2 py-1 text-[11px] font-semibold tracking-wide text-ink-tertiary uppercase">
                        声场均衡器 (Web Audio EQ)
                      </p>
                      <div className="mt-1 flex flex-col gap-0.5">
                        {EQ_PRESETS.map((preset) => {
                          const selected = preset.id === eqPreset;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setEqPreset(preset.id)}
                              className={cn(
                                "flex items-center justify-between rounded-btn px-2.5 py-2 text-left transition-colors",
                                selected ? "bg-surface-4 text-ink" : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
                              )}
                            >
                              <div>
                                <p className="text-[12.5px] font-medium">{preset.label}</p>
                                <p className="text-[10.5px] text-ink-tertiary">{preset.subtitle}</p>
                              </div>
                              <span className={cn("size-2 rounded-full", selected ? "bg-accent" : "bg-transparent")} />
                            </button>
                          );
                        })}
                      </div>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>

                {/* 倍速 */}
                <button
                  type="button"
                  onClick={() => {
                    const idx = SPEED_STEPS.indexOf(playbackRate as (typeof SPEED_STEPS)[number]);
                    setPlaybackRate(SPEED_STEPS[(idx + 1) % SPEED_STEPS.length]);
                  }}
                  title="切换播放速度"
                  className="hidden h-7.5 rounded-full border border-hairline bg-surface-2/70 px-2 font-mono text-[11px] tabular-nums text-ink-subtle transition-colors hover:text-ink lg:inline-flex lg:items-center"
                >
                  {playbackRate}x
                </button>

                {/* 音量滑块 */}
                <div className="hidden items-center gap-1.5 md:flex">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? "取消静音" : "静音"}
                    className="flex size-7.5 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="音量"
                    className="music-range h-1 w-20 cursor-pointer appearance-none rounded-full bg-surface-4"
                    style={{ accentColor: c1 }}
                  />
                </div>

                {/* 音箱输出 & 小爱音箱 DLNA 投屏 */}
                <OutputDevicePopover accentColor={c1} />

                {/* 队列切换按钮 */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab !== "stage") {
                      setActiveTab("stage");
                      setRightPanel("queue");
                    } else {
                      setRightPanel((p) => (p === "queue" ? "lyrics" : "queue"));
                    }
                  }}
                  title="切换同步歌词 / 待播队列"
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full transition-colors",
                    activeTab === "stage" && rightPanel === "queue"
                      ? "bg-surface-4 text-accent"
                      : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <ListMusic size={15.5} />
                </button>

                {/* 全屏沉浸剧场 */}
                <button
                  type="button"
                  onClick={() => setImmersive(true)}
                  title="进入全屏沉浸剧场 (F)"
                  className="flex size-8 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <Maximize2 size={14.5} />
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* ========== 全屏影院沉浸模式 ========== */}
      {immersive && stageTrack && (
        <div className="fixed inset-0 z-50 flex animate-fade-in flex-col overflow-hidden bg-canvas">
          {/* 沉浸态巨幅模糊专辑光场 */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {stageCoverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={stageCoverUrl}
                alt=""
                className="absolute inset-0 size-full scale-125 object-cover opacity-30 blur-[110px] saturate-150 transition-all duration-1000"
              />
            )}
            <div
              className="music-aura-drift absolute -top-24 -left-24 h-[64vh] w-[64vw] rounded-full opacity-35 blur-[130px] transition-colors duration-1000"
              style={{ background: `radial-gradient(circle, ${c1}, transparent 68%)` }}
            />
            <div
              className="music-aura-drift absolute -right-24 -bottom-24 h-[62vh] w-[62vw] rounded-full opacity-30 blur-[130px] transition-colors duration-1000"
              style={{
                background: `radial-gradient(circle, ${c2}, ${c3} 45%, transparent 72%)`,
                animationDelay: "-6s",
              }}
            />
            <div
              className="absolute inset-0"
              style={{ background: "color-mix(in oklab, var(--tl-canvas) 62%, transparent)" }}
            />
          </div>

          {/* 沉浸顶栏 */}
          <div className="relative z-10 flex items-center justify-between px-6 py-5 sm:px-10">
            <div className="flex items-center gap-2.5">
              <span className="flex size-7 items-center justify-center rounded-lg bg-accent font-serif text-[13px] font-semibold text-white shadow">
                墨
              </span>
              <span className="text-[13px] font-medium text-ink-muted">留声 · 沉浸剧场</span>
              {stageTrack.format && (
                <span className="rounded-full border border-hairline bg-surface/60 px-2.5 py-0.5 font-mono text-[10.5px] text-ink-tertiary">
                  {stageTrack.format}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setArtMode((m) => (m === "cover" ? "vinyl" : "cover"))}
                className="flex h-8 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface/65 px-3 text-[12px] text-ink-muted backdrop-blur-md transition-colors hover:text-ink"
              >
                {artMode === "cover" ? <Disc3 size={13.5} /> : <ImageIcon size={13.5} />}
                {artMode === "cover" ? "黑胶唱盘" : "3D 封面"}
              </button>
              <button
                type="button"
                onClick={() => setImmersive(false)}
                className="flex h-8 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface/65 px-3 text-[12px] text-ink-muted backdrop-blur-md transition-colors hover:text-ink"
              >
                <Minimize2 size={13.5} />
                退出 (Esc)
              </button>
            </div>
          </div>

          {/* 沉浸主体：左大唱盘 + 右影院歌词 */}
          <div className="relative z-10 mx-auto grid min-h-0 w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-6 lg:grid-cols-2 lg:px-12">
            <div className="flex flex-col items-center">
              <VinylTurntable
                track={stageTrack}
                isPlaying={isPlaying}
                palette={stagePalette}
                mode={artMode}
                size="xl"
                onTogglePlay={handlePrimaryTogglePlay}
              />
              <div className="mt-6 text-center">
                <h2 className="font-serif text-[30px] font-semibold tracking-tight text-ink">
                  {stageTrack.title}
                </h2>
                <p className="mt-1.5 text-[15px] text-ink-subtle">
                  {[stageTrack.artist || "未知艺术家", stageTrack.album].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>

            <div className="hidden h-full min-h-0 lg:block">
              <LyricsStage
                lyrics={stageTrack.lyrics}
                currentTime={currentTime}
                palette={stagePalette}
                onSeek={seek}
                onEditLyrics={() => setEditingTrack(stageTrack)}
                onFetchLyrics={() => void fetchLyricsForTrack(stageTrack, { force: true })}
                fetching={fetchingLyricsTrackId === stageTrack.id}
                align="left"
              />
            </div>
          </div>

          {/* 沉浸底栏 */}
          <div className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-8">
            {vizMode !== "off" && (
              <AudioVisualizer style={vizMode} height={54} className="mb-2 opacity-85" />
            )}
            <WaveformScrubber
              trackId={stageTrack.id}
              currentTime={currentTime}
              duration={duration}
              palette={stagePalette}
              variant="waveform"
              showTimes
              onSeek={seek}
            />
            <div className="mt-3 flex items-center justify-center gap-5">
              <button
                type="button"
                onClick={toggleShuffle}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full transition-colors",
                  shuffle ? "bg-surface-4 text-accent" : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Shuffle size={16} />
              </button>
              <button
                type="button"
                onClick={prevTrack}
                className="flex size-11 items-center justify-center rounded-full text-ink hover:bg-surface-2"
              >
                <SkipBack size={21} />
              </button>
              <button
                type="button"
                onClick={handlePrimaryTogglePlay}
                className="flex size-15 items-center justify-center rounded-full text-white transition-transform hover:scale-105 active:scale-95"
                style={{
                  background: `linear-gradient(135deg, ${c1}, ${c2})`,
                  boxShadow: `0 14px 32px -6px ${c1}bb`,
                }}
              >
                {isPlaying ? (
                  <Pause size={24} fill="currentColor" />
                ) : (
                  <Play size={24} fill="currentColor" className="translate-x-[1.5px]" />
                )}
              </button>
              <button
                type="button"
                onClick={nextTrack}
                className="flex size-11 items-center justify-center rounded-full text-ink hover:bg-surface-2"
              >
                <SkipForward size={21} />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full transition-colors",
                  repeat !== "off" ? "bg-surface-4 text-accent" : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
                )}
              >
                {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 */}
      <ImportFolderModal
        open={importOpen}
        onOpenChange={setImportOpen}
        folders={folders}
        suggestedDirs={suggestedDirs}
        initialTab={importTab}
        onLibraryChange={(nextFolders, nextTracks) => {
          setFolders(nextFolders);
          setTracks(nextTracks);
        }}
        onUploadFiles={handleUploadFiles}
      />

      <TrackEditModal
        track={editingTrack}
        onClose={() => setEditingTrack(null)}
        onSaved={(patch) => {
          setTracks((prev) => prev.map((t) => (t.id === patch.id ? { ...t, ...patch } : t)));
          syncTrack(patch);
        }}
      />
    </div>
  );
}

function FilterPill({
  active,
  label,
  icon,
  title,
  onClick,
}: {
  active: boolean;
  label: string;
  icon?: React.ReactNode;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex h-7.5 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium backdrop-blur-md transition-all",
        active
          ? "border-accent/50 bg-accent/18 text-ink shadow-xs"
          : "border-hairline bg-surface/55 text-ink-subtle hover:border-hairline-strong hover:text-ink",
      )}
    >
      {icon}
      <span className="max-w-[160px] truncate">{label}</span>
    </button>
  );
}

async function collectFilesFromEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File | null>((resolve) => {
      fileEntry.file(
        (f) => resolve(f),
        () => resolve(null),
      );
    });
    if (file) out.push(file);
  } else if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const readBatch = (): Promise<FileSystemEntry[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (batch) => resolve(batch),
          () => resolve([]),
        );
      });
    let batch = await readBatch();
    while (batch.length > 0) {
      for (const child of batch) {
        await collectFilesFromEntry(child, out);
      }
      batch = await readBatch();
    }
  }
}
