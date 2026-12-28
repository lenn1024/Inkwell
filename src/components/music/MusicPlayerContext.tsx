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
import {
  clampPlaybackTime,
  MUSIC_PLAYBACK_STORAGE_KEY,
  parseSavedPlayback,
  pickNewerPlayback,
  type InitialMusicPlayback,
  type SavedMusicPlayback,
} from "@/lib/music-playback";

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
  dockDismissed: boolean;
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

export function MusicPlayerProvider({
  children,
  initialPlayback = null,
}: {
  children: React.ReactNode;
  initialPlayback?: InitialMusicPlayback | null;
}) {
  const { toast } = useToast();
  const initialDuration = initialPlayback
    ? initialPlayback.track.duration && initialPlayback.track.duration > 0
      ? initialPlayback.track.duration
      : initialPlayback.duration
    : 0;
  const initialTime = initialPlayback ? clampPlaybackTime(initialPlayback.currentTime, initialDuration) : 0;

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const graphRef = React.useRef<WebAudioGraph | null>(null);
  const paletteCacheRef = React.useRef<Map<string, [string, string, string]>>(new Map());
  const playedIdRef = React.useRef<string | null>(null);
  const lyricsAttemptedRef = React.useRef<Set<string>>(new Set());
  const lyricsInFlightRef = React.useRef<Map<string, Promise<string | null>>>(new Map());
  const coverAttemptedRef = React.useRef<Set<string>>(new Set());
  const coverInFlightRef = React.useRef<Map<string, Promise<{ coverPath: string; updatedTrackIds: string[] } | null>>>(new Map());

  const [queue, setQueueState] = React.useState<MusicTrackRow[]>(() =>
    initialPlayback ? [initialPlayback.track] : [],
  );
  const [currentTrack, setCurrentTrack] = React.useState<MusicTrackRow | null>(
    () => initialPlayback?.track ?? null,
  );
  // 冷启动恢复到暂停态时，非音乐页默认不弹出浮层；点击播放或切歌后显示
  const [dockDismissed, setDockDismissed] = React.useState<boolean>(() => Boolean(initialPlayback));
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(initialTime);
  const [duration, setDuration] = React.useState(initialDuration);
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
  const currentTimeRef = React.useRef(currentTime);
  currentTimeRef.current = currentTime;
  const durationRef = React.useRef(duration);
  durationRef.current = duration;
  const pendingRestoreTimeRef = React.useRef<number | null>(initialTime > 0 ? initialTime : null);
  const pendingRestoreTrackRef = React.useRef<SavedMusicPlayback | null>(null);
  const lastLocalSaveAtRef = React.useRef(0);
  const lastServerSaveAtRef = React.useRef(0);
  const lastSavedSigRef = React.useRef("");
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

  // 将当前播放曲目与进度写入 localStorage（高频）+ SQLite（低频/关键事件/页面卸载 beacon）
  const persistPlayback = React.useCallback(
    (opts?: {
      forceServer?: boolean;
      beacon?: boolean;
      trackOverride?: MusicTrackRow | null;
      timeOverride?: number;
      durationOverride?: number;
    }) => {
      const track = opts?.trackOverride !== undefined ? opts.trackOverride : currentTrackRef.current;
      if (!track) return;

      const dur =
        opts?.durationOverride !== undefined
          ? opts.durationOverride
          : durationRef.current || track.duration || 0;
      const rawTime = opts?.timeOverride !== undefined ? opts.timeOverride : currentTimeRef.current;
      const clamped = clampPlaybackTime(rawTime, dur);
      const now = Date.now();
      const forceServer = Boolean(opts?.forceServer || opts?.beacon);
      const sig = `${track.id}@${Math.round(clamped * 2)}`;

      if (!forceServer && sig === lastSavedSigRef.current) return;

      const payload: SavedMusicPlayback = {
        trackId: track.id,
        currentTime: clamped,
        duration: Number.isFinite(dur) && dur > 0 ? Math.round(dur * 10) / 10 : 0,
        updatedAt: now,
      };

      // 1) localStorage：普通播放 1s 节流，关键事件立即落盘
      if (forceServer || now - lastLocalSaveAtRef.current >= 1000) {
        lastLocalSaveAtRef.current = now;
        lastSavedSigRef.current = sig;
        try {
          window.localStorage.setItem(MUSIC_PLAYBACK_STORAGE_KEY, JSON.stringify(payload));
        } catch {
          /* ignore */
        }
      }

      // 2) SQLite app_settings：普通播放 5s 节流，切歌/暂停/拖动/卸载立即落盘
      if (forceServer || now - lastServerSaveAtRef.current >= 5000) {
        lastServerSaveAtRef.current = now;
        const body = JSON.stringify(payload);
        if (opts?.beacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          try {
            const blob = new Blob([body], { type: "application/json" });
            navigator.sendBeacon("/api/music/playback", blob);
            return;
          } catch {
            /* fall through to keepalive fetch */
          }
        }
        void fetch("/api/music/playback", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          keepalive: true,
        }).catch(() => {
          /* ignore */
        });
      }
    },
    [],
  );

  const clearPersistedPlayback = React.useCallback(() => {
    lastSavedSigRef.current = "";
    try {
      window.localStorage.removeItem(MUSIC_PLAYBACK_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    void fetch("/api/music/playback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clear: true }),
      keepalive: true,
    }).catch(() => {
      /* ignore */
    });
  }, []);

  // 为恢复的曲目预装载 <audio> 元数据（不自动发声，待用户点击播放即可无缝续播）
  const primeRestoredAudio = React.useCallback((track: MusicTrackRow, targetTime: number) => {
    const el = audioRef.current;
    if (!el) return;
    pendingRestoreTimeRef.current = targetTime > 0 ? targetTime : null;
    if (el.getAttribute("data-track-id") !== track.id) {
      el.src = musicStreamHref(track.id);
      el.setAttribute("data-track-id", track.id);
      el.load();
    } else if (el.readyState >= 1 && targetTime > 0) {
      try {
        el.currentTime = targetTime;
        pendingRestoreTimeRef.current = null;
      } catch {
        /* wait for loadedmetadata */
      }
    }
  }, []);

  // 从 localStorage 恢复偏好 + 裁决 localStorage 与服务端 SQLite 的最新播放断点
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

      const localSaved = parseSavedPlayback(window.localStorage.getItem(MUSIC_PLAYBACK_STORAGE_KEY));
      const serverSaved: SavedMusicPlayback | null = initialPlayback
        ? {
            trackId: initialPlayback.trackId,
            currentTime: initialTime,
            duration: initialDuration,
            updatedAt: initialPlayback.updatedAt,
          }
        : null;
      const winner = pickNewerPlayback(serverSaved, localSaved);

      if (winner) {
        if (initialPlayback && winner.trackId === initialPlayback.trackId) {
          const t = clampPlaybackTime(winner.currentTime, initialDuration || winner.duration);
          setCurrentTime(t);
          currentTimeRef.current = t;
          primeRestoredAudio(initialPlayback.track, t);
          // 将较新的服务端记录同步回 localStorage
          if (!localSaved || serverSaved && serverSaved.updatedAt > localSaved.updatedAt) {
            window.localStorage.setItem(MUSIC_PLAYBACK_STORAGE_KEY, JSON.stringify(winner));
          }
        } else if (localSaved && winner === localSaved) {
          // localStorage 里有更新的曲目断点（如服务重启前 beacon 尚未落盘），待曲库加载时自动恢复
          pendingRestoreTrackRef.current = localSaved;
          if (initialPlayback) {
            primeRestoredAudio(initialPlayback.track, initialTime);
          }
        }
      }

      // 兜底：若 SSR 命中了静态壳缓存，冷启动后再向 /api/music/playback 校验一次最新断点
      const localTs = localSaved?.updatedAt ?? 0;
      const serverTs = initialPlayback?.updatedAt ?? 0;
      const knownTs = Math.max(localTs, serverTs);
      void fetch("/api/music/playback", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { ok?: boolean; data?: InitialMusicPlayback | null } | null) => {
          const remote = json?.ok ? json.data : null;
          if (!remote || !remote.track) return;
          // 仅在尚未主动播放且服务端记录更新时同步
          if (audioRef.current && !audioRef.current.paused) return;
          if (remote.updatedAt <= knownTs && currentTrackRef.current) return;
          const dur =
            remote.track.duration && remote.track.duration > 0 ? remote.track.duration : remote.duration;
          const t = clampPlaybackTime(remote.currentTime, dur);
          setCurrentTrack(remote.track);
          currentTrackRef.current = remote.track;
          setDuration(dur);
          durationRef.current = dur;
          setCurrentTime(t);
          currentTimeRef.current = t;
          setQueueState((prev) => (prev.length === 0 ? [remote.track] : prev));
          primeRestoredAudio(remote.track, t);
          try {
            window.localStorage.setItem(
              MUSIC_PLAYBACK_STORAGE_KEY,
              JSON.stringify({
                trackId: remote.trackId,
                currentTime: t,
                duration: dur,
                updatedAt: remote.updatedAt,
              }),
            );
          } catch {
            /* ignore */
          }
        })
        .catch(() => {
          /* ignore */
        });
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 页面切后台、刷新、关闭或重启前通过 sendBeacon 落盘精确秒数
  React.useEffect(() => {
    const flushOnLeave = () => {
      if (!currentTrackRef.current) return;
      persistPlayback({ forceServer: true, beacon: true });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushOnLeave();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", flushOnLeave);
    window.addEventListener("beforeunload", flushOnLeave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", flushOnLeave);
      window.removeEventListener("beforeunload", flushOnLeave);
    };
  }, [persistPlayback]);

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
    const patchKeys = Object.keys(patch) as Array<keyof MusicTrackRow>;
    setQueueState((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.id !== patch.id) return t;
        if (!patchKeys.some((k) => t[k] !== patch[k])) return t;
        changed = true;
        return { ...t, ...patch };
      });
      return changed ? next : prev;
    });
    setCurrentTrack((prev) => {
      if (!prev || prev.id !== patch.id) return prev;
      if (!patchKeys.some((k) => prev[k] !== patch[k])) return prev;
      return { ...prev, ...patch };
    });
  }, []);

  const syncTracksBatch = React.useCallback((ids: string[], patch: Partial<MusicTrackRow>) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const patchKeys = Object.keys(patch) as Array<keyof MusicTrackRow>;
    setQueueState((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (!idSet.has(t.id)) return t;
        if (!patchKeys.some((k) => t[k] !== patch[k])) return t;
        changed = true;
        return { ...t, ...patch };
      });
      return changed ? next : prev;
    });
    setCurrentTrack((prev) => {
      if (!prev || !idSet.has(prev.id)) return prev;
      if (!patchKeys.some((k) => prev[k] !== patch[k])) return prev;
      return { ...prev, ...patch };
    });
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
      pendingRestoreTimeRef.current = null;
      pendingRestoreTrackRef.current = null;
      setDockDismissed(false);
      setCurrentTrack(track);
      currentTrackRef.current = track;
      setCurrentTime(0);
      currentTimeRef.current = 0;
      const trackDur = track.duration ?? 0;
      setDuration(trackDur);
      durationRef.current = trackDur;
      setIsLoading(true);
      setLyricsStatus(track.lyrics && track.lyrics.trim() ? "synced" : "idle");

      persistPlayback({
        forceServer: true,
        trackOverride: track,
        timeOverride: 0,
        durationOverride: trackDur,
      });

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
    [ensureAudioGraph, fetchCoverForTrack, fetchLyricsForTrack, muted, persistPlayback, playbackRate, sendDlnaControl, toast, volume],
  );

  // 更新待播队列时，同步恢复 localStorage 中更新的曲目断点 & 刷新当前曲目最新元数据
  const setQueue = React.useCallback(
    (tracks: MusicTrackRow[]) => {
      setQueueState(tracks);
      const pending = pendingRestoreTrackRef.current;
      if (pending) {
        const hit = tracks.find((t) => t.id === pending.trackId);
        pendingRestoreTrackRef.current = null;
        if (hit) {
          const dur = hit.duration && hit.duration > 0 ? hit.duration : pending.duration;
          const t = clampPlaybackTime(pending.currentTime, dur);
          setCurrentTrack(hit);
          currentTrackRef.current = hit;
          setDuration(dur);
          durationRef.current = dur;
          setCurrentTime(t);
          currentTimeRef.current = t;
          primeRestoredAudio(hit, t);
          persistPlayback({
            forceServer: true,
            trackOverride: hit,
            timeOverride: t,
            durationOverride: dur,
          });
          return;
        }
      }
      const cur = currentTrackRef.current;
      if (cur) {
        const fresh = tracks.find((t) => t.id === cur.id);
        if (fresh) {
          setCurrentTrack((prev) => {
            if (!prev || prev.id !== fresh.id) return prev;
            const changed = (Object.keys(fresh) as Array<keyof MusicTrackRow>).some(
              (k) => prev[k] !== fresh[k],
            );
            return changed ? { ...prev, ...fresh } : prev;
          });
        }
      }
    },
    [persistPlayback, primeRestoredAudio],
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
        persistPlayback({ forceServer: true });
        void sendDlnaControl({ action: "pause", device: dlnaDev });
      } else {
        setDockDismissed(false);
        setIsPlaying(true);
        dlnaUserPausedRef.current = false;
        dlnaWasPlayingRef.current = true;
        void sendDlnaControl({ action: "play", device: dlnaDev });
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    const cur = currentTrackRef.current;
    if (!cur) {
      if (queueRef.current.length > 0) {
        loadAndPlay(queueRef.current[0]);
      }
      return;
    }
    if (el.paused) {
      setDockDismissed(false);
      ensureAudioGraph();
      // 若从重启/关闭迷你浮层后恢复播放，确保 audio 绑定了当前曲目并精确跳转到上次进度
      if (el.getAttribute("data-track-id") !== cur.id) {
        el.src = musicStreamHref(cur.id);
        el.setAttribute("data-track-id", cur.id);
        pendingRestoreTimeRef.current = currentTimeRef.current > 0 ? currentTimeRef.current : null;
        el.load();
      } else if (pendingRestoreTimeRef.current !== null && el.readyState >= 1) {
        const target = clampPlaybackTime(
          pendingRestoreTimeRef.current,
          Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current,
        );
        pendingRestoreTimeRef.current = null;
        try {
          el.currentTime = target;
        } catch {
          /* ignore */
        }
        setCurrentTime(target);
        currentTimeRef.current = target;
      }
      el.playbackRate = playbackRate;
      el.volume = muted ? 0 : volume;
      void el
        .play()
        .then(() => {
          setIsPlaying(true);
          if (playedIdRef.current !== cur.id) {
            playedIdRef.current = cur.id;
            void recordTrackPlay({ id: cur.id, duration: cur.duration });
          }
          if (!cur.lyrics || !cur.lyrics.trim()) {
            void fetchLyricsForTrack(cur);
          }
          if (!cur.cover_path) {
            void fetchCoverForTrack(cur);
          }
        })
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
      persistPlayback({ forceServer: true });
    }
  }, [
    ensureAudioGraph,
    fetchCoverForTrack,
    fetchLyricsForTrack,
    isPlaying,
    loadAndPlay,
    muted,
    persistPlayback,
    playbackRate,
    sendDlnaControl,
    volume,
  ]);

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
    if (el && (el.currentTime > 3 || currentTimeRef.current > 3)) {
      pendingRestoreTimeRef.current = null;
      if (el.readyState >= 1) {
        el.currentTime = 0;
      }
      setCurrentTime(0);
      currentTimeRef.current = 0;
      persistPlayback({ forceServer: true, timeOverride: 0 });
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
  }, [loadAndPlay, persistPlayback]);

  const seek = React.useCallback((seconds: number) => {
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      const clamped = Math.max(0, Math.min(seconds, durationRef.current || seconds));
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
      dlnaMaxSeenTimeRef.current = clamped;
      dlnaEndStallCountRef.current = 0;
      persistPlayback({ forceServer: true, timeOverride: clamped });
      void sendDlnaControl({ action: "seek", device: dlnaDev, seconds: clamped });
      return;
    }
    const el = audioRef.current;
    const max = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current;
    const clamped = Math.max(0, Math.min(seconds, max || seconds));
    if (el && el.readyState >= 1 && el.getAttribute("data-track-id") === currentTrackRef.current?.id) {
      pendingRestoreTimeRef.current = null;
      try {
        el.currentTime = clamped;
      } catch {
        pendingRestoreTimeRef.current = clamped;
      }
    } else {
      pendingRestoreTimeRef.current = clamped;
    }
    setCurrentTime(clamped);
    currentTimeRef.current = clamped;
    persistPlayback({ forceServer: true, timeOverride: clamped });
  }, [persistPlayback, sendDlnaControl]);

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
          const resumeSec = currentTrackRef.current?.id === track.id ? currentTimeRef.current : 0;
          setDockDismissed(false);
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
          if (resumeSec > 2) {
            dlnaMaxSeenTimeRef.current = resumeSec;
            void sendDlnaControl({ action: "seek", device, seconds: resumeSec });
          }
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
    persistPlayback({ forceServer: true });
    const dev = activeDlnaRef.current;
    setActiveDlnaDevice(null);
    activeDlnaRef.current = null;
    dlnaWasPlayingRef.current = false;
    setIsPlaying(false);
    if (dev) {
      void sendDlnaControl({ action: "stop", device: dev });
      toast({ title: `已断开「${dev.name}」，切回本机播放`, variant: "default", duration: 2200 });
    }
  }, [persistPlayback, sendDlnaControl, toast]);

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
            persistPlayback({ forceServer: true, timeOverride: 0 });
          }
          return;
        }

        if (st.state === "PLAYING") {
          setIsPlaying(true);
          setIsLoading(false);
          dlnaWasPlayingRef.current = true;
          if (st.currentTime > 0 || Date.now() - dlnaCastAtRef.current > 2500) {
            setCurrentTime(st.currentTime);
            currentTimeRef.current = st.currentTime;
            persistPlayback({ timeOverride: st.currentTime });
          }
        } else if (st.state === "PAUSED_PLAYBACK") {
          setIsPlaying(false);
          setIsLoading(false);
          if (st.currentTime > 0) {
            setCurrentTime(st.currentTime);
            currentTimeRef.current = st.currentTime;
            persistPlayback({ forceServer: true, timeOverride: st.currentTime });
          }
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
  }, [activeDlnaDevice, loadAndPlay, persistPlayback, pickNextTrack, sendDlnaControl]);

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
      pendingRestoreTimeRef.current = null;
      setCurrentTrack(null);
      currentTrackRef.current = null;
      setIsPlaying(false);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setDuration(0);
      durationRef.current = 0;
      clearPersistedPlayback();
    }
  }, [clearPersistedPlayback]);

  // 关闭迷你浮层：暂停播放并收起浮层，但保留上次播放歌曲与进度，回到 /music 仍可无缝续播
  const dismissPlayer = React.useCallback(() => {
    persistPlayback({ forceServer: true });
    const dlnaDev = activeDlnaRef.current;
    if (dlnaDev) {
      void sendDlnaControl({ action: "stop", device: dlnaDev });
      setActiveDlnaDevice(null);
      activeDlnaRef.current = null;
      dlnaWasPlayingRef.current = false;
    }
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setDockDismissed(true);
  }, [persistPlayback, sendDlnaControl]);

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

  // 应用待恢复的断点进度（在 loadedmetadata / canplay 就绪时执行）
  const applyPendingRestoreTime = React.useCallback((el: HTMLAudioElement) => {
    if (pendingRestoreTimeRef.current === null) return;
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current;
    const target = clampPlaybackTime(pendingRestoreTimeRef.current, d);
    pendingRestoreTimeRef.current = null;
    if (target > 0) {
      try {
        el.currentTime = target;
      } catch {
        /* ignore */
      }
      setCurrentTime(target);
      currentTimeRef.current = target;
    }
  }, []);

  // 音频事件监听
  const handleTimeUpdate = React.useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    // 预加载尚未定位到恢复进度前，忽略 <audio> 自动触发的 0 秒重置，防止抹掉上次进度
    if (pendingRestoreTimeRef.current !== null && el.paused && el.currentTime < 0.5) {
      return;
    }
    setCurrentTime(el.currentTime);
    currentTimeRef.current = el.currentTime;
    persistPlayback({ timeOverride: el.currentTime });
  }, [persistPlayback]);

  const handleLoadedMetadata = React.useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) {
      setDuration(d);
      durationRef.current = d;
      const cur = currentTrackRef.current;
      if (cur && (!cur.duration || Math.abs(cur.duration - d) > 1.5)) {
        syncTrack({ id: cur.id, duration: Math.round(d * 10) / 10 });
        void saveTrackVisuals({ id: cur.id, duration: d });
      }
    }
    applyPendingRestoreTime(el);
    setIsLoading(false);
  }, [applyPendingRestoreTime, syncTrack]);

  const handleCanPlay = React.useCallback(() => {
    const el = audioRef.current;
    if (el) applyPendingRestoreTime(el);
    setIsLoading(false);
  }, [applyPendingRestoreTime]);

  const handlePauseEvent = React.useCallback(() => {
    setIsPlaying(false);
    if (pendingRestoreTimeRef.current === null && currentTrackRef.current) {
      persistPlayback({ forceServer: true });
    }
  }, [persistPlayback]);

  const handleEnded = React.useCallback(() => {
    const next = pickNextTrack(false);
    if (next) {
      if (next.id === currentTrackRef.current?.id) {
        const el = audioRef.current;
        if (el) {
          el.currentTime = 0;
          currentTimeRef.current = 0;
          setCurrentTime(0);
          persistPlayback({ forceServer: true, timeOverride: 0 });
          void el.play().then(() => setIsPlaying(true));
        }
      } else {
        loadAndPlay(next);
      }
    } else {
      setIsPlaying(false);
      persistPlayback({ forceServer: true, timeOverride: 0 });
    }
  }, [loadAndPlay, persistPlayback, pickNextTrack]);

  const value = React.useMemo<MusicPlayerContextValue>(
    () => ({
      queue,
      currentTrack,
      dockDismissed,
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
      dismissPlayer,
      sampleFrequency,
      sampleWaveform,
    }),
    [
      queue,
      currentTrack,
      dockDismissed,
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
        onCanPlay={handleCanPlay}
        onWaiting={() => setIsLoading(true)}
        onPlaying={() => {
          setIsPlaying(true);
          setIsLoading(false);
        }}
        onPause={handlePauseEvent}
        onEnded={handleEnded}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
      />
    </MusicPlayerContext.Provider>
  );
}
