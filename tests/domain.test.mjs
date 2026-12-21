import test from "node:test";
import assert from "node:assert/strict";
import {
  dashboardMetrics,
  localDate,
  weekDays,
  trainingStatus,
  filterTasks,
  escapeHTML,
} from "../domain.mjs";

const now = new Date(2026, 11, 21, 12);
const task = (id, date, done = false) => ({
  id,
  title: `Task ${id}`,
  date,
  done,
  priority: "high",
  reminder: "none",
});
const workout = (id, date, duration = 30) => ({
  id,
  name: "Session",
  type: "Strength",
  date,
  duration,
});
const state = (tasks = [], workouts = []) => ({
  tasks,
  workouts,
  notes: [],
  reminders: false,
});

test("Monday and Sunday share a local Monday–Sunday week across year boundaries", () => {
  assert.deepEqual(weekDays(new Date(2027, 0, 3, 23)).map(localDate), [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
  assert.equal(localDate(new Date(2026, 11, 21, 0, 5)), "2026-12-21");
});

test("weekly metrics exclude old and next-week sessions and share a task denominator", () => {
  const result = dashboardMetrics(
    state(
      [
        task(1, "2026-12-21", true),
        task(2, "2026-12-27"),
        task(3, "2026-12-20", true),
      ],
      [
        workout(1, "2026-12-20", 90),
        workout(2, "2026-12-21", 25),
        workout(3, "2026-12-27", 35),
        workout(4, "2026-12-28", 60),
      ],
    ),
    now,
  );
  assert.equal(result.workouts.length, 2);
  assert.equal(result.minutes, 60);
  assert.equal(result.completion, 50);
  assert.equal(result.dueToday, 0);
  assert.equal(result.days.at(-1).date, "2026-12-21");
  assert.equal(result.days.at(-1).percent, 100);
  assert.equal(result.days.at(-2).percent, 100);
});

test("zero, partial, exactly complete and over-goal states remain truthful", () => {
  const empty = dashboardMetrics(state(), now);
  assert.equal(empty.completion, 0);
  assert.equal(empty.minutes, 0);
  assert.ok(empty.days.every((day) => day.percent === 0));
  assert.match(trainingStatus(0).detail, /first session/);
  assert.match(trainingStatus(3).detail, /1 more session to/);
  assert.match(trainingStatus(4).title, /complete/);
  assert.match(trainingStatus(6).detail, /6 sessions/);
});

test("calendar filters include Sunday and month end, while All retains overdue tasks", () => {
  const tasks = [
    task(1, "2026-12-20"),
    task(2, "2026-12-21"),
    task(3, "2026-12-27"),
    task(4, "2026-12-31"),
    task(5, "2027-01-01"),
  ];
  assert.deepEqual(
    filterTasks(tasks, now, "today", "all").map((task) => task.id),
    [2],
  );
  assert.deepEqual(
    filterTasks(tasks, now, "week", "high").map((task) => task.id),
    [2, 3],
  );
  assert.deepEqual(
    filterTasks(tasks, now, "month", "all").map((task) => task.id),
    [1, 2, 3, 4],
  );
  assert.equal(filterTasks(tasks, now, "all", "all").length, 5);
  assert.equal(filterTasks(tasks, now, "all", "low").length, 0);
});

test("rendered text escapes markup and attribute delimiters", () => {
  assert.equal(
    escapeHTML('<img src="x" onerror="alert(1)"> & \'draft\''),
    "&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt; &amp; &#39;draft&#39;",
  );
});
