import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await Promise.all([
  build({
    entryPoints: ["app.js"],
    outfile: "dist/app.js",
    bundle: true,
    format: "esm",
    minify: true,
    target: ["es2022"],
  }),
  build({
    entryPoints: ["styles.css"],
    outfile: "dist/styles.css",
    logOverride: { "css-syntax-error": "error" },
    minify: true,
    target: ["es2022"],
  }),
  ...[
    "index.html",
    "manifest.json",
    "sw.js",
    "domain.mjs",
    "storage.mjs",
    "motion.mjs",
    "icons",
    "textures",
    "client",
  ].map((file) => cp(file, `dist/${file}`, { recursive: true })),
]);
await cp("public", "dist/public", { recursive: true });
console.log("Built Taskflow browser assets in dist/");
