# Taskflow repository audit

Baseline: `23e3fac`. This source audit precedes implementation. Browser findings and captures are recorded separately when available.

| Area              | Existing implementation                                                                                                | Finding / planned change                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routing           | `app.js` switches `.view.active`; Express serves the same document                                                     | Add hash routes for Home, Tasks, Train, Notes and Settings, Back/Forward support, active-link semantics and route focus.                                                                        |
| Home              | `index.html` contains three separate two-column dashboard wrappers                                                     | Pulse and timeline occupy separate rows with unused columns. Use one 12-column grid with a KPI strip and paired middle/lower cards.                                                             |
| Metrics           | `/api/metrics` returns lifetime totals; client renders them as weekly                                                  | Calculate visible metrics from the same loaded state using explicit local calendar windows. Remove the fabricated 82% chart label and static Monday–Sunday labels for a rolling chart.          |
| Training          | Lifetime workout count drives a weekly goal; static 3/4, 75% and congratulatory copy                                   | Use Monday–Sunday sessions for both views, truthful zero/partial/complete copy, real type counts and a capped progress bar.                                                                     |
| Tasks             | Date/priority filters, repeated-task API, create/edit/delete dialogs                                                   | Keep existing operations; add specific checkbox names, status, wrapping rows, labeled filters and real deadline counts.                                                                         |
| Notes             | Clickable `div` tiles, narrow editor, “Auto-saved” text despite explicit save                                          | Use keyboard-operable selection, a wider editor, labels and accurate saved/unsaved feedback; preserve drafts while navigating.                                                                  |
| Tokens / CSS      | No Tailwind or CSS build configuration; three competing `:root` definitions in `styles.css`                            | Replace green, cyan and lavender layers with one near-black/crimson token system. Remove decorative gradients, glow shadows and externally hosted fonts.                                        |
| Shared components | Repeated inline HTML strings for cards, rows, dialogs and empty states                                                 | Keep the lightweight stack; share empty-state/row helpers, button variants, card spacing, focus rings and motion rules. Escape user-entered text during rendering.                              |
| Shell             | Fixed 248px sidebar; mobile bar has a raised add button; no rail toggle                                                | Add a persisted desktop rail, four equal mobile destinations, safe-area spacing, no floating badge collisions and a skip link.                                                                  |
| Accessibility     | Missing input names and dialog labels; notes inaccessible to keyboard; no reduced-motion rule                          | Add native links/buttons, associated labels, `aria-current`, checkbox/switch state, live save feedback and reduced-motion support. Screenshots alone cannot establish accessibility compliance. |
| Persistence / PWA | Rendering triggers full-state writes; startup ignores the local cache; cache-first service worker handles API requests | Separate rendering from saving, restore local fallback, serialize writes and restrict service-worker caching to static assets. Preserve SQLite data.                                            |
| Verification      | Only `start` and `dev` scripts; no test or build setup                                                                 | Add lint, JavaScript typechecking, a static asset build, focused calendar/metric regressions and desktop/mobile browser checks.                                                                 |

## Implementation order

1. Establish the theme and shared controls.
2. Add responsive navigation and routes.
3. Restructure Home and correct weekly metrics/training states.
4. Polish Tasks, Train and Notes, including keyboard and persistence behavior.
5. Update offline asset delivery and run automated plus visual checks.

Each logical change is committed separately using Conventional Commits.

## Captured baseline

Captured from the running local application before changing its HTML, CSS, or JavaScript. Desktop: 1440×1000. Mobile: 390×844. The files below are local review artifacts, excluded from Git.

1. **Home — needed restructuring.** Pulse and timeline occupied separate partial-width rows, the chart showed a fabricated 82% label, and training copy was static. [Desktop capture](../artifacts/before/01-overview-desktop.png) · [Mobile capture](../artifacts/before/01-overview-mobile.png).
2. **Tasks — usable, with layout and keyboard gaps.** The mobile priority control clipped, empty space grew around short views, and the deadline map displayed decorative marks instead of counts. [Desktop capture](../artifacts/before/02-tasks-desktop.png) · [Mobile capture](../artifacts/before/02-tasks-mobile.png).
3. **Train — totals and copy needed correction.** The displayed weekly goal used lifetime totals and fixed type counts. [Desktop capture](../artifacts/before/03-workouts-desktop.png).
4. **Notes — editor and selection needed work.** The list took most of the width while the editor was narrow. “Auto-saved locally” contradicted the explicit Save action; source inspection also showed non-keyboard-operable tiles. [Desktop capture](../artifacts/before/04-notes-desktop.png).

Screenshots establish visual findings; keyboard, persistence, routes, and reduced-motion behavior require the functional checks recorded in [verification results](verification.md).
