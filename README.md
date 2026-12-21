# Taskflow

A personal workspace for tasks, training, and notes. Built with vanilla JavaScript, CSS, Express, and SQLite; no frontend framework or Tailwind dependency.

## Run locally

Use Node.js 24 or newer:

```sh
npm ci
npm start
```

Open `http://localhost:4173`. `npm run dev` restarts the server when backend files change.

Home, Tasks, Train, Notes, and Settings use bookmarkable hash routes (`#/home`, `#/tasks`, `#/train`, `#/notes`, `#/settings`). Browser Back/Forward and reload preserve the selected route. The desktop sidebar can collapse into a rail; mobile uses four equally spaced destinations. Settings remains available from the profile link.

## Design system

`styles.css` defines a single near-black/crimson theme. Cards use solid surfaces and subtle borders. Primary, secondary, text, and icon controls share focus rings and 180 ms transitions. Numeric metrics and dates use tabular figures; reduced-motion preferences disable animation and transitions. Icons are local Lucide assets, with their license in `icons/LICENSE`.

Home uses a twelve-column grid: a four-part KPI strip, Productivity pulse beside Today's timeline, and Keep moving beside Training this week. Calendar weeks run Monday–Sunday in the browser's timezone. Pulse covers the last seven days and reports completion by task due date. Training totals and goals use sessions dated within the current week; the training log retains all sessions.

Tasks supports calendar ranges and an All range for overdue work. Note selection works with the keyboard, drafts survive navigation between notes during the current session, and Save note (or Cmd/Ctrl+S) persists the entry. Save feedback distinguishes workspace storage from a local copy awaiting sync.

## Storage and offline use

Data lives in `taskflow.db`, with a browser-local fallback. Rendering and filtering do not write state. Changes save locally first and serialize writes to the workspace API. Offline changes sync when the browser reconnects. The service worker caches the app shell and icons; it never caches API responses.

`DB_PATH` can select another SQLite file. `STATIC_DIR` selects built browser assets. The server exposes only app assets and icons rather than the repository directory.

```sh
npm run build
STATIC_DIR=dist npm start
```

The browser build is written to ignored `dist/`. Install the PWA using the browser's Add to Home Screen / Install menu on a supported browser and a secure origin. Notification permissions are managed in Settings; task reminder selections are stored as metadata.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Typechecking uses strict TypeScript checking of the browser JavaScript, domain calculations, and storage queue. Lint covers application, backend, service worker, build scripts, and tests. The build bundles JavaScript and minifies CSS. Browser tests run against the built assets with an isolated `artifacts/e2e.db`, leaving the workspace database untouched.

To use an installed Chrome browser (including on this machine, where the bundled Playwright browser does not support macOS 12):

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

Browser checks cover desktop and mobile screenshots, narrow/tablet overflow, axe checks on all four main views, keyboard controls and focus, routes/history, task and workout operations, notes and drafts, goal states, reduced motion, serialized saving, and offline reload/reconnection. Captures and traces are stored in ignored `artifacts/` and `test-results/`.

See [the repository audit](docs/audit.md) and [verification results](docs/verification.md).
