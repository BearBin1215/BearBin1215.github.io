import type { Matrix3 } from "three/src/math/Matrix3.js";
import { fitSize, getSizeError, type Size } from "./geometry";

/** 限制读取源图时的内存占用。 */
const MAX_SOURCE_PIXELS = 24_000_000;

/**
 * 从目标像素中心反投影到原图，双线性插值时按透明度加权，避免透明边缘出现黑边。
 * 坐标以图像边缘为起点，越界像素保留 ImageData 的透明初值。
 */
function sample(
  source: ImageData,
  x: number,
  y: number,
  output: Uint8ClampedArray,
  offset: number,
) {
  const { width, height, data } = source;
  if (x < 0 || y < 0 || x >= width || y >= height) {
    return;
  }
  const sx = Math.max(0, x - 0.5);
  const sy = Math.max(0, y - 0.5);
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const dx = sx - x0;
  const dy = sy - y0;
  const a = (y0 * width + x0) * 4;
  const b = x0 + 1 < width ? a + 4 : a;
  const c = y0 + 1 < height ? a + width * 4 : a;
  const d = c + b - a;
  const wa = data[a + 3]! * (1 - dx) * (1 - dy);
  const wb = data[b + 3]! * dx * (1 - dy);
  const wc = data[c + 3]! * (1 - dx) * dy;
  const wd = data[d + 3]! * dx * dy;
  const alpha = wa + wb + wc + wd;
  if (alpha > 0) {
    for (let i = 0; i < 3; i += 1) {
      output[offset + i] =
        (data[a + i]! * wa + data[b + i]! * wb + data[c + i]! * wc + data[d + i]! * wd) /
        alpha;
    }
    output[offset + 3] = alpha;
  }
}

/** 复制和下载时按目标尺寸重采样。大图分批处理，让浏览器可以重绘和响应取消。 */
export async function exportPng(
  image: HTMLImageElement,
  projection: Matrix3,
  size: Size,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  const error = getSizeError(size);
  if (error) {
    throw new Error(error);
  }
  const input = fitSize(
    { width: image.naturalWidth, height: image.naturalHeight },
    MAX_SOURCE_PIXELS,
  );
  const canvas = document.createElement("canvas");
  canvas.width = input.width;
  canvas.height = input.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("无法创建画布，请尝试缩小图片。");
  }
  ctx.drawImage(image, 0, 0, input.width, input.height);
  const source = ctx.getImageData(0, 0, input.width, input.height);
  const scaleX = input.width / image.naturalWidth;
  const scaleY = input.height / image.naturalHeight;
  const { width, height } = size;
  canvas.width = width;
  canvas.height = height;
  const output = ctx.createImageData(width, height);
  const [a, b, p, c, d, q, e, f, w] = projection.elements;
  const rows = Math.max(1, Math.floor(200_000 / width));
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const divisor = p * u + q * v + w;
      const sx = ((a * u + c * v + e) * scaleX) / divisor;
      const sy = ((b * u + d * v + f) * scaleY) / divisor;
      sample(source, sx, sy, output.data, (y * width + x) * 4);
    }
    if ((y + 1) % rows === 0) {
      onProgress(Math.floor(((y + 1) / height) * 100));
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
  }
  ctx.putImageData(output, 0, 0);
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("无法导出 PNG，请减小输出尺寸后重试。"));
      }
    }, "image/png");
  });
  signal.throwIfAborted();
  return png;
}
