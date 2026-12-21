# Taskflow verification

This document records the first refactor. See [motion polish verification](motion-polish.md) for the second pass and current test coverage.

The refactor preserves the vanilla JavaScript/Express/SQLite stack and the existing workspace data. The implementation and test commands are described in [README](../README.md); baseline findings are in [the audit](audit.md).

## Checks

| Check                                        | Result                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`                               | Pass; app, backend, service worker, scripts, tests                                                                   |
| `npm run typecheck`                          | Pass; strict checking of browser JavaScript, domain functions, storage queue                                         |
| `npm test`                                   | 5 passing calendar, metric, goal-state, range and escaping regressions                                               |
| `npm run build`                              | Pass; bundled JavaScript and minified CSS in `dist/`                                                                 |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 18 passing tests across desktop and mobile; production assets and an isolated SQLite database                        |
| Responsive follow-up                         | 4 additional passing view/overflow checks after aligning mobile task actions and keeping Settings reachable at 320px |

## Reviewed views

Screenshots use controlled fixtures, not changes to the user's workspace. Desktop captures are 1440×1000; mobile captures are 390×844. Long content was also checked at widths 320, 375, 800 and 1024. These generated screenshots are local artifacts and are not committed.

| Step | View and health                                                                                                                            | Desktop                                          | Mobile                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------- |
| 1    | **Home — verified.** KPI strip, paired middle/lower cards, rolling dates, due-today timeline and weekly goal agree with the fixture data.  | [Home](../artifacts/after/desktop/01-home.png)   | [Home](../artifacts/after/mobile/01-home.png)   |
| 2    | **Tasks — verified.** Ranges, priority filter, real deadline counts, keyboard completion, recurring tasks, edit/delete and long text work. | [Tasks](../artifacts/after/desktop/02-tasks.png) | [Tasks](../artifacts/after/mobile/02-tasks.png) |
| 3    | **Train — verified.** Old sessions remain in the log but are excluded from the current weekly goal. Create/edit/delete updates both views. | [Train](../artifacts/after/desktop/03-train.png) | [Train](../artifacts/after/mobile/03-train.png) |
| 4    | **Notes — verified.** Keyboard selection, draft switching, explicit save, Cmd/Ctrl+S, safe text and new-note focus work.                   | [Notes](../artifacts/after/desktop/04-notes.png) | [Notes](../artifacts/after/mobile/04-notes.png) |

## Empty and goal states

[Empty Home](../artifacts/after/desktop/empty-home.png) shows 0%, zero minutes, 0/4 sessions, and “Your week starts here.” [Empty Tasks](../artifacts/after/desktop/empty-tasks.png), [empty Train](../artifacts/after/desktop/empty-train.png), and [empty Notes](../artifacts/after/desktop/empty-notes.png) use the shared empty-state structure with a clear next action. Corresponding mobile captures are in `artifacts/after/mobile/empty-*.png`.

Zero, partial, exact-goal and over-goal states are covered by regressions. Progress caps at four while the actual session count remains visible. Weekly calculations include Sunday and exclude the preceding/following week; calendar tests include a year boundary and local midnight.

## Interaction and accessibility evidence

- Axe reported zero violations on the four populated views at both primary viewport sizes.
- Keyboard checks cover the skip link, route heading focus, checkboxes, note selection, dialog Escape, visible control outlines, and save shortcut.
- Browser history, direct hash-route loads, invalid-route fallback, and persisted sidebar collapse pass.
- Mobile navigation has four distinct, non-overlapping destinations and no badges. Main views do not create horizontal page overflow at the checked widths.
- Historical chart bars and control borders have at least 3:1 contrast against the surface. Primary text on crimson and muted text on the surface retain readable contrast. Cards use the requested subtle decorative borders.
- Reduced-motion media emulation removes transitions and chart animation.
- Rendering, filtering and note selection cause no full-state writes. Rapid edits serialize correctly. Offline reload restores the local copy, and reconnect handling syncs pending changes. API responses are absent from the service-worker cache.

## Limits

Verification used installed Chrome through local Playwright, with mobile emulation. Safari, Firefox, physical touch devices, screen readers, OS installation prompts and notification delivery were not exercised. This is not a claim of full accessibility compliance.

The Playwright browser download does not support this machine's macOS 12, so the suite used `PLAYWRIGHT_CHANNEL=chrome`. In this Chrome environment, an offline reload can leave `navigator.onLine` reporting true and omit the reconnect event. The offline test therefore restores networking and explicitly dispatches the standard `online` event before verifying the actual queued API write.

Note drafts survive navigation during the current page session; Save note persists them across reloads. Pending offline state sync uses the existing single-workspace full-state API; simultaneous multi-device conflict resolution is outside this refactor.

## Screenshot review

### 1. Home — verified

![Home desktop: KPI strip and paired dashboard cards](../artifacts/after/desktop/01-home.png)

![Home mobile: stacked cards and four-destination bottom navigation](../artifacts/after/mobile/01-home.png)

### 2. Tasks — verified

![Tasks desktop: shared cards and real deadline counts](../artifacts/after/desktop/02-tasks.png)

![Tasks mobile: consistently aligned actions and visible filters](../artifacts/after/mobile/02-tasks.png)

### 3. Train — verified

![Train desktop: current weekly goal and full session history](../artifacts/after/desktop/03-train.png)

![Train mobile: shared card styling and wrapped session actions](../artifacts/after/mobile/03-train.png)

### 4. Notes — verified

![Notes desktop: selectable notes and wider editor](../artifacts/after/desktop/04-notes.png)

![Notes mobile: scrollable note selection and usable editor](../artifacts/after/mobile/04-notes.png)
