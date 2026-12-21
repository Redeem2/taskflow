# Taskflow

A personal workspace for tasks, training, and notes. Built with vanilla JavaScript, CSS, Express, and SQLite; no frontend framework or Tailwind dependency.

## Run locally

Use Node.js 24 or newer:

```sh
npm ci
npm start
```

Open `http://localhost:4173`. `npm run dev` restarts the server when backend files change.

Home, Tasks, Train, Notes, and Settings use bookmarkable hash routes (`#/home`, `#/tasks`, `#/train`, `#/notes`, `#/settings`). Browser Back/Forward and reload preserve the selected route. The desktop sidebar can collapse into a rail; mobile uses four equally spaced destinations. The mobile dock uses the native nonmodal top layer when available, clears high-z-index embedded badges, and reserves its measured height plus safe-area spacing. It hides while a dialog is open. Settings remains available from the profile link.

## Design system

`styles.css` defines a single near-black/crimson theme. Cards use solid surfaces and subtle borders. Primary, secondary, text, and icon controls share focus rings and 180 ms transitions. Numeric metrics and dates use tabular figures; reduced-motion preferences disable animation and transitions. UI symbols are local Lucide assets, with their license in `icons/LICENSE`. The TF identity uses two-path SVG masters in `public/brand/`, with crimson, bone and monochrome variants; see [brand assets](docs/brand-assets.md).

The second pass adds a static, low-opacity grain texture over the `#090809` canvas and `#120e10` surfaces, bone text (`#f5f2f2` / `#a39a9d`), editorial indices, and hairline rules revealed with IntersectionObserver. Text buttons use deeper crimson (`#be123c`) for contrast with bone labels; charts and accents retain `#e11d48` / `#f43f5e`.

`motion.mjs` handles a slim scroll indicator, frame-throttled pointer sheen on fine-pointer devices, animated tabular figure changes, and transform-based chart/goal fills. Accessible values update immediately. Reduced motion finishes active effects and bypasses new ones; the reading indicator remains immediate and the texture stays static.

Home uses a twelve-column grid: a four-part KPI strip, Productivity pulse beside Today's timeline, and Keep moving beside Training this week. Calendar weeks run Monday–Sunday in the browser's timezone. Pulse covers the last seven days and reports completion by task due date. Training totals and goals use sessions dated within the current week; the training log retains all sessions.

Task and session dialogs animate entry/exit while retaining native focus trapping and Escape. Inputs stay visible through exit, closing forms ignore repeat submits, and focus returns to the trigger or its replacement after edits. Note selection and route entry use a short opacity/translation transition.

Tasks supports calendar ranges and an All range for overdue work. Note selection works with the keyboard, drafts survive navigation between notes during the current session, and Save note (or Cmd/Ctrl+S) persists the entry. Save feedback distinguishes workspace storage from a local copy awaiting sync.

## Storage and offline use

Data lives in `taskflow.db`, with a browser-local fallback. Rendering and filtering do not write state. Changes save locally first and serialize writes to the workspace API. Offline changes sync when the browser reconnects. The service worker caches the app shell and icons; it never caches API responses.

`DB_PATH` can select another SQLite file. `STATIC_DIR` selects built browser assets. The server exposes only app assets and icons rather than the repository directory.

```sh
npm run build
STATIC_DIR=dist npm start
```

The browser build is written to ignored `dist/`; `public/` is preserved as `dist/public/`. Brand URLs use the matching `public/brand/`, `public/icons/` and `public/favicon.svg` paths, so the source tree and build work with the Node server or an ordinary static preview, including under a folder prefix. SVG favicon, 16/32px PNG fallbacks, an Apple touch icon, and 192/512px plus maskable PWA icons share the TF geometry. Install the PWA using the browser's Add to Home Screen / Install menu on a supported browser and a secure origin. Notification permissions are managed in Settings; task reminder selections are stored as metadata.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Typechecking uses strict TypeScript checking of the browser JavaScript, domain calculations, storage queue, and motion controller. Lint covers application, backend, service worker, build scripts, and tests. The build bundles JavaScript and minifies CSS. Browser tests run against the built assets with an isolated `artifacts/e2e.db`, leaving the workspace database untouched.

To use an installed Chrome browser (including on this machine, where the bundled Playwright browser does not support macOS 12):

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

Browser checks cover desktop and mobile screenshots, narrow/tablet overflow, axe checks on all four main views, keyboard controls and focus, routes/history, task and workout operations, notes and drafts, goal states, reduced motion, serialized saving, and offline reload/reconnection. Captures and traces are stored in ignored `artifacts/` and `test-results/`.

See [the repository audit](docs/audit.md), [first-pass verification](docs/verification.md), and [motion polish verification](docs/motion-polish.md).

Regenerate the TF SVGs and installer images with `PLAYWRIGHT_CHANNEL=chrome npm run assets:brand` (or omit the channel when Playwright Chromium is installed). Generated assets are committed; regular builds do not require a browser.
