import { useRef, useState, type PointerEvent } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { clamp } from "three/src/math/MathUtils.js";
import { Button } from "@/components/ui/button";
import { rectangle, type ImagePoint } from "./geometry";
import {
  CORNER_NAMES,
  labelOffset,
  Magnifier,
  SelectionOutline,
} from "./selection-overlay";
import { useViewSize } from "./use-view-size";

interface ImageEditorCanvasProps {
  /** 已解码的原图 */
  image: HTMLImageElement;
  /** 当前按顺序选取的角点 */
  points: ImagePoint[];
  /** 点击、框选和微调都提交同一组原图坐标 */
  onChange: (points: ImagePoint[]) => void;
}

/** 一次指针操作的起始状态，避免连续移动时叠加偏移。 */
interface Drag {
  /** 捕获的指针 */
  id: number;
  /** 按下时的原图坐标 */
  start: ImagePoint;
  /** 开始拖动前的点，用于区分框选和微调 */
  before: ImagePoint[];
  /** 当前操作的角点序号 */
  index: number;
}

/** 在原图四周留出可操作的网格，选点和拖动只受工作区边界限制。 */
export function ImageEditorCanvas({ image, points, onChange }: ImageEditorCanvasProps) {
  const { ref, size: view } = useViewSize();
  const { width, height } = view;
  const drag = useRef<Drag | null>(null);
  const [magnified, setMagnified] = useState<number | null>(null);
  const [wide, setWide] = useState(false);
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  // 默认留白只需容纳角点和编号，大屏上将更多空间留给原图。
  const margin = Math.min(48, width * 0.1, height * 0.1);
  const fit = wide
    ? Math.min(width / w, height / h) * 0.5
    : Math.min((width - 2 * margin) / w, (height - 2 * margin) / h);
  // 还原视图或窗口变窄时，保留所有图外角点在工作区内。
  const scale = points.reduce(
    (current, point) =>
      Math.min(
        current,
        width / Math.abs(2 * point.x - w),
        height / Math.abs(2 * point.y - h),
      ),
    fit,
  );
  const left = (width - w * scale) / 2;
  const top = (height - h * scale) / 2;
  const markers = points.map(({ x, y }) => ({ x: left + x * scale, y: top + y * scale }));

  /** 先扣除按下时指针与圆心的偏移，只对实际角点做画布边界限制。 */
  function readPoint(event: PointerEvent<HTMLDivElement>, active?: Drag): ImagePoint {
    const bounds = event.currentTarget.getBoundingClientRect();
    const origin = active?.before[active.index];
    const dx = active && origin ? (origin.x - active.start.x) * scale : 0;
    const dy = active && origin ? (origin.y - active.start.y) * scale : 0;
    return {
      x: (clamp(event.clientX - bounds.left + dx, 0, width) - left) / scale,
      y: (clamp(event.clientY - bounds.top + dy, 0, height) - top) / scale,
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !scale || drag.current) {
      return;
    }
    const start = readPoint(event);
    const marker = (event.target as Element).closest<HTMLButtonElement>(
      "button[data-corner]",
    );
    const index = marker ? Number(marker.dataset.corner) : points.length;
    if (index >= 4) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, before: points, index, start };
    setMagnified(index);
    if (!marker) {
      onChange([...points, start]);
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active?.id !== event.pointerId) {
      return;
    }
    const { start, index, before } = active;
    const end = readPoint(event, active);
    // 第一笔双向拖动才触发框选，轻触时的抖动仍算一次选点。
    if (
      !before.length &&
      Math.min(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) * scale >= 5
    ) {
      const corners = rectangle(start, end);
      setMagnified(corners.findIndex(({ x, y }) => x === end.x && y === end.y));
      onChange(corners);
      return;
    }
    const next = [...before];
    next[index] = end;
    setMagnified(index);
    onChange(next);
  }

  /** 松开或丢失捕获时收起放大镜，取消手势时恢复原选区。 */
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) {
      return;
    }
    if (event.type === "pointercancel") {
      onChange(drag.current.before);
    } else if (event.type === "pointerup" && magnified !== null) {
      // 新增角点在按下时尚未挂载，松开后聚焦它，便可直接按方向键微调。
      event.currentTarget
        .querySelector<HTMLButtonElement>(`button[data-corner="${magnified}"]`)
        ?.focus({ preventScroll: true });
    }
    drag.current = null;
    setMagnified(null);
  }

  return (
    <>
      <div
        ref={ref}
        role="group"
        aria-label="原图选点画布"
        className="relative aspect-[4/3] max-h-[82svh] w-full cursor-crosshair touch-none overflow-hidden rounded-md bg-muted/50 select-none"
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in oklch, var(--muted-foreground) 32%, transparent) 1px, transparent 1px)",
          backgroundSize: "14px 14px",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
        onPointerCancel={endDrag}
      >
        <img
          src={image.src}
          alt="待矫正的原图"
          draggable={false}
          className="pointer-events-none absolute max-w-none shadow-sm ring-1 ring-foreground/20"
          style={{ left, top, width: w * scale, height: h * scale }}
        />
        <SelectionOutline view={view} markers={markers} />
        {markers.map((point, index) => (
          <button
            key={CORNER_NAMES[index]}
            data-corner={index}
            type="button"
            aria-label={`调整${CORNER_NAMES[index]}角`}
            className="group absolute grid size-10 -translate-1/2 cursor-grab place-items-center rounded-full outline-none active:cursor-grabbing"
            style={{ left: point.x, top: point.y }}
            onBlur={() => {
              if (!drag.current) {
                setMagnified(null);
              }
            }}
            onKeyDown={(event) => {
              const dx =
                Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
              const dy =
                Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
              if (dx || dy) {
                event.preventDefault();
                setMagnified(index);
                onChange(
                  points.map((p, i) => (i === index ? { x: p.x + dx, y: p.y + dy } : p)),
                );
              }
            }}
          >
            <span className="size-[22px] rounded-full border-2 border-[#55d6e8] shadow-[0_0_0_1px_#0009,inset_0_0_0_1px_#0009] group-hover:border-white group-focus-visible:ring-2 group-focus-visible:ring-white" />
            <span
              className="absolute grid size-[18px] place-items-center rounded-full bg-cyan-950 text-[11px] font-semibold text-white shadow-sm ring-1 ring-white/80"
              style={{
                translate: `${labelOffset(point.x, width, index === 0 || index === 3)}px ${labelOffset(point.y, height, index < 2)}px`,
              }}
            >
              {index + 1}
            </span>
          </button>
        ))}
        {magnified !== null && points[magnified] && (
          <Magnifier
            image={image}
            point={points[magnified]}
            marker={markers[magnified]!}
            scale={scale}
            view={view}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p aria-live="polite">
          {points.length === 4
            ? "拖动圆环可放大查看，方向键可逐像素微调"
            : `下一点选${CORNER_NAMES[points.length]}角（${points.length}/4）`}
        </p>
        <Button variant="outline" size="xs" onClick={() => setWide(!wide)}>
          {wide ? <ZoomIn /> : <ZoomOut />}
          {wide ? "还原视图" : "扩大留白"}
        </Button>
      </div>
    </>
  );
}
