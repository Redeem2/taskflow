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

app.use(express.json({ limit: "1mb" }));

function readState() {
  return {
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

const replaceState = db.transaction((state) => {
  db.prepare("DELETE FROM tasks").run();
  db.prepare("DELETE FROM workouts").run();
  db.prepare("DELETE FROM notes").run();
  const insertTask = db.prepare(
    "INSERT INTO tasks (id,title,date,priority,done,reminder,repeat) VALUES (@id,@title,@date,@priority,@done,@reminder,@repeat)",
  );
  const insertWorkout = db.prepare(
    "INSERT INTO workouts (id,name,type,duration,date) VALUES (@id,@name,@type,@duration,@date)",
  );
  const insertNote = db.prepare(
    "INSERT INTO notes (id,title,body,date) VALUES (@id,@title,@body,@date)",
  );
  for (const task of state.tasks || [])
    insertTask.run({
      ...task,
      done: task.done ? 1 : 0,
      reminder: task.reminder || "none",
      repeat: task.repeat || "none",
    });
  for (const workout of state.workouts || []) insertWorkout.run(workout);
  for (const note of state.notes || []) insertNote.run(note);
  db.prepare(
    "INSERT INTO settings (key,value) VALUES ('reminders',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).run(String(Boolean(state.reminders)));
});

app.get("/api/health", (_req, res) =>
  res.json({ ok: true, database: "sqlite" }),
);
app.get("/api/state", (_req, res) => res.json(readState()));
app.get("/api/motivation", (_req, res) => {
  const saved = db
    .prepare("SELECT value FROM settings WHERE key = 'motivation'")
    .get();
  res.json(saved ? JSON.parse(saved.value) : { text: "" });
});
app.put("/api/motivation", (req, res) => {
  const text = String(req.body?.text || "").slice(0, 2000);
  const value = JSON.stringify({ text, updatedAt: new Date().toISOString() });
  db.prepare(
    "INSERT INTO settings (key,value) VALUES ('motivation',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).run(value);
  res.json({ text });
});
app.get("/api/metrics", (_req, res) => {
  const totals = db
    .prepare(`SELECT COUNT(*) AS total, SUM(done) AS completed FROM tasks`)
    .get();
  const workouts = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(duration), 0) AS minutes FROM workouts`,
    )
    .get();
  const days = db
    .prepare(
      `
    SELECT date, COUNT(*) AS total, SUM(done) AS completed
    FROM tasks
    WHERE date >= date('now', '-6 day')
    GROUP BY date
    ORDER BY date ASC
  `,
    )
    .all();
  res.json({
    totalTasks: totals.total,
    completedTasks: totals.completed || 0,
    completionRate: totals.total
      ? Math.round(((totals.completed || 0) / totals.total) * 100)
      : 0,
    workouts: workouts.count,
    workoutMinutes: workouts.minutes,
    days,
  });
});
app.put("/api/workouts/:id", (req, res) => {
  const workout = {
    name: String(req.body?.name || "").trim(),
    type: String(req.body?.type || "Strength"),
    duration: Math.max(1, Number(req.body?.duration) || 1),
    date: String(req.body?.date || ""),
  };
  if (!workout.name || !/^\d{4}-\d{2}-\d{2}$/.test(workout.date))
    return res.status(400).json({ error: "Invalid workout" });
  const result = db
    .prepare(
      "UPDATE workouts SET name=@name, type=@type, duration=@duration, date=@date WHERE id=@id",
    )
    .run({ ...workout, id: req.params.id });
  if (!result.changes)
    return res.status(404).json({ error: "Workout not found" });
  res.json(readState());
});
app.delete("/api/workouts/:id", (req, res) => {
  const result = db
    .prepare("DELETE FROM workouts WHERE id = ?")
    .run(req.params.id);
  if (!result.changes)
    return res.status(404).json({ error: "Workout not found" });
  res.json(readState());
});
function nextDate(date, repeat) {
  const next = new Date(`${date}T12:00:00`);
  if (repeat === "daily") next.setDate(next.getDate() + 1);
  if (repeat === "weekly") next.setDate(next.getDate() + 7);
  if (repeat === "monthly") next.setMonth(next.getMonth() + 1);
  return next.toISOString().slice(0, 10);
}
app.post("/api/tasks/:id/toggle", (req, res) => {
  const result = db.transaction(() => {
    const task = db
      .prepare("SELECT * FROM tasks WHERE id = ?")
      .get(req.params.id);
    if (!task) return null;
    const nextDone = task.done ? 0 : 1;
    db.prepare("UPDATE tasks SET done = ? WHERE id = ?").run(nextDone, task.id);
    if (nextDone && task.repeat && task.repeat !== "none") {
      db.prepare(
        "INSERT INTO tasks (id,title,date,priority,done,reminder,repeat) VALUES (?,?,?,?,?,?,?)",
      ).run(
        Date.now(),
        task.title,
        nextDate(task.date, task.repeat),
        task.priority,
        0,
        task.reminder,
        task.repeat,
      );
    }
    return true;
  })();
  if (!result) return res.status(404).json({ error: "Task not found" });
  res.json(readState());
});
app.put("/api/state", (req, res) => {
  try {
    replaceState(req.body || {});
    res.json(readState());
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: "Could not save state" });
  }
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
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API route not found" }),
);
app.use((_req, res) => res.sendFile(path.join(staticDirectory, "index.html")));

app.listen(PORT, () => {
  console.log(`Taskflow running at http://localhost:${PORT}`);
  console.log(`SQLite database: ${databasePath}`);
});
