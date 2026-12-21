/** @typedef {{name:string,sets:number,reps:number,weight:number,rpe:number}} Exercise */
/** @typedef {{id:number,title:string,date:string,priority:string,done:boolean,reminder:string,repeat?:string,completedAt?:string}} Task */
/** @typedef {{id:number,name:string,type:string,duration:number,date:string,exercises?:Exercise[]}} Workout */
/** @typedef {{id:number,title:string,body:string,date:string,updatedAt?:string,calendarDate?:string,pinned?:boolean}} Note */
/** @typedef {{tasks:Task[],workouts:Workout[],notes:Note[],reminders:boolean,activity?:{id:string,kind:'notes',entityId:number,occurredAt:string}[],preferences?:{timezone:string,freezes:number},intention?:string}} State */

/** Calendar dates belong to the user's timezone, not UTC. @param {Date} date */
export function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** @param {Date} date @param {number} amount */
export function shiftDay(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

/** Monday through Sunday, including when today is Sunday. @param {Date} now */
export function weekDays(now) {
  const monday = shiftDay(now, -((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
}

/** @param {number} count @param {number} [goal] */
export function trainingStatus(count, goal = 4) {
  if (count === 0)
    return {
      title: "No sessions logged this week.",
      detail: `Log your first session. Your weekly goal is ${goal}.`,
    };
  if (count >= goal)
    return {
      title: "Weekly goal complete.",
      detail: `${count} sessions logged this week. Make room for recovery.`,
    };
  const left = goal - count;
  return {
    title: `${count} of ${goal} sessions logged.`,
    detail: `${left} more ${left === 1 ? "session" : "sessions"} to reach your weekly goal.`,
  };
}

/** @param {State} state @param {Date} now */
export function dashboardMetrics(state, now) {
  const week = weekDays(now).map(localDate);
  const weeklyTasks = state.tasks.filter(
    (task) => task.date >= week[0] && task.date <= week[6],
  );
  const workouts = state.workouts.filter(
    (workout) => workout.date >= week[0] && workout.date <= week[6],
  );
  const completed = weeklyTasks.filter((task) => task.done).length;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(now, i - 6);
    const key = localDate(date);
    const tasks = state.tasks.filter((task) => task.date === key);
    const done = tasks.filter((task) => task.done).length;
    return {
      date: key,
      label: date.toLocaleDateString("en-US", { weekday: "short" }),
      total: tasks.length,
      completed: done,
      percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
    };
  });
  return {
    week,
    workouts,
    completed,
    total: weeklyTasks.length,
    completion: weeklyTasks.length
      ? Math.round((completed / weeklyTasks.length) * 100)
      : 0,
    minutes: workouts.reduce((sum, workout) => sum + workout.duration, 0),
    dueToday: state.tasks.filter(
      (task) => !task.done && task.date === localDate(now),
    ).length,
    days,
  };
}

/** @param {string} value */
export function escapeHTML(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ] || character,
  );
}

/** @param {Task[]} tasks @param {Date} now @param {string} range @param {string} priority */
export function filterTasks(tasks, now, range, priority) {
  const day = localDate(now);
  const week = weekDays(now).map(localDate);
  const month = day.slice(0, 7);
  const year = day.slice(0, 4);
  return tasks
    .filter((task) => {
      const matches =
        range === "all" ||
        (range === "today" && task.date === day) ||
        (range === "week" && task.date >= week[0] && task.date <= week[6]) ||
        (range === "month" && task.date.startsWith(month)) ||
        (range === "year" && task.date.startsWith(year));
      return matches && (priority === "all" || task.priority === priority);
    })
    .sort(
      (a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done),
    );
}
