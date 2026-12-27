"use client";

import * as React from "react";
import { useMusicPlayer } from "./MusicPlayerContext";
import type { VisualizerStyle } from "@/lib/music-core";
import { cn } from "@/lib/utils";

/**
 * 60fps Hi-DPI 实时音频可视化画布（由 Web Audio API AnalyserNode 驱动）。
 * 支持三种视觉模式：
 * - bars: 镜面圆角频谱柱 + 缓降峰值光点
 * - wave: 双层丝滑荧光声波带
 * - radial: 环形极光声场
 */
export function AudioVisualizer({
  style = "bars",
  height = 68,
  className,
}: {
  style?: VisualizerStyle;
  height?: number;
  className?: string;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const { isPlaying, activePalette, sampleFrequency, sampleWaveform } = useMusicPlayer();

  const stateRef = React.useRef({
    isPlaying,
    activePalette,
    style,
    sampleFrequency,
    sampleWaveform,
  });
  stateRef.current = { isPlaying, activePalette, style, sampleFrequency, sampleWaveform };

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const freqBuf = new Uint8Array(new ArrayBuffer(128));
    const waveBuf = new Uint8Array(new ArrayBuffer(128));
    const barCount = 44;
    const smoothBars = new Float32Array(barCount);
    const peaks = new Float32Array(barCount);

    let rafId = 0;
    let phase = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      const { isPlaying: playing, activePalette: pal, style: mode, sampleFrequency: getFreq, sampleWaveform: getWave } =
        stateRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, w, h);
      phase += playing ? 0.045 : 0.014;

      const hasFreq = playing && getFreq(freqBuf);
      const [c1, c2, c3] = pal;

      // 更新平滑频谱值
      for (let i = 0; i < barCount; i++) {
        // 对称映射：低频在中央，高频向两侧展开
        const distFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const bin = Math.min(82, Math.floor(Math.pow(distFromCenter, 1.35) * 68) + 2);
        let target: number;
        if (hasFreq) {
          target = Math.pow(freqBuf[bin] / 255, 1.15);
          // 轻微保底活跃感，防止极安静段落彻底消失
          target = Math.max(target, 0.05 + 0.03 * Math.sin(phase * 1.4 + i * 0.45));
        } else if (playing) {
          target =
            0.22 +
            0.22 * Math.sin(phase * 1.7 + i * 0.35) * Math.cos(phase * 0.7 - i * 0.2) +
            0.12 * Math.sin(phase * 2.5 + i * 0.6);
          target = Math.max(0.06, Math.min(0.85, target));
        } else {
          // 暂停时柔和呼吸基线
          target = 0.055 + 0.025 * Math.sin(phase + i * 0.28);
        }

        smoothBars[i] += (target - smoothBars[i]) * (target > smoothBars[i] ? 0.38 : 0.14);
        if (smoothBars[i] > peaks[i]) {
          peaks[i] = smoothBars[i];
        } else {
          peaks[i] = Math.max(smoothBars[i], peaks[i] - 0.008);
        }
      }

      if (mode === "bars") {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, c3);
        grad.addColorStop(0.5, c1);
        grad.addColorStop(1, c2);

        const gap = Math.max(2.5, w / (barCount * 2.8));
        const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);
        const midY = h * 0.62;

        ctx.save();
        for (let i = 0; i < barCount; i++) {
          const x = i * (barW + gap);
          const v = smoothBars[i];
          const upperH = Math.max(3, v * (midY - 8));
          const lowerH = Math.max(2, v * (h - midY - 4) * 0.72);

          // 主柱
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.88;
          roundRect(ctx, x, midY - upperH, barW, upperH, barW / 2);
          ctx.fill();

          // 底部水面倒影柱
          ctx.globalAlpha = 0.26;
          roundRect(ctx, x, midY + 2, barW, lowerH, barW / 2);
          ctx.fill();

          // 峰值微光帽
          const peakY = midY - Math.max(4, peaks[i] * (midY - 8)) - 3;
          ctx.globalAlpha = playing ? 0.75 : 0.25;
          ctx.fillStyle = c2;
          roundRect(ctx, x, peakY, barW, 2, 1);
          ctx.fill();
        }
        ctx.restore();
      } else if (mode === "wave") {
        const hasWave = playing && getWave(waveBuf);
        const midY = h / 2;
        const points = 64;

        const drawRibbon = (colorA: string, colorB: string, ampScale: number, phaseOffset: number, alpha: number, lineWidth: number) => {
          const grad = ctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, `${colorA}10`);
          grad.addColorStop(0.2, colorA);
          grad.addColorStop(0.5, colorB);
          grad.addColorStop(0.8, colorA);
          grad.addColorStop(1, `${colorB}10`);

          ctx.save();
          ctx.beginPath();
          for (let i = 0; i <= points; i++) {
            const t = i / points;
            const x = t * w;
            // 边缘衰减窗函数（Hann Window）
            const win = Math.sin(t * Math.PI);
            let sample = 0;
            if (hasWave) {
              const idx = Math.min(waveBuf.length - 1, Math.floor(t * waveBuf.length));
              sample = ((waveBuf[idx] - 128) / 128) * 1.45;
            } else {
              const freqIdx = Math.min(barCount - 1, Math.floor(t * barCount));
              sample = Math.sin(t * Math.PI * 5 + phase * 1.6 + phaseOffset) * (0.28 + smoothBars[freqIdx] * 0.75);
            }
            const y = midY + sample * win * (h * 0.42 * ampScale);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = grad;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = lineWidth;
          ctx.lineCap = "round";
          ctx.shadowColor = colorB;
          ctx.shadowBlur = playing ? 12 : 4;
          ctx.stroke();
          ctx.restore();
        };

        drawRibbon(c3, c1, 0.72, 1.4, 0.38, 1.6);
        drawRibbon(c1, c2, 1.0, 0, 0.92, 2.4);
      } else {
        // radial：水平展开的极光能量脉冲粒子环
        const cx = w / 2;
        const cy = h / 2;
        const rx = Math.min(w * 0.42, 160);
        const ry = Math.max(12, h * 0.3);

        ctx.save();
        for (let i = 0; i < barCount; i++) {
          const angle = (i / barCount) * Math.PI * 2 + phase * 0.18;
          const v = smoothBars[i];
          const innerX = cx + Math.cos(angle) * (rx * 0.62);
          const innerY = cy + Math.sin(angle) * (ry * 0.62);
          const outerX = cx + Math.cos(angle) * (rx * (0.72 + v * 0.45));
          const outerY = cy + Math.sin(angle) * (ry * (0.72 + v * 0.65));

          ctx.beginPath();
          ctx.moveTo(innerX, innerY);
          ctx.lineTo(outerX, outerY);
          ctx.strokeStyle = i % 3 === 0 ? c2 : i % 3 === 1 ? c1 : c3;
          ctx.globalAlpha = 0.35 + v * 0.65;
          ctx.lineWidth = 2.2;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{ height }}
      className={cn("block w-full select-none", className)}
    />
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
