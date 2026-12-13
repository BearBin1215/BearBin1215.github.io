import { Matrix3 } from "three/src/math/Matrix3.js";
import { Vector3 } from "three/src/math/Vector3.js";

/** 原图左上角为原点，允许负坐标和超出原图尺寸的坐标。 */
export interface ImagePoint {
  /** 水平坐标（像素） */
  x: number;
  /** 垂直坐标（像素） */
  y: number;
}

/** 依次对应输出矩形的左上、右上、右下、左下。 */
export type Quad = [ImagePoint, ImagePoint, ImagePoint, ImagePoint];

/** 图像或显示区域的尺寸。 */
export interface Size {
  /** 像素宽度 */
  width: number;
  /** 像素高度 */
  height: number;
}

/** 限制导出时的画布和像素缓冲区大小。 */
const MAX_OUTPUT_PIXELS = 12_000_000;
/** 避免极端长宽比在像素总数不大时仍超出画布单边限制。 */
const MAX_SIDE = 16_384;

/** 拖选矩形时，无论拖动方向如何都从左上角开始顺时针排列。 */
export function rectangle(start: ImagePoint, end: ImagePoint): Quad {
  const left = Math.min(start.x, end.x);
  const right = Math.max(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const bottom = Math.max(start.y, end.y);
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** 检查连续三点的转向，排除重合、共线、凹陷和自交的选区。 */
export function getQuadError(points: Quad): string | null {
  const crosses = points.map((a, index) => {
    const b = points[(index + 1) % 4]!;
    const c = points[(index + 2) % 4]!;
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  });
  if (!crosses.every((cross) => cross > 0) && !crosses.every((cross) => cross < 0)) {
    return "请拖动角点围成凸四边形，避免交叉、重叠或三点共线。";
  }
  // 每条对角线将选区分成两个三角形，四个叉积之和为有向面积的四倍。
  if (Math.abs(crosses.reduce((sum, cross) => sum + cross, 0)) < 64) {
    return "选区太小，请将四个角点分开一些。";
  }
  return null;
}

/** 在像素预算和单边限制内等比缩小。 */
export function fitSize({ width, height }: Size, maxPixels: number): Size {
  const scale = Math.min(
    1,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(maxPixels / (width * height)),
  );
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/** 取两组对边的平均长度作为初始宽高。 */
export function getDefaultOutputSize([a, b, c, d]: Quad): Size {
  const distance = (p: ImagePoint, q: ImagePoint) => Math.hypot(p.x - q.x, p.y - q.y);
  return fitSize(
    {
      width: Math.round((distance(a, b) + distance(d, c)) / 2),
      height: Math.round((distance(a, d) + distance(b, c)) / 2),
    },
    MAX_OUTPUT_PIXELS,
  );
}

/** 校验手动输入的导出尺寸。 */
export function getSizeError({ width, height }: Size): string | null {
  if (![width, height].every((value) => Number.isInteger(value) && value > 0)) {
    return "宽度和高度都需要是正整数。";
  }
  if (Math.max(width, height) > MAX_SIDE || width * height > MAX_OUTPUT_PIXELS) {
    return "请将单边限制在 16384 像素以内，总像素不超过 1200 万。";
  }
  return null;
}

/** 允许正小数和中英文冒号分隔的宽高比。 */
export function parseRatio(input: string): number | null {
  const [width, height = 1, extra] = input.split(/[:：]/).map(Number);
  if (!width || width <= 0 || height <= 0 || extra !== undefined) {
    return null;
  }
  const ratio = width / height;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/**
 * 单位正方形 → 原图四边形。以 B、D、A 的齐次坐标为基底，求出 C 在其中的坐标。
 * 对 (u,v) 使用基底权重 (xu, yv, z(u+v-1))，四角就分别映射到 A、B、C、D。
 */
export function getProjection([a, b, c, d]: Quad): Matrix3 {
  const basis = new Matrix3(b.x, d.x, a.x, b.y, d.y, a.y, 1, 1, 1);
  const { x, y, z } = new Vector3(c.x, c.y, 1).applyMatrix3(basis.clone().invert());
  return basis.multiply(new Matrix3(x, 0, 0, 0, y, 0, z, z, -z));
}

/** 将原图投影到预览区。CSS 与 Matrix3 都按列存储，最后一行用于透视除法。 */
export function getPreviewTransform(
  projection: Matrix3,
  { width, height }: Size,
): string {
  const matrix = new Matrix3()
    .makeScale(width, height)
    .multiply(projection.clone().invert());
  const [a, b, p, c, d, q, e, f, w] = matrix.elements;
  return `matrix3d(${a},${b},0,${p}, ${c},${d},0,${q}, 0,0,1,0, ${e},${f},0,${w})`;
}
