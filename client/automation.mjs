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
  };
}
/** @param {string} kind @param {any} context */
export function localSuggestions(kind, context) {
  if (kind !== "workouts")
    throw new Error("Suggestions are available in Train only");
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
  if (kind !== "workouts")
    throw new Error("Suggestions are available in Train only");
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
