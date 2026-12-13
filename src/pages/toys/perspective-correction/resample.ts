import type { Matrix3Tuple } from "three/src/math/Matrix3.js";
import type { Size } from "./geometry";

/** 只传宽高和像素数组，避免浏览器克隆整个 ImageData 时另行复制像素。 */
type SourcePixels = Pick<ImageData, "width" | "height" | "data">;

/** 一次导出的快照，仅包含可在线程间传递的数据。 */
export interface ExportJob {
  /** 已按像素预算缩放的原图，按行存放 RGBA。 */
  source: SourcePixels;
  /** 从单位正方形到缩放后原图的投影矩阵，按列存储。 */
  matrix: Matrix3Tuple;
  /** 输出 PNG 的像素尺寸。 */
  size: Size;
}

/**
 * 双线性插值时按透明度加权，避免透明边缘出现黑边。
 * 坐标以图像边缘为起点，越界像素保留 ImageData 的透明初值。
 */
function sample(
  source: SourcePixels,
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

/** 按目标像素中心反投影。每处理约 20 万像素报告进度，由调用方决定是否暂停。 */
export async function resample(
  { source, matrix, size }: ExportJob,
  onProgress: (percent: number) => void | Promise<void>,
) {
  const { width, height } = size;
  const output = new ImageData(width, height);
  const [a, b, p, c, d, q, e, f, w] = matrix;
  const rows = Math.max(1, Math.floor(200_000 / width));
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const divisor = p * u + q * v + w;
      const sx = (a * u + c * v + e) / divisor;
      const sy = (b * u + d * v + f) / divisor;
      sample(source, sx, sy, output.data, (y * width + x) * 4);
    }
    if ((y + 1) % rows === 0) {
      await onProgress(Math.floor(((y + 1) / height) * 100));
    }
  }
  return output;
}
