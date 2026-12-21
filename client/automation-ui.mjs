import {
  EXERCISES,
  automationContext,
  createAutomation,
  httpProvider,
} from "./automation.mjs";
import { escapeHTML as esc } from "../domain.mjs";
/** @param {{getState:()=>import('../domain.mjs').State,getWorkspace:()=>string,getNoteKey:()=>number|null|undefined,insertNote:(body:string)=>void}} options */
export function mountAutomation({
  getState,
  getWorkspace,
  getNoteKey,
  insertNote,
}) {
  const automation = createAutomation();
  const $ = (/** @type {string} */ selector) =>
    /** @type {HTMLElement} */ (document.querySelector(selector));
  const input = (/** @type {string} */ selector) =>
    /** @type {HTMLInputElement} */ ($(selector));
  $("#automationSettings").innerHTML =
    `<div class="card-head"><div><p class="muted">AUTOMATION / OPTIONAL</p><h3>Useful suggestions. Your choice.</h3></div><span class="pill" id="providerLabel">Local</span></div><p class="muted">Local templates work offline and send nothing. Connected suggestions send recent task titles, training details, and up to four note excerpts only when you request them. Always review before applying.</p><div class="form-grid"><label class="platform-field">Provider<select id="automationProvider"><option value="local">Local / offline</option><option value="proxy">Deployment proxy</option><option value="byok">Bring your own provider</option></select></label><label class="platform-field">Provider endpoint<input id="providerEndpoint" type="url" placeholder="https://your-provider.example/suggest" autocomplete="off"></label></div><label class="platform-field">API key (this tab only)<input id="providerKey" type="password" autocomplete="off" placeholder="Optional bearer token"></label><div class="action-row"><button class="secondary-btn" id="configureProvider">Use provider</button><button class="text-btn" id="clearProvider">Clear connection</button></div><p class="muted" id="providerStatus" role="status">No API key is stored in browser storage, backups, or source code. A connected endpoint must implement the Taskflow suggestion contract.</p>`;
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
  const noteRoot = $("#noteAutomation");
  noteRoot.innerHTML = `<div class="action-row"><button class="secondary-btn" id="suggestNotes">Suggest note additions</button><span class="muted automation-source" id="noteSuggestionStatus" role="status">Local templates ready</span></div><div id="noteSuggestions" aria-label="Note suggestion drafts"></div>`;
  let noteController = new AbortController();
  $("#suggestNotes").onclick = async () => {
    noteController.abort();
    noteController = new AbortController();
    const signal = noteController.signal;
    const workspace = getWorkspace(),
      key = getNoteKey();
    /** @type {HTMLButtonElement} */ ($("#suggestNotes")).disabled = true;
    $("#noteSuggestionStatus").textContent = "Drafting suggestions…";
    noteRoot.setAttribute("aria-busy", "true");
    try {
      const { result, source } = await automation.suggest(
        "notes",
        automationContext(getState()),
        signal,
      );
      if (
        signal.aborted ||
        workspace !== getWorkspace() ||
        key !== getNoteKey()
      )
        return;
      $("#noteSuggestionStatus").textContent = source;
      $("#noteSuggestions").replaceChildren(
        ...(result.notes || []).map(
          (/** @type {{title:string,body:string}} */ note) => {
            const card = document.createElement("article");
            card.className = "suggestion-card";
            const title = document.createElement("h4");
            title.textContent = note.title;
            const body = document.createElement("p");
            body.textContent = note.body;
            const actions = document.createElement("div");
            actions.className = "action-row";
            const insert = document.createElement("button");
            insert.type = "button";
            insert.className = "text-btn";
            insert.textContent = "Insert draft";
            const dismiss = document.createElement("button");
            dismiss.type = "button";
            dismiss.className = "text-btn";
            dismiss.textContent = "Dismiss";
            insert.onclick = () => {
              if (workspace !== getWorkspace() || key !== getNoteKey()) return;
              insertNote(note.body);
              card.remove();
              $("#noteSuggestionStatus").textContent =
                "Draft inserted · review and save your note.";
              input("#noteBody").focus();
            };
            dismiss.onclick = () => {
              card.remove();
              $("#noteSuggestionStatus").textContent = "Draft dismissed.";
              $("#suggestNotes").focus();
            };
            actions.append(insert, dismiss);
            card.append(title, body, actions);
            return card;
          },
        ),
      );
    } catch (error) {
      if (!signal.aborted)
        $("#noteSuggestionStatus").textContent =
          `Suggestions unavailable: ${String(error)}`;
    } finally {
      if (!signal.aborted) {
        /** @type {HTMLButtonElement} */ ($("#suggestNotes")).disabled = false;
        noteRoot.removeAttribute("aria-busy");
      }
    }
  };
  const builder = $("#exerciseBuilder");
  builder.innerHTML = `<div class="builder-heading"><div><h4>Exercise plan</h4><p class="muted">Optional · weight in kg · RPE from 1–10</p></div><button class="text-btn" type="button" id="suggestWorkout">Suggest exercises</button></div><div class="exercise-picker"><label class="platform-field">Exercise<select id="exercisePicker">${[
    "Lower body",
    "Upper body",
    "Core",
    "Mobility",
  ]
    .map(
      (group) =>
        `<optgroup label="${group}">${EXERCISES.filter(
          (item) => item.group === group,
        )
          .map((item) => `<option>${esc(item.name)}</option>`)
          .join("")}</optgroup>`,
    )
    .join(
      "",
    )}</select></label><button type="button" class="secondary-btn" id="addExercise">Add exercise</button></div><div id="exerciseRows"></div><p class="muted automation-source" id="workoutSuggestionStatus" role="status">Build your own plan or start with a suggestion. Adapt it to your ability.</p><div id="workoutSuggestions"></div>`;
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
        $("#addExercise").focus();
      }),
    );
  }
  $("#addExercise").onclick = () => {
    if (exercises.length >= 50) return;
    exercises.push({
      name: input("#exercisePicker").value,
      sets: 3,
      reps: 8,
      weight: 0,
      rpe: 6,
    });
    renderExercises();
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
      exercises = structuredClone(next);
      renderExercises();
      $("#workoutSuggestions").replaceChildren();
      /** @type {HTMLButtonElement} */ ($("#suggestWorkout")).disabled = false;
      $("#workoutSuggestionStatus").textContent =
        "Build your own plan or start with a suggestion. Adapt it to your ability.";
      builder.removeAttribute("aria-busy");
    },
    resetNotes() {
      noteController.abort();
      $("#noteSuggestions").replaceChildren();
      /** @type {HTMLButtonElement} */ ($("#suggestNotes")).disabled = false;
      $("#noteSuggestionStatus").textContent = "Local templates ready";
      noteRoot.removeAttribute("aria-busy");
    },
  };
}
