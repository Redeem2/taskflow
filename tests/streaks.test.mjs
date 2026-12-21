import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityDay,
  activityDays,
  calculateStreak,
  workspaceStreak,
} from "../client/streaks.mjs";
import { emptyState } from "../client/platform.mjs";
test("timezone day boundaries differ across midnight and DST without 24-hour assumptions", () => {
  assert.equal(
    activityDay("2026-03-08T07:30:00Z", "America/Los_Angeles"),
    "2026-03-07",
  );
  assert.equal(
    activityDay("2026-03-08T10:30:00Z", "America/Los_Angeles"),
    "2026-03-08",
  );
  assert.equal(
    activityDay("2026-12-20T17:00:00Z", "Asia/Manila"),
    "2026-12-21",
  );
  assert.equal(activityDay("2026-03-08", "America/Los_Angeles"), "2026-03-08");
  assert.equal(activityDay("broken", "UTC"), null);
});
test("empty, yesterday grace, broken, future and lit streak states stay truthful", () => {
  assert.deepEqual(calculateStreak([], { today: "2026-12-21" }), {
    current: 0,
    longest: 0,
    lit: false,
    freezeDaysUsed: 0,
    days: [],
  });
  assert.equal(
    calculateStreak(["2026-12-19", "2026-12-20"], { today: "2026-12-21" })
      .current,
    2,
  );
  assert.equal(
    calculateStreak(["2026-12-19"], { today: "2026-12-21" }).current,
    0,
  );
  const lit = calculateStreak(
    ["2026-12-20", "2026-12-21", "2026-12-21", "2026-12-22"],
    { today: "2026-12-21" },
  );
  assert.equal(lit.current, 2);
  assert.equal(lit.longest, 2);
  assert.equal(lit.lit, true);
});
test("freeze gaps consume a per-run budget, never count as activity or light today", () => {
  const streak = calculateStreak(["2026-12-15", "2026-12-17", "2026-12-19"], {
    today: "2026-12-20",
    freezes: 1,
  });
  assert.equal(streak.current, 2);
  assert.equal(streak.longest, 2);
  assert.equal(streak.lit, false);
  assert.equal(streak.freezeDaysUsed, 1);
  assert.equal(
    calculateStreak(["2026-12-18"], { today: "2026-12-21", freezes: 2 })
      .current,
    1,
  );
});
test("streaks span leap day and year boundaries deterministically", () => {
  assert.equal(
    calculateStreak(["2028-02-28", "2028-02-29", "2028-03-01"], {
      today: "2028-03-01",
    }).current,
    3,
  );
  assert.equal(
    calculateStreak(["2025-12-31", "2026-01-01"], { today: "2026-01-01" })
      .current,
    2,
  );
});
test("task completion timestamps count actual work; due dates and undone tasks do not", () => {
  const state = {
    ...emptyState(),
    tasks: [
      {
        id: 1,
        title: "Overdue",
        date: "2026-01-01",
        priority: "high",
        done: true,
        reminder: "none",
        completedAt: "2026-12-21T01:00:00Z",
      },
      {
        id: 2,
        title: "Unknown history",
        date: "2026-12-20",
        priority: "low",
        done: true,
        reminder: "none",
      },
      {
        id: 3,
        title: "Undone",
        date: "2026-12-20",
        priority: "low",
        done: false,
        reminder: "none",
        completedAt: "2026-12-20T01:00:00Z",
      },
    ],
  };
  assert.deepEqual(activityDays(state, "UTC"), ["2026-12-21"]);
});
test("saved note history survives later edits and combines with session logs", () => {
  const state = {
    ...emptyState(),
    preferences: { timezone: "Asia/Manila", freezes: 0 },
    notes: [
      {
        id: 1,
        title: "Daily",
        body: "Review",
        date: "2026-12-21",
        updatedAt: "2026-12-21T02:00:00Z",
      },
    ],
    workouts: [
      {
        id: 2,
        name: "Session",
        type: "Strength",
        duration: 30,
        date: "2026-12-20",
      },
    ],
    activity: [
      {
        id: "a",
        kind: "notes",
        entityId: 1,
        occurredAt: "2026-12-19T02:00:00Z",
      },
    ],
  };
  const result = workspaceStreak(state, new Date("2026-12-21T04:00:00Z"));
  assert.equal(result.current, 3);
  assert.equal(result.lit, true);
});
