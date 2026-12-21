import { mountAutomation } from "./client/automation-ui.mjs";
import { workspaceStreak, activityDay } from "./client/streaks.mjs";
import { mountCalendar } from "./client/calendar-ui.mjs";
import { mountPlatform } from "./client/platform-ui.mjs";
import { createMotion } from "./motion.mjs";
import { createStore } from "./storage.mjs";
import {
  dashboardMetrics,
  trainingStatus,
  localDate,
  escapeHTML,
  weekDays,
  filterTasks,
} from "./domain.mjs";
const today = new Date();
const iso = localDate;
/** @param {string} value */
const prettyDate = (value) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

let storageMessage = "Loading workspace…";
const store = createStore((message) => {
  storageMessage = message;
  $("#storageStatus").textContent = message;
  const status = document.querySelector("#appStatus");
  if (status) status.textContent = message;
});
let data = store.cached;
/** @type {number | null | undefined} */
let selectedNoteId;
/** @type {Map<number | null | undefined, {title:string,body:string,calendarDate?:string,pinned?:boolean}>} */
const noteDrafts = new Map();
let currentRange = "today";
/** @type {number | null} */
let editingTaskId = null;
/** @type {number | null} */
let editingWorkoutId = null;
const motivationQuotes = [
  "Small steps still move you forward.",
  "Make today useful, not perfect.",
  "Your future self is built by what you do today.",
  "Consistency is a quiet form of confidence.",
  "Give the important work your clearest hour.",
];
const save = () => store.persist(data);
function persistAndRender() {
  render();
  return save();
}
/** @param {string} selector @returns {HTMLElement} */
function $(selector) {
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLElement))
    throw new Error(`Missing element: ${selector}`);
  return element;
}
/** @param {string} selector @returns {HTMLElement[]} */
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
/** @param {string} selector */
const field = (selector) =>
  /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (
    $(selector)
  );
/** @param {string} selector */
const dialog = (selector) => /** @type {HTMLDialogElement} */ ($(selector));
/** @returns {number} */
const newId = () =>
  Math.max(
    Date.now(),
    ...[...data.tasks, ...data.workouts, ...data.notes].map(
      (item) => item.id + 1,
    ),
  );

const motion = createMotion();

const workspaceDrafts = new Map();
let renderedWorkspace = store.activeId;
const platform = mountPlatform({
  store,
  getState: () => data,
  save: () => persistAndRender(),
  onSwitch: async () => {
    workspaceDrafts.set(renderedWorkspace, {
      drafts: new Map(noteDrafts),
      selectedNoteId,
    });
    renderedWorkspace = store.activeId;
    noteDrafts.clear();
    const previous = workspaceDrafts.get(renderedWorkspace);
    for (const [id, draft] of previous?.drafts || []) noteDrafts.set(id, draft);
    selectedNoteId = previous?.selectedNoteId;
    data = await store.load();
    if (selectedNoteId === undefined) selectedNoteId = data.notes[0]?.id;
    intentionEdited = false;
    loadMotivation();
    loadNote();
    render();
  },
});

const calendar = mountCalendar({
  getState: () => data,
  save: () => persistAndRender(),
  open: (kind, id) => {
    if (kind === "tasks")
      openTaskModal(data.tasks.find((item) => item.id === id));
    else if (kind === "workouts")
      openWorkoutModal(data.workouts.find((item) => item.id === id));
    else {
      selectedNoteId = id;
      loadNote();
      render();
      location.hash = "/notes";
    }
  },
  create: (kind, date) => {
    if (kind === "tasks") openTaskModal(null, date);
    else if (kind === "workouts") openWorkoutModal(null, date);
  },
});

const automation = mountAutomation({
  getState: () => data,
  getWorkspace: () => store.activeId,
});

function captureFocus() {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return () => {};
  const parent = active.closest(
    "#fullTaskList, #overviewTasks, #workoutList, #notesList",
  );
  if (!parent) return () => {};
  const index = Array.from(parent.querySelectorAll("button")).indexOf(
    /** @type {HTMLButtonElement} */ (active),
  );
  const attribute = Array.from(active.attributes).find((item) =>
    item.name.startsWith("data-"),
  );
  return () => {
    const container = document.getElementById(parent.id);
    const same =
      attribute &&
      container?.querySelector(`[${attribute.name}="${attribute.value}"]`);
    const fallback = container?.querySelectorAll("button");
    const target =
      same ||
      (fallback?.length
        ? fallback[Math.min(index, fallback.length - 1)]
        : $("#pageTitle"));
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  };
}
function render() {
  today.setTime(Date.now());
  const restoreFocus = captureFocus();
  const open = data.tasks
    .filter((t) => !t.done)
    .sort((a, b) => a.date.localeCompare(b.date));
  $("#openTaskSummary").textContent =
    `${open.length} open ${open.length === 1 ? "task" : "tasks"}`;
  $("#taskBadge").textContent = String(open.length);
  $("#taskBadge").hidden = open.length === 0;
  const dateLabel = $("#dateLabel");
  dateLabel.textContent = today.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  dateLabel.setAttribute("datetime", iso(today));
  $("#dayHeading").textContent =
    `${today.toLocaleDateString("en-US", { weekday: "long" }).toUpperCase()} / DAILY OVERVIEW`;
  const todaysTasks = data.tasks
    .filter((t) => t.date === iso(today))
    .sort((a, b) => Number(a.done) - Number(b.done));
  $("#timelineSummary").textContent =
    `${todaysTasks.filter((task) => !task.done).length} open · ${prettyDate(iso(today))}`;
  $("#timelineList").innerHTML =
    todaysTasks
      .slice(0, 4)
      .map(
        (t) =>
          `<div class="timeline-row"><span class="timeline-time">${t.done ? "Done" : "Today"}</span><span class="timeline-line" aria-hidden="true"></span><div class="timeline-content"><strong>${escapeHTML(t.title)}</strong><small>${t.done ? "Completed" : escapeHTML(t.priority) + " priority"}${t.reminder !== "none" ? " · reminder set" : ""}</small></div></div>`,
      )
      .join("") ||
    emptyState(
      "Nothing scheduled today.",
      "Add a task with today’s date to give it a place here.",
      "Add a task",
      "task",
    );
  $("#overviewTasks").innerHTML =
    open
      .slice(0, 4)
      .map((task) => taskHTML(task, false))
      .join("") ||
    emptyState(
      "No open tasks.",
      "Add a task to plan your next step.",
      "Add a task",
      "task",
    );
  const tasks = filterTasks(
    data.tasks,
    today,
    currentRange,
    field("#taskFilter").value,
  );
  $("#fullTaskList").innerHTML =
    tasks.map((task) => taskHTML(task, true)).join("") ||
    emptyState(
      "No tasks in this view.",
      "Change the date or priority filter, or add a task.",
      "Add a task",
      "task",
    );
  $("#taskCount").textContent =
    `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`;
  /** @type {Record<string,string>} */
  const captions = {
    today: "Due today",
    week: "Due this week",
    month: "Due this month",
    year: "Due this year",
    all: "All tasks",
  };
  $("#taskListCaption").textContent = captions[currentRange] || "Tasks";
  $("#weekMap").innerHTML = weekDays(today)
    .map((date) => {
      const key = iso(date);
      const count = data.tasks.filter(
        (task) => !task.done && task.date === key,
      ).length;
      const name = date.toLocaleDateString("en-US", { weekday: "long" });
      return `<div class="day-col ${key === iso(today) ? "today" : ""}" role="img" aria-label="${name}, ${prettyDate(key)}: ${count} open tasks"><small aria-hidden="true">${name.slice(0, 1)}</small><i aria-hidden="true">${count}</i></div>`;
    })
    .join("");
  $("#workoutList").innerHTML =
    data.workouts
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(
        (workout) =>
          `<div class="workout-log"><span class="workout-log-icon" aria-hidden="true"><span class="icon icon-train"></span></span><div class="workout-log-copy"><strong>${escapeHTML(workout.name)}</strong><small>${escapeHTML(workout.type)} · ${workout.duration} min${workout.exercises?.length ? ` · ${workout.exercises.length} ${workout.exercises.length === 1 ? "exercise" : "exercises"}` : ""}</small></div><time datetime="${escapeHTML(workout.date)}">${prettyDate(workout.date)}</time><div class="workout-actions"><button class="text-btn" data-edit-workout="${workout.id}" aria-label="Edit ${escapeHTML(workout.name)}">Edit</button><button class="text-btn danger-btn" data-delete-workout="${workout.id}" aria-label="Delete ${escapeHTML(workout.name)}">Delete</button></div></div>`,
      )
      .join("") ||
    emptyState(
      "No sessions recorded.",
      "Log a workout to track your training.",
      "Log a workout",
      "workout",
    );
  $("#sessionCount").textContent =
    `${data.workouts.length} ${data.workouts.length === 1 ? "session" : "sessions"}`;
  renderNotes();
  $("#reminderToggle").classList.toggle("on", data.reminders);
  $("#reminderToggle").setAttribute("aria-checked", String(data.reminders));
  bindDynamic();
  refreshMetrics();
  calendar.refresh();
  platform.refresh();
  motion.refresh();
  restoreFocus();
}

function renderNotes() {
  $("#notesList").innerHTML =
    data.notes
      .map(
        (note) =>
          `<button type="button" class="note-tile ${note.id === selectedNoteId ? "selected" : ""}" data-note="${note.id}" aria-pressed="${note.id === selectedNoteId}"><strong>${escapeHTML(note.title)}</strong><p>${escapeHTML(note.body.slice(0, 85))}${note.body.length > 85 ? "…" : ""}</p><small>${prettyDate(note.date)}${noteDrafts.has(note.id) ? " · Unsaved changes" : ""}</small></button>`,
      )
      .join("") ||
    emptyState(
      "No saved notes.",
      "Start typing in the editor. Changes save automatically.",
      "Write your first note",
      "note",
    );
}

/** @param {import('./domain.mjs').Task} task @param {boolean} full */
function taskHTML(task, full) {
  const title = escapeHTML(task.title);
  const priority = ["high", "medium", "low"].includes(task.priority)
    ? task.priority
    : "low";
  return `<div class="task-row ${full ? "full-task-row" : ""} ${task.done ? "done" : ""}"><button class="check ${task.done ? "done" : ""}" role="checkbox" aria-checked="${task.done}" aria-label="${title}" data-toggle="${task.id}"></button><div class="task-copy"><strong>${title}</strong><div class="task-date-line"><time datetime="${escapeHTML(task.date)}">${prettyDate(task.date)}</time>${task.date < iso(today) && !task.done ? '<span class="overdue">Overdue</span>' : ""}${task.repeat && task.repeat !== "none" ? `<span>${escapeHTML(task.repeat)} repeat</span>` : ""}</div></div>${full ? `<span class="priority ${priority}">${priority}</span><div class="task-actions"><button class="text-btn" data-edit-task="${task.id}" aria-label="Edit ${title}">Edit</button><button class="text-btn danger-btn" data-delete-task="${task.id}" aria-label="Delete ${title}">Delete</button></div>` : `<span class="task-meta">${priority}</span>`}</div>`;
}
function bindDynamic() {
  $$("[data-toggle]").forEach(
    (button) =>
      (button.onclick = () => {
        const task = data.tasks.find(
          (item) => item.id === Number(button.dataset.toggle),
        );
        if (!task) return;
        task.done = !task.done;
        if (task.done) task.completedAt = new Date().toISOString();
        else delete task.completedAt;
        if (task.done && task.repeat && task.repeat !== "none") {
          const next = new Date(task.date + "T12:00:00");
          if (task.repeat === "daily") next.setDate(next.getDate() + 1);
          if (task.repeat === "weekly") next.setDate(next.getDate() + 7);
          if (task.repeat === "monthly") {
            const day = next.getDate();
            next.setDate(1);
            next.setMonth(next.getMonth() + 1);
            const last = new Date(
              next.getFullYear(),
              next.getMonth() + 1,
              0,
            ).getDate();
            next.setDate(Math.min(day, last));
          }
          const date = iso(next);
          if (
            !data.tasks.some(
              (item) =>
                !item.done &&
                item.title === task.title &&
                item.date === date &&
                item.repeat === task.repeat,
            )
          ) {
            const nextTask = { ...task, id: newId(), done: false, date };
            delete nextTask.completedAt;
            data.tasks.push(nextTask);
          }
        }
        persistAndRender();
      }),
  );
  $$("[data-delete-task]").forEach(
    (button) =>
      (button.onclick = () => {
        data.tasks = data.tasks.filter(
          (item) => item.id !== Number(button.dataset.deleteTask),
        );
        persistAndRender();
      }),
  );
  $$("[data-edit-task]").forEach(
    (button) =>
      (button.onclick = () =>
        openTaskModal(
          data.tasks.find(
            (item) => item.id === Number(button.dataset.editTask),
          ),
        )),
  );
  $$("[data-edit-workout]").forEach(
    (button) =>
      (button.onclick = () =>
        openWorkoutModal(
          data.workouts.find(
            (item) => item.id === Number(button.dataset.editWorkout),
          ),
        )),
  );
  $$("[data-delete-workout]").forEach(
    (button) =>
      (button.onclick = () => {
        if (!confirm("Delete this workout entry?")) return;
        data.workouts = data.workouts.filter(
          (item) => item.id !== Number(button.dataset.deleteWorkout),
        );
        persistAndRender();
      }),
  );
  $$("[data-note]").forEach(
    (button) =>
      (button.onclick = () => {
        selectedNoteId = Number(button.dataset.note);
        loadNote();
        render();
      }),
  );
}
/** @param {string} id */
function openDialog(id) {
  motion.openDialog(dialog(id));
}
function closeDialogs() {
  $$("dialog").forEach((element) =>
    motion.closeDialog(dialog(`#${element.id}`)),
  );
}
/** @type {Record<string,string>} */
const routes = {
  home: "overview",
  tasks: "tasks",
  train: "workouts",
  notes: "notes",
  calendar: "calendar",
  settings: "settings",
};
function showRoute(focus = true) {
  let route = location.hash.replace("#/", "") || "home";
  if (!Object.hasOwn(routes, route)) {
    route = "home";
    history.replaceState(null, "", "#/home");
  }
  const view = routes[route] || "overview";
  if (view === "calendar") calendar.refresh();
  const label =
    view === "overview"
      ? "Home"
      : view === "workouts"
        ? "Train"
        : view[0].toUpperCase() + view.slice(1);
  $$(".view").forEach((element) => {
    element.classList.toggle("active", element.id === `${view}View`);
  });
  $$("[data-nav]").forEach((element) => {
    const active = element.dataset.view === view;
    element.classList.toggle("active", active);
    if (active) element.setAttribute("aria-current", "page");
    else element.removeAttribute("aria-current");
  });
  $("#pageTitle").textContent =
    view === "overview" ? "Your day, in focus." : label;
  $("#workspaceLabel").textContent = `WORKSPACE / ${label.toUpperCase()}`;
  document.title = `${label} · Taskflow`;
  if (focus) $("#pageTitle").focus({ preventScroll: true });
  window.scrollTo(0, 0);
  $("#main-content").scrollTo(0, 0);
  motion.refresh();
  if (focus) motion.reveal($(`#${view}View`));
}
window.addEventListener("hashchange", () => showRoute());
$$("button[data-view]").forEach((button) => {
  button.onclick = () => {
    location.hash = `/${Object.keys(routes).find((key) => routes[key] === button.dataset.view) || "home"}`;
  };
});
const shell = $(".app-shell");
const sidebarToggle = $("#sidebarToggle");
/** @param {boolean} collapsed */
function setSidebar(collapsed) {
  shell.classList.toggle("rail", collapsed);
  const tasksLink = $('.nav-item[data-view="tasks"]');
  if (collapsed) tasksLink.setAttribute("aria-label", "Tasks");
  else tasksLink.removeAttribute("aria-label");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute(
    "aria-label",
    collapsed ? "Expand sidebar" : "Collapse sidebar",
  );
}
try {
  setSidebar(localStorage.getItem("taskflow-sidebar") === "collapsed");
} catch {
  setSidebar(false);
}
sidebarToggle.onclick = () => {
  const collapsed = !shell.classList.contains("rail");
  setSidebar(collapsed);
  try {
    localStorage.setItem(
      "taskflow-sidebar",
      collapsed ? "collapsed" : "expanded",
    );
  } catch {
    /* Navigation works without browser storage. */
  }
};
showRoute(false);
/** @param {import('./domain.mjs').Task | null} [task] @param {string} [date] */
function openTaskModal(task = null, date = iso(new Date())) {
  editingTaskId = task?.id || null;
  $("#taskModal h3").textContent = task ? "Edit task" : "Add a task";
  $("#taskModal .muted").textContent = task ? "EDIT ENTRY" : "NEW ENTRY";
  $("#taskForm .full").textContent = task ? "Save changes" : "Create task";
  field("#taskName").value = task?.title || "";
  field("#taskDate").value = task?.date || date;
  field("#taskPriority").value = task?.priority || "medium";
  field("#taskReminder").value = task?.reminder || "none";
  field("#taskRepeat").value = task?.repeat || "none";
  /** @type {HTMLInputElement} */ (field("#taskName")).setCustomValidity("");
  openDialog("#taskModal");
}
$("#quickAddBtn").onclick = $("#addTaskBtn").onclick = () => openTaskModal();
/** @param {import('./domain.mjs').Workout | null} [workout] @param {string} [date] */
function openWorkoutModal(workout = null, date = iso(new Date())) {
  editingWorkoutId = workout?.id || null;
  automation.setWorkout(workout?.exercises);
  $("#workoutModal h3").textContent = workout
    ? "Edit workout"
    : "Log a workout";
  $("#workoutModal .muted").textContent = workout
    ? "EDIT SESSION"
    : "TRAINING LOG";
  $("#workoutForm .full").textContent = workout
    ? "Save changes"
    : "Save workout";
  field("#workoutName").value = workout?.name || "";
  field("#workoutDate").value = workout?.date || date;
  field("#workoutType").value = workout?.type || "Strength";
  field("#workoutDuration").value = String(workout?.duration || 45);
  /** @type {HTMLInputElement} */ (field("#workoutName")).setCustomValidity("");
  openDialog("#workoutModal");
}
$("#addWorkoutBtn").onclick = () => openWorkoutModal();
$$("[data-close]").forEach((b) => (b.onclick = closeDialogs));
$("#taskForm").onsubmit = (e) => {
  e.preventDefault();
  if (dialog("#taskModal").dataset.dialogPhase === "closing") return;
  const task = {
    id: editingTaskId || newId(),
    title: field("#taskName").value.trim(),
    date: field("#taskDate").value,
    priority: field("#taskPriority").value,
    done: false,
    reminder: field("#taskReminder").value,
    repeat: field("#taskRepeat").value,
  };
  if (editingTaskId) {
    const existing = data.tasks.find((t) => t.id === editingTaskId);
    if (existing) Object.assign(existing, task, { done: existing.done });
  } else data.tasks.push(task);
  editingTaskId = null;
  closeDialogs();
  persistAndRender();
};
$("#workoutForm").onsubmit = (event) => {
  event.preventDefault();
  if (dialog("#workoutModal").dataset.dialogPhase === "closing") return;
  const workout = {
    id: editingWorkoutId || newId(),
    name: field("#workoutName").value.trim(),
    type: field("#workoutType").value,
    duration: Number(field("#workoutDuration").value),
    exercises: automation.exercises,
    date: field("#workoutDate").value,
  };
  const existing = data.workouts.find((item) => item.id === editingWorkoutId);
  if (existing) Object.assign(existing, workout);
  else data.workouts.unshift(workout);
  editingWorkoutId = null;
  closeDialogs();
  persistAndRender();
};
$("#taskFilter").onchange = render;
$$("[data-range]").forEach(
  (b) =>
    (b.onclick = () => {
      $$("[data-range]").forEach((button) => {
        const active = button === b;
        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", String(active));
      });
      currentRange = b.dataset.range || "today";
      render();
    }),
);
/** @param {string} title @param {string} detail @param {string} [action] @param {string} [kind] */
function emptyState(title, detail, action = "", kind = "") {
  return `<div class="empty-state"><strong>${title}</strong><p>${detail}</p>${action ? `<button class="text-btn" data-empty-action="${kind}">${action}<span class="icon icon-arrow" aria-hidden="true"></span></button>` : ""}</div>`;
}
function refreshMetrics() {
  const streak = workspaceStreak(data);
  $("#headerStreak").classList.toggle("lit", streak.lit);
  $("#streakState").classList.toggle("lit", streak.lit);
  $("#streakStateText").textContent = streak.lit
    ? "Logged today"
    : "Not logged today";
  $("#headerStreak").setAttribute(
    "aria-label",
    `${streak.current} day streak. ${streak.lit ? "Activity logged today" : "No activity logged today"}.`,
  );
  motion.counter($("#headerStreakCount"), streak.current);
  motion.counter($("#currentStreak"), streak.current);
  motion.counter($("#longestStreak"), streak.longest);
  $("#streakTitle").textContent = streak.lit
    ? "Activity logged today."
    : streak.current
      ? "Your streak is still active."
      : "No activity logged today.";
  $("#streakDetail").textContent =
    `${streak.lit ? "A task, session, or note is logged today." : "Complete a task, log a session, or save a note to light your flame."} ${streak.timezone}${streak.freezeDaysUsed ? ` · ${streak.freezeDaysUsed} freeze day(s) used` : ""}`;

  const metrics = dashboardMetrics(data, today);
  const count = metrics.workouts.length;
  const status = trainingStatus(count);
  motion.counter($("#completionStat"), metrics.completion, "%");
  $("#completionDetail").textContent =
    `${metrics.completed} of ${metrics.total} tasks this week`;
  motion.counter($("#dueStat"), metrics.dueToday);
  motion.counter($("#focusStat"), metrics.minutes, " min", true);
  motion.counter($("#workoutStat"), count, " / 4", true);
  motion.counter($("#workoutBig"), count);
  motion.counter($("#workoutRing"), count, " / 4");
  $("#trainingTitle").textContent = status.title;
  $("#trainingDetail").textContent = status.detail;
  $("#workoutGoalCopy").textContent = status.detail;
  ["#homeGoal", "#goalBar"].forEach((selector) => {
    /** @type {HTMLProgressElement} */ ($(selector)).value = Math.min(count, 4);
    $(selector).textContent = `${count} of 4`;
    motion.fill($(`${selector}Fill`), Math.min(count, 4) / 4);
  });
  $("#weekLabel").textContent =
    `${prettyDate(metrics.week[0])} – ${prettyDate(metrics.week[6])}`;
  $("#workoutTypes").innerHTML = ["Strength", "Cardio", "Mobility", "Recovery"]
    .map(
      (type) =>
        `<span>${type}<b>${metrics.workouts.filter((workout) => workout.type === type).length}</b></span>`,
    )
    .join("");
  const chart = $("#weeklyChart");
  if (
    metrics.days.some(
      (day, index) =>
        chart.children[index]?.getAttribute("data-date") !== day.date,
    )
  ) {
    chart.replaceChildren(
      ...metrics.days.map((day) => {
        const bar = document.createElement("i");
        bar.dataset.date = day.date;
        return bar;
      }),
    );
  }
  metrics.days.forEach((day, index) => {
    const bar = /** @type {HTMLElement} */ (chart.children[index]);
    bar.className = `bar ${index === 6 ? "current" : ""}`;
    bar.title = `${prettyDate(day.date)}: ${day.completed} of ${day.total} tasks complete (${day.percent}%)`;
    motion.fill(bar, day.percent / 100, "y");
  });
  $("#weeklyChart").setAttribute(
    "aria-label",
    metrics.days
      .map(
        (day) =>
          `${day.label} ${prettyDate(day.date)}: ${day.completed} of ${day.total} tasks complete, ${day.percent} percent`,
      )
      .join("; "),
  );
  $("#chartLabels").innerHTML = metrics.days
    .map(
      (day, i) =>
        `<span class="${i === 6 ? "current" : ""}">${day.label}</span>`,
    )
    .join("");
  motion.counter(
    $("#pulseTotal"),
    metrics.days.reduce((sum, day) => sum + day.completed, 0),
  );
  $("#chartFoot").textContent = metrics.days.some((day) => day.total)
    ? "Completed tasks as a share of tasks due each day."
    : "No tasks due in the last 7 days. Your record starts with the first one.";
}

let intentionEdited = false;
field("#motivationText").oninput = () => {
  intentionEdited = true;
  $("#motivationStatus").textContent = "Unsaved changes";
};
async function loadMotivation() {
  if (!intentionEdited) field("#motivationText").value = data.intention || "";
  $("#motivationStatus").textContent = intentionEdited
    ? "Unsaved changes"
    : "Workspace intention";
}
async function saveMotivation() {
  data.intention = field("#motivationText").value.slice(0, 2000);
  const saved = await save();
  intentionEdited = false;
  $("#motivationStatus").textContent = saved
    ? "Saved to your workspace"
    : storageMessage;
}
function loadNote() {
  motion.reveal($(".note-editor"));
  const note = data.notes.find((item) => item.id === selectedNoteId);
  const draft = noteDrafts.get(selectedNoteId);
  field("#noteTitle").value = draft?.title ?? note?.title ?? "";
  field("#noteBody").value = draft?.body ?? note?.body ?? "";
  $("#noteStatus").textContent = draft
    ? "Unsaved changes"
    : note
      ? "All changes saved on this device"
      : "Changes save automatically.";
}
let noteSyncTimer = 0;
function rememberDraft() {
  const title = field("#noteTitle").value,
    body = field("#noteBody").value;
  if (
    !title.trim() &&
    !body.trim() &&
    !data.notes.some((note) => note.id === selectedNoteId)
  )
    return;
  updateNote();
  const staged = store.stage(data);
  $("#noteStatus").textContent = staged
    ? "Saved on this device · syncing…"
    : storageMessage;
  renderNotes();
  bindDynamic();
  refreshMetrics();
  clearTimeout(noteSyncTimer);
  const workspace = store.activeId,
    id = selectedNoteId;
  noteSyncTimer = window.setTimeout(async () => {
    if (workspace !== store.activeId) return;
    const saved = await save();
    if (workspace === store.activeId && id === selectedNoteId)
      $("#noteStatus").textContent = saved
        ? "All changes saved"
        : storageMessage;
  }, 350);
}
field("#noteTitle").oninput = rememberDraft;
field("#noteBody").oninput = rememberDraft;
loadNote();
function updateNote() {
  const original = selectedNoteId;
  let note = data.notes.find((item) => item.id === selectedNoteId);
  if (!note) {
    note = { id: newId(), date: iso(today), title: "", body: "" };
    data.notes.unshift(note);
    selectedNoteId = note.id;
  }
  note.title = field("#noteTitle").value.trim() || "Untitled note";
  note.body = field("#noteBody").value;
  data.activity ||= [];
  if (!note.updatedAt && note.body && note.date !== iso(new Date()))
    data.activity.push({
      id: crypto.randomUUID(),
      kind: "notes",
      entityId: note.id,
      occurredAt: note.date,
    });
  note.updatedAt = new Date().toISOString();
  const streakToday = workspaceStreak(data);
  if (
    !data.activity.some(
      (log) =>
        log.entityId === note.id &&
        activityDay(log.occurredAt, streakToday.timezone) === streakToday.today,
    )
  )
    data.activity.push({
      id: crypto.randomUUID(),
      kind: "notes",
      entityId: note.id,
      occurredAt: note.updatedAt,
    });
  note.date = iso(new Date());
  noteDrafts.delete(original);
  return note;
}
$("#saveNoteBtn").onclick = async () => {
  clearTimeout(noteSyncTimer);
  const note = updateNote();
  const id = selectedNoteId;
  const title = note.title;
  const body = note.body;
  const saved = await persistAndRender();
  if (
    id === selectedNoteId &&
    title === (field("#noteTitle").value.trim() || "Untitled note") &&
    body === field("#noteBody").value
  ) {
    $("#noteStatus").textContent = saved
      ? "Saved to your workspace"
      : storageMessage;
  }
};
$("#addNoteBtn").onclick = () => {
  selectedNoteId = null;
  loadNote();
  render();
  field("#noteTitle").focus();
};
document.addEventListener("keydown", (event) => {
  if (
    (event.metaKey || event.ctrlKey) &&
    event.key.toLowerCase() === "s" &&
    $("#notesView").classList.contains("active")
  ) {
    event.preventDefault();
    $("#saveNoteBtn").click();
  }
});
async function enableReminders() {
  if (!("Notification" in window)) {
    $("#appStatus").textContent =
      "This browser does not support notifications.";
    return;
  }
  const permission = await Notification.requestPermission();
  data.reminders = permission === "granted";
  await persistAndRender();
  if (permission !== "granted")
    $("#appStatus").textContent =
      "Notifications are blocked. Update your browser permissions to enable them.";
}
$("#reminderToggle").onclick = () => {
  if (data.reminders) {
    data.reminders = false;
    persistAndRender();
  } else enableReminders();
};
$("#notifyBtn").onclick = enableReminders;
/** @type {(Event & {prompt:()=>Promise<void>}) | undefined} */
let deferredPrompt;
$("#installBtn").onclick = () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
  } else {
    alert("Use your browser menu and choose “Add to Home screen”.");
  }
};
$("#saveMotivation").onclick = saveMotivation;
$("#shuffleMotivation").onclick = () => {
  field("#motivationText").value =
    motivationQuotes[Math.floor(Math.random() * motivationQuotes.length)];
  saveMotivation();
};
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = /** @type {Event & {prompt:()=>Promise<void>}} */ (e);
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
render();
loadMotivation();
async function hydrate() {
  data = await store.load();
  loadMotivation();
  if (selectedNoteId === undefined && !noteDrafts.has(undefined))
    selectedNoteId = data.notes[0]?.id;
  loadNote();
  render();
  document.body.dataset.ready = "true";
}
hydrate();
window.addEventListener("online", hydrate);
setInterval(() => {
  if (!document.hidden) {
    today.setTime(Date.now());
    refreshMetrics();
  }
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    today.setTime(Date.now());
    refreshMetrics();
  }
});

$("#homeLogWorkout").onclick = () => openWorkoutModal();
document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-empty-action]");
  const action = button?.getAttribute("data-empty-action");
  if (action === "task") openTaskModal();
  if (action === "workout") openWorkoutModal();
  if (action === "note") field("#noteTitle").focus();
});

["#taskName", "#workoutName"].forEach((selector) => {
  const input = /** @type {HTMLInputElement} */ (field(selector));
  input.oninput = () =>
    input.setCustomValidity(input.value.trim() ? "" : "Enter a name.");
});

$(".skip-link").onclick = (event) => {
  event.preventDefault();
  $("#pageTitle").focus();
};
