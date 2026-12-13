import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** 在浏览器中合成左右两色的图片，通过标准剪贴板或拖放事件交给页面。 */
async function loadImage(page: Page, mode: "paste" | "drop") {
  await page.evaluate(async (kind) => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#e03030";
    ctx.fillRect(0, 0, 160, 240);
    ctx.fillStyle = "#3070e0";
    ctx.fillRect(160, 0, 160, 240);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((data) => resolve(data!)),
    );
    const data = new DataTransfer();
    data.items.add(new File([blob], `${kind}.png`, { type: "image/png" }));
    if (kind === "paste") {
      document.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
      );
    } else {
      document.dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
    }
  }, mode);
  await expect(page.getByText(`${mode}.png`, { exact: false })).toBeVisible();
  const editor = page.getByRole("group", { name: "原图选点画布" });
  await expect(editor.getByRole("img")).toBeVisible();
  await editor.scrollIntoViewIfNeeded();
  return (await editor.boundingBox())!;
}

/** 在画布中央拖出覆盖宽高各 60% 的矩形。 */
async function selectRectangle(page: Page, box: Awaited<ReturnType<typeof loadImage>>) {
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8);
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/toys/perspective-correction");
  await page
    .getByRole("button", { name: "选择、粘贴或拖拽图片到此处", exact: true })
    .waitFor();
});

test("粘贴图后选择缺失的角，调整比例并核对复制和下载的 PNG 像素", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const box = await loadImage(page, "paste");
  const preview = page.getByRole("heading", { name: "矫正预览" });
  for (const [x, y] of [
    [0.04, 0.05],
    [0.83, 0.2],
    [0.8, 0.8],
    [0.2, 0.8],
  ] as const) {
    await expect(preview).toHaveCount(0);
    await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
  }
  await expect(preview).toBeVisible();
  await expect(page.getByRole("button", { name: "调整左下角" })).toBeFocused();
  await expect(page.getByText(/棋盘格/)).toBeVisible();
  const width = page.getByLabel("宽度（px）");
  const height = page.getByLabel("高度（px）");
  const ratio = page.getByLabel(/目标比例/);
  await width.fill("320");
  await ratio.fill("16:9");
  await expect(height).toHaveValue("180");
  await expect(page.getByText("320 × 180 px", { exact: true })).toBeVisible();
  await expect(ratio).toBeFocused();
  const downloadButton = page.getByRole("button", { name: "下载 PNG" });
  const copyButton = page.getByRole("button", { name: "复制图片" });
  await ratio.fill("16:");
  await expect(downloadButton).toBeDisabled();
  await expect(copyButton).toBeDisabled();
  await ratio.fill("16:9");
  await copyButton.click();
  await expect(page.getByRole("button", { name: "已复制" })).toBeVisible();
  const clipboardPng = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const png = await item!.getType("image/png");
    return Array.from(new Uint8Array(await png.arrayBuffer()));
  });
  const downloadPromise = page.waitForEvent("download");
  await downloadButton.click();
  const file = await downloadPromise;
  const { info, data } = await sharp(await file.path())
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info).toMatchObject({ width: 320, height: 180, channels: 4 });
  expect(data[3]).toBe(0);
  expect(data.subarray(-4)).toEqual(Buffer.from([48, 112, 224, 255]));
  expect(data.subarray(-1280, -1276)).toEqual(Buffer.from([224, 48, 48, 255]));
  const copied = await sharp(Buffer.from(clipboardPng))
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(copied.info).toMatchObject({ width: 320, height: 180, channels: 4 });
  expect(copied.data.equals(data)).toBe(true);
});

test("窄屏拖入、反向框选、微调和更换图片", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await loadImage(page, "drop");
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2, { steps: 5 });
  const magnifier = page.getByAltText("角点局部放大");
  await expect(magnifier).toBeVisible();
  await page.mouse.up();
  await expect(magnifier).toHaveCount(0);
  const preview = page.getByRole("heading", { name: "矫正预览" });
  await expect(preview).toBeVisible();
  const corner = page.getByRole("button", { name: "调整左上角" });
  await expect(corner).toBeFocused();
  const before = (await corner.boundingBox())!;
  await page.keyboard.press("ArrowRight");
  await expect(magnifier).toBeVisible();
  const image = (await page.getByAltText("待矫正的原图").boundingBox())!;
  const after = (await corner.boundingBox())!;
  expect(after.x - before.x).toBeCloseTo(image.width / 320, 1);
  await corner.dragTo(page.getByRole("group", { name: "原图选点画布" }), {
    targetPosition: { x: 8, y: 8 },
  });
  await expect(page.getByText(/棋盘格/)).toBeVisible();
  await page.getByRole("switch").click();
  await page.getByLabel("宽度（px）").fill("210");
  await page.getByLabel("高度（px）").fill("240");
  await expect(page.getByText("210 × 240 px")).toBeVisible();
  await corner.press("ArrowRight");
  await expect(page.getByText("210 × 240 px")).toBeVisible();
  await page.getByRole("button", { name: "撤销上一个点" }).click();
  await expect(preview).toHaveCount(0);
  await loadImage(page, "paste");
  await expect(corner).toHaveCount(0);
  await expect(page.getByLabel("宽度（px）")).toHaveValue("");
});

test("宽屏画布利用可用空间，角点中心保留原图，剪贴板不可用时仍能下载", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const box = await loadImage(page, "drop");
  expect(box.width).toBeGreaterThan(1100);
  const original = await page.getByAltText("待矫正的原图").boundingBox();
  expect(original!.width).toBeGreaterThan(1000);
  await selectRectangle(page, box);
  const corner = page.getByRole("button", { name: "调整左上角" });
  const screenshot = await corner.screenshot();
  const { data, info } = await sharp(screenshot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const center =
    (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 3;
  expect(data.subarray(center, center + 3)).toEqual(Buffer.from([224, 48, 48]));
  // 指针越过画布边缘时，编号与圆心之间的偏移不应阻止角点到达边界。
  await corner.getByText("1").hover();
  await page.mouse.down();
  await page.mouse.move(box.x - 30, box.y + box.height * 0.2);
  await page.mouse.up();
  const moved = (await corner.boundingBox())!;
  expect(moved.x + moved.width / 2).toBeCloseTo(box.x, 0);
  await page.getByRole("button", { name: "查看预览" }).click();
  await expect(page.getByRole("heading", { name: "矫正预览" })).toBeInViewport();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.getByRole("button", { name: "复制图片" }).click();
  await expect(page.getByRole("alert")).toContainText("请下载 PNG");
  await expect(page.getByRole("button", { name: "下载 PNG" })).toBeEnabled();
});

test("换入无尺寸图片保留原选区，撤销全部角点后重新估算尺寸", async ({ page }) => {
  const box = await loadImage(page, "paste");
  await selectRectangle(page, box);
  const width = page.getByLabel("宽度（px）");
  const estimated = await width.inputValue();
  await width.fill("777");
  await page.locator('input[type="file"]').setInputFiles({
    name: "empty.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>'),
  });
  await expect(page.getByRole("alert")).toContainText("无法读取");
  await expect(width).toHaveValue("777");
  for (let index = 0; index < 4; index += 1) {
    await page.getByRole("button", { name: "撤销上一个点" }).click();
  }
  await selectRectangle(
    page,
    (await page.getByRole("group", { name: "原图选点画布" }).boundingBox())!,
  );
  await expect(width).toHaveValue(estimated);
});

test("Worker 加载失败或不支持离屏画布时，仍能导出相同的像素", async ({ page }) => {
  await selectRectangle(page, await loadImage(page, "drop"));
  // 防止 Worker 始终回退、像素比对却仍然通过。
  const encodes = await page.evaluateHandle(() => {
    const stats = { main: 0 };
    const { toBlob } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      stats.main += 1;
      toBlob.apply(this, args);
    };
    return stats;
  });
  /** 下载并解码 PNG，忽略不同编码器可能产生的文件差异。 */
  const download = async () => {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载 PNG" }).click();
    return sharp(await (await pending).path())
      .raw()
      .toBuffer();
  };
  const created = page.waitForEvent("worker");
  const pixels = await download();
  expect(await encodes.jsonValue()).toEqual({ main: 0 });
  const worker = await created;
  await expect.poll(() => page.workers().includes(worker)).toBe(false);

  // 启动失败时，原图的像素缓冲区已转移给 Worker。
  let blocked = 0;
  await page.route(worker.url(), (route) => {
    blocked += 1;
    return route.abort();
  });
  expect((await download()).equals(pixels)).toBe(true);
  expect(blocked).toBe(1);
  await page.evaluate(() => {
    Object.defineProperty(window, "OffscreenCanvas", { value: undefined });
  });
  expect((await download()).equals(pixels)).toBe(true);
  expect(blocked).toBe(1);
});

test("重选角点会终止仍在上报进度的导出线程", async ({ page }) => {
  await selectRectangle(page, await loadImage(page, "paste"));
  // 固定在导出中，避免小图在点击重选之前已经完成。
  await page.route(/\/export\.worker[.-]/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "self.onmessage = () => self.postMessage(42);",
    }),
  );
  const created = page.waitForEvent("worker");
  await page.getByRole("button", { name: "下载 PNG" }).click();
  const worker = await created;
  await expect(page.getByRole("button", { name: "导出中 42%" })).toBeDisabled();
  await page.getByRole("button", { name: "重新选点" }).click();
  await expect.poll(() => page.workers().includes(worker)).toBe(false);
  await expect(page.getByRole("heading", { name: "矫正预览" })).toHaveCount(0);
});
