import { dayNumber, addDays } from "./calendar.mjs";
import { validDate } from "./platform.mjs";
/** Resolve timestamps in the chosen IANA zone; date-only logs already represent a local day. @param {string} value @param {string} timezone */
export function activityDay(value, timezone) {
  if (validDate(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (/** @type {string} */ type) =>
    parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
/** @param {import('../domain.mjs').State} state @param {string} timezone */
export function activityDays(state, timezone) {
  const stamps = [
    ...state.tasks
      .filter((task) => task.done && task.completedAt)
      .map((task) => task.completedAt || ""),
    ...state.workouts.map((workout) => workout.date),
    ...state.notes.map((note) => note.updatedAt || note.date),
    ...(state.activity || []).map((log) => log.occurredAt),
  ];
  return [
    ...new Set(
      stamps
        .map((stamp) => activityDay(stamp, timezone))
        .filter(/** @returns {day is string} */ (day) => day !== null),
    ),
  ].sort();
}
/** Each run can bridge at most `freezes` missing days. Today is a grace day until a log arrives. Frozen days never inflate counts or light the flame. @param {string[]} days @param {{today:string,freezes?:number}} options */
export function calculateStreak(days, { today, freezes = 0 }) {
  if (!validDate(today)) throw new Error("Invalid today");
  if (![0, 1, 2].includes(freezes)) throw new Error("Invalid freeze budget");
  const active = [
    ...new Set(days.filter((day) => validDate(day) && day <= today)),
  ]
    .sort()
    .map(dayNumber);
  const end = dayNumber(today);
  let current = 0,
    used = 0,
    longest = 0;
  if (active.length) {
    used = Math.max(0, end - active[active.length - 1] - 1);
    if (used <= freezes) {
      current = 1;
      for (let i = active.length - 2; i >= 0; i--) {
        const gap = active[i + 1] - active[i] - 1;
        if (used + gap > freezes) break;
        used += gap;
        current++;
      }
    }
  }
  let left = 0,
    gaps = 0;
  for (let right = 0; right < active.length; right++) {
    if (right) gaps += active[right] - active[right - 1] - 1;
    while (gaps > freezes && left < right) {
      gaps -= active[left + 1] - active[left] - 1;
      left++;
    }
    longest = Math.max(longest, right - left + 1);
  }
  return {
    current,
    longest,
    lit: active.includes(end),
    freezeDaysUsed: current ? used : 0,
    days: active.map((day) => addDays("1970-01-01", day)),
  };
}
/** @param {import('../domain.mjs').State} state @param {Date} [now] */
export function workspaceStreak(state, now = new Date()) {
  const timezone =
    state.preferences?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = activityDay(now.toISOString(), timezone) || "";
  return {
    ...calculateStreak(activityDays(state, timezone), {
      today,
      freezes: state.preferences?.freezes || 0,
    }),
    today,
    timezone,
  };
}
