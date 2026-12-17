import { MIN_DELAY_MS, type DecodedGif, type GifFrame } from "./decode";

/** 加速段时长的上下限，避免极端参数组合产生过短或过长的前奏 */
const MIN_RAMP_MS = 1000;
const MAX_RAMP_MS = 8000;

/**
 * 速度曲线的指数：1 表示匀加速，数值越大，加速越集中在后段。
 * 取 4 时，前三分之二的时间只完成约 20% 的速度增幅。
 */
const RAMP_POWER = 4;

/** 加速参数 */
export interface AccelerateOptions {
  /** 结尾相对原速的倍率 */
  peakSpeed: number;
  /** 平均每秒增加多少倍（×/s），配合 `peakSpeed` 定下加速段时长 */
  accel: number;
  /** 帧率上限，越小帧越少、文件越小 */
  fps: number;
}

/**
 * 播放速度随时间升高：从 1× 开始，按 `RAMP_POWER` 次方曲线升到
 * `peakSpeed`。加速段时长由 `(peakSpeed - 1) / accel` 算出，`accel`
 * 是这段的平均加速度。
 *
 * 每帧至少显示约 `1 / fps` 秒，停留时间不足的部分并入下一帧；
 * `fps` 越低输出帧数越少，是控制文件体积最主要的参数。
 *
 * @param gif 解码后的源 GIF
 * @param options 加速参数
 */
export function accelerate(gif: DecodedGif, options: AccelerateOptions): DecodedGif {
  // 加速段时长被上下限限制后，实际加速度会随之偏离设置值，但结尾倍率不变
  const rampMs = Math.min(
    MAX_RAMP_MS,
    Math.max(MIN_RAMP_MS, ((options.peakSpeed - 1) / options.accel) * 1000),
  );
  // 阈值取整到 GIF 的 10ms 计时精度，保证输出帧的时长取整后不会低于该阈值
  const minDelayMs = Math.max(MIN_DELAY_MS, Math.round(1000 / options.fps / 10) * 10);

  const source = gif.frames;
  const frames: GifFrame[] = [];
  let elapsedMs = 0;
  let pending = 0;
  let step = 0;

  while (elapsedMs < rampMs) {
    const progress = elapsedMs / rampMs;
    // 速度取这一帧开始显示时的值，这一帧显示完后再继续升高
    const speed = 1 + (options.peakSpeed - 1) * progress ** RAMP_POWER;
    const frame = source[step++ % source.length]!;
    const span = frame.delayMs / speed;
    elapsedMs += span;
    pending += span;

    if (pending >= minDelayMs) {
      frames.push({ rgba: frame.rgba, delayMs: Math.round(pending / 10) * 10 });
      pending = 0;
    }
  }

  // 收尾时不足一帧的停留时间并入上一帧，不再单独生成一帧
  const leftover = Math.round(pending / 10) * 10;
  const last = frames.at(-1);
  if (leftover > 0 && last) {
    last.delayMs += leftover;
  }

  return { width: gif.width, height: gif.height, frames };
}

/**
 * 把 GIF 等比放大到铺满目标画布并居中裁掉溢出部分，
 * 让爆炸片段铺满画面，不留黑边。
 *
 * @param gif 待缩放的 GIF
 * @param boxWidth 目标画布宽度
 * @param boxHeight 目标画布高度
 */
export function fillBox(
  gif: DecodedGif,
  boxWidth: number,
  boxHeight: number,
): GifFrame[] {
  const source = document.createElement("canvas");
  source.width = gif.width;
  source.height = gif.height;
  const sourceCtx = source.getContext("2d")!;

  const canvas = document.createElement("canvas");
  canvas.width = boxWidth;
  canvas.height = boxHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const scale = Math.max(boxWidth / gif.width, boxHeight / gif.height);
  const drawWidth = Math.max(1, Math.round(gif.width * scale));
  const drawHeight = Math.max(1, Math.round(gif.height * scale));
  const offsetX = Math.round((boxWidth - drawWidth) / 2);
  const offsetY = Math.round((boxHeight - drawHeight) / 2);

  return gif.frames.map((frame) => {
    sourceCtx.putImageData(new ImageData(frame.rgba, gif.width, gif.height), 0, 0);
    ctx.clearRect(0, 0, boxWidth, boxHeight);
    ctx.drawImage(source, offsetX, offsetY, drawWidth, drawHeight);
    return {
      rgba: new Uint8ClampedArray(ctx.getImageData(0, 0, boxWidth, boxHeight).data),
      delayMs: frame.delayMs,
    };
  });
}
