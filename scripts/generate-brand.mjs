import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

// Straight-edged geometry reconstructed from the user-supplied TF reference.
// This is the single source for the transparent marks and square installer icons.
const geometry = [
  "M103 24H338L268 94L303 47H114L77 98H211V332L268 275V308L188 388V121H31Z",
  "M374 24H608L538 121H371V177H525L454 274H371V358L268 460V340L291 317V406L348 349V251H443L480 201H354L312 237L348 193V98H527L563 47H383L291 139V258L268 281V130Z",
];
const crimson = "#e11d48";
const deepCrimson = "#be123c";
const bone = "#f5f2f2";
const muted = "#a39a9d";
const obsidian = "#090809";
const paths = (colors) =>
  geometry
    .map((d, index) => `<path fill="${colors[index]}" d="${d}"/>`)
    .join("");
const svg = (viewBox, body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-labelledby="title"><title id="title">${title}</title>${body}</svg>\n`;

await Promise.all(
  ["public/brand", "public/icons"].map((directory) =>
    mkdir(directory, { recursive: true }),
  ),
);
const variants = {
  crimson: [crimson, deepCrimson],
  bone: [bone, bone],
  mono: [muted, muted],
};
for (const [name, colors] of Object.entries(variants)) {
  await writeFile(
    `public/brand/tf-${name}.svg`,
    svg("0 0 640 480", paths(colors), `Taskflow TF monogram — ${name}`),
  );
}
const favicon = svg(
  "0 0 64 64",
  `<rect width="64" height="64" rx="12" fill="${obsidian}"/><g transform="translate(0 8) scale(.1)" stroke="${crimson}" stroke-width="6" stroke-linejoin="miter" stroke-miterlimit="2">${paths([crimson, crimson])}</g>`,
  "Taskflow",
);
const app = svg(
  "0 0 512 512",
  `<path fill="${obsidian}" d="M0 0H512V512H0Z"/><g transform="translate(16 76) scale(.75)">${paths([crimson, deepCrimson])}</g>`,
  "Taskflow",
);
// Every essential vertex sits inside the central 80%-diameter safe circle.
const maskable = svg(
  "0 0 512 512",
  `<path fill="${obsidian}" d="M0 0H512V512H0Z"/><g transform="translate(76 121) scale(.5625)">${paths([crimson, deepCrimson])}</g>`,
  "Taskflow",
);
await Promise.all([
  writeFile("public/favicon.svg", favicon),
  writeFile("public/icons/app.svg", app),
  writeFile("public/icons/app-maskable.svg", maskable),
]);

// Raster fallbacks are rendered from the same vectors, never embedded in them.
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chromium",
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, source] of [
    ["favicon-16.png", 16, favicon],
    ["favicon-32.png", 32, favicon],
    ["apple-touch-icon.png", 180, app],
    ["icon-192.png", 192, app],
    ["icon-512.png", 512, app],
    ["icon-maskable-512.png", 512, maskable],
  ]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<body style="margin:0"><img alt="Taskflow" width="${size}" height="${size}" src="data:image/svg+xml,${encodeURIComponent(source)}"></body>`,
    );
    await page
      .locator("img")
      .screenshot({ path: `public/icons/${file}`, omitBackground: true });
  }
} finally {
  await browser.close();
}
console.log(
  "Generated TF SVG marks, favicon and PNG installer fallbacks in public/",
);
