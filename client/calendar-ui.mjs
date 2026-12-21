import {
  calendarEntries,
  monthGrid,
  weekStart,
  addDays,
  addMonths,
  reschedule,
} from "./calendar.mjs";
import { escapeHTML as esc, localDate } from "../domain.mjs";
/** @param {{getState:()=>import('../domain.mjs').State,save:()=>Promise<boolean>,open:(kind:string,id:number)=>void,create:(kind:string,date:string)=>void}} options */
export function mountCalendar({ getState, save, open, create }) {
  const root = /** @type {HTMLElement} */ (
    document.querySelector("#calendarView")
  );
  root.innerHTML = `<div class="section-head"><div><p class="muted">PLAN / TRAIN / REFLECT</p><h2><span class="section-index" aria-hidden="true">04</span><span>Make room for what matters.</span></h2></div><button class="secondary-btn" id="calendarToday">Today</button></div>
    <div class="calendar-toolbar"><div class="action-row"><button class="icon-btn" id="calendarPrev" aria-label="Previous period">←</button><h3 id="calendarPeriod" aria-live="polite"></h3><button class="icon-btn" id="calendarNext" aria-label="Next period">→</button></div><div class="segmented" role="group" aria-label="Calendar display"><button data-calendar-mode="month" aria-pressed="true" class="selected">Month</button><button data-calendar-mode="week" aria-pressed="false">Week</button><button data-calendar-mode="agenda" aria-pressed="false">Agenda</button></div></div>
    <div class="calendar-filters" role="group" aria-label="Calendar sources"><label><input type="checkbox" data-source="tasks" checked> Tasks</label><label><input type="checkbox" data-source="workouts" checked> Workouts</label><label><input type="checkbox" data-source="notes" checked> Notes</label></div>
    <div class="card calendar-surface" id="calendarCanvas"></div><article class="card calendar-detail"><div class="card-head"><div><p class="muted">SELECTED DAY</p><h3 id="calendarSelected"></h3></div></div><div class="action-row" role="group" aria-label="Create on selected date"><button class="secondary-btn" data-calendar-create="tasks">Add task</button><button class="secondary-btn" data-calendar-create="workouts">Log workout</button><button class="secondary-btn" data-calendar-create="notes">Write note</button></div><div id="calendarDayEntries"></div><p id="calendarStatus" class="muted" role="status"></p></article>`;
  const $ = (/** @type {string} */ selector) =>
    /** @type {HTMLElement} */ (root.querySelector(selector));
  let selected = localDate(new Date()),
    anchor = selected,
    mode = "month";
  const sources = new Set(["tasks", "workouts", "notes"]);
  const dateLabel = (
    /** @type {string} */ date,
    /** @type {Intl.DateTimeFormatOptions} */ options = {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric",
    },
  ) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, options);
  function refresh() {
    const entries = calendarEntries(getState(), [...sources]);
    const start =
      mode === "month"
        ? `${anchor.slice(0, 7)}-01`
        : mode === "week"
          ? weekStart(anchor)
          : anchor;
    const days =
      mode === "month"
        ? monthGrid(anchor)
        : Array.from({ length: mode === "week" ? 7 : 30 }, (_, i) =>
            addDays(start, i),
          );
    $("#calendarPeriod").textContent =
      mode === "month"
        ? dateLabel(anchor, { month: "long", year: "numeric" })
        : `${dateLabel(days[0], { month: "short", day: "numeric" })} – ${dateLabel(days[days.length - 1], { month: "short", day: "numeric", year: "numeric" })}`;
    const canvas = $("#calendarCanvas");
    canvas.className = `card calendar-surface calendar-${mode}`;
    if (mode === "agenda") {
      const visible = entries.filter(
        (entry) => entry.date >= days[0] && entry.date <= days[days.length - 1],
      );
      canvas.innerHTML = visible.length
        ? visible
            .map(
              (entry) =>
                `<button class="calendar-agenda-row" data-calendar-open="${entry.key}"><time datetime="${entry.date}">${esc(dateLabel(entry.date, { month: "short", day: "numeric" }))}</time><span class="calendar-dot ${entry.kind}" aria-hidden="true"></span><span><strong>${esc(entry.title)}</strong><small>${esc(entry.detail)}</small></span><span class="muted">Open ↗</span></button>`,
            )
            .join("")
        : '<div class="empty-state"><strong>Room in your agenda.</strong><p>Select a day below and add your next task, session, or note.</p></div>';
      canvas.innerHTML += `<label class="agenda-date">Jump to date<input type="date" id="agendaDate" value="${selected}" required></label>`;
      const jump = /** @type {HTMLInputElement} */ ($("#agendaDate"));
      jump.onchange = () => {
        if (jump.validity.valid) {
          selected = jump.value;
          anchor = selected;
          refresh();
        }
      };
    } else {
      canvas.innerHTML = `<div class="calendar-weekdays" aria-hidden="true">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => `<span>${day}</span>`).join("")}</div><div class="calendar-grid">${days
        .map((date) => {
          const items = entries.filter((entry) => entry.date === date);
          return `<div class="calendar-cell ${date.slice(0, 7) !== anchor.slice(0, 7) ? "outside" : ""} ${date === selected ? "selected" : ""} ${date === localDate(new Date()) ? "is-today" : ""}"><button class="calendar-date" data-calendar-date="${date}" aria-pressed="${date === selected}" aria-label="${esc(dateLabel(date))}, ${items.length} entries"><time datetime="${date}">${Number(date.slice(-2))}</time><span class="calendar-count">${items.length || ""}</span></button><div class="calendar-cell-events">${items
            .slice(0, mode === "week" ? 8 : 2)
            .map(
              (entry) =>
                `<button class="calendar-chip ${entry.kind}" data-calendar-open="${entry.key}" title="${esc(entry.title)}">${esc(entry.title)}</button>`,
            )
            .join(
              "",
            )}${items.length > (mode === "week" ? 8 : 2) ? `<small class="muted">+${items.length - (mode === "week" ? 8 : 2)} more</small>` : ""}</div></div>`;
        })
        .join("")}</div>`;
    }
    $("#calendarSelected").textContent = dateLabel(selected);
    const todays = entries.filter((entry) => entry.date === selected);
    $("#calendarDayEntries").innerHTML = todays.length
      ? todays
          .map(
            (entry) =>
              `<div class="calendar-entry"><button class="ghost-entry" data-calendar-open="${entry.key}"><span class="calendar-dot ${entry.kind}" aria-hidden="true"></span><span><strong>${esc(entry.title)}</strong><small>${esc(entry.detail)}</small></span></button><form class="reschedule-form" data-reschedule="${entry.key}"><label class="sr-only" for="reschedule-${entry.key}">New date for ${esc(entry.title)}</label><input id="reschedule-${entry.key}" name="date" type="date" value="${entry.date}" required><button class="text-btn" type="submit">Move</button></form></div>`,
          )
          .join("")
      : '<p class="calendar-empty muted">Nothing scheduled. Choose an action above to start.</p>';
    root.querySelectorAll("[data-calendar-date]").forEach((button) =>
      button.addEventListener("click", () => {
        selected =
          /** @type {HTMLElement} */ (button).dataset.calendarDate || selected;
        refresh();
        /** @type {HTMLElement|null} */ (
          root.querySelector(`[data-calendar-date="${selected}"]`)
        )?.focus({ preventScroll: true });
      }),
    );
    root.querySelectorAll("[data-calendar-open]").forEach((button) =>
      button.addEventListener("click", () => {
        const entry = entries.find(
          (item) =>
            item.key ===
            /** @type {HTMLElement} */ (button).dataset.calendarOpen,
        );
        if (entry) open(entry.kind, entry.id);
      }),
    );
    root.querySelectorAll("[data-reschedule]").forEach((form) =>
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          const entry = entries.find(
            (item) =>
              item.key === /** @type {HTMLElement} */ (form).dataset.reschedule,
          );
          if (!entry) return;
          const date = String(
            new FormData(/** @type {HTMLFormElement} */ (form)).get("date"),
          );
          reschedule(getState(), entry, date);
          selected = date;
          anchor = date;
          await save();
          refresh();
          $("#calendarStatus").textContent = "Date updated.";
        } catch (error) {
          $("#calendarStatus").textContent = String(error);
        }
      }),
    );
  }
  root.querySelectorAll("[data-calendar-mode]").forEach((button) =>
    button.addEventListener("click", () => {
      mode =
        /** @type {HTMLElement} */ (button).dataset.calendarMode || "month";
      root.querySelectorAll("[data-calendar-mode]").forEach((item) => {
        const active = item === button;
        item.setAttribute("aria-pressed", String(active));
        item.classList.toggle("selected", active);
      });
      refresh();
    }),
  );
  root.querySelectorAll("[data-source]").forEach((input) =>
    input.addEventListener("change", () => {
      const field = /** @type {HTMLInputElement} */ (input);
      if (field.checked) sources.add(field.dataset.source || "");
      else sources.delete(field.dataset.source || "");
      refresh();
    }),
  );
  for (const [id, direction] of [
    ["calendarPrev", -1],
    ["calendarNext", 1],
  ])
    $(`#${id}`).onclick = () => {
      anchor =
        mode === "month"
          ? addMonths(anchor, Number(direction))
          : addDays(anchor, Number(direction) * (mode === "week" ? 7 : 30));
      selected = anchor;
      refresh();
    };
  $("#calendarToday").onclick = () => {
    selected = anchor = localDate(new Date());
    refresh();
  };
  root
    .querySelectorAll("[data-calendar-create]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        create(
          /** @type {HTMLElement} */ (button).dataset.calendarCreate || "tasks",
          selected,
        ),
      ),
    );
  return { refresh };
}
