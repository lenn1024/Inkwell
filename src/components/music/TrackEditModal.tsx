"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CloudDownload, FileUp, Loader2, Save, X } from "lucide-react";
import type { MusicTrackRow } from "@/lib/music-core";
import { updateMusicTrack } from "@/lib/actions/music";
import { useToast } from "@/components/ui/Toast";

export function TrackEditModal({
  track,
  onClose,
  onSaved,
}: {
  track: MusicTrackRow | null;
  onClose: () => void;
  onSaved: (patch: Partial<MusicTrackRow> & { id: string }) => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = React.useState("");
  const [artist, setArtist] = React.useState("");
  const [album, setAlbum] = React.useState("");
  const [lyrics, setLyrics] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [fetchingLrc, setFetchingLrc] = React.useState(false);
  const lrcFileRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!track) return;
    setTitle(track.title);
    setArtist(track.artist);
    setAlbum(track.album);
    setLyrics(track.lyrics ?? "");
  }, [track]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!track) return;
    if (!title.trim()) {
      toast({ title: "歌名不能为空", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      const res = await updateMusicTrack({
        id: track.id,
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim(),
        lyrics: lyrics.trim() || null,
      });
      if (res.ok) {
        onSaved({
          id: track.id,
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim(),
          lyrics: lyrics.trim() || null,
        });
        toast({ title: "曲目信息已更新", variant: "success", duration: 2200 });
        onClose();
      } else {
        toast({ title: "保存失败", description: res.error, variant: "error" });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadLrc(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      setLyrics(text);
      toast({ title: `已载入歌词文件「${file.name}」`, variant: "success", duration: 2200 });
    } catch {
      toast({ title: "读取歌词文件失败", variant: "error" });
    }
  }

  async function handleAutoFetchLrc() {
    if (!track || fetchingLrc) return;
    setFetchingLrc(true);
    try {
      const res = await fetch("/api/music/fetch-lyrics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          trackId: track.id,
          force: true,
          title: title.trim() || track.title,
          artist: artist.trim(),
          album: album.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        found?: boolean;
        lyrics?: string;
        sourceLabel?: string;
        savedFile?: boolean;
      };
      if (json.ok && json.found && json.lyrics) {
        setLyrics(json.lyrics);
        onSaved({ id: track.id, lyrics: json.lyrics });
        toast({
          title: "已自动匹配并下载歌词",
          description: [json.sourceLabel ? `来源：${json.sourceLabel}` : "", json.savedFile ? "已保存同名 .lrc" : ""]
            .filter(Boolean)
            .join(" · ") || undefined,
          variant: "success",
        });
      } else {
        toast({ title: "暂未找到在线歌词", description: "可先修正歌名与歌手后再试", variant: "default" });
      }
    } catch {
      toast({ title: "歌词获取失败", description: "请检查网络连接", variant: "error" });
    } finally {
      setFetchingLrc(false);
    }
  }

  return (
    <Dialog.Root open={Boolean(track)} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/60 backdrop-blur-[4px]" />
        <Dialog.Content
          aria-label="编辑曲目信息与歌词"
          className="fixed top-1/2 left-1/2 z-50 w-[min(520px,calc(100vw-28px))] -translate-x-1/2 -translate-y-1/2 animate-panel-in overflow-hidden rounded-[18px] border border-hairline-strong bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
            <Dialog.Title className="text-[14.5px] font-semibold text-ink">
              编辑曲目与歌词
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="关闭"
                className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
              >
                <X size={15} />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-ink-subtle">歌名</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="h-9 w-full rounded-btn border border-hairline-strong bg-surface px-3 text-[13.5px] text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">歌手 / 艺术家</label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="未知歌手"
                  className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 text-[13px] text-ink outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">专辑</label>
                <input
                  type="text"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  placeholder="未分类专辑"
                  className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 text-[13px] text-ink outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[12px] font-medium text-ink-subtle">
                  歌词（支持标准 <code className="font-mono text-[11px]">[mm:ss.xx]</code> LRC 时间轴）
                </label>
                <input
                  ref={lrcFileRef}
                  type="file"
                  accept=".lrc,.txt"
                  onChange={(e) => void handleLoadLrc(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={fetchingLrc}
                    onClick={() => void handleAutoFetchLrc()}
                    className="flex items-center gap-1 rounded-chip px-2 py-0.5 text-[11.5px] font-medium text-accent hover:bg-accent/10 disabled:opacity-50"
                  >
                    {fetchingLrc ? <Loader2 size={12} className="animate-spin" /> : <CloudDownload size={12} />}
                    {fetchingLrc ? "匹配中…" : "联网匹配"}
                  </button>
                  <button
                    type="button"
                    onClick={() => lrcFileRef.current?.click()}
                    className="flex items-center gap-1 rounded-chip px-2 py-0.5 text-[11.5px] font-medium text-ink-subtle hover:bg-surface-2 hover:text-ink"
                  >
                    <FileUp size={12} />
                    载入 .lrc
                  </button>
                </div>
              </div>
              <textarea
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                rows={8}
                placeholder={"[00:12.40] 风吹过窗台\n[00:18.90] 留声机轻轻转起来…"}
                className="w-full resize-y rounded-btn border border-hairline bg-surface p-3 font-mono text-[12px] leading-relaxed text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-subtle hover:text-ink"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex h-9 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                保存更改
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
