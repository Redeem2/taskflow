# Taskflow platform boundaries

Taskflow runs without an account, credentials, or a network connection. Start `npm start` and open http://localhost:4173. The default Express listener accepts loopback traffic only. `npm run build` produces a static, offline-capable app in `dist/`; a plain static host also works, without the SQLite mirror.

## Workspaces and storage

`client/platform.mjs` defines schema 2, validation, migration, entity merging, CSV portability, and entitlement checks. `storage.mjs` exposes a store with `cached`, `stage`, `persist`, `load`, workspace creation/switching, backup import/export, and explicit conflict resolution.

- Notes stage each input synchronously to browser storage. Network writes debounce by 350 ms. The Save note button and keyboard save remain available. New notes have no calendar date or pin; the editor has no scheduling or suggestion controls.
- Tasks and training edits save optimistically. A pending snapshot survives reloads and offline use. Reads and writes have time limits. Error states distinguish unavailable browser storage from pending network sync.
- The browser key is `taskflow-workspaces-v2` for Local mode, or a key partitioned by the verified account ID. Legacy `taskflow-data-v1` is copied to `taskflow-data-v1-migration-backup` before migration. Newer or malformed versions remain untouched and block saves; Export JSON produces the original recovery payload in that state.
- SQLite stores account/workspace snapshots with a revision and schema version. The original tasks/workouts/notes/settings tables remain as a migration backup. A transaction compares revisions before replacing a snapshot. Unknown future database versions cannot be overwritten.
- HTTP 409 triggers a three-way entity merge, including deletions. Independent edits merge automatically. Conflicting edits pause sync and retain both copies for Settings review. Export includes the conflict; selecting a version creates a local recovery copy first. This is snapshot synchronization, not character-by-character collaborative editing.
- JSON exports every workspace. Imports validate before replacement and save a pre-import recovery snapshot. CSV exports the selected collection, quotes multiline values, and neutralizes spreadsheet formulas. Imported snapshots with remote differences may require conflict review.

The browser archive is subject to browser storage quotas. Export reports and backups are user-managed; they are not a hosted backup service. The default SQLite mirror keeps local data on the machine running the server.

## Connected accounts, cloud sync and plans

`httpAdapter(baseURL, accountId)` is the reference `read(workspaceId)` / `write(workspaceId, state, revision)` adapter. Alternative adapters can be supplied to `createStore(notify, {storage, adapter, accountId})`, or disabled with `adapter: null`. Supply an account ID only after verifying the session; instantiate a separate store when the account changes. Local data is never automatically promoted into another account.

For a hosted deployment, `TASKFLOW_AUTH_MODULE=/absolute/path/to/auth.cjs` loads a trusted server adapter exporting:

```js
module.exports.resolveSession = async function resolveSession(req) {
  // Verify your provider's session or token here; never trust client plan/role headers.
  const verified = await yourIdentityAndBillingService.verify(req);
  return {
    authenticated: true,
    accountId: verified.tenantId,
    userId: verified.userId,
    plan: verified.plan, // free | pro | team, from your billing backend
    workspaces: verified.workspaceRoles, // {workspaceId: 'owner' | 'editor' | 'viewer'}
    mode: "cloud",
  };
};
```

The reserved `local` account cannot be returned by a hosted session adapter. The account ID is the tenant boundary; a Team's members share that tenant ID. The server enforces membership and editor/owner write access on every workspace request. `X-Taskflow-Account` must match the verified session, so a stale client cannot sync into a newly signed-in account. Cloud sync and the deployment automation proxy require a verified Pro/Team entitlement. Local core features, local automation, backups, and Calendar stay available on Free. `canUse()` supplies matching UI hooks; server authorization remains authoritative.

Sign-in screens, identity-provider cookies, subscription checkout/webhooks, invitations, and cloud infrastructure are deployment integrations, not mock services bundled with Taskflow. Use the session boundary to connect your chosen services. `HOST` can change the listener address once that adapter is installed. Keep HTTPS at the deployment edge.

## Calendar and streaks

Calendar has Month, Week, and 30-day Agenda modes, source filters, selected-date creation for tasks/sessions, and explicit date rescheduling. It derives entries from source records, never a second event database. Legacy explicitly pinned/dated notes remain readable on Calendar; newly typed notes do not appear there. Date-only calendar arithmetic uses UTC day ordinals to avoid DST offsets and month overflow.

Completing a task stamps the actual completion instant. Undo removes it, and recurring copies start without the prior completion stamp. Session dates count as logged local days. Note edits retain a per-day activity history so updating a note tomorrow does not erase today's streak contribution. Old completed tasks with no known completion timestamp do not fabricate history from their due date.

Streak timestamps resolve in the workspace's IANA timezone. Today remains a grace day until an activity occurs; only an actual activity today lights the flame. Optional zero/one/two freeze days bridge missing days per run, without increasing the activity count. Future logs are excluded. Longest streaks use the same budget. The header and Home widget share one deterministic engine.

## Workout automation contract

Suggestions appear only in Train. The app preloads 292 exercises across nine categories for offline search. Type in the exercise search to see inline, keyboard-focusable matches, then select one. Arrow keys and Enter support keyboard selection. Presets and numeric steppers edit explicit sets, reps, kg, and RPE; values persist with the session. Suggestions always require Apply/select and never save a session automatically.

The default provider is deterministic and offline. In Settings, optional BYOK connects directly to a Taskflow-compatible HTTPS endpoint; the bearer credential stays in memory for that tab and is cleared by Clear connection. It is not included in storage, exports, or the service worker. Configure your endpoint's CORS policy to permit the app origin.

A compatible endpoint accepts:

```json
{
  "kind": "workouts",
  "context": { "tasks": [], "workouts": [], "workoutType": "Strength" },
  "exerciseCatalog": ["Goblet squat", "Push-up"]
}
```

It returns JSON directly:

```json
{
  "exercises": [
    { "name": "Push-up", "sets": 3, "reps": 8, "weight": 0, "rpe": 6 }
  ]
}
```

Names must come from the supplied catalog. Sets: integer 1–20; reps: integer 1–100; kg: 0–1000; RPE: 1–10. Responses are validated before any prescription can be applied. Model-specific services should translate this contract in their adapter. No model SDK or provider secret is hardcoded.

For a server proxy, configure `TASKFLOW_AI_URL` to a fixed compatible HTTPS endpoint and optionally `TASKFLOW_AI_KEY`. Select Deployment proxy in Settings. The server applies session/entitlement checks, input limits, a ten-request-per-minute account limit, a 20-second timeout, and response validation. Provider failure falls back to local suggestions with an explicit source message. Only recent task titles and training context are shared on request; note bodies are excluded.

## Verification

`npm test` runs pure storage/migration/conflict, date/calendar, timezone/streak, domain, and automation tests. `npm run typecheck`, `npm run lint`, and `npm run build` validate the application. `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --timeout=60000` checks desktop/mobile CRUD, keyboard/axe accessibility, responsive layouts, offline reload/reconnect, Calendar rescheduling, immediate note persistence, exercise search/prescriptions, revision guards, brand assets, and motion. Browser tests use `artifacts/e2e.db`, never the personal workspace database.

### Verification record — 2026-12-21

- `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass. The Node test suite has 30 passing tests, including an isolated real-server test for tenant separation, viewer/owner permissions, verified plans, stale revisions, and the reserved Local account.
- Desktop 1440×1000 and mobile 390×844 Playwright projects cover 50 distinct cases across the full regression run and affected reruns. The final affected run passed 20/20 cases. It rechecked the five-link dock, legacy long-title compatibility at 320/375/800/1024 widths, lit/unlit flame transitions, keyboard exercise selection, offline exercise search, workspace backups, and static source/production previews under a nested path.
- Notes persist locally on each edit and survive an immediate reload without pressing Save. New notes have no calendar scheduling or suggestion controls. Workout search has no select/dropdown element and no example placeholder; the 292-movement library is precached for offline use.
- Axe scans pass for existing views, Calendar, the exercise builder, and Settings. Settings were also rechecked on both projects after the final editorial spacing adjustment. Screenshots are generated under ignored `artifacts/` paths.
- No identity provider, billing account, or live automation credentials were supplied. Those adapters were not connected to a production service; the default Local flow and deterministic automation were exercised, alongside API authorization tests using an isolated fixture adapter and temporary database.
