import { Matrix3 } from "three/src/math/Matrix3.js";
import { fitSize, getSizeError, type Size } from "./geometry";
import { resample, type ExportJob } from "./resample";

/** 限制读取源图时的内存占用。 */
const MAX_SOURCE_PIXELS = 24_000_000;

/** 每次导出独占一个 Worker，完成、失败或取消后都立即释放。 */
async function exportInWorker(
  job: ExportJob,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  const { promise, resolve } = Promise.withResolvers<Blob | null>();
  const worker = new Worker(new URL("./export.worker.ts", import.meta.url), {
    type: "module",
  });
  const stop = () => resolve(null);
  signal.addEventListener("abort", stop);
  try {
    worker.onmessage = ({ data }: MessageEvent<number | Blob | null>) => {
      if (typeof data === "number") {
        onProgress(data);
      } else {
        resolve(data);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      stop();
    };
    worker.onmessageerror = stop;
    worker.postMessage(job, [job.source.data.buffer]);
    return await promise;
  } finally {
    signal.removeEventListener("abort", stop);
    worker.terminate();
  }
}

/** 复制与下载共用同一套投影和采样逻辑。优先在后台处理，兼容不支持离屏画布的浏览器。 */
export async function exportPng(
  image: HTMLImageElement,
  projection: Matrix3,
  size: Size,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  signal.throwIfAborted();
  const error = getSizeError(size);
  if (error) {
    throw new Error(error);
  }
  const input = fitSize(
    { width: image.naturalWidth, height: image.naturalHeight },
    MAX_SOURCE_PIXELS,
  );
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("无法创建画布，请尝试缩小图片。");
  }

  /** 取出可转移的像素后释放源画布，避免同时保留两份原图。 */
  const readSource = () => {
    canvas.width = input.width;
    canvas.height = input.height;
    ctx.drawImage(image, 0, 0, input.width, input.height);
    const { data } = ctx.getImageData(0, 0, input.width, input.height);
    canvas.width = 0;
    return { ...input, data };
  };

  // 将原图缩放比例合入投影矩阵，避免在每次采样时重复相乘。
  const matrix = new Matrix3()
    .makeScale(input.width / image.naturalWidth, input.height / image.naturalHeight)
    .multiply(projection);
  const job = { source: readSource(), matrix: matrix.elements, size };
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    const png = await exportInWorker(job, signal, onProgress).catch(() => null);
    signal.throwIfAborted();
    if (png) {
      return png;
    }
    // 线程启动失败时，已转移的缓冲区不能再读，需重新从原图取样。
    if (!job.source.data.byteLength) {
      job.source = readSource();
    }
  }

  const output = await resample(job, async (percent) => {
    onProgress(percent);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    signal.throwIfAborted();
  });
  canvas.width = size.width;
  canvas.height = size.height;
  ctx.putImageData(output, 0, 0);
  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  signal.throwIfAborted();
  if (!png) {
    throw new Error("无法导出 PNG，请减小输出尺寸后重试。");
  }
  return png;
}
