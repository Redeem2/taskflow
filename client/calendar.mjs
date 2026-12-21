import { validDate } from "./platform.mjs";
/** @param {string} date */
export function dayNumber(date) {
  if (!validDate(date)) throw new Error("Invalid calendar date");
  return Math.floor(Date.parse(`${date}T12:00:00Z`) / 86400000);
}
/** @param {string} date @param {number} offset */
export function addDays(date, offset) {
  return new Date((dayNumber(date) + offset) * 86400000)
    .toISOString()
    .slice(0, 10);
}
/** @param {string} date @param {number} offset */
export function addMonths(date, offset) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + offset);
  return next.toISOString().slice(0, 10);
}
/** @param {string} date */
export function weekStart(date) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}
/** @param {string} date */
export function monthGrid(date) {
  const first = `${date.slice(0, 7)}-01`,
    start = weekStart(first);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}
/** @typedef {{key:string,id:number,kind:'tasks'|'workouts'|'notes',title:string,date:string,detail:string,done:boolean}} CalendarEntry */
/** @param {import('../domain.mjs').State} state @param {string[]} [filters] @returns {CalendarEntry[]} */
export function calendarEntries(
  state,
  filters = ["tasks", "workouts", "notes"],
) {
  /** @type {CalendarEntry[]} */ const entries = [];
  if (filters.includes("tasks"))
    for (const task of state.tasks)
      entries.push({
        key: `task-${task.id}`,
        id: task.id,
        kind: "tasks",
        title: task.title,
        date: task.date,
        detail: task.done ? "Completed task" : `${task.priority} priority`,
        done: task.done,
      });
  if (filters.includes("workouts"))
    for (const workout of state.workouts)
      entries.push({
        key: `workout-${workout.id}`,
        id: workout.id,
        kind: "workouts",
        title: workout.name,
        date: workout.date,
        detail: `${workout.type} · ${workout.duration} min`,
        done: true,
      });
  if (filters.includes("notes"))
    for (const note of state.notes)
      if (note.pinned || note.calendarDate)
        entries.push({
          key: `note-${note.id}`,
          id: note.id,
          kind: "notes",
          title: note.title,
          date: note.calendarDate || note.date,
          detail: note.pinned ? "Pinned note" : "Dated note",
          done: false,
        });
  return entries
    .filter((entry) => validDate(entry.date))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.kind.localeCompare(b.kind) ||
        a.id - b.id,
    );
}
/** @param {import('../domain.mjs').State} state @param {CalendarEntry} entry @param {string} date */
export function reschedule(state, entry, date) {
  if (!validDate(date)) throw new Error("Select a valid date");
  const record = state[entry.kind].find((item) => item.id === entry.id);
  if (!record) throw new Error("This entry no longer exists");
  if (entry.kind === "notes")
    /** @type {import('../domain.mjs').Note} */ (record).calendarDate = date;
  else record.date = date;
}
