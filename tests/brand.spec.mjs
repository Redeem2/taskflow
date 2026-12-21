import { test, expect } from "@playwright/test";

test("brand vectors, favicon and installer assets are served with valid metadata", async ({
  page,
  request,
}) => {
  await page.goto("/#/home");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(
    page.locator('link[rel="icon"][type="image/svg+xml"]'),
  ).toHaveAttribute("href", "public/favicon.svg");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "sizes",
    "180x180",
  );
  for (const variant of ["crimson", "bone", "mono"]) {
    const response = await request.get(`/public/brand/tf-${variant}.svg`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/svg+xml");
    const source = await response.text();
    expect(source).toContain('viewBox="0 0 640 480"');
    expect(source).toContain('role="img" aria-labelledby="title"');
    expect(source.match(/<path\b/g)).toHaveLength(2);
    expect(source).not.toMatch(
      /<(image|filter|foreignObject|script|linearGradient|radialGradient)\b/,
    );
  }
  const favicon = await request.get("/public/favicon.svg");
  expect(favicon.headers()["content-type"]).toContain("image/svg+xml");
  expect(await favicon.text()).toContain('viewBox="0 0 64 64"');
  for (const [file, size] of [
    ["favicon-16.png", 16],
    ["favicon-32.png", 32],
    ["apple-touch-icon.png", 180],
    ["icon-192.png", 192],
    ["icon-512.png", 512],
    ["icon-maskable-512.png", 512],
  ]) {
    const response = await request.get(`/public/icons/${file}`);
    expect(response.headers()["content-type"]).toContain("image/png");
    const png = await response.body();
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
  }
  const manifest = await (await request.get("/manifest.json")).json();
  expect(manifest.theme_color).toBe("#090809");
  expect(manifest.icons.some((icon) => icon.sizes === "192x192")).toBe(true);
  expect(
    manifest.icons.some(
      (icon) => icon.sizes === "512x512" && icon.purpose === "maskable",
    ),
  ).toBe(true);
  for (const icon of manifest.icons)
    expect((await request.get(`/${icon.src}`)).ok()).toBe(true);
});

test("shell branding preserves route labels and renders clean small-size variants", async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const [route, title] of [
    ["home", "Your day, in focus."],
    ["tasks", "Tasks"],
    ["train", "Train"],
    ["notes", "Notes"],
    ["calendar", "Calendar"],
  ]) {
    await page.goto(`/#/${route}`);
    await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
    await expect(page.locator("#pageTitle")).toHaveText(title);
    const logo = page.locator(".header-mark img");
    await expect(logo).toHaveAttribute("src", "public/brand/tf-bone.svg");
    await expect(logo).toHaveAttribute("alt", "");
    await expect(logo).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".header-mark")).toHaveAccessibleName(
      "Taskflow home",
    );
    await expect
      .poll(() =>
        logo.evaluate((image) => image.complete && image.naturalWidth > 0),
      )
      .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const target = await page.locator(".header-mark").boundingBox();
  expect(target.width).toBeGreaterThanOrEqual(24);
  expect(target.height).toBeGreaterThanOrEqual(24);
  await expect(page.locator(".brand-image")).toHaveAttribute(
    "src",
    "public/brand/tf-crimson.svg",
  );
  expect(
    await page
      .locator(".nav-brand")
      .evaluate((element) => getComputedStyle(element).maskImage),
  ).toContain("public/brand/tf-mono.svg");
  if (testInfo.project.name === "mobile") {
    await expect(page.locator(".bottom-nav a")).toHaveCount(5);
    await expect(page.locator(".nav-brand")).toBeVisible();
    await expect(page.locator(".nav-brand")).toHaveCSS(
      "background-color",
      "rgb(163, 154, 157)",
    );
    await page.locator('.bottom-nav a[href="#/home"]').click();
    await expect(page.locator(".nav-brand")).toHaveCSS(
      "background-color",
      "rgb(225, 29, 72)",
    );
  }
  expect(errors).toEqual([]);
  await page.setContent(
    `<body style="margin:0;padding:24px;background:#090809;color:#f5f2f2;font:14px system-ui"><h1 style="font-size:20px">TF / 16 · 24 · 32px</h1>${["crimson", "bone", "mono"].map((name) => `<div style="display:flex;align-items:center;gap:24px;height:80px"><span style="width:60px">${name}</span>${[16, 24, 32].map((size) => `<img alt="${name} ${size}px TF mark" src="/public/brand/tf-${name}.svg" width="${size}" height="${size}">`).join("")}</div>`).join("")}</body>`,
  );
  await page.waitForFunction(() =>
    Array.from(document.images).every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  await expect(page.locator("img")).toHaveCount(9);
  await page.screenshot({
    path: `artifacts/brand/sizes-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
