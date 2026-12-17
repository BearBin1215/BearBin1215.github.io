import { expect, test } from "@playwright/test";
import { GIFEncoder, applyPalette, quantize } from "@techsquidtv/gifenc";
import sharp from "sharp";

/** 用 gifenc 合成若干帧纯色 GIF，作为测试上传素材 */
function makeGifBuffer(frameCount: number, size = 16): Buffer {
  const colors = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
  ] as const;
  const encoder = GIFEncoder();

  for (let index = 0; index < frameCount; index++) {
    const [r, g, b] = colors[index % colors.length]!;
    const rgba = new Uint8ClampedArray(size * size * 4);
    for (let p = 0; p < rgba.length; p += 4) {
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      rgba[p + 3] = 255;
    }
    const palette = quantize(rgba, 8);
    encoder.writeFrame(applyPalette(rgba, palette), size, size, {
      palette,
      delay: 100,
      repeat: 0,
    });
  }

  encoder.finish();
  return Buffer.from(encoder.bytes());
}

test.beforeEach(async ({ page }) => {
  await page.goto("/toys/gif-detonator");
  await expect(page.getByRole("heading", { name: "GIF 加速起爆器" })).toBeVisible();
});

test("滑杆调整起爆速度、加速度与帧率上限", async ({ page }) => {
  const sliders = page.getByRole("slider");
  await expect(sliders).toHaveCount(3);

  await sliders.nth(0).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("5×", { exact: true })).toBeVisible();

  await sliders.nth(1).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2×/s", { exact: true })).toBeVisible();

  await sliders.nth(2).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("25 fps", { exact: true })).toBeVisible();
});

test("上传 GIF 后按滑杆参数生成并可下载起爆结果", async ({ page }) => {
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({
    name: "demo.gif",
    mimeType: "image/gif",
    buffer: makeGifBuffer(3),
  });

  await expect(page.getByText("demo.gif")).toBeVisible();
  await expect(page.getByText("6×")).toBeVisible();
  await expect(page.getByText("1.75×/s")).toBeVisible();
  await expect(page.getByText("30 fps")).toBeVisible();

  await page.getByRole("button", { name: "生成" }).click();

  const preview = page.getByRole("img", { name: "生成结果预览" });
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^\d+ 帧 · 16×16 · /)).toBeVisible();

  const link = page.getByRole("link", { name: "下载 GIF" });
  await expect(link).toHaveAttribute("download", "demo-boosted.gif");

  const downloadPromise = page.waitForEvent("download");
  await link.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("demo-boosted.gif");

  const filePath = await download.path();
  const meta = await sharp(filePath, { animated: true }).metadata();
  expect(meta.width).toBe(16);
  // 动图元数据里的 height 是各帧堆叠后的总高，单帧高度取 pageHeight
  expect(meta.pageHeight ?? meta.height).toBe(16);
  // 输出 = 加速段循环帧 + 85 帧爆炸片段
  expect(meta.pages ?? 1).toBeGreaterThan(85);
});
