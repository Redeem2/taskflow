# Taskflow motion and editorial polish

Baseline: `24731a3`. This pass keeps the task, workout and note data model, SQLite API, browser cache, note drafts, and serialized persistence queue intact. It adds no production dependencies.

## Changes

- **Reading and pointer feedback:** a 2px crimson reading line follows document progress. Pointer events only record the latest target/coordinates. One requestAnimationFrame batches geometry reads before style writes; CSS paints the local sheen and border treatment. Touch and reduced-motion users do not receive pointer effects.
- **Metrics:** tabular figures crossfade/translate when their values change. The final text is accessible immediately; outgoing figures are hidden from assistive technology. Chart bars retain their nodes between renders and interpolate from the current fill. Goal fills animate with transforms while native progress elements expose the real value.
- **Editorial surfaces:** the canvas/surface tokens are `#090809` / `#120e10`, with `#f5f2f2` / `#a39a9d` text and the requested crimson family. A static 128px grayscale tile renders at 3.5% opacity below application content and cannot capture pointer input. Section indices are decorative; IntersectionObserver reveals rules once without hiding text.
- **Mobile clearance:** the dock is a native manual popover in supporting browsers, above document stacking contexts and embedded iframes. It remains nonmodal and does not trap focus. Its measured height and safe-area padding reserve document/scroll clearance. Dialogs temporarily hide it; older browsers retain the fixed dock with a high stacking order.
- **Continuity:** task/session dialogs retain native modality, focus trapping and Escape. Entry takes 180ms and exit 150ms; closing is inert and rejects duplicate submissions. Inputs are retained until exit completes. Rapid reopening cancels stale close completions. Keyboard focus returns to a current trigger after rows rerender. Routes and note selection use 160ms transitions; the Notes editor stays inline.
- **Reduced motion:** the controller finishes active effects when the preference changes and avoids new animations. CSS rule and backdrop animations are disabled. Reading progress updates immediately without easing; the grain never animates.

Bone labels on `#e11d48` fall below normal-text AA contrast. Labeled solid buttons therefore use the supplied deeper crimson `#be123c`, with brighter crimson reserved for their borders, icons and data fills.

## Verification

The full suite runs against built browser assets and an isolated SQLite database, without writing test fixtures into the workspace database.

| Check                                        | Result                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run lint`                               | Pass                                                                                                        |
| `npm run typecheck`                          | Pass; includes the motion controller                                                                        |
| `npm test`                                   | 5 passing domain regressions                                                                                |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 28 passing desktop/mobile tests                                                                             |
| Screenshot follow-ups                        | 6 passing targeted checks after restoring large Train counter typography and initial Notes action clearance |

The five added browser scenarios exercise reading progress and pointer gating, final KPI semantics and retained bars, texture/token/rule behavior, a maximum-z-index iframe over the dock, and modal exit/reopen/focus/duplicate-submit behavior. Both desktop and mobile projects execute every scenario. Existing cases continue to cover all four views, calendar boundaries, task/workout operations, notes, filters, navigation, narrow layouts, and offline reload/reconnect. Offline checks also assert the new motion module and grain are cached, with API responses excluded.

Review artifacts are generated locally and excluded from Git:

| View  | Desktop                                               | Mobile                                               |
| ----- | ----------------------------------------------------- | ---------------------------------------------------- |
| Home  | [Screenshot](../artifacts/after/desktop/01-home.png)  | [Screenshot](../artifacts/after/mobile/01-home.png)  |
| Tasks | [Screenshot](../artifacts/after/desktop/02-tasks.png) | [Screenshot](../artifacts/after/mobile/02-tasks.png) |
| Train | [Screenshot](../artifacts/after/desktop/03-train.png) | [Screenshot](../artifacts/after/mobile/03-train.png) |
| Notes | [Screenshot](../artifacts/after/desktop/04-notes.png) | [Screenshot](../artifacts/after/mobile/04-notes.png) |

Checks use installed Chrome with mobile emulation, including 320, 375, 800 and 1024px widths; they are not a physical-device or full screen-reader certification. Axe scans cover the four populated views in both primary viewports. As documented in the first pass, this local Chrome requires an explicitly dispatched `online` event after restoring network emulation following an offline reload. No host overlay exists in the repository, so the iframe test supplies a hostile stacking-order fixture instead of modifying third-party embeds.
