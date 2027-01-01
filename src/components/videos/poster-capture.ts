/**
 * 视频封面截帧 + 精确时长/分辨率探测器：
 * - 浏览器原生格式（MP4/MOV/WebM 等）：客户端离屏跳转至 12%（或 2~12 秒）处生成 640px 宽 JPEG。
 * - 非原生格式（RMVB / RM / WMV / FLV / AVI 或客户端解码失败的 HEVC MKV）：自动委托服务端 FFmpeg/FFprobe 提取真实海报、时长与分辨率。
 */

import { needsServerTranscode, videoStreamHref } from "@/lib/videos-core";

export interface CapturedVideoVisual {
  posterPath: string | null;
  duration: number | null;
  width: number | null;
  height: number | null;
}

export async function probeAndCapturePosterOnServer(
  videoId: string,
): Promise<CapturedVideoVisual | null> {
  try {
    const fd = new FormData();
    fd.set("mode", "server");
    const res = await fetch(`/api/videos/poster/${encodeURIComponent(videoId)}`, {
      method: "POST",
      body: fd,
    });
    const json = (await res.json()) as { ok: boolean; data?: CapturedVideoVisual };
    return json.ok && json.data ? json.data : null;
  } catch {
    return null;
  }
}

export async function captureAndPersistVideoPoster(
  videoId: string,
  format?: string,
): Promise<CapturedVideoVisual | null> {
  if (typeof document === "undefined") return null;

  // RMVB / RM / WMV / FLV / AVI 直接走服务端 FFmpeg 截帧与 ffprobe，避免浏览器无谓解码失败
  if (format && needsServerTranscode(format)) {
    return probeAndCapturePosterOnServer(videoId);
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.crossOrigin = "anonymous";

  const cleanup = () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  };

  try {
    const meta = await new Promise<{ duration: number; width: number; height: number } | null>(
      (resolve) => {
        const timer = window.setTimeout(() => resolve(null), 8_000);
        video.onloadedmetadata = () => {
          window.clearTimeout(timer);
          resolve({
            duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0,
            width: video.videoWidth || 0,
            height: video.videoHeight || 0,
          });
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          resolve(null);
        };
        video.src = videoStreamHref(videoId);
      },
    );

    if (!meta || meta.width === 0 || meta.height === 0) {
      cleanup();
      return probeAndCapturePosterOnServer(videoId);
    }

    let blob: Blob | null = null;
    const targetTime =
      meta.duration > 10
        ? Math.min(Math.max(2, meta.duration * 0.12), 12)
        : meta.duration > 1
          ? meta.duration * 0.25
          : 0.1;

    const seeked = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 6_000);
      video.onseeked = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        resolve(false);
      };
      try {
        video.currentTime = targetTime;
      } catch {
        window.clearTimeout(timer);
        resolve(false);
      }
    });

    if (seeked && video.videoWidth > 0 && video.videoHeight > 0) {
      const maxW = 640;
      const scale = Math.min(1, maxW / video.videoWidth);
      const cw = Math.max(1, Math.round(video.videoWidth * scale));
      const ch = Math.max(1, Math.round(video.videoHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, cw, ch);
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/jpeg", 0.84),
        );
      }
    }

    const fd = new FormData();
    if (blob) fd.set("file", new File([blob], "poster.jpg", { type: "image/jpeg" }));
    if (meta.duration > 0) fd.set("duration", String(meta.duration));
    if (meta.width > 0) fd.set("width", String(meta.width));
    if (meta.height > 0) fd.set("height", String(meta.height));

    const res = await fetch(`/api/videos/poster/${encodeURIComponent(videoId)}`, {
      method: "POST",
      body: fd,
    });
    const json = (await res.json()) as {
      ok: boolean;
      data?: CapturedVideoVisual;
    };
    return json.ok && json.data ? json.data : null;
  } catch {
    return probeAndCapturePosterOnServer(videoId);
  } finally {
    cleanup();
  }
}

/** 从正在播放的 <video> 元素直接截取当前帧并设为该视频海报 */
export async function captureCurrentFrameAsPoster(
  videoId: string,
  videoEl: HTMLVideoElement,
): Promise<CapturedVideoVisual | null> {
  if (!videoEl.videoWidth || !videoEl.videoHeight) return null;
  const maxW = 800;
  const scale = Math.min(1, maxW / videoEl.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.88),
  );
  if (!blob) return null;

  const fd = new FormData();
  fd.set("file", new File([blob], "poster.jpg", { type: "image/jpeg" }));
  if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
    fd.set("duration", String(videoEl.duration));
  }
  fd.set("width", String(videoEl.videoWidth));
  fd.set("height", String(videoEl.videoHeight));

  const res = await fetch(`/api/videos/poster/${encodeURIComponent(videoId)}`, {
    method: "POST",
    body: fd,
  });
  const json = (await res.json()) as { ok: boolean; data?: CapturedVideoVisual };
  return json.ok && json.data ? json.data : null;
}
