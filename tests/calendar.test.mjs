import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthGrid,
  weekStart,
  addDays,
  addMonths,
  calendarEntries,
  reschedule,
} from "../client/calendar.mjs";
import { emptyState, validDate } from "../client/platform.mjs";
test("six-week month grids start Monday and contain leap day and year crossover", () => {
  const grid = monthGrid("2028-02-29");
  assert.equal(grid.length, 42);
  assert.equal(grid[0], "2028-01-31");
  assert.ok(grid.includes("2028-02-29"));
  assert.equal(new Set(grid).size, 42);
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addMonths("2026-12-31", 1), "2027-01-01");
});
test("date validation rejects normalized invalid dates", () => {
  assert.equal(validDate("2026-02-29"), false);
  assert.equal(validDate("2028-02-29"), true);
  assert.throws(() => addDays("2026-13-01", 1));
});
const fixture = () => ({
  ...emptyState(),
  tasks: [
    {
      id: 1,
      title: "Work",
      date: "2026-12-21",
      priority: "high",
      done: false,
      reminder: "none",
    },
  ],
  workouts: [
    { id: 1, name: "Lift", date: "2026-12-20", type: "Strength", duration: 30 },
  ],
  notes: [
    { id: 1, title: "Plain", body: "", date: "2026-12-21" },
    { id: 2, title: "Pinned", body: "", date: "2026-12-21", pinned: true },
    {
      id: 3,
      title: "Dated",
      body: "",
      date: "2026-12-21",
      calendarDate: "2026-12-25",
    },
  ],
});
test("calendar uses source dates and distinct identity, and excludes undated unpinned notes", () => {
  const entries = calendarEntries(fixture());
  assert.equal(entries.length, 4);
  assert.equal(new Set(entries.map((e) => e.key)).size, 4);
  assert.equal(entries.find((e) => e.title === "Dated").date, "2026-12-25");
  assert.equal(calendarEntries(fixture(), ["notes"]).length, 2);
  assert.deepEqual(calendarEntries(fixture(), []), []);
});
test("rescheduling edits the actual record and preserves note save history", () => {
  const state = fixture();
  for (const entry of calendarEntries(state))
    reschedule(state, entry, "2027-01-01");
  assert.equal(state.tasks[0].date, "2027-01-01");
  assert.equal(state.workouts[0].date, "2027-01-01");
  assert.equal(state.notes[1].calendarDate, "2027-01-01");
  assert.equal(state.notes[1].date, "2026-12-21");
  assert.throws(() => reschedule(state, calendarEntries(state)[0], "broken"));
});
