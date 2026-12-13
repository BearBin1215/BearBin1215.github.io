import { useRef, useState } from "react";
import { ArrowDown, Check, ImagePlus, RotateCcw, Undo2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { ImageEditorCanvas } from "./editor-canvas";
import { getQuadError, type ImagePoint, type Quad } from "./geometry";
import { OutputControls, resolveOutput, type OutputSettings } from "./output-controls";
import { Preview } from "./preview";
import { CORNER_NAMES } from "./selection-overlay";
import { useSourceImage, type SourceImage } from "./use-source-image";

interface WorkspaceProps {
  /** 载入后的原图，留空时显示选图入口 */
  source: SourceImage | null;
  /** 打开系统文件选择器 */
  onChoose: () => void;
}

/** 每张图片独立管理选区与手动设置，未修改输出尺寸时跟随角点变化。 */
function Workspace({ source, onChoose }: WorkspaceProps) {
  const image = source?.image;
  const [points, setPoints] = useState<ImagePoint[]>([]);
  const [custom, setCustom] = useState<OutputSettings | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const quad = points.length === 4 ? (points as Quad) : null;
  const quadError = quad && getQuadError(quad);
  const output = quad && !quadError ? resolveOutput(quad, custom) : null;

  /** 最后一点撤销后也清空手动设置，单点修正则保留设置。 */
  function updatePoints(next: ImagePoint[]) {
    setPoints(next);
    if (!next.length) {
      setCustom(null);
    }
  }

  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section
          className={cn(
            "min-w-0 space-y-3 rounded-xl border bg-card/70 p-4 backdrop-blur-sm",
            !image && "flex flex-col self-stretch",
          )}
        >
          <div className="flex min-h-9 items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-medium">原图与选区</h2>
              {source && (
                <p
                  className="mt-1 truncate text-xs text-muted-foreground"
                  title={source.name}
                >
                  {source.name} · {source.image.naturalWidth} ×{" "}
                  {source.image.naturalHeight} px
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={onChoose}>
              <ImagePlus /> {image ? "更换图片" : "添加图片"}
            </Button>
          </div>
          {image ? (
            <ImageEditorCanvas image={image} points={points} onChange={updatePoints} />
          ) : (
            <button
              type="button"
              className="flex min-h-60 w-full flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-muted/20 px-2 text-center transition-colors hover:border-primary/60 hover:bg-muted/40"
              onClick={onChoose}
            >
              <ImagePlus className="size-8 text-primary" strokeWidth={1.5} />
              <span className="text-sm font-medium">选择、粘贴或拖拽图片到此处</span>
            </button>
          )}
          {quadError && (
            <p role="alert" className="text-xs text-destructive">
              {quadError}
            </p>
          )}
        </section>

        <aside className="space-y-4 rounded-xl border bg-card/70 p-4 backdrop-blur-sm">
          <section className="space-y-3">
            <div className="flex min-h-7 items-center justify-between gap-2">
              <h2 className="text-sm font-medium">标记四个角</h2>
              {points.length > 0 && (
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-label="撤销上一个点"
                    onClick={() => updatePoints(points.slice(0, -1))}
                  >
                    <Undo2 /> 撤销
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-label="重新选点"
                    onClick={() => updatePoints([])}
                  >
                    <RotateCcw /> 重选
                  </Button>
                </div>
              )}
            </div>
            <ol className="flex justify-between gap-1">
              {CORNER_NAMES.map((corner, index) => (
                <li key={corner} className="flex items-center gap-1 text-xs">
                  <span
                    className={cn(
                      "grid size-5 place-items-center rounded-full bg-muted text-[11px] text-muted-foreground tabular-nums",
                      points[index] && "bg-primary text-primary-foreground",
                      image &&
                        index === points.length &&
                        "text-primary ring-1 ring-primary",
                    )}
                  >
                    {points[index] ? <Check className="size-3" /> : index + 1}
                  </span>
                  {corner}
                </li>
              ))}
            </ol>
            <p className="text-xs leading-5 text-muted-foreground">
              按顺序点击四角，或先拖出矩形再调整角点。缺角时，沿画面边缘延伸到图外的网格上选点。
            </p>
          </section>
          <div className="h-px bg-border" />
          <OutputControls output={output} onChange={setCustom} />
          {output && (
            <Button
              variant="outline"
              size="sm"
              className="hidden w-full xl:inline-flex"
              onClick={() => {
                previewRef.current?.focus({ preventScroll: true });
                previewRef.current?.scrollIntoView();
              }}
            >
              <ArrowDown /> 查看预览
            </Button>
          )}
        </aside>
      </div>

      {image && quad && output && (
        <Preview
          ref={previewRef}
          image={image}
          quad={quad}
          size={output.size}
          disabled={Boolean(output.error)}
        />
      )}
    </>
  );
}

/** 透视矫正玩具。图片通过文件选择、粘贴或拖放在本地载入。 */
export default function PerspectiveCorrectionPage() {
  useDocumentTitle("透视矫正");
  const fileInput = useRef<HTMLInputElement>(null);
  const { source, onFileChange, loading, dragging, error } = useSourceImage();
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">透视矫正</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          选出画面的四个角，下方会实时预览矫正效果。图片仅在浏览器本地处理。
        </p>
      </header>
      <input
        ref={fileInput}
        className="hidden"
        type="file"
        accept="image/*"
        onChange={onFileChange}
      />
      {loading && (
        <p className="flex items-center gap-2 text-sm">
          <Spinner />
          正在读取图片…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Workspace
        key={source?.image.src}
        source={source}
        onChoose={() => fileInput.current?.click()}
      />
      {dragging && (
        <div className="pointer-events-none fixed inset-4 z-50 grid place-items-center rounded-xl border-2 border-dashed border-primary bg-background/80 text-lg font-medium backdrop-blur-sm">
          {source ? "松开以更换图片" : "松开以添加图片"}
        </div>
      )}
    </div>
  );
}
