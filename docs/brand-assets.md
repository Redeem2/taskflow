# Taskflow TF brand assets

The monogram is reconstructed from the supplied TF image as two straight-edged paths. The transparent masters use `viewBox="0 0 640 480"`, with no linked images, fonts, filters, blur, or gradients. The original interlocking silhouettes and tapered tips are retained.

| Asset                                           | Use                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `public/brand/tf-crimson.svg`                   | Accent mark: T `#e11d48`, F `#be123c`                                                                              |
| `public/brand/tf-bone.svg`                      | Dark headers: `#f5f2f2`                                                                                            |
| `public/brand/tf-mono.svg`                      | Subtle states: `#a39a9d`; also usable as an alpha mask                                                             |
| `public/favicon.svg`                            | Square obsidian favicon with a single-color crimson mark and slight optical weight compensation for 16px rendering |
| `public/icons/app.svg`                          | Square SVG app icon on `#090809`                                                                                   |
| `public/icons/app-maskable.svg`                 | Maskable SVG source; the mark stays within the central 80%-diameter safe circle                                    |
| `public/icons/favicon-16.png`, `favicon-32.png` | PNG favicon fallbacks                                                                                              |
| `public/icons/apple-touch-icon.png`             | 180px Apple touch icon                                                                                             |
| `public/icons/icon-192.png`, `icon-512.png`     | PNG PWA fallbacks                                                                                                  |
| `public/icons/icon-maskable-512.png`            | 512px maskable PWA fallback                                                                                        |

Regenerate every asset from the same geometry:

```sh
PLAYWRIGHT_CHANNEL=chrome npm run assets:brand
```

On a machine with Playwright Chromium installed, omit the environment variable. PNGs are rendered from the SVGs with Playwright at device scale 1; SVG masters never wrap raster images. The generator does not require access to the original download.

Standalone SVGs include a descriptive title and image role. Inside a labeled link or navigation item, the mark is decorative (`alt=""` / `aria-hidden="true"`) so the destination has one clear accessible name.

The crimson, deep crimson, bone and muted fills have approximately 4.26:1, 3.18:1, 17.96:1 and 7.30:1 contrast against obsidian respectively, exceeding the 3:1 non-text graphical contrast target. Bone is preferred in the compact header; crimson is used in the sidebar; a monochrome mask follows mobile navigation state.

A local reference comparison and 16/24/32/64px raster proof is saved to `artifacts/brand/asset-proof.png`. It is a review artifact and is not committed.
