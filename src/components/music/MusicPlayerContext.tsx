"use client";

import * as React from "react";
import {
  EQ_PRESETS,
  musicCoverHref,
  musicStreamHref,
  resolveTrackPalette,
  type EqPresetId,
  type MusicTrackRow,
  type RepeatMode,
} from "@/lib/music-core";
import { recordTrackPlay, saveTrackVisuals } from "@/lib/actions/music";
import { extractFromImageUrl } from "@/components/gallery/palette";
import { useToast } from "@/components/ui/Toast";
import type { DlnaDevice, DlnaPlaybackStatus } from "@/lib/dlna";
import { evaluateDlnaProgress } from "@/lib/dlna-sync";

const VOLUME_KEY = "inkwell.music.volume";
const REPEAT_KEY = "inkwell.music.repeat";
const SHUFFLE_KEY = "inkwell.music.shuffle";
const EQ_KEY = "inkwell.music.eq";
const SINK_KEY = "inkwell.music.sinkId";

export type LyricsSyncStatus = "idle" | "fetching" | "synced" | "not_found";

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

type AudioElWithOutput = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
  webkitShowPlaybackTargetPicker?: () => void;
};

export interface MusicPlayerContextValue {
  queue: MusicTrackRow[];
  currentTrack: MusicTrackRow | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  eqPreset: EqPresetId;
  activePalette: [string, string, string];
  lyricsStatus: LyricsSyncStatus;
  fetchingLyricsTrackId: string | null;
  // 输出设备 & 小爱音箱 DLNA 投屏
  activeDlnaDevice: DlnaDevice | null;
  dlnaConnecting: boolean;
  audioOutputs: AudioOutputDevice[];
  activeSinkId: string;
  activeSinkLabel: string;
  canSelectSink: boolean;
  canAirPlay: boolean;
  connectDlnaDevice: (device: DlnaDevice) => Promise<void>;
  disconnectDlnaDevice: () => Promise<void>;
  refreshAudioOutputs: (requestPermission?: boolean) => Promise<void>;
  selectAudioOutput: (deviceId: string, label?: string) => Promise<void>;
  openAirPlayPicker: () => void;
  playTrack: (track: MusicTrackRow, nextQueue?: MusicTrackRow[]) => void;
  setQueue: (tracks: MusicTrackRow[]) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackRate: (rate: number) => void;
  setEqPreset: (preset: EqPresetId) => void;
  syncTrack: (patch: Partial<MusicTrackRow> & { id: string }) => void;
  syncTracksBatch: (ids: string[], patch: Partial<MusicTrackRow>) => void;
  fetchLyricsForTrack: (track: MusicTrackRow, opts?: { force?: boolean; silent?: boolean }) => Promise<string | null>;
  fetchCoverForTrack: (track: MusicTrackRow, opts?: { force?: boolean; silent?: boolean }) => Promise<{ coverPath: string; updatedTrackIds: string[] } | null>;
  removeTrackFromQueue: (id: string) => void;
  dismissPlayer: () => void;
  sampleFrequency: (target: Uint8Array<ArrayBuffer>) => boolean;
  sampleWaveform: (target: Uint8Array<ArrayBuffer>) => boolean;
}

const MusicPlayerContext = React.createContext<MusicPlayerContextValue | null>(null);

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = React.useContext(MusicPlayerContext);
  if (!ctx) throw new Error("useMusicPlayer 必须在 <MusicPlayerProvider> 内使用");
  return ctx;
}

interface WebAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  analyser: AnalyserNode;
}

export function MusicPlayerProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const graphRef = React.useRef<WebAudioGraph | null>(null);
  const paletteCacheRef = React.useRef<Map<string, [string, string, string]>>(new Map());
  const playedIdRef = React.useRef<string | null>(null);
  const lyricsAttemptedRef = React.useRef<Set<string>>(new Set());
  const lyricsInFlightRef = React.useRef<Map<string, Promise<string | null>>>(new Map());
  const coverAttemptedRef = React.useRef<Set<string>>(new Set());
  const coverInFlightRef = React.useRef<Map<string, Promise<{ coverPath: string; updatedTrackIds: string[] } | null>>>(new Map());

  const [queue, setQueueState] = React.useState<MusicTrackRow[]>([]);
  const [currentTrack, setCurrentTrack] = React.useState<MusicTrackRow | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [volume, setVolumeState] = React.useState(0.85);
  const [muted, setMuted] = React.useState(false);
  const [shuffle, setShuffle] = React.useState(false);
  const [repeat, setRepeat] = React.useState<RepeatMode>("all");
  const [playbackRate, setPlaybackRateState] = React.useState(1);
  const [eqPreset, setEqPresetState] = React.useState<EqPresetId>("flat");
  const [extractedPalette, setExtractedPalette] = React.useState<[string, string, string] | null>(null);
  const [lyricsStatus, setLyricsStatus] = React.useState<LyricsSyncStatus>("idle");
  const [fetchingLyricsTrackId, setFetchingLyricsTrackId] = React.useState<string | null>(null);
  const [activeDlnaDevice, setActiveDlnaDevice] = React.useState<DlnaDevice | null>(null);
  const [dlnaConnecting, setDlnaConnecting] = React.useState(false);
  const [audioOutputs, setAudioOutputs] = React.useState<AudioOutputDevice[]>([]);
  const [activeSinkId, setActiveSinkId] = React.useState<string>("");
  const [activeSinkLabel, setActiveSinkLabel] = React.useState<string>("系统默认输出");
  const [canSelectSink, setCanSelectSink] = React.useState(false);
  const [canAirPlay, setCanAirPlay] = React.useState(false);

  // Refs for event handlers without stale closures
  const queueRef = React.useRef(queue);
  queueRef.current = queue;
  const currentTrackRef = React.useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const shuffleRef = React.useRef(shuffle);
  shuffleRef.current = shuffle;
  const repeatRef = React.useRef(repeat);
  repeatRef.current = repeat;
  const activeDlnaRef = React.useRef(activeDlnaDevice);
  activeDlnaRef.current = activeDlnaDevice;
  const dlnaWasPlayingRef = React.useRef(false);
  const dlnaUserPausedRef = React.useRef(false);
  const dlnaCastAtRef = React.useRef(0);
  const dlnaMaxSeenTimeRef = React.useRef(0);
  const dlnaEndStallCountRef = React.useRef(0);
  const dlnaEverReportedTimeRef = React.useRef(false);
  const dlnaAdvancingRef = React.useRef(false);
  const dlnaVolTimerRef = React.useRef<number | undefined>(undefined);

  // 从 localStorage 恢复偏好
  React.useEffect(() => {
    try {
      const v = Number(window.localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(v) && v >= 0 && v <= 1) setVolumeState(v);
      const r = window.localStorage.getItem(REPEAT_KEY);
      if (r === "all" || r === "one" || r === "off") setRepeat(r);
      const s = window.localStorage.getItem(SHUFFLE_KEY);
      if (s === "1") setShuffle(true);
      const eq = window.localStorage.getItem(EQ_KEY) as EqPresetId | null;
      if (eq && EQ_PRESETS.some((p) => p.id === eq)) setEqPresetState(eq);
    } catch {
      /* ignore */
    }
  }, []);

  // 应用 EQ 参数到 Web Audio 滤波器
  const applyEqToGraph = React.useCallback((presetId: EqPresetId) => {
    const graph = graphRef.current;
    if (!graph) return;
    const preset = EQ_PRESETS.find((p) => p.id === presetId) ?? EQ_PRESETS[0];
    const now = graph.ctx.currentTime;
    graph.low.gain.setTargetAtTime(preset.low, now, 0.04);
    graph.mid.gain.setTargetAtTime(preset.mid, now, 0.04);
    graph.high.gain.setTargetAtTime(preset.high, now, 0.04);
  }, []);

  // 延迟初始化 Web Audio 节点图（需在用户手势触发播放后调用）
  const ensureAudioGraph = React.useCallback((): WebAudioGraph | null => {
    const el = audioRef.current;
    if (!el) return null;
    if (graphRef.current) {
      if (graphRef.current.ctx.state === "suspended") {
        void graphRef.current.ctx.resume();
      }
      return graphRef.current;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);

      const low = ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 120;

      const mid = ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 1200;
      mid.Q.value = 1.1;

      const high = ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 8000;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      source.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(analyser);
      analyser.connect(ctx.destination);

      const graph: WebAudioGraph = { ctx, source, low, mid, high, analyser };
      graphRef.current = graph;
      applyEqToGraph(eqPreset);
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      return graph;
    } catch {
      return null;
    }
  }, [applyEqToGraph, eqPreset]);

  // 同步音量与倍速
  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted]);

  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate]);

  React.useEffect(() => {
    applyEqToGraph(eqPreset);
  }, [eqPreset, applyEqToGraph]);

  // 当前曲目封面动态采样调色板
  React.useEffect(() => {
    if (!currentTrack) {
      setExtractedPalette(null);
      return;
    }
    // 已有持久化调色板时直接使用
    try {
      const stored = JSON.parse(currentTrack.palette);
      if (Array.isArray(stored) && stored.length >= 2) {
        setExtractedPalette(resolveTrackPalette(currentTrack));
        return;
      }
    } catch {
      /* ignore */
    }

    const coverUrl = musicCoverHref(currentTrack.cover_path);
    if (!coverUrl) {
      setExtractedPalette(null);
      return;
    }

    const cached = paletteCacheRef.current.get(coverUrl);
    if (cached) {
      setExtractedPalette(cached);
      return;
    }

    let cancelled = false;
    void extractFromImageUrl(coverUrl).then((res) => {
      if (cancelled || !res || res.palette.length === 0) return;
      const p: [string, string, string] = [
        res.palette[0],
        res.palette[1] ?? res.palette[0],
        res.palette[2] ?? res.palette[1] ?? res.palette[0],
      ];
      paletteCacheRef.current.set(coverUrl, p);
      setExtractedPalette(p);
      void saveTrackVisuals({
        id: currentTrack.id,
        dominantColor: p[0],
        palette: res.palette,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  const activePalette = React.useMemo<[string, string, string]>(() => {
    if (extractedPalette) return extractedPalette;
    return resolveTrackPalette(currentTrack);
  }, [extractedPalette, currentTrack]);

  const syncTrack = React.useCallback((patch: Partial<MusicTrackRow> & { id: string }) => {
    setQueueState((prev) => prev.map((t) => (t.id === patch.id ? { ...t, ...patch } : t)));
    setCurrentTrack((prev) => (prev && prev.id === patch.id ? { ...prev, ...patch } : prev));
  }, []);

  const syncTracksBatch = React.useCallback((ids: string[], patch: Partial<MusicTrackRow>) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setQueueState((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, ...patch } : t)));
    setCurrentTrack((prev) => (prev && idSet.has(prev.id) ? { ...prev, ...patch } : prev));
  }, []);

  // 自动联网检索并下载真实高清专辑封面（按专辑/曲目去重，一次下载同步更新同专辑全部曲目）
  const fetchCoverForTrack = React.useCallback(
    async (
      track: MusicTrackRow,
      opts?: { force?: boolean; silent?: boolean },
    ): Promise<{ coverPath: string; updatedTrackIds: string[] } | null> => {
      const force = Boolean(opts?.force);
      const silent = Boolean(opts?.silent);
      if (!force && track.cover_path) {
        return { coverPath: track.cover_path, updatedTrackIds: [track.id] };
      }

      const key = track.album ? `album:${track.album}` : `track:${track.id}`;
      const existing = coverInFlightRef.current.get(key);
      if (existing) return existing;
      if (!force && coverAttemptedRef.current.has(key)) return null;

      coverAttemptedRef.current.add(key);

      const task = (async (): Promise<{ coverPath: string; updatedTrackIds: string[] } | null> => {
        try {
          const res = await fetch("/api/music/fetch-cover", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              trackId: track.id,
              album: track.album,
              artist: track.artist,
              title: track.title,
              force,
            }),
          });
          const json = (await res.json()) as {
            ok: boolean;
            found?: boolean;
            cached?: boolean;
            coverPath?: string;
            updatedTrackIds?: string[];
            sourceLabel?: string;
          };
          if (json.ok && json.found && json.coverPath) {
            const ids =
              Array.isArray(json.updatedTrackIds) && json.updatedTrackIds.length > 0
                ? json.updatedTrackIds
                : [track.id];
            syncTracksBatch(ids, {
              cover_path: json.coverPath,
              dominant_color: null,
              palette: "[]",
            });
            if (!silent && !json.cached) {
              toast({
                title: `已自动下载专辑封面 · ${track.album || track.title}`,
                description: json.sourceLabel ? `高清封面来自 ${json.sourceLabel}` : undefined,
                variant: "success",
                duration: 2400,
              });
            }
            return { coverPath: json.coverPath, updatedTrackIds: ids };
          }
          return null;
        } catch {
          return null;
        } finally {
          coverInFlightRef.current.delete(key);
        }
      })();

      coverInFlightRef.current.set(key, task);
      return task;
    },
    [syncTracksBatch, toast],
  );

  // 自动联网检索并同步下载歌词（同曲目去重，force=true 可手动重新匹配）
  const fetchLyricsForTrack = React.useCallback(
    async (track: MusicTrackRow, opts?: { force?: boolean; silent?: boolean }): Promise<string | null> => {
      const force = Boolean(opts?.force);
      const silent = Boolean(opts?.silent);
      if (!force && track.lyrics && track.lyrics.trim().length > 0) {
        if (currentTrackRef.current?.id === track.id) setLyricsStatus("synced");
        return track.lyrics;
      }

      const existing = lyricsInFlightRef.current.get(track.id);
      if (existing) return existing;

      if (!force && lyricsAttemptedRef.current.has(track.id)) {
        if (currentTrackRef.current?.id === track.id) setLyricsStatus("not_found");
        return null;
      }

      lyricsAttemptedRef.current.add(track.id);
      setFetchingLyricsTrackId(track.id);
      if (currentTrackRef.current?.id === track.id) setLyricsStatus("fetching");

      const task = (async (): Promise<string | null> => {
        try {
          const res = await fetch("/api/music/fetch-lyrics", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ trackId: track.id, force }),
          });
          const json = (await res.json()) as {
            ok: boolean;
            found?: boolean;
            cached?: boolean;
            lyrics?: string;
            synced?: boolean;
            sourceLabel?: string;
            savedFile?: boolean;
          };
          if (json.ok && json.found && json.lyrics) {
            syncTrack({ id: track.id, lyrics: json.lyrics });
            if (currentTrackRef.current?.id === track.id) setLyricsStatus("synced");
            if (!silent && !json.cached) {
              const descParts: string[] = [];
              if (json.sourceLabel) descParts.push(`来源：${json.sourceLabel}`);
              if (json.savedFile) descParts.push("已保存同名 .lrc");
              toast({
                title: `已自动同步歌词 · ${track.title}`,
                description: descParts.join(" · ") || undefined,
                variant: "success",
                duration: 2800,
              });
            }
            return json.lyrics;
          }
          if (currentTrackRef.current?.id === track.id) setLyricsStatus("not_found");
          if (force && !silent) {
            toast({
              title: "未找到匹配歌词",
              description: "可检查歌名/歌手信息或手动导入 .lrc 文件",
              variant: "default",
              duration: 3000,
            });
          }
          return null;
        } catch {
          if (currentTrackRef.current?.id === track.id) setLyricsStatus("not_found");
          return null;
        } finally {
          lyricsInFlightRef.current.delete(track.id);
          setFetchingLyricsTrackId((prev) => (prev === track.id ? null : prev));
        }
      })();

      lyricsInFlightRef.current.set(track.id, task);
      return task;
    },
    [syncTrack, toast],
  );

  // 枚举本机音频输出设备（蓝牙小爱音箱 / 耳机 / 扬声器）
  const refreshAudioOutputs = React.useCallback(async (requestPermission = false) => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let outs = devices.filter((d) => d.kind === "audiooutput");
      const labelsHidden = outs.length > 0 && outs.every((d) => !d.label);
      if (requestPermission && labelsHidden && navigator.mediaDevices.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
          outs = devices.filter((d) => d.kind === "audiooutput");
        } catch {
          toast({
            title: "未获得设备名称权限",
            description: "你也可以直接在 macOS 控制中心切换蓝牙小爱音箱，或使用下方 DLNA 局域网投屏",
            variant: "default",
            duration: 3500,
          });
        }
      }
      const mapped: AudioOutputDevice[] = outs.map((d, idx) => ({
        deviceId: d.deviceId,
        label:
          d.deviceId === "default"
            ? d.label || "系统默认输出"
            : d.label || `音频输出设备 ${idx + 1}`,
      }));
      setAudioOutputs(mapped);
      const saved = window.localStorage.getItem(SINK_KEY) ?? "";
      if (saved) {
        const hit = mapped.find((m) => m.deviceId === saved);
        if (hit) setActiveSinkLabel(hit.label);
      }
    } catch {
      /* ignore */
    }
  }, [toast]);

  // 检测浏览器是否支持 setSinkId / Safari AirPlay，并监听蓝牙设备热插拔
  React.useEffect(() => {
    const el = audioRef.current as AudioElWithOutput | null;
    if (el) {
      setCanSelectSink(typeof el.setSinkId === "function");
      setCanAirPlay(typeof el.webkitShowPlaybackTargetPicker === "function");
    }
    void refreshAudioOutputs(false);
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!md?.addEventListener) return;
    const onChange = () => void refreshAudioOutputs(false);
    md.addEventListener("devicechange", onChange);
    return () => md.removeEventListener("devicechange", onChange);
  }, [refreshAudioOutputs]);

  // DLNA 控制指令封装
  const sendDlnaControl = React.useCallback(
    async (payload: Record<string, unknown>): Promise<{ ok: boolean; status?: DlnaPlaybackStatus; error?: string }> => {
      try {
        const res = await fetch("/api/music/dlna/control", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        return (await res.json()) as { ok: boolean; status?: DlnaPlaybackStatus; error?: string };
      } catch {
        return { ok: false, error: "无法连接局域网音箱" };
      }
    },
    [],
  );

  // 切歌核心方法（自动适配本机播放 / 小爱音箱 DLNA 投屏）
  const loadAndPlay = React.useCallback(
    (track: MusicTrackRow) => {
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration ?? 0);
      setIsLoading(true);
      setLyricsStatus(track.lyrics && track.lyrics.trim() ? "synced" : "idle");

      const afterStarted = () => {
        if (playedIdRef.current !== track.id) {
          playedIdRef.current = track.id;
          void recordTrackPlay({ id: track.id, duration: track.duration });
        }
        if (!track.lyrics || !track.lyrics.trim()) {
          void fetchLyricsForTrack(track);
        }
        if (!track.cover_path) {
          void fetchCoverForTrack(track);
        }
      };

      const dlnaDev = activeDlnaRef.current;
      if (dlnaDev) {
        const el = audioRef.current;
        if (el && !el.paused) el.pause();
        dlnaWasPlayingRef.current = false;
        dlnaUserPausedRef.current = false;
        dlnaCastAtRef.current = Date.now();
        dlnaMaxSeenTimeRef.current = 0;
        dlnaEndStallCountRef.current = 0;
        dlnaEverReportedTimeRef.current = false;
        dlnaAdvancingRef.current = false;
        void sendDlnaControl({ action: "cast", device: dlnaDev, trackId: track.id }).then((res) => {
          setIsLoading(false);
          if (res.ok) {
            setIsPlaying(true);
            dlnaWasPlayingRef.current = true;
            afterStarted();
          } else {
            setIsPlaying(false);
            toast({
              title: `推送到「${dlnaDev.name}」失败`,
              description: res.error ?? "请确认音箱与电脑在同一局域网且支持该音频格式",
              variant: "error",
            });
          }
        });
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      ensureAudioGraph();

      const src = musicStreamHref(track.id);
      if (el.getAttribute("data-track-id") !== track.id) {
        el.src = src;
        el.setAttribute("data-track-id", track.id);
        el.load();
      } else {
        el.currentTime = 0;
      }
      el.playbackRate = playbackRate;
      el.volume = muted ? 0 : volume;

      void el
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
          afterStarted();
        })
        .catch(() => {
          setIsPlaying(false);
          setIsLoading(false);
        });
    },
    [ensureAudioGraph, fetchCoverForTrack, fetchLyricsForTrack, muted, playbackRate, sendDlnaControl, toast, volume],
  );

  const playTrack = React.useCallback(
    (track: MusicTrackRow, nextQueue?: MusicTrackRow[]) => {
      if (nextQueue && nextQueue.length > 0) {
        setQueueState(nextQueue);
      } else if (!queueRef.current.some((t) => t.id === track.id)) {
        setQueueState((prev) => [track, ...prev]);
      }
      loadAndPlay(track);
    },
    [loadAndPlay],
  );

  const togglePlay = React.useCallback(() => {
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      if (!currentTrackRef.current) {
        if (queueRef.current.length > 0) loadAndPlay(queueRef.current[0]);
        return;
      }
      if (isPlaying) {
        setIsPlaying(false);
        dlnaUserPausedRef.current = true;
        void sendDlnaControl({ action: "pause", device: dlnaDev });
      } else {
        setIsPlaying(true);
        dlnaUserPausedRef.current = false;
        dlnaWasPlayingRef.current = true;
        void sendDlnaControl({ action: "play", device: dlnaDev });
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (!currentTrackRef.current) {
      if (queueRef.current.length > 0) {
        loadAndPlay(queueRef.current[0]);
      }
      return;
    }
    if (el.paused) {
      ensureAudioGraph();
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [ensureAudioGraph, isPlaying, loadAndPlay, sendDlnaControl]);

  const pickNextTrack = React.useCallback((manual: boolean): MusicTrackRow | null => {
    const list = queueRef.current;
    const cur = currentTrackRef.current;
    if (list.length === 0) return null;
    if (!cur) return list[0];

    if (!manual && repeatRef.current === "one") {
      return cur;
    }

    if (shuffleRef.current && list.length > 1) {
      const others = list.filter((t) => t.id !== cur.id);
      return others[Math.floor(Math.random() * others.length)] ?? list[0];
    }

    const idx = list.findIndex((t) => t.id === cur.id);
    if (idx === -1) return list[0];
    if (idx + 1 < list.length) return list[idx + 1];
    if (manual || repeatRef.current === "all") return list[0];
    return null;
  }, []);

  const nextTrack = React.useCallback(() => {
    const next = pickNextTrack(true);
    if (next) loadAndPlay(next);
  }, [loadAndPlay, pickNextTrack]);

  const prevTrack = React.useCallback(() => {
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const list = queueRef.current;
    const cur = currentTrackRef.current;
    if (list.length === 0) return;
    if (!cur) {
      loadAndPlay(list[0]);
      return;
    }
    if (shuffleRef.current && list.length > 1) {
      const others = list.filter((t) => t.id !== cur.id);
      loadAndPlay(others[Math.floor(Math.random() * others.length)] ?? list[0]);
      return;
    }
    const idx = list.findIndex((t) => t.id === cur.id);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    loadAndPlay(list[prevIdx]);
  }, [loadAndPlay]);

  const seek = React.useCallback((seconds: number) => {
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      const clamped = Math.max(0, Math.min(seconds, duration || seconds));
      setCurrentTime(clamped);
      dlnaMaxSeenTimeRef.current = clamped;
      dlnaEndStallCountRef.current = 0;
      void sendDlnaControl({ action: "seek", device: dlnaDev, seconds: clamped });
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const clamped = Math.max(0, Math.min(seconds, max || 0));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration, sendDlnaControl]);

  const setVolume = React.useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
    try {
      window.localStorage.setItem(VOLUME_KEY, String(clamped));
    } catch {
      /* ignore */
    }
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      window.clearTimeout(dlnaVolTimerRef.current);
      dlnaVolTimerRef.current = window.setTimeout(() => {
        void sendDlnaControl({ action: "volume", device: dlnaDev, volume: clamped });
      }, 120);
    }
  }, [sendDlnaControl]);

  const toggleMute = React.useCallback(() => {
    setMuted((m) => {
      const next = !m;
      const dlnaDev = activeDlnaRef.current;
      if (dlnaDev) {
        void sendDlnaControl({ action: "volume", device: dlnaDev, volume: next ? 0 : volume });
      }
      return next;
    });
  }, [sendDlnaControl, volume]);

  // 连接到小爱音箱 / 局域网 DLNA 音箱
  const connectDlnaDevice = React.useCallback(
    async (device: DlnaDevice) => {
      setDlnaConnecting(true);
      try {
        const el = audioRef.current;
        if (el && !el.paused) el.pause();

        setActiveDlnaDevice(device);
        activeDlnaRef.current = device;
        dlnaCastAtRef.current = Date.now();
        dlnaWasPlayingRef.current = false;
        dlnaUserPausedRef.current = false;
        dlnaMaxSeenTimeRef.current = 0;
        dlnaEndStallCountRef.current = 0;
        dlnaEverReportedTimeRef.current = false;
        dlnaAdvancingRef.current = false;

        const track = currentTrackRef.current ?? queueRef.current[0] ?? null;
        if (track) {
          setCurrentTrack(track);
          setDuration(track.duration ?? 0);
          setIsLoading(true);
          const res = await sendDlnaControl({ action: "cast", device, trackId: track.id });
          setIsLoading(false);
          if (!res.ok) {
            setActiveDlnaDevice(null);
            activeDlnaRef.current = null;
            toast({
              title: `连接「${device.name}」失败`,
              description: res.error ?? "请确认音箱在线且在同一 Wi-Fi 下",
              variant: "error",
            });
            return;
          }
          setIsPlaying(true);
          dlnaWasPlayingRef.current = true;
          void sendDlnaControl({ action: "volume", device, volume: muted ? 0 : volume });
        }
        toast({
          title: `已切换到「${device.name}」播放`,
          description: "进度条、切歌、音量与同步歌词实时联动",
          variant: "success",
          duration: 3000,
        });
      } finally {
        setDlnaConnecting(false);
      }
    },
    [muted, sendDlnaControl, toast, volume],
  );

  // 断开 DLNA 音箱，切回本机播放
  const disconnectDlnaDevice = React.useCallback(async () => {
    const dev = activeDlnaRef.current;
    setActiveDlnaDevice(null);
    activeDlnaRef.current = null;
    dlnaWasPlayingRef.current = false;
    setIsPlaying(false);
    if (dev) {
      void sendDlnaControl({ action: "stop", device: dev });
      toast({ title: `已断开「${dev.name}」，切回本机播放`, variant: "default", duration: 2200 });
    }
  }, [sendDlnaControl, toast]);

  // 切换浏览器音频输出设备（本机蓝牙小爱音箱 / 耳机 / 扬声器）
  const selectAudioOutput = React.useCallback(
    async (deviceId: string, label?: string) => {
      if (activeDlnaRef.current) {
        await disconnectDlnaDevice();
      }
      const el = audioRef.current as AudioElWithOutput | null;
      if (!el?.setSinkId) {
        toast({ title: "当前浏览器不支持页内切换音频输出", description: "请在系统音频设置或使用 DLNA 投屏", variant: "default" });
        return;
      }
      try {
        await el.setSinkId(deviceId);
        setActiveSinkId(deviceId);
        const resolvedLabel = label || (deviceId ? "已选输出设备" : "系统默认输出");
        setActiveSinkLabel(resolvedLabel);
        try {
          window.localStorage.setItem(SINK_KEY, deviceId);
        } catch {
          /* ignore */
        }
        toast({ title: `音频输出已切换为「${resolvedLabel}」`, variant: "success", duration: 2400 });
      } catch {
        toast({ title: "切换输出设备失败", description: "请确认蓝牙音箱已连接", variant: "error" });
      }
    },
    [disconnectDlnaDevice, toast],
  );

  const openAirPlayPicker = React.useCallback(() => {
    const el = audioRef.current as AudioElWithOutput | null;
    el?.webkitShowPlaybackTargetPicker?.();
  }, []);

  // DLNA 投屏状态轮询：实时同步进度条、同步歌词与小爱音箱自动连播下一首
  React.useEffect(() => {
    if (!activeDlnaDevice) return;
    let alive = true;
    let polling = false;

    const poll = async () => {
      const dev = activeDlnaRef.current;
      if (!dev || !alive || polling || dlnaAdvancingRef.current) return;
      polling = true;
      try {
        const res = await sendDlnaControl({ action: "status", device: dev });
        if (!alive || !res.ok || !res.status || dlnaAdvancingRef.current) return;
        const st = res.status;

        if (st.duration > 0) setDuration(st.duration);

        const knownDur = currentTrackRef.current?.duration ?? 0;
        const decision = evaluateDlnaProgress({
          state: st.state,
          currentTime: st.currentTime,
          reportedDuration: st.duration,
          knownTrackDuration: knownDur,
          wasPlaying: dlnaWasPlayingRef.current,
          userPaused: dlnaUserPausedRef.current,
          elapsedSinceCastMs: Date.now() - dlnaCastAtRef.current,
          maxSeenTime: dlnaMaxSeenTimeRef.current,
          endStallCount: dlnaEndStallCountRef.current,
          everReportedTime: dlnaEverReportedTimeRef.current,
        });

        dlnaMaxSeenTimeRef.current = decision.nextMaxSeenTime;
        dlnaEndStallCountRef.current = decision.nextEndStallCount;
        dlnaEverReportedTimeRef.current = decision.nextEverReportedTime;

        if (decision.ended) {
          dlnaAdvancingRef.current = true;
          dlnaWasPlayingRef.current = false;
          const next = pickNextTrack(false);
          if (next) {
            loadAndPlay(next);
          } else {
            dlnaAdvancingRef.current = false;
            setIsPlaying(false);
          }
          return;
        }

        if (st.state === "PLAYING") {
          setIsPlaying(true);
          setIsLoading(false);
          dlnaWasPlayingRef.current = true;
          if (st.currentTime > 0 || Date.now() - dlnaCastAtRef.current > 2500) {
            setCurrentTime(st.currentTime);
          }
        } else if (st.state === "PAUSED_PLAYBACK") {
          setIsPlaying(false);
          setIsLoading(false);
          if (st.currentTime > 0) setCurrentTime(st.currentTime);
        } else if (st.state === "TRANSITIONING") {
          setIsLoading(true);
        }
      } finally {
        polling = false;
      }
    };

    const timer = window.setInterval(() => void poll(), 1200);
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [activeDlnaDevice, loadAndPlay, pickNextTrack, sendDlnaControl]);

  const toggleShuffle = React.useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHUFFLE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const cycleRepeat = React.useCallback(() => {
    setRepeat((prev) => {
      const next: RepeatMode = prev === "all" ? "one" : prev === "one" ? "off" : "all";
      try {
        window.localStorage.setItem(REPEAT_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const setPlaybackRate = React.useCallback((rate: number) => {
    setPlaybackRateState(rate);
  }, []);

  const setEqPreset = React.useCallback((preset: EqPresetId) => {
    setEqPresetState(preset);
    try {
      window.localStorage.setItem(EQ_KEY, preset);
    } catch {
      /* ignore */
    }
  }, []);

  const removeTrackFromQueue = React.useCallback((id: string) => {
    setQueueState((prev) => prev.filter((t) => t.id !== id));
    if (currentTrackRef.current?.id === id) {
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute("src");
        el.removeAttribute("data-track-id");
        el.load();
      }
      setCurrentTrack(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    }
  }, []);

  const dismissPlayer = React.useCallback(() => {
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      void sendDlnaControl({ action: "stop", device: dlnaDev });
      setActiveDlnaDevice(null);
      activeDlnaRef.current = null;
      dlnaWasPlayingRef.current = false;
    }
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.removeAttribute("data-track-id");
      el.load();
    }
    playedIdRef.current = null;
    setCurrentTrack(null);
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
  }, [sendDlnaControl]);

  const sampleFrequency = React.useCallback((target: Uint8Array<ArrayBuffer>): boolean => {
    const analyser = graphRef.current?.analyser;
    if (!analyser) return false;
    analyser.getByteFrequencyData(target);
    return true;
  }, []);

  const sampleWaveform = React.useCallback((target: Uint8Array<ArrayBuffer>): boolean => {
    const analyser = graphRef.current?.analyser;
    if (!analyser) return false;
    analyser.getByteTimeDomainData(target);
    return true;
  }, []);

  // 系统 MediaSession 集成（支持耳机线控、macOS 控制中心、Windows 媒体浮窗）
  React.useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      return;
    }
    const cover = musicCoverHref(currentTrack.cover_path);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist || "本地曲库",
      album: currentTrack.album || "墨池 Inkwell",
      artwork: cover ? [{ src: cover, sizes: "512x512", type: "image/jpeg" }] : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [currentTrack, isPlaying]);

  React.useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler("play", () => togglePlay());
      ms.setActionHandler("pause", () => togglePlay());
      ms.setActionHandler("previoustrack", () => prevTrack());
      ms.setActionHandler("nexttrack", () => nextTrack());
      ms.setActionHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") seek(d.seekTime);
      });
    } catch {
      /* ignore unsupported actions */
    }
  }, [nextTrack, prevTrack, seek, togglePlay]);

  // 音频事件监听
  const handleTimeUpdate = React.useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
  }, []);

  const handleLoadedMetadata = React.useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) {
      setDuration(d);
      const cur = currentTrackRef.current;
      if (cur && (!cur.duration || Math.abs(cur.duration - d) > 1.5)) {
        syncTrack({ id: cur.id, duration: Math.round(d * 10) / 10 });
        void saveTrackVisuals({ id: cur.id, duration: d });
      }
    }
    setIsLoading(false);
  }, [syncTrack]);

  const handleEnded = React.useCallback(() => {
    const next = pickNextTrack(false);
    if (next) {
      if (next.id === currentTrackRef.current?.id) {
        const el = audioRef.current;
        if (el) {
          el.currentTime = 0;
          void el.play().then(() => setIsPlaying(true));
        }
      } else {
        loadAndPlay(next);
      }
    } else {
      setIsPlaying(false);
    }
  }, [loadAndPlay, pickNextTrack]);

  const value = React.useMemo<MusicPlayerContextValue>(
    () => ({
      queue,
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
      lyricsStatus,
      fetchingLyricsTrackId,
      activeDlnaDevice,
      dlnaConnecting,
      audioOutputs,
      activeSinkId,
      activeSinkLabel,
      canSelectSink,
      canAirPlay,
      connectDlnaDevice,
      disconnectDlnaDevice,
      refreshAudioOutputs,
      selectAudioOutput,
      openAirPlayPicker,
      playTrack,
      setQueue: setQueueState,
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
      dismissPlayer,
      sampleFrequency,
      sampleWaveform,
    }),
    [
      queue,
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
      lyricsStatus,
      fetchingLyricsTrackId,
      activeDlnaDevice,
      dlnaConnecting,
      audioOutputs,
      activeSinkId,
      activeSinkLabel,
      canSelectSink,
      canAirPlay,
      connectDlnaDevice,
      disconnectDlnaDevice,
      refreshAudioOutputs,
      selectAudioOutput,
      openAirPlayPicker,
      playTrack,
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
      dismissPlayer,
      sampleFrequency,
      sampleWaveform,
    ],
  );

  return (
    <MusicPlayerContext.Provider value={value}>
      {children}
      {/* 持久化原生音频元素，跨页面切换绝不中断播放 */}
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={() => setIsLoading(false)}
        onWaiting={() => setIsLoading(true)}
        onPlaying={() => {
          setIsPlaying(true);
          setIsLoading(false);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
      />
    </MusicPlayerContext.Provider>
  );
}
