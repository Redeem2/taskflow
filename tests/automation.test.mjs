import { test } from "node:test";
import assert from "node:assert/strict";
import {
  localSuggestions,
  validateSuggestions,
  automationContext,
} from "../client/automation.mjs";
import { emptyState } from "../client/platform.mjs";
test("unconfigured workout suggestions produce bounded structured prescriptions", () => {
  const context = automationContext(emptyState());
  const plan = validateSuggestions(
    "workouts",
    localSuggestions("workouts", context),
  );
  assert.equal(plan.exercises.length, 3);
  assert.equal(plan.exercises[0].sets, 3);
  assert.equal(plan.exercises[0].reps, 8);
});
test("provider outputs reject unsupported exercises and invalid prescriptions", () => {
  const context = automationContext(emptyState()),
    plan = localSuggestions("workouts", context);
  plan.exercises[0].sets = 0;
  assert.throws(() => validateSuggestions("workouts", plan));
  assert.throws(() =>
    validateSuggestions("notes", { notes: [{ title: "Title", body: 42 }] }),
  );
});
test("remote context is bounded and omits credentials and arbitrary workspace metadata", () => {
  const state = {
    ...emptyState(),
    secret: "not shared",
    notes: Array.from({ length: 10 }, (_, id) => ({
      id,
      title: "Note",
      body: "x".repeat(9000),
      date: "2026-12-21",
    })),
  };
  const context = automationContext(state);
  assert.equal(context.notes, undefined);
  assert.equal(context.secret, undefined);
});

test("offline exercise search covers a broad unique catalog, punctuation and plurals", async () => {
  const { EXERCISES, findExercises } = await import("../client/exercises.mjs");
  assert.ok(EXERCISES.length > 250);
  assert.equal(
    new Set(EXERCISES.map((item) => item.name)).size,
    EXERCISES.length,
  );
  assert.ok(
    findExercises("p")
      .slice(0, 24)
      .some((item) => item.name === "Push-up"),
  );
  assert.ok(findExercises("pullups").some((item) => item.name === "Pull-up"));
  assert.ok(
    findExercises("incline dumbbell").some(
      (item) => item.name === "Incline dumbbell bench press",
    ),
  );
  assert.deepEqual(findExercises(""), []);
  assert.deepEqual(findExercises("not a movement name"), []);
});
