import { migrateArchive, toCSV, canUse } from "./platform.mjs";
/** @param {string} name @param {string} content @param {string} type */
export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** @param {{store:ReturnType<typeof import('../storage.mjs').createStore>,getState:()=>import('../domain.mjs').State,onSwitch:()=>Promise<void>,save:()=>Promise<boolean>}} options */
export function mountPlatform({ store, getState, onSwitch, save }) {
  const root = document.querySelector("#platformSettings");
  if (!(root instanceof HTMLElement))
    throw new Error("Missing workspace settings");
  root.innerHTML = `<div class="card-head"><div><p class="muted">ACCOUNT / WORKSPACE</p><h3>Your workspace, your data.</h3></div><span class="pill" id="planLabel">Free · local</span></div>
    <p class="muted" id="accountStatus">Local mode works without an account. Checking connected services…</p>
    <div class="form-grid"><label>Workspace<select id="workspacePicker"></select></label><label>Workspace name<input id="workspaceName" maxlength="80" required></label></div>
    <div class="action-row"><button class="secondary-btn" id="renameWorkspace">Rename</button><button class="secondary-btn" id="createWorkspace">Create workspace</button></div>
    <div class="setting-row"><div><strong>Backup & portability</strong><p class="muted">JSON includes every workspace. CSV exports the active workspace. Keep a backup before changing devices.</p></div></div>
    <div class="action-row"><button class="secondary-btn" id="exportJSON">Export JSON</button><label class="sr-only" for="csvCollection">CSV collection</label><select id="csvCollection"><option value="tasks">Tasks</option><option value="workouts">Workouts</option><option value="notes">Notes</option></select><button class="secondary-btn" id="exportCSV">Export CSV</button></div>
    <label class="import-label">Restore JSON backup<input type="file" id="importJSON" accept="application/json,.json"></label><div id="importPreview" role="status"></div><button class="secondary-btn" id="restoreBackup" hidden>Restore reviewed backup</button>
    <div class="setting-row"><div><strong>Streak preferences</strong><p class="muted">Freeze days bridge gaps in each streak. Only an actual log today lights your flame.</p></div></div>
    <div class="form-grid"><label>Activity timezone<input id="activityTimezone" placeholder="Asia/Manila"></label><label>Freeze days per streak<select id="freezeDays"><option value="0">None</option><option value="1">1 day</option><option value="2">2 days</option></select></label></div><button class="secondary-btn" id="savePreferences">Save preferences</button>
    <div id="conflictPanel" class="feedback-panel" hidden><strong>Two versions need review.</strong><p>Export a JSON backup to inspect both copies. Choosing a version keeps the other in a recovery backup on this device.</p><p id="conflictKeys"></p><div class="action-row"><button class="secondary-btn" id="keepLocal">Keep this device</button><button class="secondary-btn" id="useRemote">Use synced version</button></div></div>
    <p class="muted" id="platformMessage" role="status"></p>`;
  const input = (/** @type {string} */ id) =>
    /** @type {HTMLInputElement} */ (root.querySelector(`#${id}`));
  const element = (/** @type {string} */ id) =>
    /** @type {HTMLElement} */ (root.querySelector(`#${id}`));
  const message = (/** @type {string} */ text) =>
    (element("platformMessage").textContent = text);
  const picker = /** @type {HTMLSelectElement} */ (element("workspacePicker"));
  function refresh() {
    const name =
      store.workspaces.find(
        (/** @type {{id:string}} */ w) => w.id === store.activeId,
      )?.name || "Workspace";
    document.querySelectorAll("[data-workspace-name]").forEach((element) => {
      element.textContent = name;
      element.setAttribute("title", name);
    });
    if (document.activeElement !== picker) {
      picker.replaceChildren(
        ...store.workspaces.map(
          (/** @type {{id:string,name:string}} */ workspace) =>
            new Option(workspace.name, workspace.id),
        ),
      );
      picker.value = store.activeId;
    }
    if (document.activeElement !== input("workspaceName"))
      input("workspaceName").value =
        store.workspaces.find(
          (/** @type {{id:string}} */ w) => w.id === store.activeId,
        )?.name || "";
    const preferences = getState().preferences;
    if (document.activeElement !== input("activityTimezone"))
      input("activityTimezone").value =
        preferences?.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone;
    input("freezeDays").value = String(preferences?.freezes || 0);
    element("conflictPanel").hidden = !store.conflict;
    element("conflictKeys").textContent = store.conflict?.keys.join(", ") || "";
  }
  picker.onchange = async () => {
    store.switchWorkspace(picker.value);
    await onSwitch();
    refresh();
    message("Workspace switched.");
  };
  element("createWorkspace").onclick = async () => {
    try {
      store.createWorkspace(input("workspaceName").value);
      await onSwitch();
      refresh();
      message("New local workspace created.");
    } catch (error) {
      message(String(error));
    }
  };
  element("renameWorkspace").onclick = () => {
    try {
      store.rename(input("workspaceName").value);
      refresh();
      message("Workspace renamed.");
    } catch (error) {
      message(String(error));
    }
  };
  element("exportJSON").onclick = () =>
    download("taskflow-backup.json", store.export(), "application/json");
  element("exportCSV").onclick = () => {
    const collection = /** @type {'tasks'|'workouts'|'notes'} */ (
      input("csvCollection").value
    );
    const rows = getState()[collection];
    if (!rows.length) {
      message("Nothing to export in this collection yet.");
      return;
    }
    download(
      `taskflow-${collection}.csv`,
      toCSV(rows),
      "text/csv;charset=utf-8",
    );
  };
  /** @type {ReturnType<typeof migrateArchive>|null} */ let reviewed = null;
  input("importJSON").onchange = async () => {
    reviewed = null;
    element("restoreBackup").hidden = true;
    try {
      const file = input("importJSON").files?.[0];
      if (!file) return;
      if (file.size > 10000000) throw new Error("Backup exceeds 10 MB");
      reviewed = migrateArchive(JSON.parse(await file.text()));
      element("importPreview").textContent =
        `Ready to restore ${reviewed.workspaces.length} workspace(s), ${reviewed.workspaces.reduce((/** @type {number} */ count, /** @type {any} */ w) => count + w.state.tasks.length + w.state.notes.length + w.state.workouts.length, 0)} records. This replaces the current workspace list; a recovery snapshot will be saved.`;
      element("restoreBackup").hidden = false;
    } catch (error) {
      element("importPreview").textContent = String(error);
    }
  };
  element("restoreBackup").onclick = async () => {
    if (
      !reviewed ||
      !confirm(
        "Restore the reviewed backup and replace the current workspace list? Export first if you need a separate copy.",
      )
    )
      return;
    try {
      store.import(reviewed);
      reviewed = null;
      element("restoreBackup").hidden = true;
      await onSwitch();
      await save();
      refresh();
      message("Backup restored.");
    } catch (error) {
      message(String(error));
    }
  };
  element("savePreferences").onclick = async () => {
    try {
      const timezone = input("activityTimezone").value.trim();
      new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
      getState().preferences = {
        timezone,
        freezes: Number(input("freezeDays").value),
      };
      await save();
      message("Streak preferences saved.");
    } catch {
      message("Enter a valid IANA timezone, such as Asia/Manila.");
    }
  };
  for (const [id, choice] of [
    ["keepLocal", "local"],
    ["useRemote", "remote"],
  ])
    element(id).onclick = async () => {
      try {
        await store.resolve(/** @type {'local'|'remote'} */ (choice));
        await onSwitch();
        refresh();
        message("Conflict resolved. A recovery copy is retained.");
      } catch (error) {
        message(String(error));
      }
    };
  fetch("/api/session", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : Promise.reject()))
    .then((session) => {
      element("planLabel").textContent =
        `${session.plan || "free"} · ${session.mode || "connected"}`;
      element("accountStatus").textContent = session.authenticated
        ? `Connected account · cloud sync ${canUse("cloud-sync", session) ? "available" : "requires Pro or Team"}. Workspace access is verified by the server.`
        : "Local account · no sign-in required. SQLite mirrors this browser on localhost. Cloud auth, workspace membership, and billing entitlements connect through the deployment adapter.";
    })
    .catch(() => {
      element("accountStatus").textContent =
        "Local / offline mode · no account required. Your records stay on this device.";
    });
  refresh();
  return { refresh };
}
