import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  MIN_DELAY_MS,
  type DecodedGif,
  type GifFrame,
} from "@/pages/toys/gif-detonator/gif/decode";
import { encodeGif } from "@/pages/toys/gif-detonator/gif/encode";
import {
  accelerate,
  type AccelerateOptions,
} from "@/pages/toys/gif-detonator/gif/transform";

/** 构造只关心帧数与帧间隔的测试用 GIF，像素数据留空 */
function makeGif(frameCount: number, delayMs: number): DecodedGif {
  return {
    width: 2,
    height: 2,
    frames: Array.from({ length: frameCount }, () => ({
      rgba: new Uint8ClampedArray(16),
      delayMs,
    })),
  };
}

/** 生成一帧纯色整画布像素 */
function solidFrame(rgb: [number, number, number], delayMs: number, size = 4): GifFrame {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = rgb[0];
    rgba[i + 1] = rgb[1];
    rgba[i + 2] = rgb[2];
    rgba[i + 3] = 255;
  }
  return { rgba, delayMs };
}

function totalDuration(frames: { delayMs: number }[]): number {
  return frames.reduce((sum, frame) => sum + frame.delayMs, 0);
}

const DEFAULT_OPTIONS: AccelerateOptions = {
  peakSpeed: 6,
  accel: 1.75,
  fps: 30,
};

describe("GIF 加速段", () => {
  it("帧间隔不低于帧率上限对应的下限，并按 10ms 取整", () => {
    const { frames } = accelerate(makeGif(40, 100), DEFAULT_OPTIONS);
    const minDelayMs = Math.max(
      MIN_DELAY_MS,
      Math.round(1000 / DEFAULT_OPTIONS.fps / 10) * 10,
    );
    for (const frame of frames) {
      expect(frame.delayMs).toBeGreaterThanOrEqual(minDelayMs);
      expect(frame.delayMs % 10).toBe(0);
    }
  });

  it("加速段总时长由起爆速度与加速度决定", () => {
    const { frames } = accelerate(makeGif(40, 100), DEFAULT_OPTIONS);
    // (6 - 1) / 1.75 ≈ 2857ms，允许逐帧取整带来的少量误差
    expect(Math.abs(totalDuration(frames) - 2857)).toBeLessThan(100);
  });

  it("加速段时长受 1~8 秒上下限约束", () => {
    const shortest = accelerate(makeGif(40, 100), {
      peakSpeed: 2,
      accel: 3,
      fps: 30,
    });
    const longest = accelerate(makeGif(40, 100), {
      peakSpeed: 12,
      accel: 0.5,
      fps: 30,
    });
    expect(Math.abs(totalDuration(shortest.frames) - 1000)).toBeLessThan(100);
    expect(Math.abs(totalDuration(longest.frames) - 8000)).toBeLessThan(100);
  });

  it("加速度越大加速段越短", () => {
    const fast = accelerate(makeGif(40, 100), {
      peakSpeed: 6,
      accel: 3,
      fps: 30,
    });
    const slow = accelerate(makeGif(40, 100), {
      peakSpeed: 6,
      accel: 0.5,
      fps: 30,
    });
    expect(totalDuration(fast.frames)).toBeLessThan(totalDuration(slow.frames));
  });

  it("帧率上限越低输出帧数越少", () => {
    const lowFps = accelerate(makeGif(40, 100), {
      peakSpeed: 6,
      accel: 1.75,
      fps: 10,
    });
    const highFps = accelerate(makeGif(40, 100), {
      peakSpeed: 6,
      accel: 1.75,
      fps: 50,
    });
    expect(lowFps.frames.length).toBeLessThan(highFps.frames.length);
  });

  it("末段的帧间隔明显小于开头", () => {
    const { frames } = accelerate(makeGif(40, 100), DEFAULT_OPTIONS);
    expect(frames.at(-1)!.delayMs).toBeLessThan(frames[0]!.delayMs);
  });

  it("源片时长不足时循环播放直到加速段结束", () => {
    const { frames } = accelerate(makeGif(10, 100), DEFAULT_OPTIONS);
    expect(frames.length).toBeGreaterThan(10);
    expect(Math.abs(totalDuration(frames) - 2857)).toBeLessThan(100);
  });
});

describe("GIF 编码", () => {
  it("内容相同的连续帧合并停留时间", async () => {
    const frame = solidFrame([255, 0, 0], 40);
    const blob = await encodeGif([frame, frame, frame], 4, 4);
    const meta = await sharp(Buffer.from(await blob.arrayBuffer()), {
      animated: true,
    }).metadata();
    expect(meta.pages ?? 1).toBe(1);
    expect(meta.delay).toEqual([120]);
  });

  it("内容不同的帧逐帧写入各自的停留时间", async () => {
    const blob = await encodeGif(
      [solidFrame([255, 0, 0], 40), solidFrame([0, 0, 255], 60)],
      4,
      4,
    );
    const meta = await sharp(Buffer.from(await blob.arrayBuffer()), {
      animated: true,
    }).metadata();
    expect(meta.pages).toBe(2);
    expect(meta.delay).toEqual([40, 60]);
  });
});
