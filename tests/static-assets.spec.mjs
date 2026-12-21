import { test, expect } from "@playwright/test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const entryFiles = new Set([
  "index.html",
  "styles.css",
  "app.js",
  "domain.mjs",
  "storage.mjs",
  "motion.mjs",
  "manifest.json",
  "sw.js",
]);
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
};
test.use({ serviceWorkers: "block" });

for (const [name, directory] of [
  ["source", "."],
  ["production", "dist"],
]) {
  test(`${name} static preview loads brand images and home icon from a nested folder`, async ({
    page,
    request,
  }, testInfo) => {
    const root = path.resolve(directory);
    const prefix = "/preview/taskflow/";
    // Physical files only: no Express aliases, SPA fallback, database or API.
    const server = http.createServer(async (req, res) => {
      const pathname = new URL(req.url, "http://localhost").pathname;
      if (!pathname.startsWith(prefix)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const relative = pathname.slice(prefix.length) || "index.html";
      const file = path.resolve(root, relative);
      const permitted =
        entryFiles.has(relative) ||
        ["public/", "icons/", "textures/", "client/"].some((folder) =>
          relative.startsWith(folder),
        );
      if (!permitted || !file.startsWith(root + path.sep)) {
        res.writeHead(404);
        res.end();
        return;
      }
      try {
        const data = await readFile(file);
        res.writeHead(200, {
          "Content-Type":
            types[path.extname(relative)] || "application/octet-stream",
        });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      const base = `http://127.0.0.1:${address.port}${prefix}`;
      await page.goto(`${base}index.html#/home`);
      await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
      for (const selector of [".brand-image", ".header-mark img"]) {
        await expect
          .poll(() =>
            page
              .locator(selector)
              .evaluate((image) => image.complete && image.naturalWidth > 0),
          )
          .toBe(true);
      }
      const mask = await page
        .locator(".nav-brand")
        .evaluate((element) => getComputedStyle(element).maskImage);
      const match = mask.match(/url\("?(.*?)"?\)/);
      expect(match).not.toBeNull();
      const response = await request.get(match[1]);
      expect(response.ok()).toBe(true);
      expect(response.headers()["content-type"]).toContain("image/svg+xml");
      expect(await response.text()).toContain("<svg");
      const manifest = await (await request.get(`${base}manifest.json`)).json();
      for (const icon of manifest.icons)
        expect((await request.get(new URL(icon.src, base).href)).ok()).toBe(
          true,
        );
      for (const href of await page
        .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
        .evaluateAll((links) => links.map((link) => link.href)))
        expect((await request.get(href)).ok()).toBe(true);
      if (testInfo.project.name === "mobile")
        await expect(page.locator(".nav-brand")).toBeVisible();
      await page.screenshot({
        path: `artifacts/brand/static-${name}-${testInfo.project.name}.png`,
        fullPage: true,
      });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
