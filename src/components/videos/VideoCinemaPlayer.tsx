"use client";

import * as React from "react";
import {
  Camera,
  Cast,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  Maximize,
  Minimize,
  NotebookPen,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Subtitles,
  Tv,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatDuration } from "@/lib/music-core";
import {
  formatResolutionBadge,
  formatVideoSize,
  needsServerTranscode,
  srtToWebVtt,
  videoPosterHref,
  videoStreamHref,
  videoSubtitleHref,
  type VideoRow,
} from "@/lib/videos-core";
import type { DlnaDevice, DlnaPlaybackStatus } from "@/lib/dlna";
import { saveVideoProgress, updateVideoMeta } from "@/lib/actions/videos";
import { useMusicPlayer } from "@/components/music/MusicPlayerContext";
import {
  captureCurrentFrameAsPoster,
  probeAndCapturePosterOnServer,
} from "./poster-capture";
import { VideoCastPopover } from "./VideoCastPopover";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * 沉浸影院级本地视频播放器：
 * - 完整快捷键（Space / ← → / ↑ ↓ / M / F / P / Esc）
 * - 自动断点续播与进度持久化、画中画（PiP）、外挂字幕（自动 .srt→.vtt 或临时载入）
 * - 一键截帧下载 PNG、当前帧设为海报、右侧折叠式观影笔记与标签面板
 * - 播放视频时自动暂停墨池后台音乐，避免声音冲突
 */
export function VideoCinemaPlayer({
  video,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onVideoUpdated,
  onToggleFavorite,
}: {
  video: VideoRow;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onVideoUpdated: (patch: Partial<VideoRow> & { id: string }) => void;
  onToggleFavorite: (video: VideoRow) => void;
}) {
  const { toast } = useToast();
  const { isPlaying: musicPlaying, togglePlay: toggleMusic } = useMusicPlayer();

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const subInputRef = React.useRef<HTMLInputElement | null>(null);
  const hideTimerRef = React.useRef<number | undefined>(undefined);
  const lastSavedRef = React.useRef<number>(0);
  const playCountedRef = React.useRef<string | null>(null);
  const resumedRef = React.useRef<string | null>(null);

  const initialTranscode = needsServerTranscode(video.format);
  const initialResumePos =
    video.last_position > 3 && (!video.duration || video.last_position < video.duration * 0.96)
      ? video.last_position
      : 0;

  const [playing, setPlaying] = React.useState(false);
  const [transcodeMode, setTranscodeMode] = React.useState(initialTranscode);
  const [streamOffset, setStreamOffset] = React.useState(initialTranscode ? initialResumePos : 0);
  const [currentTime, setCurrentTime] = React.useState(video.last_position || 0);
  const [duration, setDuration] = React.useState(video.duration ?? 0);
  const [volume, setVolume] = React.useState(0.9);
  const [muted, setMuted] = React.useState(false);
  const [rate, setRate] = React.useState(1);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [fillMode, setFillMode] = React.useState<"contain" | "cover">("contain");
  const [controlsVisible, setControlsVisible] = React.useState(true);
  const [subtitlesOn, setSubtitlesOn] = React.useState(Boolean(video.subtitle_path));
  const [customSubUrl, setCustomSubUrl] = React.useState<string | null>(null);
  const [playbackError, setPlaybackError] = React.useState<string | null>(null);

  // 局域网 DLNA 投屏状态
  const [castDevice, setCastDevice] = React.useState<DlnaDevice | null>(null);
  const [castConnecting, setCastConnecting] = React.useState(false);
  const [castForceTranscode, setCastForceTranscode] = React.useState(false);
  const [castTranscoded, setCastTranscoded] = React.useState(false);
  const [castDelivery, setCastDelivery] = React.useState<"native" | "hls" | "mp4">("native");
  const [castStreamOffset, setCastStreamOffset] = React.useState(0);
  const [castState, setCastState] = React.useState<DlnaPlaybackStatus["state"]>("UNKNOWN");
  const [canAirPlay, setCanAirPlay] = React.useState(false);

  const transcodeModeRef = React.useRef(transcodeMode);
  const streamOffsetRef = React.useRef(streamOffset);
  const castDeviceRef = React.useRef<DlnaDevice | null>(castDevice);
  const castTranscodedRef = React.useRef(castTranscoded);
  const castDeliveryRef = React.useRef<"native" | "hls" | "mp4">(castDelivery);
  const castStreamOffsetRef = React.useRef(castStreamOffset);
  const castForceTranscodeRef = React.useRef(castForceTranscode);
  const seekLockUntilRef = React.useRef(0);
  const currentTimeRef = React.useRef(currentTime);
  const playingRef = React.useRef(playing);
  transcodeModeRef.current = transcodeMode;
  streamOffsetRef.current = streamOffset;
  castDeviceRef.current = castDevice;
  castTranscodedRef.current = castTranscoded;
  castDeliveryRef.current = castDelivery;
  castStreamOffsetRef.current = castStreamOffset;
  castForceTranscodeRef.current = castForceTranscode;
  currentTimeRef.current = currentTime;
  playingRef.current = playing;

  // 检测 Safari 原生隔空播放 AirPlay 能力
  React.useEffect(() => {
    const el = videoRef.current as (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void }) | null;
    setCanAirPlay(typeof el?.webkitShowPlaybackTargetPicker === "function");
  }, [video.id]);

  // 右侧观影笔记与元信息抽屉
  const [notesOpen, setNotesOpen] = React.useState(false);
  const [editTitle, setEditTitle] = React.useState(video.title);
  const [editTags, setEditTags] = React.useState(video.tags);
  const [editNotes, setEditNotes] = React.useState(video.notes);
  const [savingNotes, setSavingNotes] = React.useState(false);

  // 切换视频时重置状态（仅在 video.id 变化时重置播放流）
  const prevVideoIdRef = React.useRef(video.id);
  React.useEffect(() => {
    setEditTitle(video.title);
    setEditTags(video.tags);
    setEditNotes(video.notes);
    if (video.duration && video.duration > 0) {
      setDuration(video.duration);
    }
    if (prevVideoIdRef.current !== video.id) {
      prevVideoIdRef.current = video.id;
      const useTc = needsServerTranscode(video.format);
      const resumePos =
        video.last_position > 3 && (!video.duration || video.last_position < video.duration * 0.96)
          ? video.last_position
          : 0;
      setTranscodeMode(useTc);
      setStreamOffset(useTc ? resumePos : 0);
      setCurrentTime(video.last_position || 0);
      setDuration(video.duration ?? 0);
      setPlaybackError(null);
      setSubtitlesOn(Boolean(video.subtitle_path));
      setCustomSubUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      resumedRef.current = null;
      lastSavedRef.current = 0;
    }
  }, [
    video.duration,
    video.format,
    video.id,
    video.last_position,
    video.notes,
    video.subtitle_path,
    video.tags,
    video.title,
  ]);

  // 转码模式下若尚无精确时长（例如刚导入 RMVB 立刻点播），立即调用服务端 ffprobe 补全时长与海报
  React.useEffect(() => {
    if (!transcodeMode || (video.duration && video.duration > 0)) return;
    let cancelled = false;
    void probeAndCapturePosterOnServer(video.id).then((res) => {
      if (cancelled || !res) return;
      if (res.duration && res.duration > 0) setDuration(res.duration);
      onVideoUpdated({
        id: video.id,
        poster_path: res.posterPath ?? video.poster_path,
        duration: res.duration ?? video.duration,
        width: res.width ?? video.width,
        height: res.height ?? video.height,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [onVideoUpdated, transcodeMode, video.duration, video.height, video.id, video.poster_path, video.width]);

  React.useEffect(() => {
    return () => {
      if (customSubUrl) URL.revokeObjectURL(customSubUrl);
    };
  }, [customSubUrl]);

  // 进入影院播放时若后台音乐正在响，自动暂停音乐
  React.useEffect(() => {
    if (musicPlaying) toggleMusic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id]);

  // 持久化当前播放进度（支持本机播放与局域网投屏）
  const persistProgress = React.useCallback(
    (force = false, overridePos?: number) => {
      const el = videoRef.current;
      const pos =
        typeof overridePos === "number"
          ? overridePos
          : castDeviceRef.current
            ? currentTimeRef.current
            : el
              ? transcodeModeRef.current
                ? streamOffsetRef.current + el.currentTime
                : el.currentTime
              : currentTimeRef.current;
      const dur =
        !castDeviceRef.current && !transcodeModeRef.current && el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration > 0
            ? duration
            : video.duration;
      if (!force && Math.abs(pos - lastSavedRef.current) < 4) return;
      lastSavedRef.current = pos;

      const incrementPlay = playCountedRef.current !== video.id;
      if (incrementPlay) playCountedRef.current = video.id;

      const patch: Partial<VideoRow> & { id: string } = {
        id: video.id,
        last_position: Math.round(pos * 10) / 10,
        duration: dur ? Math.round(dur * 10) / 10 : video.duration,
        width: el?.videoWidth || video.width,
        height: el?.videoHeight || video.height,
        play_count: incrementPlay ? video.play_count + 1 : video.play_count,
      };
      onVideoUpdated(patch);
      void saveVideoProgress({
        id: video.id,
        position: pos,
        duration: dur,
        width: el?.videoWidth || undefined,
        height: el?.videoHeight || undefined,
        incrementPlay,
      });
    },
    [duration, onVideoUpdated, video.duration, video.height, video.id, video.play_count, video.width],
  );

  // 向局域网 DLNA 设备发送控制指令
  const sendCastControl = React.useCallback(async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/videos/dlna/control", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      ok: boolean;
      error?: string;
      transcoded?: boolean;
      delivery?: "native" | "hls" | "mp4";
      duration?: number;
      status?: DlnaPlaybackStatus;
    };
  }, []);

  // 投屏到指定局域网设备
  const castToDevice = React.useCallback(
    async (
      device: DlnaDevice,
      opts?: { videoId?: string; startSec?: number; forceTranscode?: boolean; silent?: boolean },
    ) => {
      const targetVideoId = opts?.videoId ?? video.id;
      const startSec = opts?.startSec ?? currentTimeRef.current;
      const forceTc = opts?.forceTranscode ?? castForceTranscodeRef.current;
      setCastConnecting(true);
      // 暂停本机播放，避免双端同时出声
      videoRef.current?.pause();
      try {
        const json = await sendCastControl({
          action: "cast",
          device,
          videoId: targetVideoId,
          startSec,
          forceTranscode: forceTc,
        });
        if (!json.ok) {
          toast({
            title: `投屏至「${device.name}」失败`,
            description: json.error ?? "请确认设备处于开机待机状态且与电脑在同一 Wi-Fi",
            variant: "error",
          });
          return false;
        }
        const usedTc = Boolean(json.transcoded);
        const delivery = json.delivery ?? (usedTc ? "mp4" : "native");
        if (json.duration && json.duration > 0) {
          setDuration(json.duration);
        }
        setCastDevice(device);
        setCastTranscoded(usedTc);
        setCastDelivery(delivery);
        setCastStreamOffset(delivery === "mp4" ? Math.max(0, Math.floor(startSec)) : 0);
        seekLockUntilRef.current = Date.now() + 2_600;
        setCastState("PLAYING");
        setPlaying(true);
        setPlaybackError(null);
        setControlsVisible(true);
        if (!opts?.silent) {
          toast({
            title: `已投屏至「${device.name}」`,
            description:
              delivery === "hls"
                ? "已启用 VOD HLS 硬件转码推送（支持显示总时长与电视/网页快进快退）"
                : usedTc
                  ? "已通过 FFmpeg 兼容流推送（H.264/MP4）"
                  : "局域网原画质直推播放中",
            variant: "success",
            duration: 2800,
          });
        }
        return true;
      } catch {
        toast({ title: `连接「${device.name}」失败`, variant: "error" });
        return false;
      } finally {
        setCastConnecting(false);
      }
    },
    [sendCastControl, toast, video.id],
  );

  // 断开投屏并切回本机播放
  const disconnectCast = React.useCallback(
    (resumeLocal = true) => {
      const dev = castDeviceRef.current;
      if (!dev) return;
      persistProgress(true);
      void sendCastControl({ action: "stop", device: dev }).catch(() => {});
      const resumePos = currentTimeRef.current;
      setCastDevice(null);
      setCastState("STOPPED");
      setCastTranscoded(false);
      setCastDelivery("native");
      setCastStreamOffset(0);
      if (resumeLocal) {
        if (transcodeModeRef.current) {
          setStreamOffset(resumePos);
        } else if (videoRef.current) {
          if (resumePos > 1) videoRef.current.currentTime = resumePos;
          void videoRef.current.play().catch(() => {});
        }
        toast({ title: "已切回本机播放", variant: "default", duration: 2000 });
      }
    },
    [persistProgress, sendCastControl, toast],
  );

  // 投屏中切换上一部/下一部视频时，自动推送新视频到同一台局域网设备
  const lastCastVideoIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const dev = castDeviceRef.current;
    if (!dev) {
      lastCastVideoIdRef.current = null;
      return;
    }
    if (lastCastVideoIdRef.current === null) {
      lastCastVideoIdRef.current = video.id;
      return;
    }
    if (lastCastVideoIdRef.current !== video.id) {
      lastCastVideoIdRef.current = video.id;
      const resumePos =
        video.last_position > 3 && (!video.duration || video.last_position < video.duration * 0.96)
          ? video.last_position
          : 0;
      void castToDevice(dev, { videoId: video.id, startSec: resumePos });
    }
  }, [castToDevice, video.duration, video.id, video.last_position]);

  // 投屏期间每 2 秒轮询电视端播放状态与进度
  React.useEffect(() => {
    if (!castDevice) return;
    let active = true;
    const poll = async () => {
      try {
        const json = await sendCastControl({ action: "status", device: castDevice });
        if (!active || !json.ok || !json.status) return;
        const st = json.status;
        setCastState(st.state);
        if (st.state === "PLAYING") setPlaying(true);
        else if (st.state === "PAUSED_PLAYBACK" || st.state === "STOPPED") setPlaying(false);

        if (st.duration > 0 && castDeliveryRef.current !== "mp4") {
          setDuration(st.duration);
        }
        if (Date.now() >= seekLockUntilRef.current && (st.currentTime > 0 || st.state === "PLAYING")) {
          const absPos =
            castDeliveryRef.current === "mp4"
              ? castStreamOffsetRef.current + st.currentTime
              : st.currentTime;
          if (absPos > 0) {
            setCurrentTime(absPos);
            persistProgress(false, absPos);
          }
        }
      } catch {
        /* 忽略单次轮询抖动 */
      }
    };
    const id = window.setInterval(() => void poll(), 2_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [castDevice, persistProgress, sendCastControl]);

  // 关闭前保存进度并停止远程投屏
  const handleClose = React.useCallback(() => {
    persistProgress(true);
    if (castDeviceRef.current) {
      void sendCastControl({ action: "stop", device: castDeviceRef.current }).catch(() => {});
    }
    onClose();
  }, [onClose, persistProgress, sendCastControl]);

  // 自动隐藏控制栏
  const wakeControls = React.useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      const el = videoRef.current;
      if (el && !el.paused) setControlsVisible(false);
    }, 2800);
  }, []);

  React.useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

  // 同步字幕轨道开关
  React.useEffect(() => {
    const el = videoRef.current;
    if (!el || !el.textTracks) return;
    for (let i = 0; i < el.textTracks.length; i++) {
      el.textTracks[i].mode = subtitlesOn ? "showing" : "hidden";
    }
  }, [subtitlesOn, customSubUrl, video.id]);

  // 监听全屏状态
  React.useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const togglePlay = React.useCallback(() => {
    const dev = castDeviceRef.current;
    if (dev) {
      const nextPlaying = !playingRef.current;
      setPlaying(nextPlaying);
      setCastState(nextPlaying ? "PLAYING" : "PAUSED_PLAYBACK");
      void sendCastControl({ action: nextPlaying ? "play" : "pause", device: dev }).catch(() => {});
      wakeControls();
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
    wakeControls();
  }, [sendCastControl, wakeControls]);

  const seekTo = React.useCallback(
    (targetSec: number) => {
      const dev = castDeviceRef.current;
      const el = videoRef.current;
      const max =
        !dev && !transcodeModeRef.current && el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration;
      const clamped = Math.max(0, max > 0 ? Math.min(targetSec, Math.max(0, max - 0.5)) : targetSec);

      if (dev) {
        seekLockUntilRef.current = Date.now() + 3_000;
        setCurrentTime(clamped);
        if (castDeliveryRef.current === "mp4") {
          void castToDevice(dev, { startSec: clamped, silent: true });
        } else {
          void sendCastControl({ action: "seek", device: dev, seconds: clamped })
            .then((res) => {
              if (!res.ok) {
                // 若部分电视固件不支持 SOAP Seek，自动从目标时间重新推送
                void castToDevice(dev, { startSec: clamped, silent: true });
              }
            })
            .catch(() => {
              void castToDevice(dev, { startSec: clamped, silent: true });
            });
        }
        wakeControls();
        return;
      }

      if (transcodeModeRef.current) {
        setStreamOffset(clamped);
        setCurrentTime(clamped);
      } else if (el) {
        el.currentTime = clamped;
        setCurrentTime(clamped);
      }
      wakeControls();
    },
    [castToDevice, duration, sendCastControl, wakeControls],
  );

  const seekBy = React.useCallback(
    (delta: number) => {
      const el = videoRef.current;
      const now = castDeviceRef.current
        ? currentTimeRef.current
        : el
          ? transcodeModeRef.current
            ? streamOffsetRef.current + el.currentTime
            : el.currentTime
          : currentTime;
      seekTo(now + delta);
    },
    [currentTime, seekTo],
  );

  const applyVolume = React.useCallback(
    (nextVol: number, nextMuted = nextVol === 0) => {
      const v = Math.max(0, Math.min(1, nextVol));
      setVolume(v);
      setMuted(nextMuted);
      if (videoRef.current) {
        videoRef.current.volume = v;
        videoRef.current.muted = nextMuted;
      }
      if (castDeviceRef.current) {
        void sendCastControl({
          action: "volume",
          device: castDeviceRef.current,
          volume: nextMuted ? 0 : v,
        }).catch(() => {});
      }
    },
    [sendCastControl],
  );

  const toggleFullscreen = React.useCallback(() => {
    const box = stageRef.current;
    if (!box) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void box.requestFullscreen?.();
    }
  }, []);

  const togglePiP = React.useCallback(async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled && el.requestPictureInPicture) {
        await el.requestPictureInPicture();
      }
    } catch {
      toast({ title: "当前浏览器暂不支持画中画", variant: "default" });
    }
  }, [toast]);

  // 快捷键控制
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

      if (e.key === "Escape") {
        if (!document.fullscreenElement) {
          e.preventDefault();
          handleClose();
        }
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        applyVolume(Math.round((volume + 0.1) * 10) / 10, false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        applyVolume(Math.round((volume - 0.1) * 10) / 10);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        applyVolume(volume, !muted);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        void togglePiP();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [applyVolume, handleClose, muted, seekBy, toggleFullscreen, togglePiP, togglePlay, volume]);

  function handleScreenshot() {
    const el = videoRef.current;
    if (!el || !el.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const link = document.createElement("a");
    link.download = `${video.title.replace(/[\\/:*?"<>|]/g, "_")}-${formatDuration(el.currentTime).replace(/:/g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast({ title: "已下载当前画面截图", variant: "success", duration: 2000 });
  }

  async function handleSetCurrentFrameAsPoster() {
    const el = videoRef.current;
    if (!el || !el.videoWidth) return;
    const res = await captureCurrentFrameAsPoster(video.id, el);
    if (res?.posterPath) {
      onVideoUpdated({
        id: video.id,
        poster_path: res.posterPath,
        duration: res.duration ?? video.duration,
        width: res.width ?? video.width,
        height: res.height ?? video.height,
      });
      toast({ title: "已将当前帧设为视频海报", variant: "success", duration: 2200 });
    } else {
      toast({ title: "截取封面失败", variant: "error" });
    }
  }

  async function handleLoadLocalSubtitle(file: File | undefined) {
    if (!file) return;
    try {
      const raw = await file.text();
      const vtt = srtToWebVtt(raw);
      const blob = new Blob([vtt], { type: "text/vtt" });
      const url = URL.createObjectURL(blob);
      setCustomSubUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setSubtitlesOn(true);
      toast({ title: `已载入字幕「${file.name}」`, variant: "success", duration: 2200 });
    } catch {
      toast({ title: "读取字幕文件失败", variant: "error" });
    }
  }

  async function handleSaveNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!editTitle.trim()) return;
    setSavingNotes(true);
    try {
      const res = await updateVideoMeta({
        id: video.id,
        title: editTitle.trim(),
        tags: editTags,
        notes: editNotes,
      });
      if (res.ok) {
        onVideoUpdated({
          id: video.id,
          title: editTitle.trim(),
          tags: editTags,
          notes: editNotes.trim(),
        });
        toast({ title: "视频信息与笔记已保存", variant: "success", duration: 2000 });
      } else {
        toast({ title: "保存失败", description: res.error, variant: "error" });
      }
    } finally {
      setSavingNotes(false);
    }
  }

  const subtitleSrc = customSubUrl ?? (video.subtitle_path ? videoSubtitleHref(video.id) : null);
  const resBadge = formatResolutionBadge(video.width, video.height);
  const posterUrl = videoPosterHref(video.poster_path);
  const autoTranscode = needsServerTranscode(video.format);
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in bg-black text-white">
      {/* 影院主体：全视口视频舞台 + 可折叠右侧笔记抽屉 */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={stageRef}
          onMouseMove={wakeControls}
          onMouseLeave={() => {
            if (playing) setControlsVisible(false);
          }}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black select-none"
        >
          {/* 悬浮影院顶栏（播放时自动淡出，让视频真正占满 100% 视口） */}
          <header
            className={cn(
              "absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-4 pt-3 pb-8 transition-opacity duration-300 sm:px-6",
              controlsVisible || !playing || notesOpen || Boolean(castDevice)
                ? "opacity-100"
                : "pointer-events-none opacity-0",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                aria-label="返回视频库"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-black/30 text-white/85 backdrop-blur-sm transition-colors hover:bg-white/15 hover:text-white"
              >
                <X size={18} />
              </button>
              <h2 className="truncate text-[15px] font-semibold text-white drop-shadow-sm">{video.title}</h2>
              {resBadge && (
                <span className="shrink-0 rounded-full border border-white/20 bg-black/45 px-2 py-0.5 font-mono text-[10px] font-semibold text-white/90 backdrop-blur-sm">
                  {resBadge}
                </span>
              )}
              <span className="hidden shrink-0 rounded-full border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[10px] text-white/75 backdrop-blur-sm sm:inline">
                {video.format} · {formatVideoSize(video.size_bytes)}
              </span>
              {transcodeMode && (
                <span className="hidden shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-200 backdrop-blur-sm sm:inline">
                  实时转码
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <VideoCastPopover
                activeDevice={castDevice}
                connecting={castConnecting}
                forceTranscode={castForceTranscode}
                autoTranscode={autoTranscode}
                canAirPlay={canAirPlay}
                onToggleForceTranscode={(next) => {
                  setCastForceTranscode(next);
                  if (castDeviceRef.current) {
                    void castToDevice(castDeviceRef.current, { forceTranscode: next });
                  }
                }}
                onSelectDevice={(dev) => void castToDevice(dev)}
                onDisconnect={() => disconnectCast(true)}
                onOpenAirPlay={() => {
                  const el = videoRef.current as
                    | (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void })
                    | null;
                  el?.webkitShowPlaybackTargetPicker?.();
                }}
              />
              <button
                type="button"
                onClick={() => onToggleFavorite(video)}
                title={video.favorite === 1 ? "取消收藏" : "收藏视频"}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm transition-colors hover:bg-white/15",
                  video.favorite === 1 ? "text-rose-400" : "text-white/80 hover:text-white",
                )}
              >
                <Heart size={15.5} fill={video.favorite === 1 ? "currentColor" : "none"} />
              </button>
              <button
                type="button"
                onClick={() => void handleSetCurrentFrameAsPoster()}
                title="将当前画面设为视频海报"
                className="hidden h-8 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 text-[12px] text-white/85 backdrop-blur-sm transition-colors hover:bg-white/15 hover:text-white md:flex"
              >
                <ImageIcon size={13} />
                设为海报
              </button>
              <button
                type="button"
                onClick={handleScreenshot}
                title="截取当前画面下载 PNG"
                className="hidden h-8 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 text-[12px] text-white/85 backdrop-blur-sm transition-colors hover:bg-white/15 hover:text-white sm:flex"
              >
                <Camera size={13} />
                截图
              </button>
              <button
                type="button"
                onClick={() => setNotesOpen((v) => !v)}
                className={cn(
                  "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium backdrop-blur-sm transition-colors",
                  notesOpen
                    ? "border-accent bg-accent text-white"
                    : "border-white/15 bg-black/35 text-white/90 hover:bg-white/15",
                )}
              >
                <NotebookPen size={13} />
                观影笔记
              </button>
            </div>
          </header>

          <video
            ref={videoRef}
            key={`${video.id}:${transcodeMode ? `tc:${Math.round(streamOffset * 10)}` : "native"}`}
            src={
              castDevice
                ? undefined
                : videoStreamHref(
                    video.id,
                    transcodeMode ? { transcode: true, start: streamOffset } : undefined,
                  )
            }
            autoPlay={!castDevice}
            playsInline
            crossOrigin="anonymous"
            onClick={togglePlay}
            onDoubleClick={toggleFullscreen}
            onLoadedMetadata={(e) => {
              if (castDeviceRef.current) return;
              const el = e.currentTarget;
              if (!transcodeModeRef.current && Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
              }
              // 自动断点续播（转码模式下已在 URL ?start= 中从断点起播，仅弹提示）
              if (resumedRef.current !== video.id) {
                resumedRef.current = video.id;
                if (transcodeModeRef.current) {
                  if (streamOffsetRef.current > 3) {
                    toast({
                      title: `已从 ${formatDuration(streamOffsetRef.current)} 继续播放`,
                      variant: "default",
                      duration: 2400,
                    });
                  }
                } else if (
                  video.last_position > 3 &&
                  (!el.duration || video.last_position < el.duration * 0.96)
                ) {
                  el.currentTime = video.last_position;
                  setCurrentTime(video.last_position);
                  toast({
                    title: `已从 ${formatDuration(video.last_position)} 继续播放`,
                    variant: "default",
                    duration: 2400,
                  });
                }
              }
              el.volume = muted ? 0 : volume;
              el.playbackRate = rate;
            }}
            onTimeUpdate={(e) => {
              const absTime = transcodeModeRef.current
                ? streamOffsetRef.current + e.currentTarget.currentTime
                : e.currentTarget.currentTime;
              setCurrentTime(absTime);
              persistProgress(false);
            }}
            onPlay={() => {
              setPlaying(true);
              setPlaybackError(null);
              wakeControls();
            }}
            onPause={() => {
              setPlaying(false);
              setControlsVisible(true);
              persistProgress(true);
            }}
            onEnded={() => {
              setPlaying(false);
              setControlsVisible(true);
              persistProgress(true);
              if (hasNext) onNext();
            }}
            onError={() => {
              if (castDeviceRef.current) return;
              if (!transcodeModeRef.current) {
                const resumeFrom = currentTime > 1 ? currentTime : 0;
                setTranscodeMode(true);
                setStreamOffset(resumeFrom);
                setPlaybackError(null);
                toast({
                  title: "已自动切换为 FFmpeg 实时转码播放",
                  variant: "default",
                  duration: 2400,
                });
                return;
              }
              setPlaying(false);
              setPlaybackError(
                `服务端转码播放该 ${video.format} 视频失败，请确认文件未损坏且本机已安装 FFmpeg。`,
              );
            }}
            className={cn(
              "h-full w-full cursor-pointer",
              castDevice && "hidden",
              fillMode === "cover" ? "object-cover" : "object-contain",
            )}
          >
            {subtitleSrc && (
              <track
                kind="subtitles"
                label="中文字幕"
                srcLang="zh"
                src={subtitleSrc}
                default={subtitlesOn}
              />
            )}
          </video>

          {/* 局域网投屏遥控舞台 */}
          {castDevice && (
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden px-6">
              {posterUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={posterUrl}
                  alt=""
                  aria-hidden
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-2xl"
                />
              )}
              <div className="relative z-10 flex w-full max-w-lg flex-col items-center rounded-3xl border border-white/15 bg-black/65 p-7 text-center shadow-2xl backdrop-blur-xl">
                <div className="flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11.5px] font-medium text-emerald-200">
                  <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
                  <Tv size={13} />
                  <span>正在投屏至 · {castDevice.name}</span>
                </div>

                {posterUrl ? (
                  <div className="mt-5 aspect-video w-full max-w-[320px] overflow-hidden rounded-xl border border-white/15 shadow-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={posterUrl} alt={video.title} className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <div className="mt-5 flex size-20 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-accent">
                    <Cast size={32} />
                  </div>
                )}

                <h3 className="mt-4 line-clamp-2 text-[17px] font-semibold text-white">{video.title}</h3>
                <p className="mt-1.5 flex flex-wrap items-center justify-center gap-2 font-mono text-[11.5px] text-white/55">
                  <span>{castDevice.host}</span>
                  <span>·</span>
                  <span>
                    {castState === "PLAYING"
                      ? "播放中"
                      : castState === "PAUSED_PLAYBACK"
                        ? "已暂停"
                        : castState === "TRANSITIONING"
                          ? "缓冲中…"
                          : "已连接"}
                  </span>
                  {castTranscoded && (
                    <>
                      <span>·</span>
                      <span className="text-emerald-300">
                        {castDelivery === "hls" ? "HLS 硬件转码 · 可拖拽" : "FFmpeg 兼容流"}
                      </span>
                    </>
                  )}
                </p>

                {/* 电视端实时时间与快捷快退/快进遥控 */}
                <div className="mt-4 flex flex-col items-center gap-3">
                  <div className="font-mono text-[15px] font-medium tabular-nums text-white/95">
                    {formatDuration(currentTime)}{" "}
                    <span className="text-white/40">/</span>{" "}
                    <span className="text-white/75">{formatDuration(duration)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => seekBy(-30)}
                      title="快退 30 秒"
                      className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[11.5px] text-white/85 transition-colors hover:bg-white/20 hover:text-white"
                    >
                      -30s
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(-10)}
                      title="快退 10 秒 (←)"
                      className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[11.5px] text-white/85 transition-colors hover:bg-white/20 hover:text-white"
                    >
                      -10s
                    </button>
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={playing ? "暂停" : "播放"}
                      className="flex size-10 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
                    >
                      {playing ? (
                        <Pause size={17} fill="currentColor" />
                      ) : (
                        <Play size={17} fill="currentColor" className="translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(10)}
                      title="快进 10 秒 (→)"
                      className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[11.5px] text-white/85 transition-colors hover:bg-white/20 hover:text-white"
                    >
                      +10s
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(30)}
                      title="快进 30 秒"
                      className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[11.5px] text-white/85 transition-colors hover:bg-white/20 hover:text-white"
                    >
                      +30s
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => disconnectCast(true)}
                    className="rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-white/20"
                  >
                    切回本机播放
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 编码不兼容友好提示 */}
          {playbackError && (
            <div className="absolute inset-x-6 top-1/2 mx-auto max-w-md -translate-y-1/2 rounded-2xl border border-white/15 bg-black/85 p-5 text-center backdrop-blur-md">
              <p className="text-[14px] font-medium text-white">无法直接解码该视频</p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-white/70">{playbackError}</p>
            </div>
          )}

          {/* 悬浮底部影院控制条 */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pt-12 pb-4 transition-opacity duration-300 sm:px-7",
              controlsVisible || !playing || Boolean(castDevice) ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          >
            {/* 进度条 */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="播放进度"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              onClick={(e) => {
                if (!duration) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekTo(ratio * duration);
              }}
              className="group relative mb-3 flex h-4 cursor-pointer items-center"
            >
              <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-[height] group-hover:h-1.5">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span
                className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow-md transition-opacity group-hover:opacity-100"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            {/* 控件行 */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 sm:gap-3">
                {hasPrev && (
                  <button
                    type="button"
                    onClick={() => {
                      persistProgress(true);
                      onPrev();
                    }}
                    title="上一个视频"
                    className="flex size-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    <ChevronLeft size={18} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? "暂停" : "播放"}
                  className="flex size-10 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
                >
                  {playing ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>

                {hasNext && (
                  <button
                    type="button"
                    onClick={() => {
                      persistProgress(true);
                      onNext();
                    }}
                    title="下一个视频"
                    className="flex size-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    <ChevronRight size={18} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  title="快退 10 秒 (←)"
                  className="flex size-8 items-center justify-center rounded-full text-white/75 hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw size={15.5} />
                </button>
                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  title="快进 10 秒 (→)"
                  className="flex size-8 items-center justify-center rounded-full text-white/75 hover:bg-white/15 hover:text-white"
                >
                  <RotateCw size={15.5} />
                </button>

                <span className="font-mono text-[12px] tabular-nums text-white/85">
                  {formatDuration(currentTime)} <span className="text-white/45">/</span>{" "}
                  {formatDuration(duration)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2.5">
                {/* 音量 */}
                <div className="hidden items-center gap-1.5 sm:flex">
                  <button
                    type="button"
                    onClick={() => applyVolume(volume, !muted)}
                    className="flex size-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : volume}
                    onChange={(e) => applyVolume(Number(e.target.value))}
                    className="music-range h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/30"
                  />
                </div>

                {/* 画面比例：适应 / 铺满 */}
                <button
                  type="button"
                  onClick={() => setFillMode((m) => (m === "contain" ? "cover" : "contain"))}
                  title={fillMode === "contain" ? "切换为铺满画面" : "切换为完整适应屏幕"}
                  className={cn(
                    "hidden h-7 rounded-full border px-2.5 text-[11px] transition-colors sm:inline-flex sm:items-center",
                    fillMode === "cover"
                      ? "border-accent bg-accent/25 text-white"
                      : "border-white/20 bg-white/10 text-white/85 hover:bg-white/20",
                  )}
                >
                  {fillMode === "contain" ? "适应" : "铺满"}
                </button>

                {/* 倍速 */}
                <button
                  type="button"
                  onClick={() => {
                    const idx = PLAYBACK_RATES.indexOf(rate as (typeof PLAYBACK_RATES)[number]);
                    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
                    setRate(next);
                    if (videoRef.current) videoRef.current.playbackRate = next;
                  }}
                  title="切换播放速度"
                  className="h-7 rounded-full border border-white/20 bg-white/10 px-2.5 font-mono text-[11px] text-white/90 hover:bg-white/20"
                >
                  {rate}x
                </button>

                {/* 字幕切换 / 载入 */}
                <input
                  ref={subInputRef}
                  type="file"
                  accept=".srt,.vtt"
                  onChange={(e) => void handleLoadLocalSubtitle(e.target.files?.[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (subtitleSrc) setSubtitlesOn((v) => !v);
                    else subInputRef.current?.click();
                  }}
                  title={subtitleSrc ? (subtitlesOn ? "关闭字幕" : "开启字幕") : "载入本地 .srt / .vtt 字幕"}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full transition-colors",
                    subtitleSrc && subtitlesOn
                      ? "bg-accent text-white"
                      : "text-white/75 hover:bg-white/15 hover:text-white",
                  )}
                >
                  <Subtitles size={16} />
                </button>

                {/* 画中画 */}
                <button
                  type="button"
                  onClick={() => void togglePiP()}
                  title="画中画 (P)"
                  className="flex size-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <PictureInPicture2 size={16} />
                </button>

                {/* 全屏 */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="全屏 (F)"
                  className="flex size-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 右侧折叠式观影笔记与元信息抽屉 */}
        {notesOpen && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-white/10 bg-[#14161d] p-4 text-white/90 sm:w-[350px]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold">观影笔记与信息</h3>
              <button
                type="button"
                onClick={() => subInputRef.current?.click()}
                className="text-[11.5px] text-accent hover:underline"
              >
                + 载入字幕 (.srt/.vtt)
              </button>
            </div>

            <form onSubmit={handleSaveNotes} className="flex min-h-0 flex-1 flex-col gap-3">
              <div>
                <label className="mb-1 block text-[11.5px] text-white/60">视频标题</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/15 bg-white/5 px-3 text-[13px] text-white outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] text-white/60">标签（逗号分隔）</label>
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="如：纪录片, 教程, 4K"
                  className="h-9 w-full rounded-lg border border-white/15 bg-white/5 px-3 text-[12.5px] text-white outline-none focus:border-accent"
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11.5px] text-white/60">观影笔记 / 时间戳摘记</label>
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = `[${formatDuration(currentTime)}] `;
                      setEditNotes((prev) => (prev ? `${prev}\n${stamp}` : stamp));
                    }}
                    className="rounded px-1.5 py-0.5 font-mono text-[11px] text-accent hover:bg-white/10"
                  >
                    + 插入时间点
                  </button>
                </div>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="记录看点、灵感或精彩时间点…"
                  className="min-h-[160px] flex-1 resize-none rounded-lg border border-white/15 bg-white/5 p-3 text-[13px] leading-relaxed text-white outline-none focus:border-accent"
                />
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-white/55">
                <p className="truncate" title={video.file_path}>
                  路径：{video.file_path}
                </p>
                <p className="mt-0.5">
                  {resBadge ?? "未知分辨率"} · {video.format} · {formatVideoSize(video.size_bytes)} · 观看{" "}
                  {video.play_count} 次
                </p>
              </div>

              <button
                type="submit"
                disabled={savingNotes}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent text-[13px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                <Save size={14} />
                {savingNotes ? "保存中…" : "保存笔记"}
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
