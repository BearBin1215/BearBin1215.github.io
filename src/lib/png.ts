/** 既可写入现成的 PNG，也可在用户点击时先提交编码任务，等浏览器取用结果。 */
export async function copyPng(png: Blob | Promise<Blob>) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  } catch {
    throw new Error("无法复制图片，请允许访问剪贴板或下载 PNG。");
  }
}

/** 触发本地下载，给浏览器留出读取 Blob 的时间后释放临时 URL。 */
export function downloadPng(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
