/**
 * DLNA 投屏播放结束判定纯逻辑（专门适配小爱音箱等各类 UPnP 固件差异）。
 *
 * 实测小爱音箱及常见 DLNA 渲染器在单曲播完时存在以下 5 种不同回报行为：
 * 1. 返回 STOPPED
 * 2. 返回 NO_MEDIA_PRESENT
 * 3. 未经用户暂停却自动跳回 PAUSED_PLAYBACK 且进度归零或停在末尾
 * 4. 仍保持 PLAYING 但 RelTime 归零回弹（已播至末尾后突然跳回 0~2s）
 * 5. 仍保持 PLAYING 但 RelTime 停滞在末尾不动（连续 2 次轮询 >= duration - 1.5s）
 */

export interface DlnaTrackerSnapshot {
  state: string;
  currentTime: number;
  reportedDuration: number;
  knownTrackDuration: number;
  wasPlaying: boolean;
  userPaused: boolean;
  elapsedSinceCastMs: number;
  maxSeenTime: number;
  /** 处于曲末位置（>= duration - 2s）且进度未推进的连续次数 */
  endStallCount: number;
  /** 音箱是否曾回报过有效进度（RelTime > 0） */
  everReportedTime: boolean;
}

export interface DlnaTrackerDecision {
  ended: boolean;
  nextMaxSeenTime: number;
  nextEndStallCount: number;
  nextEverReportedTime: boolean;
}

export function evaluateDlnaProgress(snap: DlnaTrackerSnapshot): DlnaTrackerDecision {
  const effectiveDuration =
    snap.reportedDuration > 0 ? snap.reportedDuration : snap.knownTrackDuration;
  const nextEverReportedTime = snap.everReportedTime || snap.currentTime > 0.5;
  const nextMaxSeenTime = Math.max(snap.maxSeenTime, snap.currentTime);

  // 刚投屏前 4 秒为音箱缓冲切换期，绝不误判播完
  if (!snap.wasPlaying || snap.userPaused || snap.elapsedSinceCastMs < 4_500) {
    return {
      ended: false,
      nextMaxSeenTime,
      nextEndStallCount: 0,
      nextEverReportedTime,
    };
  }

  // 情形 1 & 2：标准结束状态 STOPPED / NO_MEDIA_PRESENT
  if (snap.state === "STOPPED" || snap.state === "NO_MEDIA_PRESENT") {
    return {
      ended: true,
      nextMaxSeenTime,
      nextEndStallCount: 0,
      nextEverReportedTime,
    };
  }

  const nearEndThreshold = effectiveDuration >= 12 ? effectiveDuration - 6 : effectiveDuration * 0.75;
  const reachedNearEnd = effectiveDuration > 5 && nextMaxSeenTime >= nearEndThreshold;

  // 情形 3：未经用户暂停却进入 PAUSED_PLAYBACK，且已经播到结尾附近
  if (
    snap.state === "PAUSED_PLAYBACK" &&
    reachedNearEnd &&
    (snap.currentTime <= 1.5 || snap.currentTime >= effectiveDuration - 2.5)
  ) {
    return {
      ended: true,
      nextMaxSeenTime,
      nextEndStallCount: 0,
      nextEverReportedTime,
    };
  }

  // 情形 4：小爱固件播完后进度瞬间回零但状态尚未切换
  if (
    reachedNearEnd &&
    snap.maxSeenTime >= effectiveDuration - 6 &&
    snap.currentTime <= 1.5 &&
    snap.maxSeenTime - snap.currentTime >= 5
  ) {
    return {
      ended: true,
      nextMaxSeenTime,
      nextEndStallCount: 0,
      nextEverReportedTime,
    };
  }

  // 情形 5：进度停在曲末（>= duration - 1.5s）且连续 2 次轮询不再推进
  let nextEndStallCount = 0;
  if (
    effectiveDuration > 5 &&
    snap.currentTime >= effectiveDuration - 1.5 &&
    Math.abs(snap.currentTime - snap.maxSeenTime) < 0.4
  ) {
    nextEndStallCount = snap.endStallCount + 1;
    if (nextEndStallCount >= 2) {
      return {
        ended: true,
        nextMaxSeenTime,
        nextEndStallCount,
        nextEverReportedTime,
      };
    }
  }

  // 情形 6（兜底）：部分旧款小爱音箱 GetPositionInfo 始终返回 00:00:00，
  // 若从未回报过有效进度且墙钟已超出曲目已知时长 + 4 秒，也自动切歌
  if (
    !nextEverReportedTime &&
    effectiveDuration > 5 &&
    snap.elapsedSinceCastMs >= (effectiveDuration + 4) * 1000
  ) {
    return {
      ended: true,
      nextMaxSeenTime,
      nextEndStallCount: 0,
      nextEverReportedTime,
    };
  }

  return {
    ended: false,
    nextMaxSeenTime,
    nextEndStallCount,
    nextEverReportedTime,
  };
}
