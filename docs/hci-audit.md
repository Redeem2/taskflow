# Taskflow layout and HCI audit

Captured on 2026-12-21 from the current repository and https://taskflow-732n.netlify.app/#/home, using Chrome/Playwright at 1440×1000 and 390×844. Local captures use an isolated SQLite database with representative tasks, training sessions, and notes. Personal workspace records were not changed. Screenshots and DOM measurements are saved under `artifacts/hci-audit/` (local audit artifacts, excluded from Git).

The goal is to scan progress, act on tasks/training, and write notes without re-learning control positions or losing work. This is an implementation audit with screenshot evidence and geometry/keyboard/axe checks; it is not a claim of complete WCAG compliance or a production deployment.

## Findings before changes

1. **Home — alignment needs work.** Main bento cards already share outer row heights, but their internal actions do not share a baseline. Training's footer floats above the bottom of its sibling task card. The KPI strip uses 22px vertical padding while other cards use 24px; at mobile widths its rows are 126.39px and 125.39px high. Nested goal boxes repeat the card boundary, and the large streak section precedes the core KPIs. Keep the palette, shared numeric typography, and truthful weekly goal calculation. Make a consistent 2×2 KPI block, equal bento columns, and column-based card interiors with anchored footers.
2. **Tasks — recovery and alignment need work.** At desktop the task list is 298.5px high and the sibling deadline card is 219px. Edit and Delete are adjacent small targets, and task deletion has no Undo. Mobile actions use a second line but leave large unstructured gaps. Stretch sibling cards, align action columns, separate destructive targets, and offer recoverable deletion.
3. **Train — alignment and hierarchy need work.** The weekly summary is 394.19px high, while the training log is 256px. Session actions and date metadata float based on title width. One exercise displays as “1 exercises.” Use consistent row axes, equal-height outer cards, footer metadata, and singular/plural labels.
4. **Notes — usable, with alignment risks.** Autosave and safe text rendering work. Date metadata sits below variable preview lengths, the editor's save/status footer must remain reachable, and the mobile note carousel begins 2px outside the main card axis. Keep real-time persistence and remove layout drift; do not add scheduling or suggestions.
5. **Mobile dock and deployed parity — usable with structural risks.** All five existing icons load locally, but five mobile tabs crowd the four core destinations requested for this pass. The fixed dock paints over the document's scroll area; native top-layer navigation protects its own links from host iframes but does not reserve a separate content viewport. Move Calendar to a header shortcut and reserve a content pane above the dock. The live Netlify page is reachable and uses an older shell (RR identity and earlier metadata); its host badge is visible. Production parity needs an explicit check against the new bundle, without claiming the public deployment has changed.

## Before evidence

### 1. Home

![Desktop Home before alignment changes](../artifacts/hci-audit/before/01-home-desktop.png)

### 2. Tasks

![Desktop Tasks before alignment changes](../artifacts/hci-audit/before/02-tasks-desktop.png)

### 3. Train

![Desktop Train before alignment changes](../artifacts/hci-audit/before/03-train-desktop.png)

### 4. Notes

![Mobile Notes before alignment changes](../artifacts/hci-audit/before/04-notes-mobile.png)

### 5. Deployed Home and dock

![Live Netlify Home and mobile dock before changes](../artifacts/hci-audit/before/05-netlify-mobile.png)

## Evidence limits

The deployed page was inspected in a clean browser context without changing production data. The source and deployed releases differ, so exact data/feature parity cannot be inferred from screenshots. Visual observations alone do not establish screen-reader behavior, complete keyboard operation, offline reliability, or all data-length cases; those require implementation checks and regression tests. No production deployment is authorized by this audit request.
