import { test, expect } from "@playwright/test";

test("brand vectors, favicon and installer assets are served with valid metadata", async ({
  page,
  request,
}) => {
  await page.goto("/#/home");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(
    page.locator('link[rel="icon"][type="image/svg+xml"]'),
  ).toHaveAttribute("href", "favicon.svg");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "sizes",
    "180x180",
  );
  for (const variant of ["crimson", "bone", "mono"]) {
    const response = await request.get(`/brand/tf-${variant}.svg`);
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
  const favicon = await request.get("/favicon.svg");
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
    const response = await request.get(`/icons/${file}`);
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
