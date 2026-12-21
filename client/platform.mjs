/** Workspace schema and adapters are shared by the browser, server and tests. */
export const SCHEMA_VERSION = 2;
export const STORAGE_KEY = "taskflow-workspaces-v2";
export const emptyState = () => ({
  tasks: [],
  workouts: [],
  notes: [],
  reminders: false,
  preferences: {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    freezes: 0,
  },
});
/** @param {unknown} value */
export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
/** @param {unknown} value */
export function validTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    ) &&
    validDate(value.slice(0, 10)) &&
    !Number.isNaN(Date.parse(value))
  );
}
/** @param {any} value @returns {import('../domain.mjs').State} */
export function validateState(value) {
  if (!value || typeof value !== "object")
    throw new Error("Invalid workspace data");
  for (const collection of ["tasks", "workouts", "notes"]) {
    if (!Array.isArray(value[collection]) || value[collection].length > 20000)
      throw new Error(`Invalid ${collection} collection`);
    const ids = new Set();
    for (const item of value[collection]) {
      if (
        !item ||
        !Number.isSafeInteger(item.id) ||
        ids.has(item.id) ||
        !validDate(item.date)
      )
        throw new Error(`Invalid or duplicate ${collection} entry`);
      ids.add(item.id);
      const name = collection === "workouts" ? item.name : item.title;
      if (typeof name !== "string" || !name.trim() || name.length > 2000)
        throw new Error(`Invalid ${collection} title`);
      if (
        collection === "tasks" &&
        (typeof item.done !== "boolean" ||
          !["high", "medium", "low"].includes(item.priority))
      )
        throw new Error("Invalid task");
      if (
        collection === "notes" &&
        (typeof item.body !== "string" ||
          item.body.length > 500000 ||
          (item.calendarDate && !validDate(item.calendarDate)))
      )
        throw new Error("Invalid note");
      if (collection === "workouts") {
        if (
          !Number.isFinite(item.duration) ||
          item.duration < 1 ||
          item.duration > 1440 ||
          typeof item.type !== "string"
        )
          throw new Error("Invalid workout");
        if (
          item.exercises !== undefined &&
          (!Array.isArray(item.exercises) || item.exercises.length > 50)
        )
          throw new Error("Invalid exercise list");
        for (const exercise of item.exercises || []) {
          if (
            typeof exercise.name !== "string" ||
            exercise.name.length > 100 ||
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
            throw new Error("Invalid exercise prescription");
        }
      }
      for (const key of ["completedAt", "updatedAt"])
        if (item[key] !== undefined && !validTimestamp(item[key]))
          throw new Error(`Invalid ${key}`);
    }
  }
  if (
    value.activity !== undefined &&
    (!Array.isArray(value.activity) ||
      value.activity.length > 100000 ||
      value.activity.some(
        (/** @type {any} */ log) =>
          typeof log.id !== "string" ||
          log.kind !== "notes" ||
          !Number.isSafeInteger(log.entityId) ||
          (!validDate(log.occurredAt) && !validTimestamp(log.occurredAt)),
      ))
  )
    throw new Error("Invalid activity log");
  if (value.preferences) {
    if (typeof value.preferences.timezone !== "string")
      throw new Error("Invalid timezone");
    try {
      new Intl.DateTimeFormat("en", {
        timeZone: value.preferences.timezone,
      }).format();
    } catch {
      throw new Error("Invalid timezone");
    }
    if (![0, 1, 2].includes(value.preferences.freezes))
      throw new Error("Choose zero, one, or two freeze days");
  }
  return structuredClone({ ...value, reminders: Boolean(value.reminders) });
}
/** Accept only known versions; never replace an unreadable backup. @param {any} value */
export function migrateArchive(value) {
  if (
    value?.schemaVersion !== undefined &&
    value.schemaVersion !== SCHEMA_VERSION &&
    value.schemaVersion !== 1
  )
    throw new Error(
      "Unsupported backup version. Update Taskflow before importing.",
    );
  if (value?.workspaces) {
    if (
      !Array.isArray(value.workspaces) ||
      !value.workspaces.length ||
      value.workspaces.length > 100
    )
      throw new Error("Invalid workspaces");
    const ids = new Set();
    const workspaces = value.workspaces.map((/** @type {any} */ workspace) => {
      if (
        typeof workspace.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(workspace.id) ||
        ids.has(workspace.id) ||
        typeof workspace.name !== "string" ||
        !workspace.name.trim()
      )
        throw new Error("Invalid workspace identity");
      ids.add(workspace.id);
      return {
        ...workspace,
        name: workspace.name.slice(0, 80),
        state: validateState(workspace.state),
        revision: Number.isSafeInteger(workspace.revision)
          ? workspace.revision
          : 0,
      };
    });
    if (!ids.has(value.activeWorkspaceId))
      throw new Error("Active workspace is missing");
    return {
      schemaVersion: SCHEMA_VERSION,
      activeWorkspaceId: value.activeWorkspaceId,
      workspaces,
    };
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    activeWorkspaceId: "local",
    workspaces: [
      {
        id: "local",
        name: "Personal workspace",
        revision: 0,
        pending: false,
        state: validateState(value),
      },
    ],
  };
}
/** Three-way entity merge includes deletions; conflicts require an explicit choice. @param {any} base @param {any} local @param {any} remote */
export function mergeStates(base, local, remote) {
  const merged = structuredClone(remote);
  /** @type {string[]} */ const conflicts = [];
  const equal = (/** @type {any} */ a, /** @type {any} */ b) =>
    JSON.stringify(a) === JSON.stringify(b);
  for (const key of ["tasks", "workouts", "notes", "activity"]) {
    const rows = new Map();
    for (const row of remote[key] || []) rows.set(row.id, row);
    const original = new Map(
      (base[key] || []).map((/** @type {any} */ row) => [row.id, row]),
    );
    const ours = new Map(
      (local[key] || []).map((/** @type {any} */ row) => [row.id, row]),
    );
    const theirs = new Map(
      (remote[key] || []).map((/** @type {any} */ row) => [row.id, row]),
    );
    for (const id of new Set([...original.keys(), ...ours.keys()])) {
      const before = original.get(id),
        after = ours.get(id),
        other = theirs.get(id);
      if (equal(before, after)) continue;
      if (!equal(before, other) && !equal(after, other)) {
        conflicts.push(`${key}:${id}`);
        continue;
      }
      if (after) rows.set(id, after);
      else rows.delete(id);
    }
    merged[key] = [...rows.values()];
  }
  for (const key of ["reminders", "preferences", "intention"]) {
    if (equal(local[key], base[key])) continue;
    if (!equal(remote[key], base[key]) && !equal(local[key], remote[key]))
      conflicts.push(key);
    else if (local[key] === undefined) delete merged[key];
    else merged[key] = local[key];
  }
  return { state: validateState(merged), conflicts };
}
/** Server-verified session supplies entitlements; local core features stay free. */
export function canUse(
  /** @type {string} */ feature,
  /** @type {{plan?:string,authenticated?:boolean}} */ session = {},
) {
  return (
    !["cloud-sync", "team-members"].includes(feature) ||
    (session.authenticated === true &&
      (feature === "team-members"
        ? session.plan === "team"
        : ["pro", "team"].includes(session.plan || "")))
  );
}
/** Spreadsheet-formula-safe CSV, including newlines and quotes. @param {Record<string,any>[]} rows */
export function toCSV(rows) {
  if (!rows.length) return "";
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const cell = (/** @type {any} */ value) => {
    let text =
      typeof value === "object" && value !== null
        ? JSON.stringify(value)
        : String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [
    columns.map(cell).join(","),
    ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
  ].join("\r\n");
}
