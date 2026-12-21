# Taskflow TF brand assets

The monogram is reconstructed from the supplied TF image as two straight-edged paths. The transparent masters use `viewBox="0 0 640 480"`, with no linked images, fonts, filters, blur, or gradients. The original interlocking silhouettes and tapered tips are retained.

| Asset                                            | Use                                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| [tf-crimson.svg](../public/brand/tf-crimson.svg) | Accent mark: T `#e11d48`, F `#be123c`                                                                              |
| [tf-bone.svg](../public/brand/tf-bone.svg)       | Dark headers: `#f5f2f2`                                                                                            |
| [tf-mono.svg](../public/brand/tf-mono.svg)       | Subtle states: `#a39a9d`; also usable as an alpha mask                                                             |
| [favicon.svg](../public/favicon.svg)             | Square obsidian favicon with a single-color crimson mark and slight optical weight compensation for 16px rendering |
| `public/icons/app.svg`                           | Square SVG app icon on `#090809`                                                                                   |
| `public/icons/app-maskable.svg`                  | Maskable SVG source; the mark stays within the central 80%-diameter safe circle                                    |
| `public/icons/favicon-16.png`, `favicon-32.png`  | PNG favicon fallbacks                                                                                              |
| `public/icons/apple-touch-icon.png`              | 180px Apple touch icon                                                                                             |
| `public/icons/icon-192.png`, `icon-512.png`      | PNG PWA fallbacks                                                                                                  |
| `public/icons/icon-maskable-512.png`             | 512px maskable PWA fallback                                                                                        |

Regenerate every asset from the same geometry:

```sh
PLAYWRIGHT_CHANNEL=chrome npm run assets:brand
```

On a machine with Playwright Chromium installed, omit the environment variable. PNGs are rendered from the SVGs with Playwright at device scale 1; SVG masters never wrap raster images. The generator does not require access to the original download.

Standalone SVGs include a descriptive title and image role. Inside a labeled link or navigation item, the mark is decorative (`alt=""` / `aria-hidden="true"`) so the destination has one clear accessible name.

The crimson, deep crimson, bone and muted fills have approximately 4.26:1, 3.18:1, 17.96:1 and 7.30:1 contrast against obsidian respectively, exceeding the 3:1 non-text graphical contrast target. Bone is preferred in the compact header; crimson is used in the sidebar; a monochrome mask follows mobile navigation state.

A local reference comparison and 16/24/32/64px raster proof is saved to `artifacts/brand/asset-proof.png`. It is a review artifact and is not committed.

## Integration and verification

The sidebar links the crimson SVG to Home, the header breadcrumb links the bone SVG to Home, and the mobile Home item uses the monochrome SVG as an alpha mask (muted when inactive, crimson when active). There are still exactly four mobile destinations. Logo images reserve their dimensions to avoid loading shifts; the compact header link has a 24×24px click/focus target.

Source assets stay in `public/`, and the build preserves them in `dist/public/`. HTML, CSS, manifest and service-worker URLs use those same relative `public/...` paths, including when the app is served beneath a folder prefix. The Node server keeps the earlier root aliases for existing clients, but the UI no longer depends on them. The service worker includes all logo variants, favicon/touch assets and manifest icons in its versioned static cache; local storage keys, the SQLite data model and API behavior are unchanged.

The asset generator and reference proof were reviewed at device scale 1. The favicon uses a six-unit optical stroke before its scale transform; the larger transparent master paths remain unchanged. Raster inspection puts the maskable mark's farthest colored pixel about 202.1px from center, inside its 204.8px safe radius.

Browser verification also checks SVG structure and MIME types, PNG signatures/dimensions, manifest resources, accessible link names, image loading on all routes, mobile icon states, narrow widths, overlay clearance and offline reload. Actual-size screenshots are generated in `artifacts/brand/sizes-desktop.png` and `sizes-mobile.png`. The full verification command is `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --timeout=60000`; the local run uses a 60-second per-test limit after the multi-viewport sweep exceeded its original 30-second budget. Assertions are unchanged. Desktop/mobile emulation and axe checks cover all four views; physical installation on iOS/Android is not claimed.

## Checked results

| Check                                                     | Result                                                   |
| --------------------------------------------------------- | -------------------------------------------------------- |
| Lint / strict typecheck / production build                | Pass                                                     |
| Domain regressions                                        | 5 passing tests                                          |
| Desktop/mobile Chrome suite                               | 32 passing tests; 60-second per-test limit               |
| SVG structure / image MIME types / PNG dimensions         | Pass                                                     |
| 16px, 24px and 32px SVG rendering                         | Loaded, captured and visually reviewed at device scale 1 |
| All routes / narrow layouts / keyboard labels / axe scans | Pass                                                     |
| Offline reload, reconnect and branded asset cache         | Pass; isolated test database                             |

![Reference comparison and actual-size TF variants](../artifacts/brand/asset-proof.png)

## Asset-path regression

The initial integration depended on Node aliases such as `/brand/`, although the source files were in `public/brand/`. A plain static preview therefore returned 404 for both header images and the Home mask. The source and production layouts now retain the same physical `public/...` paths. Regression checks serve both directories under `/preview/taskflow/` with a file-only HTTP server, then verify actual image decoding, the fetched Home mask's SVG response, favicons and manifest resources. The service-worker cache version is updated to replace stale asset URLs without modifying saved application data.

The path fix passes lint, strict typecheck and build, plus 8 desktop/mobile asset and static-preview checks and 2 offline reload/reconnect checks.
