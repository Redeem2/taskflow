/** Provider contract: generate(kind, context, signal) returns validated JSON. No credential is persisted. */
export const EXERCISES = [
  { name: "Goblet squat", group: "Lower body" },
  { name: "Romanian deadlift", group: "Lower body" },
  { name: "Reverse lunge", group: "Lower body" },
  { name: "Glute bridge", group: "Lower body" },
  { name: "Push-up", group: "Upper body" },
  { name: "Dumbbell bench press", group: "Upper body" },
  { name: "Dumbbell row", group: "Upper body" },
  { name: "Lat pulldown", group: "Upper body" },
  { name: "Overhead press", group: "Upper body" },
  { name: "Dead bug", group: "Core" },
  { name: "Bird dog", group: "Core" },
  { name: "Calf raise", group: "Lower body" },
  { name: "Bodyweight squat", group: "Mobility" },
  { name: "Thoracic rotation", group: "Mobility" },
  { name: "Band pull-apart", group: "Mobility" },
];
/** Minimize context sent to a connected provider. @param {import('../domain.mjs').State} state */
export function automationContext(state) {
  return {
    tasks: state.tasks
      .slice(-12)
      .map(({ title, done, date }) => ({ title, done, date })),
    workouts: state.workouts
      .slice(0, 8)
      .map(({ name, type, date, exercises }) => ({
        name,
        type,
        date,
        exercises,
      })),
    notes: state.notes
      .slice(0, 4)
      .map(({ title, body }) => ({ title, body: body.slice(0, 1200) })),
  };
}
/** @param {string} kind @param {any} context */
export function localSuggestions(kind, context) {
  if (kind === "notes") {
    const open = context.tasks
      .filter((/** @type {any} */ task) => !task.done)
      .slice(0, 3);
    const latest = context.workouts[0];
    return {
      notes: [
        {
          title: "Turn the next step into a plan",
          body: open.length
            ? `Next actions\n${open.map((/** @type {any} */ task) => `- ${task.title} — define the first 10-minute step (due ${task.date}).`).join("\n")}\n- Choose one priority and reserve a time to start.`
            : "Next actions\n- Name one outcome for today.\n- Break it into a 10-minute first step.\n- Decide when to start.",
        },
        {
          title: "Reflect on your training",
          body: latest
            ? `Training reflection — ${latest.name}\n- What felt strong?\n- What needs more practice or recovery?\n- Choose one adjustment for the next ${latest.type.toLowerCase()} session.`
            : "Training reflection\n- What movement would fit today?\n- How much time is realistic?\n- Record how the session felt afterward.",
        },
        {
          title: "Close the loop",
          body: `Daily review\n- Progress: ${context.tasks.filter((/** @type {any} */ task) => task.done).length} completed task(s) in the recent context; ${context.workouts.length} recent session(s).\n- A lesson to keep:\n- One open question:\n- Tomorrow’s first step:`,
        },
      ],
    };
  }
  const names =
    context.workoutType === "Mobility" || context.workoutType === "Recovery"
      ? ["Bodyweight squat", "Thoracic rotation", "Bird dog"]
      : ["Goblet squat", "Dumbbell row", "Push-up"];
  return {
    exercises: names.map((name) => ({
      name,
      sets: context.workoutType === "Recovery" ? 2 : 3,
      reps: 8,
      weight: 0,
      rpe: 6,
    })),
  };
}
/** Never trust provider HTML, exercise names, counts, or numerical bounds. @param {string} kind @param {any} value */
export function validateSuggestions(kind, value) {
  if (kind === "notes") {
    if (
      !Array.isArray(value?.notes) ||
      !value.notes.length ||
      value.notes.length > 5 ||
      value.notes.some(
        (/** @type {any} */ note) =>
          typeof note.title !== "string" ||
          !note.title.trim() ||
          note.title.length > 200 ||
          typeof note.body !== "string" ||
          !note.body.trim() ||
          note.body.length > 6000,
      )
    )
      throw new Error("Provider returned invalid note suggestions");
    return {
      notes: value.notes.map((/** @type {any} */ note) => ({
        title: note.title,
        body: note.body,
      })),
    };
  }
  if (
    !Array.isArray(value?.exercises) ||
    !value.exercises.length ||
    value.exercises.length > 12
  )
    throw new Error("Provider returned an invalid workout");
  for (const exercise of value.exercises)
    if (
      !EXERCISES.some((item) => item.name === exercise.name) ||
      !Number.isInteger(exercise.sets) ||
      exercise.sets < 1 ||
      exercise.sets > 20 ||
      !Number.isInteger(exercise.reps) ||
      exercise.reps < 1 ||
      exercise.reps > 100 ||
      !Number.isFinite(exercise.weight) ||
      exercise.weight < 0 ||
      exercise.weight > 1000 ||
      !Number.isFinite(exercise.rpe) ||
      exercise.rpe < 1 ||
      exercise.rpe > 10
    )
      throw new Error("Provider returned an invalid exercise prescription");
  return {
    exercises: value.exercises.map((/** @type {any} */ exercise) => ({
      name: exercise.name,
      sets: exercise.sets,
      reps: exercise.reps,
      weight: exercise.weight,
      rpe: exercise.rpe,
    })),
  };
}
/** @param {{endpoint:string,key?:string}} configuration */
export function httpProvider({ endpoint, key = "" }) {
  const url = new URL(endpoint, location.href);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw new Error("Use an HTTPS provider or a localhost endpoint");
  return {
    async generate(
      /** @type {string} */ kind,
      /** @type {any} */ context,
      /** @type {AbortSignal} */ signal,
    ) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify({
          kind,
          context,
          exerciseCatalog: EXERCISES.map((item) => item.name),
        }),
        signal,
        credentials: url.origin === location.origin ? "same-origin" : "omit",
        redirect: "error",
      });
      if (!response.ok)
        throw new Error(`Provider unavailable (${response.status})`);
      return validateSuggestions(kind, await response.json());
    },
  };
}
export function createAutomation() {
  /** @type {ReturnType<typeof httpProvider>|null} */ let provider = null;
  return {
    configure(/** @type {ReturnType<typeof httpProvider>|null} */ next) {
      provider = next;
    },
    async suggest(
      /** @type {string} */ kind,
      /** @type {any} */ context,
      /** @type {AbortSignal} */ signal,
    ) {
      if (provider && navigator.onLine) {
        try {
          return {
            result: await provider.generate(
              kind,
              context,
              AbortSignal.any([signal, AbortSignal.timeout(20000)]),
            ),
            source: "Connected provider",
          };
        } catch (error) {
          if (signal.aborted) throw error;
          return {
            result: validateSuggestions(kind, localSuggestions(kind, context)),
            source: "Provider unavailable · local suggestions",
          };
        }
      }
      return {
        result: validateSuggestions(kind, localSuggestions(kind, context)),
        source: "Local suggestions · no data sent",
      };
    },
  };
}
