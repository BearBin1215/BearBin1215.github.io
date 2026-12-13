import { describe, expect, it } from "vitest";
import { Vector3 } from "three/src/math/Vector3.js";
import {
  getDefaultOutputSize,
  getProjection,
  getQuadError,
  getSizeError,
  parseRatio,
  rectangle,
  type Quad,
} from "@/pages/toys/perspective-correction/geometry";

describe("透视矫正", () => {
  it("按相同顺序映射四个角，允许角点位于原图外", () => {
    const quad: Quad = [
      { x: -20, y: -10 },
      { x: 120, y: 10 },
      { x: 160, y: 90 },
      { x: 15, y: 100 },
    ];
    expect(getQuadError(quad)).toBeNull();
    const projection = getProjection(quad);
    const corners = rectangle({ x: 0, y: 0 }, { x: 1, y: 1 });
    corners.forEach(({ x, y }, i) => {
      const point = new Vector3(x, y, 1).applyMatrix3(projection);
      expect(point.z).toBeGreaterThan(0);
      expect(point.x / point.z).toBeCloseTo(quad[i]!.x);
      expect(point.y / point.z).toBeCloseTo(quad[i]!.y);
    });
  });

  it("梯形的透视中心落在对角线交点", () => {
    const projection = getProjection([
      { x: 25, y: 0 },
      { x: 75, y: 0 },
      { x: 100, y: 90 },
      { x: 0, y: 90 },
    ]);
    const center = new Vector3(0.5, 0.5, 1).applyMatrix3(projection);
    expect(center.x / center.z).toBeCloseTo(50);
    expect(center.y / center.z).toBeCloseTo(30);
  });

  it("反向拖选、手动尺寸和超大图估算都遵守输出限制", () => {
    const quad = rectangle({ x: 80, y: 70 }, { x: -20, y: 10 });
    expect(quad[0]).toEqual({ x: -20, y: 10 });
    expect(getDefaultOutputSize(quad)).toEqual({ width: 100, height: 60 });
    const huge = rectangle({ x: 0, y: 0 }, { x: 30000, y: 20000 });
    expect(getSizeError(getDefaultOutputSize(huge))).toBeNull();
    expect(getSizeError({ width: 20000, height: 1 })).toBeTruthy();
    expect(getSizeError({ width: 4000, height: 3001 })).toBeTruthy();
  });

  it("拒绝重合、共线、交叉和凹陷的角点", () => {
    const [a, b, c, d] = rectangle({ x: 0, y: 0 }, { x: 100, y: 100 });
    expect(getQuadError([a, b, c, c])).toBeTruthy();
    expect(getQuadError([a, { x: 50, y: 0 }, b, d])).toBeTruthy();
    expect(getQuadError([a, b, d, c])).toBeTruthy();
    expect(getQuadError([a, b, { x: 10, y: 10 }, d])).toBeTruthy();
  });

  it("接受中英文冒号及小数，忽略未输完和非法的比例", () => {
    expect(parseRatio("16:9")).toBeCloseTo(16 / 9);
    expect(parseRatio(" 3 ： 2 ")).toBe(1.5);
    expect(parseRatio("0.75")).toBe(0.75);
    for (const text of ["", "4:", "1:0", "-2:-3", "2:3:4", "Infinity", "a"]) {
      expect(parseRatio(text)).toBeNull();
    }
  });
});
