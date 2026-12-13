import { useEffect, useRef, useState, type Ref } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { copyPng, downloadPng } from "@/lib/png";
import { exportPng } from "./export";
import { getPreviewTransform, getProjection, type Quad, type Size } from "./geometry";
import { useViewSize } from "./use-view-size";

interface PreviewProps {
  /** 供设置栏跳转到预览区 */
  ref: Ref<HTMLElement>;
  /** 用于预览和导出的同一张原图 */
  image: HTMLImageElement;
  /** 有效的选区 */
  quad: Quad;
  /** 用户选定的输出尺寸 */
  size: Size;
  /** 尺寸或比例输入不完整时暂停导出 */
  disabled: boolean;
}

/** 两种导出方式共用同一项采样任务。 */
type ExportMode = "copy" | "download";

/** 用同一个投影矩阵驱动 CSS 即时预览和按需导出。 */
export function Preview({ ref: panelRef, image, quad, size, disabled }: PreviewProps) {
  const { ref, size: view } = useViewSize();
  const projection = getProjection(quad);
  const [action, setAction] = useState<ExportMode | "copied" | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  const exportDisabled = disabled || action === "copy" || action === "download";
  const CopyIcon = action === "copied" ? Check : Copy;
  const copyLabel = action === "copied" ? "已复制" : "复制图片";
  const outside = quad.some(
    ({ x, y }) => x < 0 || y < 0 || x > image.naturalWidth || y > image.naturalHeight,
  );

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (action === "copied") {
      const timer = window.setTimeout(() => setAction(null), 2000);
      return () => window.clearTimeout(timer);
    }
  }, [action]);

  /** 导出点击时的选区快照。离开页面、重选或换图时停止任务。 */
  async function handleExport(mode: ExportMode) {
    if (
      mode === "copy" &&
      (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
    ) {
      setError("当前浏览器不支持复制图片，请下载 PNG。");
      return;
    }
    const controller = new AbortController();
    task.current = controller;
    setError("");
    setAction(mode);
    setProgress(0);
    try {
      const png = exportPng(image, projection, size, controller.signal, setProgress);
      if (mode === "copy") {
        // 权限被拒时剪贴板可能提前返回，仍需接收导出任务的取消结果。
        await Promise.all([png, copyPng(png)]);
        setAction("copied");
      } else {
        downloadPng(await png, "perspective-corrected.png");
        setAction(null);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        controller.abort();
        setAction(null);
        setError(cause instanceof Error ? cause.message : "导出失败，请重试。");
      }
    } finally {
      task.current = null;
    }
  }

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="scroll-mt-(--anchor-scroll-offset) space-y-3 rounded-xl border bg-card/70 p-4 backdrop-blur-sm outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium">矫正预览</h2>
          <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
            {size.width} × {size.height} px
          </p>
        </div>
        <div className="flex flex-wrap gap-2" aria-live="polite">
          <Button
            size="sm"
            variant="outline"
            disabled={exportDisabled}
            onClick={() => void handleExport("copy")}
          >
            {action === "copy" ? <Spinner /> : <CopyIcon />}
            {action === "copy" ? `复制中 ${progress}%` : copyLabel}
          </Button>
          <Button
            size="sm"
            disabled={exportDisabled}
            onClick={() => void handleExport("download")}
          >
            {action === "download" ? <Spinner /> : <Download />}
            {action === "download" ? `导出中 ${progress}%` : "下载 PNG"}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="rounded-md bg-muted/50 p-3">
        <div
          ref={ref}
          className="relative mx-auto w-full overflow-clip shadow-sm"
          style={{
            aspectRatio: `${size.width} / ${size.height}`,
            maxWidth: `${(size.width / size.height) * 60}svh`,
            backgroundImage:
              "repeating-conic-gradient(color-mix(in oklch, var(--muted-foreground) 18%, transparent) 0 25%, transparent 0 50%)",
            backgroundSize: "16px 16px",
          }}
        >
          <img
            src={image.src}
            alt="透视矫正后的图片"
            draggable={false}
            className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left select-none"
            style={{
              width: image.naturalWidth,
              height: image.naturalHeight,
              transform: getPreviewTransform(projection, view),
            }}
          />
        </div>
      </div>
      {outside && (
        <p className="text-xs text-muted-foreground">
          棋盘格表示透明区域，原图缺失的部分在 PNG 中也会保持透明。
        </p>
      )}
    </section>
  );
}
