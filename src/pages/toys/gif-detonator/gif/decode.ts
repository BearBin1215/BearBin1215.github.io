/** 单帧的整画布 RGBA 像素，长度为画布宽 × 高 × 4 */
type Rgba = Uint8ClampedArray<ArrayBuffer>;

/** 解码后的一帧 */
export interface GifFrame {
  /** 整张画布的 RGBA 像素 */
  rgba: Rgba;
  /** 该帧的播放时长（毫秒） */
  delayMs: number;
}

/** 解码结果 */
export interface DecodedGif {
  /** 画布宽度（像素） */
  width: number;
  /** 画布高度（像素） */
  height: number;
  /** 依次播放的帧 */
  frames: GifFrame[];
}

/** GIF 格式的帧间隔下限，更小的值会被浏览器自行放慢 */
export const MIN_DELAY_MS = 20;

/** 帧时长为 0 时按 GIF 惯例使用的兜底时长（毫秒） */
const FALLBACK_DELAY_MS = 100;

/** 浏览器不支持原生 GIF 解码时的专用错误，调用方据此原样保留具体提示 */
export class UnsupportedBrowserError extends Error {
  constructor() {
    super("当前浏览器不支持原生 GIF 解码，请使用 Chrome、Edge 或 Firefox。");
    this.name = "UnsupportedBrowserError";
  }
}

/**
 * 用浏览器内置的 `ImageDecoder` 把 GIF 解析成整画布的 RGBA 帧序列。
 *
 * 帧重叠、透明与帧处置都由浏览器合成好，解码出的帧本身就是完整画面；
 * 这里只按 `maxWidth` 等比缩小。
 *
 * @param buffer GIF 文件内容
 * @param maxWidth 输出宽度上限，原图更窄时不放大
 */
export async function decodeGif(
  buffer: ArrayBuffer,
  maxWidth: number,
): Promise<DecodedGif> {
  if (
    typeof ImageDecoder === "undefined" ||
    !(await ImageDecoder.isTypeSupported("image/gif"))
  ) {
    throw new UnsupportedBrowserError();
  }

  const decoder = new ImageDecoder({ data: buffer, type: "image/gif" });
  try {
    await decoder.tracks.ready;
    await decoder.completed;

    const total = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (total === 0) {
      throw new Error("这个 GIF 里没有可用的画面。");
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const frames: GifFrame[] = [];
    /** 画布尺寸取自第一帧，首帧解码后才确定 */
    let width = 0;
    let height = 0;

    for (let index = 0; index < total; index++) {
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        if (width === 0) {
          width = image.displayWidth;
          height = image.displayHeight;
          const scale = Math.min(1, maxWidth / width);
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
        }

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        frames.push({
          rgba: new Uint8ClampedArray(
            ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          ),
          // 帧时长单位是微秒，0 时长按 GIF 的惯例当作 100ms
          delayMs: Math.max(
            MIN_DELAY_MS,
            image.duration ? Math.round(image.duration / 1000) : FALLBACK_DELAY_MS,
          ),
        });
      } finally {
        image.close();
      }
    }

    return { width: canvas.width, height: canvas.height, frames };
  } finally {
    decoder.close();
  }
}
