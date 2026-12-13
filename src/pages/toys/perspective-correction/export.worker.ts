import { resample, type ExportJob } from "./resample";

/** 每个 Worker 只处理一张图。数字表示进度，Blob 表示完成，null 通知主线程回退。 */
self.onmessage = async ({ data }: MessageEvent<ExportJob>) => {
  try {
    const canvas = new OffscreenCanvas(data.size.width, data.size.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      self.postMessage(null);
      return;
    }
    const output = await resample(data, (percent) => self.postMessage(percent));
    ctx.putImageData(output, 0, 0);
    self.postMessage(await canvas.convertToBlob());
  } catch {
    self.postMessage(null);
  }
};
self.onmessageerror = () => self.postMessage(null);
