import type { MusicTrackRow } from "./music-core";

/**
 * 音乐播放断点记忆纯函数层（客户端与服务端共用）：
 * - 同时落盘到 SQLite `app_settings`（跨重启/换端口/备份迁移持久）与 `localStorage`（零延迟瞬时缓存）
 * - 通过 updatedAt 时间戳自动选取最新进度
 */

export const MUSIC_PLAYBACK_STORAGE_KEY = "inkwell.music.playback";
export const MUSIC_PLAYBACK_SETTING_KEY = "music.playback";

export interface SavedMusicPlayback {
  trackId: string;
  /** 上次播放位置（秒） */
  currentTime: number;
  /** 已知曲目总时长（秒） */
  duration: number;
  /** 写入时间戳（ms），用于双端冲突裁决 */
  updatedAt: number;
}

export interface InitialMusicPlayback extends SavedMusicPlayback {
  track: MusicTrackRow;
}

/** 规范化并限幅恢复进度：若距曲尾不足 1.5s，回退到 0 从头播放 */
export function clampPlaybackTime(seconds: number, duration?: number | null): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const dur = typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (dur > 0) {
    if (dur > 5 && seconds >= dur - 1.5) return 0;
    return Math.round(Math.min(seconds, dur) * 10) / 10;
  }
  return Math.round(seconds * 10) / 10;
}

/** 安全解析持久化 JSON（非法或缺字段返回 null） */
export function parseSavedPlayback(raw: string | null | undefined): SavedMusicPlayback | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<SavedMusicPlayback> | null;
    if (!obj || typeof obj !== "object") return null;
    const trackId = typeof obj.trackId === "string" ? obj.trackId.trim() : "";
    if (!trackId) return null;
    const rawDuration =
      typeof obj.duration === "number" && Number.isFinite(obj.duration) && obj.duration >= 0
        ? Math.round(obj.duration * 10) / 10
        : 0;
    const rawTime =
      typeof obj.currentTime === "number" && Number.isFinite(obj.currentTime) && obj.currentTime >= 0
        ? obj.currentTime
        : 0;
    const updatedAt =
      typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? obj.updatedAt
        : 0;
    return {
      trackId,
      currentTime: clampPlaybackTime(rawTime, rawDuration),
      duration: rawDuration,
      updatedAt,
    };
  } catch {
    return null;
  }
}

/** 比较本地缓存与服务端持久化记录，选出更新的一份 */
export function pickNewerPlayback(
  serverState: SavedMusicPlayback | null,
  localState: SavedMusicPlayback | null,
): SavedMusicPlayback | null {
  if (!serverState) return localState;
  if (!localState) return serverState;
  return localState.updatedAt > serverState.updatedAt ? localState : serverState;
}
