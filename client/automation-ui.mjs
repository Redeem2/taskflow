import { findExercises } from "./exercises.mjs";
import {
  automationContext,
  createAutomation,
  httpProvider,
} from "./automation.mjs";
import { escapeHTML as esc } from "../domain.mjs";
/** @param {{getState:()=>import('../domain.mjs').State,getWorkspace:()=>string}} options */
export function mountAutomation({ getState, getWorkspace }) {
  const automation = createAutomation();
  const $ = (/** @type {string} */ selector) =>
    /** @type {HTMLElement} */ (document.querySelector(selector));
  const input = (/** @type {string} */ selector) =>
    /** @type {HTMLInputElement} */ ($(selector));
  $("#automationSettings").innerHTML =
    `<div class="card-head"><div><p class="muted">AUTOMATION / OPTIONAL</p><h3>Useful suggestions. Your choice.</h3></div><span class="pill" id="providerLabel">Local</span></div><p class="muted">Local templates work offline and send nothing. Connected suggestions send recent task titles and training details only when you request them. Always review before applying.</p><div class="form-grid"><label class="platform-field">Provider<select id="automationProvider"><option value="local">Local / offline</option><option value="proxy">Deployment proxy</option><option value="byok">Bring your own provider</option></select></label><label class="platform-field">Provider endpoint<input id="providerEndpoint" type="url" placeholder="HTTPS endpoint URL" autocomplete="off"></label></div><label class="platform-field">API key (this tab only)<input id="providerKey" type="password" autocomplete="off" placeholder="Optional bearer token"></label><div class="action-row"><button class="secondary-btn" id="configureProvider">Use provider</button><button class="text-btn" id="clearProvider">Clear connection</button></div><p class="muted" id="providerStatus" role="status">No API key is stored in browser storage, backups, or source code. A connected endpoint must implement the Taskflow suggestion contract.</p>`;
  $("#configureProvider").onclick = () => {
    try {
      const mode = input("#automationProvider").value;
      const endpoint =
        mode === "proxy"
          ? new URL("api/automation/suggest", document.baseURI).href
          : input("#providerEndpoint").value;
      automation.configure(
        mode === "local"
          ? null
          : httpProvider({
              endpoint,
              key: mode === "byok" ? input("#providerKey").value : "",
            }),
      );
      input("#providerKey").value = "";
      $("#providerLabel").textContent =
        mode === "local" ? "Local" : mode === "proxy" ? "Server proxy" : "BYOK";
      $("#providerStatus").textContent =
        mode === "local"
          ? "Local templates active · no data sent."
          : "Connection set for this tab. Suggestions fall back to local templates if unavailable. Review results before applying.";
    } catch (error) {
      $("#providerStatus").textContent = String(error);
    }
  };
  $("#clearProvider").onclick = () => {
    automation.configure(null);
    input("#automationProvider").value = "local";
    input("#providerKey").value = "";
    input("#providerEndpoint").value = "";
    $("#providerLabel").textContent = "Local";
    $("#providerStatus").textContent =
      "Connection and in-memory credential cleared.";
  };
  const builder = $("#exerciseBuilder");
  builder.innerHTML = `<div class="builder-heading"><div><h4>Exercise plan</h4><p class="muted">Optional · weight in kg · RPE from 1–10</p></div><button class="text-btn" type="button" id="suggestWorkout">Suggest exercises</button></div><div class="exercise-search"><label class="platform-field" for="exerciseSearch">Find an exercise<input id="exerciseSearch" type="search" autocomplete="off" placeholder="Search exercises" aria-controls="exerciseMatches" aria-describedby="exerciseSearchStatus"></label><p class="muted automation-source" id="exerciseSearchStatus" role="status">Type to see matching exercises.</p><div id="exerciseMatches" class="exercise-matches" role="group" aria-label="Matching exercises"></div></div><div id="exerciseRows"></div><p class="muted automation-source" id="workoutSuggestionStatus" role="status">Build your own plan or start with a suggestion. Adapt it to your ability.</p><div id="workoutSuggestions"></div>`;
  /** @type {import('../domain.mjs').Exercise[]} */ let exercises = [];
  let workoutController = new AbortController();
  const bounds = {
    sets: [1, 20, 1],
    reps: [1, 100, 1],
    weight: [0, 1000, 0.5],
    rpe: [1, 10, 0.5],
  };
  function renderExercises() {
    $("#exerciseRows").innerHTML = exercises
      .map(
        (exercise, index) =>
          `<fieldset class="exercise-row"><legend>${esc(exercise.name)}</legend><div class="exercise-presets" role="group" aria-label="Presets for ${esc(exercise.name)}">${[
            [3, 8],
            [3, 12],
            [5, 5],
          ]
            .map(
              ([sets, reps]) =>
                `<button class="text-btn" type="button" data-preset="${index}:${sets}:${reps}">${sets} × ${reps}</button>`,
            )
            .join(
              "",
            )}<button class="text-btn danger-btn" type="button" data-remove-exercise="${index}" aria-label="Remove ${esc(exercise.name)}">Remove</button></div><div class="prescription-grid">${Object.entries(
            bounds,
          )
            .map(
              ([key, [min, max, step]]) =>
                `<label>${key === "weight" ? "Weight (kg)" : key === "rpe" ? "RPE" : key === "sets" ? "Sets" : "Reps"}<span class="stepper"><button type="button" data-step="${index}:${key}:-1" aria-label="Decrease ${key} for ${esc(exercise.name)}">−</button><input type="number" data-exercise-index="${index}" data-exercise-field="${key}" min="${min}" max="${max}" step="${step}" value="${exercise[/** @type {keyof typeof bounds} */ (key)]}" required><button type="button" data-step="${index}:${key}:1" aria-label="Increase ${key} for ${esc(exercise.name)}">+</button></span></label>`,
            )
            .join("")}</div></fieldset>`,
      )
      .join("");
    builder.querySelectorAll("[data-exercise-field]").forEach((field) =>
      field.addEventListener("input", () => {
        const element = /** @type {HTMLInputElement} */ (field);
        const exercise = exercises[Number(element.dataset.exerciseIndex)];
        if (element.validity.valid)
          exercise[
            /** @type {keyof typeof bounds} */ (element.dataset.exerciseField)
          ] = Number(element.value);
      }),
    );
    builder.querySelectorAll("[data-step]").forEach((button) =>
      button.addEventListener("click", () => {
        const control = /** @type {HTMLElement} */ (button);
        const [index, key, direction] = (control.dataset.step || "").split(":");
        const field = builder.querySelector(
          `input[data-exercise-index="${index}"][data-exercise-field="${key}"]`,
        );
        if (!(field instanceof HTMLInputElement)) return;
        const [min, max, step] =
          bounds[/** @type {keyof typeof bounds} */ (key)];
        field.value = String(
          Math.min(
            max,
            Math.max(min, Number(field.value) + Number(direction) * step),
          ),
        );
        field.dispatchEvent(new Event("input"));
      }),
    );
    builder.querySelectorAll("[data-preset]").forEach((button) =>
      button.addEventListener("click", () => {
        const control = /** @type {HTMLElement} */ (button);
        const [index, sets, reps] = (control.dataset.preset || "")
          .split(":")
          .map(Number);
        Object.assign(exercises[index], { sets, reps });
        renderExercises();
        /** @type {HTMLElement|null} */ (
          builder.querySelector(`[data-preset="${index}:${sets}:${reps}"]`)
        )?.focus();
      }),
    );
    builder.querySelectorAll("[data-remove-exercise]").forEach((button) =>
      button.addEventListener("click", () => {
        exercises.splice(
          Number(/** @type {HTMLElement} */ (button).dataset.removeExercise),
          1,
        );
        renderExercises();
        input("#exerciseSearch").focus();
      }),
    );
  }
  function searchExercises() {
    const query = input("#exerciseSearch").value.trim().toLowerCase();
    const matches = findExercises(query);
    $("#exerciseSearchStatus").textContent = query
      ? `${matches.length} matching exercise${matches.length === 1 ? "" : "s"}${matches.length > 24 ? " · showing the first 24. Keep typing to narrow the results" : ". Select one to add it"}.`
      : "Type to see matching exercises.";
    $("#exerciseMatches").replaceChildren(
      ...matches.slice(0, 24).map((exercise) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "exercise-match";
        button.textContent = exercise.name;
        button.onclick = () => {
          if (exercises.length >= 50) return;
          exercises.push({
            name: exercise.name,
            sets: 3,
            reps: 8,
            weight: 0,
            rpe: 6,
          });
          renderExercises();
          input("#exerciseSearch").value = "";
          searchExercises();
          input("#exerciseSearch").focus();
          $("#exerciseSearchStatus").textContent =
            `${exercise.name} added. Type to find another exercise.`;
        };
        return button;
      }),
    );
  }
  input("#exerciseSearch").oninput = searchExercises;
  input("#exerciseSearch").onkeydown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      /** @type {HTMLElement|null} */ (
        $("#exerciseMatches").querySelector("button")
      )?.focus();
    }
    if (event.key === "Enter") {
      event.preventDefault();
      /** @type {HTMLElement|null} */ (
        $("#exerciseMatches").querySelector("button")
      )?.click();
    }
    if (event.key === "Escape" && input("#exerciseSearch").value) {
      event.preventDefault();
      event.stopPropagation();
      input("#exerciseSearch").value = "";
      searchExercises();
    }
  };
  $("#exerciseMatches").onkeydown = (event) => {
    if (
      !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)
    )
      return;
    const matches = Array.from(
      $("#exerciseMatches").querySelectorAll("button"),
    );
    const index = matches.indexOf(
      /** @type {HTMLButtonElement} */ (document.activeElement),
    );
    if (index < 0) return;
    event.preventDefault();
    matches[
      (index +
        (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1) +
        matches.length) %
        matches.length
    ].focus();
  };
  $("#suggestWorkout").onclick = async () => {
    workoutController.abort();
    workoutController = new AbortController();
    const signal = workoutController.signal,
      workspace = getWorkspace();
    /** @type {HTMLButtonElement} */ ($("#suggestWorkout")).disabled = true;
    $("#workoutSuggestionStatus").textContent = "Drafting an exercise plan…";
    builder.setAttribute("aria-busy", "true");
    try {
      const { result, source } = await automation.suggest(
        "workouts",
        {
          ...automationContext(getState()),
          workoutType: input("#workoutType").value,
        },
        signal,
      );
      if (signal.aborted || workspace !== getWorkspace()) return;
      $("#workoutSuggestionStatus").textContent =
        `${source} · select an exercise to apply it.`;
      $("#workoutSuggestions").replaceChildren(
        ...(result.exercises || []).map(
          (/** @type {import('../domain.mjs').Exercise} */ exercise) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "workout-suggestion";
            button.textContent = `+ ${exercise.name} · ${exercise.sets} × ${exercise.reps} · ${exercise.weight} kg · RPE ${exercise.rpe}`;
            button.onclick = () => {
              if (
                signal.aborted ||
                workspace !== getWorkspace() ||
                exercises.length >= 50
              )
                return;
              const existing = exercises.find(
                (item) => item.name === exercise.name,
              );
              if (existing) Object.assign(existing, exercise);
              else exercises.push(structuredClone(exercise));
              renderExercises();
              button.disabled = true;
              $("#workoutSuggestionStatus").textContent =
                `${exercise.name} applied. Adjust the prescription before saving.`;
            };
            return button;
          },
        ),
      );
    } catch (error) {
      if (!signal.aborted)
        $("#workoutSuggestionStatus").textContent = String(error);
    } finally {
      if (!signal.aborted) {
        /** @type {HTMLButtonElement} */ ($("#suggestWorkout")).disabled =
          false;
        builder.removeAttribute("aria-busy");
      }
    }
  };
  return {
    get exercises() {
      return structuredClone(exercises);
    },
    setWorkout(/** @type {import('../domain.mjs').Exercise[]} */ next = []) {
      workoutController.abort();
      input("#exerciseSearch").value = "";
      searchExercises();
      exercises = structuredClone(next);
      renderExercises();
      $("#workoutSuggestions").replaceChildren();
      /** @type {HTMLButtonElement} */ ($("#suggestWorkout")).disabled = false;
      $("#workoutSuggestionStatus").textContent =
        "Build your own plan or start with a suggestion. Adapt it to your ability.";
      builder.removeAttribute("aria-busy");
    },
  };
}
