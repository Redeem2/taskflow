/** @typedef {import('./domain.mjs').State} State */
const storageKey = "taskflow-data-v1";
const pendingKey = `${storageKey}-pending`;

/** @returns {State} */
const emptyState = () => ({
  tasks: [],
  workouts: [],
  notes: [],
  reminders: false,
});

/** @param {unknown} value @returns {value is State} */
function isState(value) {
  return (
    !!value &&
    typeof value === "object" &&
    "tasks" in value &&
    Array.isArray(value.tasks) &&
    "workouts" in value &&
    Array.isArray(value.workouts) &&
    "notes" in value &&
    Array.isArray(value.notes)
  );
}

/** Keep rendering read-only and serialize full-state writes. @param {(message:string)=>void} notify */
export function createStore(notify) {
  let cached = emptyState();
  let pending = false;
  let storageAvailable = true;
  let remoteAvailable = false;
  let revision = 0;
  let queue = Promise.resolve(false);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (isState(saved)) cached = saved;
    pending = localStorage.getItem(pendingKey) === "true";
  } catch {
    storageAvailable = false;
  }

  /** @param {State} state @param {boolean} dirty */
  function cache(state, dirty) {
    cached = state;
    pending = dirty;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      localStorage.setItem(pendingKey, String(dirty));
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
  }

  /** @param {State} state */
  function persist(state) {
    const snapshot = JSON.stringify(state);
    const version = ++revision;
    cache(state, true);
    notify(
      storageAvailable
        ? "Saved on this device · sync pending"
        : "Storage unavailable · keep this tab open",
    );
    if (!remoteAvailable) return Promise.resolve(false);
    queue = queue.then(async () => {
      try {
        const response = await fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: snapshot,
        });
        if (!response.ok) throw new Error("Save failed");
        if (version === revision) {
          cache(state, false);
          notify("Saved to your workspace");
        }
        return true;
      } catch {
        if (version === revision)
          notify(
            storageAvailable
              ? "Saved on this device · sync pending"
              : "Save failed · keep this tab open",
          );
        return false;
      }
    });
    return queue;
  }

  async function load() {
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error("Load failed");
      const serverState = await response.json();
      if (!isState(serverState)) throw new Error("Invalid state");
      remoteAvailable = true;
      if (pending) {
        await persist(cached);
      } else {
        cache(serverState, false);
        notify("Saved to your workspace");
      }
    } catch {
      remoteAvailable = false;
      notify(
        storageAvailable
          ? "Using this device · offline"
          : "Storage unavailable · keep this tab open",
      );
    }
    return cached;
  }

  return {
    get cached() {
      return cached;
    },
    persist,
    load,
  };
}
