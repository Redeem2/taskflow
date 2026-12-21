const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4173;
const databasePath = process.env.DB_PATH || path.join(__dirname, "taskflow.db");
const staticDirectory = process.env.STATIC_DIR
  ? path.resolve(process.env.STATIC_DIR)
  : __dirname;
const db = new Database(databasePath);

db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    priority TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    reminder TEXT NOT NULL DEFAULT 'none',
    repeat TEXT NOT NULL DEFAULT 'none'
  );
  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    duration INTEGER NOT NULL DEFAULT 0,
    date TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    date TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

if (
  !db
    .prepare("PRAGMA table_info(tasks)")
    .all()
    .some((column) => column.name === "repeat")
) {
  db.exec("ALTER TABLE tasks ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
}

function readLegacyState() {
  let intention = "";
  try {
    intention =
      JSON.parse(
        db.prepare("SELECT value FROM settings WHERE key = 'motivation'").get()
          ?.value || "{}",
      ).text || "";
  } catch {
    /* Preserve unreadable legacy values in the original table. */
  }
  return {
    intention,
    tasks: db
      .prepare(
        "SELECT id, title, date, priority, done, reminder, repeat FROM tasks ORDER BY date ASC, id ASC",
      )
      .all()
      .map((t) => ({ ...t, done: Boolean(t.done) })),
    workouts: db
      .prepare(
        "SELECT id, name, type, duration, date FROM workouts ORDER BY date DESC, id DESC",
      )
      .all(),
    notes: db
      .prepare(
        "SELECT id, title, body, date FROM notes ORDER BY date DESC, id DESC",
      )
      .all(),
    reminders:
      db.prepare("SELECT value FROM settings WHERE key = 'reminders'").get()
        ?.value === "true",
  };
}

const {
  validateState,
  SCHEMA_VERSION,
  emptyState,
} = require("./client/platform.mjs");
db.exec(`CREATE TABLE IF NOT EXISTS workspace_snapshots (
  owner TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, schema_version INTEGER NOT NULL,
  data TEXT NOT NULL, PRIMARY KEY(owner,id)
)`);
// Original tables remain an untouched migration backup.
db.prepare(
  "INSERT OR IGNORE INTO workspace_snapshots VALUES ('local','local',0,?,?)",
).run(SCHEMA_VERSION, JSON.stringify(readLegacyState()));
app.disable("x-powered-by");
app.use(express.json({ limit: "10mb" }));
const sessionProvider = process.env.TASKFLOW_AUTH_MODULE
  ? require(path.resolve(process.env.TASKFLOW_AUTH_MODULE))
  : null;
app.use("/api", async (req, res, next) => {
  try {
    if (
      req.headers.origin &&
      req.headers.origin !== `${req.protocol}://${req.headers.host}`
    )
      return res.status(403).json({ error: "Cross-origin access denied" });
    if (sessionProvider) {
      req.session = await sessionProvider.resolveSession(req);
      if (
        !req.session?.authenticated ||
        typeof req.session.accountId !== "string" ||
        req.session.accountId === "local" ||
        req.session.accountId.length > 200
      )
        return res.status(401).json({ error: "Sign in required" });
    } else {
      const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      );
      const host = (req.headers.host || "").split(":")[0];
      if (!local || !["localhost", "127.0.0.1", "["].includes(host))
        return res.status(403).json({
          error:
            "Local mode accepts loopback requests only. Configure a verified session adapter for hosting.",
        });
      req.session = {
        accountId: "local",
        authenticated: false,
        plan: "free",
        mode: "local",
      };
    }
    next();
  } catch {
    res.status(401).json({ error: "Session unavailable" });
  }
});
function workspaceAccess(req, res, next) {
  const id = req.params.workspaceId || "local";
  if (req.headers["x-taskflow-account"] !== req.session.accountId)
    return res
      .status(409)
      .json({ error: "Account changed. Reconnect before syncing." });
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id))
    return res.status(400).json({ error: "Invalid workspace id" });
  if (req.session.authenticated) {
    const role = req.session.workspaces?.[id];
    if (!role || (req.method !== "GET" && !["owner", "editor"].includes(role)))
      return res.status(403).json({ error: "Workspace access denied" });
    if (!["pro", "team"].includes(req.session.plan))
      return res.status(403).json({ error: "Cloud sync requires Pro or Team" });
  }
  req.workspaceId = id;
  next();
}
function snapshot(owner, id) {
  const row = db
    .prepare("SELECT * FROM workspace_snapshots WHERE owner=? AND id=?")
    .get(owner, id);
  if (!row)
    return { schemaVersion: SCHEMA_VERSION, revision: 0, state: emptyState() };
  if (row.schema_version > SCHEMA_VERSION)
    throw new Error("Database schema is newer than this server");
  return {
    schemaVersion: row.schema_version,
    revision: row.revision,
    state: JSON.parse(row.data),
  };
}
const writeSnapshot = db.transaction((owner, id, state, revision) => {
  const before = snapshot(owner, id);
  if (revision !== undefined && revision !== before.revision)
    return { conflict: true, ...before };
  const next = {
    schemaVersion: SCHEMA_VERSION,
    revision: before.revision + 1,
    state: validateState(state),
  };
  db.prepare(
    `INSERT INTO workspace_snapshots VALUES (?,?,?,?,?) ON CONFLICT(owner,id)
    DO UPDATE SET revision=excluded.revision,schema_version=excluded.schema_version,data=excluded.data`,
  ).run(owner, id, next.revision, SCHEMA_VERSION, JSON.stringify(next.state));
  return next;
});
const readState = () => snapshot("local", "local").state;
const replaceState = (state) => writeSnapshot("local", "local", state);
app.get("/api/health", (_req, res) =>
  res.json({ ok: true, database: "sqlite", schemaVersion: SCHEMA_VERSION }),
);
app.get("/api/session", (req, res) =>
  res.json({
    ...req.session,
    workspaces: undefined,
    capabilities: {
      cloud: !!sessionProvider,
      automation: !!process.env.TASKFLOW_AI_URL,
    },
  }),
);
app.get("/api/workspaces/:workspaceId", workspaceAccess, (req, res) => {
  try {
    res.json(snapshot(req.session.accountId, req.workspaceId));
  } catch {
    res
      .status(409)
      .json({ error: "Schema upgrade required; existing data is preserved" });
  }
});
app.put("/api/workspaces/:workspaceId", workspaceAccess, (req, res) => {
  try {
    if (
      req.body.schemaVersion !== SCHEMA_VERSION ||
      !Number.isSafeInteger(req.body.revision) ||
      req.body.revision < 0
    )
      return res.status(400).json({ error: "Invalid schema or revision" });
    const result = writeSnapshot(
      req.session.accountId,
      req.workspaceId,
      req.body.state,
      req.body.revision,
    );
    res.status(result.conflict ? 409 : 200).json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});
// Optional fixed deployment proxy. Provider credentials and destination stay on the server.
const automationRate = new Map();
app.post("/api/automation/suggest", async (req, res) => {
  if (!process.env.TASKFLOW_AI_URL)
    return res.status(503).json({ error: "No automation proxy configured" });
  if (req.session.authenticated && !["pro", "team"].includes(req.session.plan))
    return res
      .status(403)
      .json({ error: "Connected automation requires Pro or Team" });
  const now = Date.now();
  for (const [key, entry] of automationRate)
    if (now - entry.start > 60000) automationRate.delete(key);
  const bucket = automationRate.get(req.session.accountId) || {
    start: now,
    count: 0,
  };
  if (++bucket.count > 10)
    return res
      .status(429)
      .json({ error: "Suggestion limit reached. Try again in a minute." });
  automationRate.set(req.session.accountId, bucket);
  try {
    const { kind, context } = req.body;
    if (
      kind !== "workouts" ||
      !context ||
      typeof context !== "object" ||
      JSON.stringify(context).length > 20000
    )
      return res.status(400).json({ error: "Invalid suggestion context" });
    const endpoint = new URL(process.env.TASKFLOW_AI_URL);
    if (
      endpoint.protocol !== "https:" &&
      !(
        endpoint.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
      )
    )
      throw new Error("Provider must use HTTPS");
    const {
      EXERCISES,
      validateSuggestions,
    } = require("./client/automation.mjs");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.TASKFLOW_AI_KEY
          ? { Authorization: `Bearer ${process.env.TASKFLOW_AI_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        kind,
        context,
        exerciseCatalog: EXERCISES.map((item) => item.name),
      }),
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Provider unavailable");
    res.json(validateSuggestions(kind, await response.json()));
  } catch {
    res
      .status(502)
      .json({ error: "Connected provider unavailable; use local suggestions" });
  }
});
// Compatibility endpoints belong only to the local account.
app.use(
  [
    "/api/state",
    "/api/motivation",
    "/api/metrics",
    "/api/tasks",
    "/api/workouts",
  ],
  (req, res, next) => {
    if (req.session.authenticated || req.session.accountId !== "local")
      return res.status(403).json({ error: "Use workspace-scoped endpoints" });
    next();
  },
);
app.get("/api/state", (_req, res) => res.json(readState()));
app.put("/api/state", (req, res) => {
  try {
    replaceState(req.body);
    res.json(readState());
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});
app.get("/api/motivation", (_req, res) =>
  res.json({ text: readState().intention || "" }),
);
app.put("/api/motivation", (req, res) => {
  const state = readState();
  state.intention = String(req.body?.text || "").slice(0, 2000);
  replaceState(state);
  res.json({ text: state.intention });
});
app.get("/api/metrics", (_req, res) => {
  const state = readState(),
    completed = state.tasks.filter((t) => t.done).length;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 6);
  const firstDay = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
  const buckets = new Map();
  for (const task of state.tasks)
    if (task.date >= firstDay) {
      const day = buckets.get(task.date) || {
        date: task.date,
        total: 0,
        completed: 0,
      };
      day.total++;
      day.completed += Number(task.done);
      buckets.set(task.date, day);
    }
  res.json({
    days: [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date)),
    totalTasks: state.tasks.length,
    completedTasks: completed,
    completionRate: state.tasks.length
      ? Math.round((completed / state.tasks.length) * 100)
      : 0,
    workouts: state.workouts.length,
    workoutMinutes: state.workouts.reduce((sum, w) => sum + w.duration, 0),
  });
});
app.put("/api/workouts/:id", (req, res) => {
  const state = readState(),
    workout = state.workouts.find((w) => w.id === Number(req.params.id));
  if (!workout) return res.status(404).json({ error: "Workout not found" });
  Object.assign(workout, req.body, { id: workout.id });
  try {
    replaceState(state);
    res.json(readState());
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});
app.delete("/api/workouts/:id", (req, res) => {
  const state = readState();
  if (!state.workouts.some((w) => w.id === Number(req.params.id)))
    return res.status(404).json({ error: "Workout not found" });
  state.workouts = state.workouts.filter((w) => w.id !== Number(req.params.id));
  replaceState(state);
  res.json(readState());
});
app.post("/api/tasks/:id/toggle", (req, res) => {
  const state = readState(),
    task = state.tasks.find((t) => t.id === Number(req.params.id));
  if (!task) return res.status(404).json({ error: "Task not found" });
  task.done = !task.done;
  if (task.done) task.completedAt = new Date().toISOString();
  else delete task.completedAt;
  if (task.done && task.repeat && task.repeat !== "none") {
    const date = new Date(`${task.date}T12:00:00Z`),
      day = date.getUTCDate();
    if (task.repeat === "monthly") {
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() + 1);
      date.setUTCDate(
        Math.min(
          day,
          new Date(
            Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
          ).getUTCDate(),
        ),
      );
    } else date.setUTCDate(day + (task.repeat === "weekly" ? 7 : 1));
    const next = {
      ...task,
      id: Math.max(Date.now(), ...state.tasks.map((t) => t.id + 1)),
      date: date.toISOString().slice(0, 10),
      done: false,
    };
    delete next.completedAt;
    state.tasks.push(next);
  }
  replaceState(state);
  res.json(readState());
});

// Keep asset URLs identical to the source and build directory layouts.
const publicDirectory = path.join(staticDirectory, "public");
app.use("/public", express.static(publicDirectory, { index: false }));
// Keep the previous server aliases available for existing clients.
app.get("/favicon.svg", (_req, res) => {
  res.set("Cache-Control", "no-cache");
  res.sendFile(path.join(publicDirectory, "favicon.svg"));
});
for (const namespace of ["brand", "icons"]) {
  app.use(
    `/${namespace}`,
    express.static(path.join(publicDirectory, namespace), { index: false }),
  );
}

// Serve only the application shell, never workspace files or the SQLite database.
for (const asset of [
  "index.html",
  "styles.css",
  "app.js",
  "domain.mjs",
  "storage.mjs",
  "motion.mjs",
  "sw.js",
  "manifest.json",
  "textures/grain.png",
]) {
  app.get(`/${asset}`, (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(staticDirectory, asset));
  });
}
app.use(
  "/icons",
  express.static(path.join(staticDirectory, "icons"), { index: false }),
);
app.use(
  "/client",
  express.static(path.join(staticDirectory, "client"), { index: false }),
);
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API route not found" }),
);
app.use((_req, res) => res.sendFile(path.join(staticDirectory, "index.html")));

app.listen(PORT, process.env.HOST || "127.0.0.1", () => {
  console.log(`Taskflow running at http://localhost:${PORT}`);
  console.log(`SQLite database: ${databasePath}`);
});
