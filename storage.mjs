import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  emptyState,
  migrateArchive,
  validateState,
  mergeStates,
} from "./client/platform.mjs";
/** @typedef {import('./domain.mjs').State} State */
/** Local writes are optimistic. Remote adapters implement read/write with revision CAS. */
export function httpAdapter(base = "/api/workspaces", accountId = "local") {
  return {
    async read(/** @type {string} */ id) {
      const response = await fetch(`${base}/${encodeURIComponent(id)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: { "X-Taskflow-Account": accountId },
      });
      if (!response.ok) throw new Error("Workspace unavailable");
      return response.json();
    },
    async write(
      /** @type {string} */ id,
      /** @type {State} */ state,
      /** @type {number} */ revision,
    ) {
      const response = await fetch(`${base}/${encodeURIComponent(id)}`, {
        method: "PUT",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          "X-Taskflow-Account": accountId,
        },
        body: JSON.stringify({
          schemaVersion: SCHEMA_VERSION,
          state,
          revision,
        }),
      });
      const result = await response.json();
      if (
        response.status === 409 &&
        result.state &&
        Number.isSafeInteger(result.revision)
      )
        return { conflict: result };
      if (!response.ok) throw new Error(result.error || "Sync failed");
      return result;
    },
  };
}
/** @param {(message:string)=>void} notify @param {{storage?:Storage,adapter?:ReturnType<typeof httpAdapter>|null,accountId?:string}} [options] */
export function createStore(notify, options = {}) {
  const accountId = options.accountId || "local";
  const storageKey =
    accountId === "local"
      ? STORAGE_KEY
      : `${STORAGE_KEY}-${encodeURIComponent(accountId)}`;
  /** @type {Storage|undefined} */ let storage;
  let blocked = false;
  /** @type {any} */ let archive = migrateArchive(emptyState());
  let warning = "";
  try {
    storage = options.storage || localStorage;
    const current = storage.getItem(storageKey);
    const legacy =
      accountId === "local" ? storage.getItem("taskflow-data-v1") : null;
    if (current || legacy) {
      archive = migrateArchive(JSON.parse(current || legacy || "null"));
      if (!current && legacy) {
        storage.setItem("taskflow-data-v1-migration-backup", legacy);
        archive.workspaces[0].pending =
          storage.getItem("taskflow-data-v1-pending") === "true";
      }
    }
  } catch (error) {
    blocked = true;
    warning = `Storage recovery needed: ${error instanceof Error ? error.message : "unreadable backup"}. Export before resetting.`;
  }
  let adapter =
    options.adapter === undefined
      ? httpAdapter("/api/workspaces", accountId)
      : options.adapter;
  let queue = Promise.resolve(false);
  let epoch = 0;
  const current = () =>
    archive.workspaces.find(
      (/** @type {any} */ item) => item.id === archive.activeWorkspaceId,
    );
  function checkpoint() {
    if (blocked) {
      notify(warning);
      return false;
    }
    try {
      storage?.setItem(storageKey, JSON.stringify(archive));
      return true;
    } catch {
      notify("Storage full or unavailable · export a backup before closing");
      return false;
    }
  }
  /** @param {any} workspace */
  async function sync(workspace, attempts = 0) {
    if (attempts > 3) {
      notify("Workspace is changing elsewhere · retry sync when ready");
      return false;
    }
    if (!adapter || blocked || workspace.conflict) return false;
    try {
      const snapshot = structuredClone(workspace.state);
      const result = await adapter.write(
        workspace.id,
        snapshot,
        workspace.revision,
      );
      if (result.conflict) {
        const remote = result.conflict;
        const merge = mergeStates(
          workspace.base || emptyState(),
          workspace.state,
          validateState(remote.state),
        );
        workspace.revision = remote.revision;
        workspace.base = remote.state;
        if (merge.conflicts.length) {
          workspace.conflict = { remote: remote.state, keys: merge.conflicts };
          checkpoint();
          notify(
            "Sync conflict · review in Settings. Both copies are preserved.",
          );
          return false;
        }
        // Preserve live object identity used by the current view.
        Object.assign(workspace.state, merge.state);
        checkpoint();
        return sync(workspace, attempts + 1);
      }
      workspace.revision = result.revision;
      workspace.base = snapshot;
      workspace.pending =
        JSON.stringify(workspace.state) !== JSON.stringify(snapshot);
      checkpoint();
      notify(
        workspace.pending
          ? "Saved on this device · sync pending"
          : "Saved to your workspace",
      );
      return true;
    } catch {
      notify("Saved on this device · sync pending");
      return false;
    }
  }
  /** Stage each edit locally before debounced network sync. @param {State} state */
  function stage(state) {
    if (blocked) {
      notify(warning);
      return false;
    }
    validateState(state);
    const workspace = current();
    workspace.state = state;
    workspace.pending = true;
    return checkpoint();
  }
  /** @param {State} state */
  function persist(state) {
    const workspace = current();
    if (!stage(state)) return Promise.resolve(false);
    notify("Saved on this device · sync pending");
    queue = queue.then(() => sync(workspace)).catch(() => false);
    return queue;
  }
  /** @returns {Promise<State>} */
  async function load() {
    const workspace = current(),
      generation = epoch;
    if (blocked) {
      notify(warning);
      return workspace.state;
    }
    if (!adapter) {
      notify("Local mode · saved on this device");
      return workspace.state;
    }
    try {
      const remote = await adapter.read(workspace.id);
      const state = validateState(remote.state);
      if (generation !== epoch) return current().state;
      if (workspace.pending) {
        queue = queue.then(() => sync(workspace));
        await queue;
      } else {
        workspace.state = state;
        workspace.base = structuredClone(state);
        workspace.revision = remote.revision;
        checkpoint();
        notify("Saved to your workspace");
      }
    } catch {
      notify("Using this device · offline");
    }
    return current().state;
  }
  return {
    get cached() {
      return /** @type {State} */ (current().state);
    },
    get workspaces() {
      return archive.workspaces.map((/** @type {any} */ w) => ({
        id: w.id,
        name: w.name,
      }));
    },
    get activeId() {
      return archive.activeWorkspaceId;
    },
    get conflict() {
      return current().conflict;
    },
    get blocked() {
      return blocked;
    },
    persist,
    stage,
    load,
    setAdapter(/** @type {ReturnType<typeof httpAdapter>|null} */ next) {
      adapter = next;
    },
    switchWorkspace(/** @type {string} */ id) {
      if (!archive.workspaces.some((/** @type {any} */ w) => w.id === id))
        throw new Error("Workspace not found");
      epoch++;
      archive.activeWorkspaceId = id;
      checkpoint();
      return current().state;
    },
    createWorkspace(/** @type {string} */ name) {
      if (!name.trim()) throw new Error("Enter a workspace name");
      const id = `ws-${crypto.randomUUID()}`;
      archive.workspaces.push({
        id,
        name: name.trim().slice(0, 80),
        state: emptyState(),
        revision: 0,
        pending: true,
      });
      return this.switchWorkspace(id);
    },
    rename(/** @type {string} */ name) {
      if (!name.trim()) throw new Error("Enter a workspace name");
      current().name = name.trim().slice(0, 80);
      checkpoint();
    },
    export() {
      return blocked
        ? JSON.stringify(
            {
              recovery: true,
              raw:
                storage?.getItem(storageKey) ||
                storage?.getItem("taskflow-data-v1"),
              warning,
            },
            null,
            2,
          )
        : JSON.stringify(
            { ...archive, exportedAt: new Date().toISOString() },
            null,
            2,
          );
    },
    import(/** @type {any} */ value) {
      if (blocked) throw new Error(warning);
      const next = migrateArchive(value);
      // A restorable pre-import snapshot is mandatory before replacing anything.
      storage?.setItem(`${storageKey}-before-import`, JSON.stringify(archive));
      for (const workspace of next.workspaces) {
        workspace.pending = true;
        workspace.revision = 0;
        delete workspace.base;
        delete workspace.conflict;
      }
      const previous = archive;
      archive = next;
      epoch++;
      if (!checkpoint()) {
        archive = previous;
        throw new Error(
          "Restore could not be saved. The previous workspace is still active.",
        );
      }
      return current().state;
    },
    resolve(/** @type {'local'|'remote'} */ choice) {
      const workspace = current();
      if (!workspace.conflict) return;
      storage?.setItem(
        `${storageKey}-before-conflict`,
        JSON.stringify(workspace),
      );
      if (choice === "remote") workspace.state = workspace.conflict.remote;
      delete workspace.conflict;
      workspace.pending = true;
      checkpoint();
      return persist(workspace.state);
    },
  };
}
