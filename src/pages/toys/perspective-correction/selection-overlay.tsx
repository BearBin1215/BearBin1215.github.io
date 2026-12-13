import { useId } from "react";
import type { ImagePoint, Size } from "./geometry";

/** 标记顺序对应输出图的四角。 */
export const CORNER_NAMES = ["左上", "右上", "右下", "左下"];

/** 放大镜十字线的两层描边共用轨迹，中心留出六个像素。 */
const CROSSHAIR = "M-23 0H-3M3 0H23M0 -23V-3M0 3V23";

interface SelectionProps {
  /** 选点画布的显示尺寸 */
  view: Size;
  /** 角点在画布上的显示坐标 */
  markers: ImagePoint[];
}

/** 在角点处同时挖空连线和暗色遮罩，让定位环内的原图保持可见。 */
export function SelectionOutline({ view, markers }: SelectionProps) {
  const maskId = useId();
  if (markers.length < 2) {
    return null;
  }
  const closed = markers.length === 4;
  const coords = markers.map(({ x, y }) => `${x},${y}`).join(" ");
  const outline = `M${coords}${closed ? "Z" : ""}`;
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 size-full">
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
        <rect width="100%" height="100%" fill="white" />
        {markers.map(({ x, y }, index) => (
          <circle key={CORNER_NAMES[index]} cx={x} cy={y} r="10" fill="black" />
        ))}
      </mask>
      <g mask={`url(#${maskId})`}>
        {closed && (
          <path
            d={`M0 0H${view.width}V${view.height}H0Z ${outline}`}
            fillRule="evenodd"
            fill="rgba(7,16,24,0.38)"
          />
        )}
        <path
          d={outline}
          stroke="#55d6e8"
          strokeWidth="2"
          fill="none"
          className="drop-shadow-sm"
        />
      </g>
    </svg>
  );
}

/** 编号优先朝选区外侧偏移，靠近画布边界时翻转到另一侧。 */
export function labelOffset(position: number, length: number, negative: boolean) {
  const offset = 18;
  const margin = offset + 10;
  const towardStart = position > length - margin || (negative && position >= margin);
  return towardStart ? -offset : offset;
}

interface MagnifierProps {
  /** 当前图片 */
  image: HTMLImageElement;
  /** 角点的原图坐标 */
  point: ImagePoint;
  /** 角点的画布坐标，用于避开手指 */
  marker: ImagePoint;
  /** 原图在画布上的缩放比例 */
  scale: number;
  /** 选点画布的显示尺寸 */
  view: Size;
}

/** 直接放大原图，十字线对准实际角点，抓住编号拖动时也不会跟着指针偏移。 */
export function Magnifier({ image, point, marker, scale, view }: MagnifierProps) {
  const diameter = Math.min(128, Math.floor(view.width / 3));
  const zoom = Math.max(2, scale * 4);
  const gap = Math.min(32, view.width / 2 - diameter - 6);
  const left = marker.x < view.width / 2 ? marker.x + gap : marker.x - gap - diameter;
  const top = Math.max(
    6,
    Math.min(view.height - diameter - 6, marker.y - diameter * 0.8),
  );
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 grid place-items-center overflow-hidden rounded-full bg-muted shadow-lg ring-2 ring-white outline outline-3 outline-black/50"
      style={{ left, top, width: diameter, height: diameter }}
    >
      <img
        src={image.src}
        alt="角点局部放大"
        draggable={false}
        className="absolute max-w-none [image-rendering:pixelated]"
        style={{
          left: diameter / 2 - point.x * zoom,
          top: diameter / 2 - point.y * zoom,
          width: image.naturalWidth * zoom,
          height: image.naturalHeight * zoom,
        }}
      />
      <svg
        className="relative size-12"
        viewBox="-24 -24 48 48"
        shapeRendering="crispEdges"
      >
        <path d={CROSSHAIR} stroke="black" strokeWidth="3" />
        <path d={CROSSHAIR} stroke="white" />
      </svg>
    </div>
  );
}
