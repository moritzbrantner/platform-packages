import { expect, test, type Locator, type Page } from "@playwright/test";

function canvas(page: Page) {
  return page.getByRole("application", { name: "Drawing canvas" });
}

function shape(page: Page, id: string) {
  return canvas(page).locator(`[id="${id}"]`);
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Expected a visible element.");
  return box;
}

async function middleOf(locator: Locator) {
  const box = await boxOf(locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  release = true,
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
  await page.mouse.move(to.x, to.y);
  if (release) await page.mouse.up();
}

async function drawRectangle(page: Page) {
  const area = await boxOf(canvas(page));
  const center = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await drag(page, { x: center.x - 60, y: center.y - 40 }, { x: center.x + 60, y: center.y + 40 });
  await expect(shape(page, "rectangle")).toBeVisible();
}

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/flat-design.html");
  await canvas(page).scrollIntoViewIfNeeded();
  // Free placement keeps the expected distances independent of the grid.
  await page.getByRole("button", { name: "Snap on" }).click();
});

test("draws, moves, resizes, turns and restores a shape", async ({ page }) => {
  await drawRectangle(page);
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const drawn = await boxOf(shape(page, "rectangle"));
  expect(drawn.width).toBeCloseTo(120, -1);
  expect(drawn.height).toBeCloseTo(80, -1);

  const start = await middleOf(shape(page, "rectangle"));
  await drag(page, start, { x: start.x + 50, y: start.y - 30 });
  const moved = await boxOf(shape(page, "rectangle"));
  expect(moved.x - drawn.x).toBeCloseTo(50, 0);
  expect(moved.y - drawn.y).toBeCloseTo(-30, 0);

  const corner = await middleOf(page.locator('[data-handle="se"]'));
  await drag(page, corner, { x: corner.x + 40, y: corner.y + 20 });
  const resized = await boxOf(shape(page, "rectangle"));
  expect(resized.x).toBeCloseTo(moved.x, 0);
  expect(resized.width - moved.width).toBeCloseTo(40, 0);
  expect(resized.height - moved.height).toBeCloseTo(20, 0);

  const knob = await middleOf(page.locator('[data-handle="rotate"]'));
  const center = await middleOf(shape(page, "rectangle"));
  await drag(page, knob, { x: center.x + (center.y - knob.y), y: center.y });
  await expect(page.getByRole("spinbutton", { name: "Rotation" })).toHaveValue("90");

  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press("Control+z");
  }
  const restored = await boxOf(shape(page, "rectangle"));
  expect(restored.x).toBeCloseTo(drawn.x, 0);
  expect(restored.width).toBeCloseTo(drawn.width, 0);
  await page.keyboard.press("Control+z");
  await expect(shape(page, "rectangle")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(shape(page, "rectangle")).toBeVisible();
});

test("Escape cancels a drag and leaves no undo step", async ({ page }) => {
  await drawRectangle(page);
  const before = await boxOf(shape(page, "rectangle"));
  const start = await middleOf(shape(page, "rectangle"));
  await drag(page, start, { x: start.x + 80, y: start.y + 20 }, false);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await boxOf(shape(page, "rectangle"))).x).toBeCloseTo(before.x, 0);
  await page.keyboard.press("Control+z");
  await expect(shape(page, "rectangle")).toHaveCount(0);
});

test("a click selects a whole figure and a double click one of its parts", async ({ page }) => {
  const point = await middleOf(shape(page, "hero-badge"));
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("hero-badge");
  await page.mouse.dblclick(point.x, point.y);
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).not.toHaveValue(
    "hero-badge",
  );
});

test("places, copies, groups and reorders shapes with the keyboard", async ({ page }) => {
  await canvas(page).focus();
  await page.keyboard.press("r");
  await page.keyboard.press("Enter");
  await expect(shape(page, "rectangle")).toBeVisible();
  const before = await boxOf(shape(page, "rectangle"));
  await page.keyboard.press("Shift+ArrowRight");
  expect((await boxOf(shape(page, "rectangle"))).x).toBeGreaterThan(before.x);

  await page.keyboard.press("Control+d");
  await expect(shape(page, "rectangle-copy")).toBeVisible();
  await page.keyboard.press("[");
  await expect(
    canvas(page).locator('[id="rectangle-copy"] ~ [id="rectangle"]'),
    "the copy moved behind the original",
  ).toHaveCount(1);

  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+g");
  await expect(shape(page, "group").locator('[id="rectangle"]')).toBeVisible();
  await page.keyboard.press("Control+Shift+g");
  await expect(shape(page, "group")).toHaveCount(0);
  await expect(shape(page, "rectangle")).toBeVisible();
});

test("records a move as a keyframe and plays it", async ({ page }) => {
  await drawRectangle(page);
  const rest = await boxOf(shape(page, "rectangle"));
  await page.getByRole("button", { name: "Record moves" }).click();
  await page.getByRole("slider", { name: "Playhead" }).fill("2000");
  await canvas(page).scrollIntoViewIfNeeded();
  const start = await middleOf(shape(page, "rectangle"));
  await drag(page, start, { x: start.x + 70, y: start.y });
  await expect(
    page.getByRole("button", { name: "Rectangle: keyframe at 2.00 seconds" }),
  ).toBeVisible();
  expect((await boxOf(shape(page, "rectangle"))).x - rest.x).toBeCloseTo(70, 0);

  await page.getByRole("button", { name: "Back to the start" }).click();
  expect((await boxOf(shape(page, "rectangle"))).x).toBeCloseTo(rest.x, 0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => (await boxOf(shape(page, "rectangle"))).x).not.toBe(rest.x);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
});

test("reports what an import dropped and lets undo bring the drawing back", async ({ page }) => {
  await page.getByLabel("SVG file to import").setInputFiles({
    name: "sign.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect id="board" width="90" height="40" fill="teal"/><text>Hi</text></svg>',
    ),
  });
  await expect(page.getByText("Imported “sign.svg”")).toBeVisible();
  await expect(page.getByText("the editor has no such object")).toContainText("<text>");
  await expect(shape(page, "board")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(shape(page, "hero-sun")).toBeVisible();

  await page.getByRole("button", { name: "Import SVG" }).click();
  await page.getByLabel("SVG file to import").setInputFiles({
    name: "notes.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("just some text"),
  });
  await expect(page.getByRole("alert")).toContainText("“notes.svg” was not imported");
});

test("exports a named still picture", async ({ page }) => {
  await page.getByRole("button", { name: "Export SVG" }).click();
  await page.getByRole("radio", { name: /Still picture/ }).check();
  await page.getByRole("spinbutton", { name: "Moment to save" }).fill("1.5");
  await page.getByRole("textbox", { name: "File name" }).fill("My poster");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe("my-poster-frame-1500ms.svg");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("draws by touch without scrolling the page or overflowing it", async ({ page }) => {
    const area = await boxOf(canvas(page));
    const center = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    await page.getByRole("button", { name: "Circle", exact: true }).tap();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined || y === undefined ? [] : [{ x, y }],
      });
    await send("touchStart", center.x - 30, center.y - 30);
    await send("touchMove", center.x, center.y);
    await send("touchMove", center.x + 30, center.y + 30);
    await send("touchEnd");
    await expect(shape(page, "circle")).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    await page.getByRole("tab", { name: "Layers" }).tap();
    await expect(page.getByRole("button", { name: "Circle", exact: true }).last()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
});
