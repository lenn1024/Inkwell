"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  CheckCircle2,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Music,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  isSupportedAudioFile,
  type MusicFolderRow,
  type MusicTrackRow,
} from "@/lib/music-core";
import { deleteMusicFolderAction, rescanMusicFolderAction } from "@/lib/actions/music";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type TabMode = "local" | "upload" | "manage";

export function ImportFolderModal({
  open,
  onOpenChange,
  folders,
  suggestedDirs,
  initialTab = "local",
  onLibraryChange,
  onUploadFiles,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: MusicFolderRow[];
  suggestedDirs: Array<{ label: string; dirPath: string }>;
  initialTab?: TabMode;
  onLibraryChange: (folders: MusicFolderRow[], tracks: MusicTrackRow[]) => void;
  onUploadFiles: (files: File[], folderName?: string) => Promise<void>;
}) {
  const { toast } = useToast();
  const [tab, setTab] = React.useState<TabMode>(initialTab);
  const [dirPath, setDirPath] = React.useState("");
  const [customName, setCustomName] = React.useState("");
  const [picking, setPicking] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [rescanningId, setRescanningId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);

  const dirInputRef = React.useRef<HTMLInputElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // 触发原生系统文件夹选择框
  async function handleNativePick() {
    if (picking) return;
    setPicking(true);
    try {
      const res = await fetch("/api/music/pick-folder", { method: "POST" });
      const data = (await res.json()) as { ok: boolean; dirPath?: string; cancelled?: boolean; error?: string };
      if (!data.ok) {
        toast({ title: "无法打开系统选择器", description: data.error, variant: "error" });
        return;
      }
      if (data.cancelled || !data.dirPath) return;
      setDirPath(data.dirPath);
      await submitLocalFolder(data.dirPath, customName);
    } catch {
      toast({ title: "打开选择器失败", description: "请直接粘贴本地文件夹路径", variant: "error" });
    } finally {
      setPicking(false);
    }
  }

  async function submitLocalFolder(targetPath: string, name?: string) {
    const clean = targetPath.trim();
    if (!clean) {
      toast({ title: "请输入或选择本地音乐文件夹路径", variant: "error" });
      return;
    }
    setScanning(true);
    try {
      const res = await fetch("/api/music/import-folder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dirPath: clean, name: name?.trim() || undefined }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        data?: {
          folder: MusicFolderRow;
          added: number;
          updated: number;
          removed: number;
          total: number;
          folders: MusicFolderRow[];
          tracks: MusicTrackRow[];
        };
      };
      if (!json.ok || !json.data) {
        toast({ title: "扫描失败", description: json.error ?? "请检查路径", variant: "error" });
        return;
      }
      onLibraryChange(json.data.folders, json.data.tracks);
      const { folder, added, total } = json.data;
      toast({
        title: `已导入「${folder.name}」`,
        description:
          total === 0
            ? "该文件夹中暂未发现受支持的音频文件"
            : added > 0
              ? `新增 ${added} 首，共 ${total} 首曲目`
              : `已同步 ${total} 首曲目`,
        variant: total > 0 ? "success" : "default",
      });
      setDirPath("");
      setCustomName("");
      if (total > 0) onOpenChange(false);
    } catch {
      toast({ title: "导入失败", description: "网络或服务异常", variant: "error" });
    } finally {
      setScanning(false);
    }
  }

  async function handleRescan(folderId: string) {
    setRescanningId(folderId);
    try {
      const res = await rescanMusicFolderAction({ folderId });
      if (res.ok && res.data) {
        onLibraryChange(res.data.folders, res.data.tracks);
        toast({
          title: "文件夹已重新扫描",
          description: `新增 ${res.data.added} 首 · 移除 ${res.data.removed} 首 · 共 ${res.data.total} 首`,
          variant: "success",
        });
      } else {
        toast({ title: "扫描失败", description: res.error, variant: "error" });
      }
    } finally {
      setRescanningId(null);
    }
  }

  async function handleDeleteFolder(folder: MusicFolderRow) {
    setDeletingId(folder.id);
    try {
      const res = await deleteMusicFolderAction({ folderId: folder.id });
      if (res.ok && res.data) {
        onLibraryChange(res.data.folders, res.data.tracks);
        toast({
          title: `已移除「${folder.name}」`,
          description: folder.source_type === "local" ? "仅从曲库移除索引，本地原文件完好保留" : "已清理上传曲目",
          variant: "default",
        });
      } else {
        toast({ title: "移除失败", description: res.error, variant: "error" });
      }
    } finally {
      setDeletingId(null);
    }
  }

  async function handleBrowserFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const hasAudio = files.some((f) => isSupportedAudioFile(f.name));
    if (!hasAudio) {
      toast({ title: "未发现受支持的音频文件", description: "支持 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS", variant: "error" });
      return;
    }
    // 从 webkitRelativePath 提取顶层文件夹名
    const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath;
    const inferredFolder = firstRel && firstRel.includes("/") ? firstRel.split("/")[0] : undefined;
    setUploading(true);
    try {
      await onUploadFiles(files, inferredFolder);
      onOpenChange(false);
    } finally {
      setUploading(false);
      if (dirInputRef.current) dirInputRef.current.value = "";
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/60 backdrop-blur-[4px]" />
        <Dialog.Content
          aria-label="导入本地音乐文件夹"
          className="fixed top-1/2 left-1/2 z-50 w-[min(580px,calc(100vw-28px))] -translate-x-1/2 -translate-y-1/2 animate-panel-in overflow-hidden rounded-[18px] border border-hairline-strong bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          {/* 顶栏 */}
          <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-btn bg-accent/15 text-accent">
                <FolderPlus size={16} strokeWidth={1.8} />
              </span>
              <div>
                <Dialog.Title className="text-[15px] font-semibold text-ink">
                  关联 / 导入本地音乐文件夹
                </Dialog.Title>
                <p className="text-[11.5px] text-ink-tertiary">
                  支持 MP3 · FLAC · WAV · M4A · AAC · OGG · OPUS，自动读取封面与 .lrc 歌词
                </p>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="关闭弹窗"
                className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <X size={15} strokeWidth={1.75} />
              </button>
            </Dialog.Close>
          </div>

          {/* 切换标签 */}
          <div className="flex gap-1 border-b border-hairline bg-surface-2/40 px-5 py-2">
            {(
              [
                { id: "local", label: "关联本地文件夹", icon: HardDrive, badge: "推荐" },
                { id: "upload", label: "选择/上传文件夹", icon: Upload },
                { id: "manage", label: `已关联 (${folders.length})`, icon: FolderOpen },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-btn px-3 text-[12.5px] font-medium transition-all",
                    active
                      ? "bg-surface-4 text-ink shadow-sm"
                      : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Icon size={13.5} strokeWidth={1.75} className={active ? "text-accent" : "text-ink-tertiary"} />
                  <span>{item.label}</span>
                  {"badge" in item && item.badge && (
                    <span className="rounded-full bg-accent/15 px-1.5 py-[1px] text-[10px] font-semibold text-accent">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 内容区 */}
          <div className="max-h-[70vh] overflow-y-auto p-5">
            {tab === "local" && (
              <div className="flex flex-col gap-4">
                {/* 一键调起本机系统文件夹选择框 */}
                <button
                  type="button"
                  onClick={() => void handleNativePick()}
                  disabled={picking || scanning}
                  className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-[14px] border border-accent/35 bg-gradient-to-br from-accent/14 via-accent/6 to-transparent p-4 text-left transition-all duration-200 hover:border-accent/65 hover:from-accent/20 active:scale-[0.995] disabled:opacity-60"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-md shadow-accent/30 transition-transform duration-200 group-hover:scale-105">
                    {picking || scanning ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <FolderInput size={20} strokeWidth={1.85} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink">
                      {picking ? "等待在系统窗口中选择文件夹…" : scanning ? "正在扫描曲目与内嵌封面…" : "浏览并选择本机音乐文件夹"}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-subtle">
                      零拷贝直连磁盘流式播放，不重复占用空间，支持嵌套子文件夹与无损 FLAC
                    </p>
                  </div>
                </button>

                {/* 常用目录快捷入口 */}
                {suggestedDirs.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11.5px] font-medium text-ink-tertiary">快捷导入常见目录</p>
                    <div className="flex flex-wrap gap-2">
                      {suggestedDirs.map((s) => (
                        <button
                          key={s.dirPath}
                          type="button"
                          disabled={scanning}
                          onClick={() => void submitLocalFolder(s.dirPath)}
                          className="flex items-center gap-1.5 rounded-btn border border-hairline bg-surface-2 px-3 py-1.5 text-[12px] text-ink-muted transition-colors hover:border-accent/50 hover:bg-surface-4 hover:text-ink disabled:opacity-50"
                        >
                          <FolderOpen size={13} strokeWidth={1.7} className="text-accent" />
                          <span>{s.label}</span>
                          <span className="max-w-[160px] truncate font-mono text-[10.5px] text-ink-tertiary">
                            {s.dirPath}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 手动输入路径 */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitLocalFolder(dirPath, customName);
                  }}
                  className="flex flex-col gap-3 rounded-[14px] border border-hairline bg-surface-2/50 p-4"
                >
                  <div>
                    <label className="mb-1.5 block text-[12px] font-medium text-ink-muted">
                      或直接输入文件夹路径
                    </label>
                    <input
                      type="text"
                      value={dirPath}
                      onChange={(e) => setDirPath(e.target.value)}
                      placeholder="例如：~/Music 或 /Users/你的名字/Music/无损合集"
                      className="h-9 w-full rounded-btn border border-hairline-strong bg-surface px-3 font-mono text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
                    />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="自定义曲库显示名称（可选，默认取文件夹名）"
                      className="h-9 flex-1 rounded-btn border border-hairline bg-surface px-3 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
                    />
                    <button
                      type="submit"
                      disabled={scanning || !dirPath.trim()}
                      className="flex h-9 shrink-0 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-45"
                    >
                      {scanning ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                      扫描关联
                    </button>
                  </div>
                </form>
              </div>
            )}

            {tab === "upload" && (
              <div className="flex flex-col gap-4">
                <input
                  ref={dirInputRef}
                  type="file"
                  multiple
                  webkitdirectory=""
                  onChange={(e) => void handleBrowserFiles(e.target.files)}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.aiff,.lrc"
                  onChange={(e) => void handleBrowserFiles(e.target.files)}
                  className="hidden"
                />

                <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-hairline-bright bg-surface-2/40 px-6 py-8 text-center">
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                    {uploading ? <Loader2 size={22} className="animate-spin" /> : <Music size={22} strokeWidth={1.7} />}
                  </div>
                  <p className="mt-3.5 text-[14px] font-semibold text-ink">
                    {uploading ? "正在解析并导入曲目…" : "通过浏览器选择整个文件夹或音频文件"}
                  </p>
                  <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-ink-subtle">
                    所选音频会复制到 <code className="rounded bg-surface-3 px-1 font-mono text-[11px]">data/uploads/music/</code>{" "}
                    并随墨池 zip 备份一起迁移；同目录的 <code className="rounded bg-surface-3 px-1 font-mono text-[11px]">.lrc</code>{" "}
                    歌词会自动配对。
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => dirInputRef.current?.click()}
                      className="flex h-9 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
                    >
                      <FolderOpen size={14} strokeWidth={1.85} />
                      选择本地文件夹
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-9 items-center gap-1.5 rounded-btn border border-hairline-strong bg-surface px-3.5 text-[13px] font-medium text-ink-muted transition-colors hover:border-accent/55 hover:text-ink disabled:opacity-50"
                    >
                      <Upload size={14} strokeWidth={1.75} />
                      选择多首音频
                    </button>
                  </div>
                </div>
                <p className="text-center text-[11.5px] text-ink-tertiary">
                  提示：你也可以随时把本地音乐文件夹直接拖放到音乐页面任意位置。
                </p>
              </div>
            )}

            {tab === "manage" && (
              <div className="flex flex-col gap-2.5">
                {folders.length === 0 ? (
                  <div className="rounded-[14px] border border-hairline bg-surface-2/40 py-10 text-center">
                    <p className="text-[13.5px] text-ink-subtle">尚未导入任何音乐文件夹</p>
                    <button
                      type="button"
                      onClick={() => setTab("local")}
                      className="mt-3 text-[12.5px] font-medium text-accent hover:underline"
                    >
                      去关联本地文件夹 →
                    </button>
                  </div>
                ) : (
                  folders.map((folder) => (
                    <div
                      key={folder.id}
                      className="flex items-center gap-3 rounded-[12px] border border-hairline bg-surface-2/60 px-3.5 py-3"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-btn bg-surface-4 text-accent">
                        {folder.source_type === "local" ? <HardDrive size={16} /> : <Upload size={16} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[13.5px] font-semibold text-ink">{folder.name}</p>
                          <span className="rounded-full bg-surface-4 px-2 py-0.5 font-mono text-[10.5px] text-ink-subtle">
                            {folder.track_count} 首
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-tertiary">
                          {folder.source_type === "local" ? folder.dir_path : "已托管在 data/uploads/music/"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {folder.source_type === "local" && (
                          <button
                            type="button"
                            disabled={rescanningId === folder.id}
                            onClick={() => void handleRescan(folder.id)}
                            title="重新扫描同步新增/删除曲目"
                            className="flex h-8 items-center gap-1 rounded-btn border border-hairline bg-surface px-2.5 text-[12px] text-ink-muted transition-colors hover:border-accent/55 hover:text-ink disabled:opacity-50"
                          >
                            <RefreshCw
                              size={12.5}
                              className={rescanningId === folder.id ? "animate-spin" : undefined}
                            />
                            同步
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={deletingId === folder.id}
                          onClick={() => void handleDeleteFolder(folder)}
                          title="从曲库移除此文件夹"
                          className="flex size-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-error/15 hover:text-error disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
