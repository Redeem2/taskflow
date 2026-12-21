import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../storage.mjs";
import {
  emptyState,
  migrateArchive,
  mergeStates,
  validateState,
  toCSV,
  canUse,
  STORAGE_KEY,
} from "../client/platform.mjs";
const memory = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) || null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    key: (index) => [...map.keys()][index],
    get length() {
      return map.size;
    },
  };
};
const task = (id, title = "Task") => ({
  id,
  title,
  date: "2026-12-21",
  priority: "high",
  done: false,
  reminder: "none",
});
test("legacy migration makes a recovery copy and preserves records without fabricated completions", async () => {
  const storage = memory(),
    state = { ...emptyState(), tasks: [task(1)] };
  storage.setItem("taskflow-data-v1", JSON.stringify(state));
  const store = createStore(() => {}, { storage, adapter: null });
  assert.equal(store.cached.tasks[0].id, 1);
  assert.equal(store.cached.tasks[0].completedAt, undefined);
  assert.equal(
    storage.getItem("taskflow-data-v1-migration-backup"),
    JSON.stringify(state),
  );
  await store.persist(store.cached);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).schemaVersion, 2);
});
test("future schemas and malformed data are preserved and block destructive saves", async () => {
  for (const raw of [
    "{broken",
    JSON.stringify({ schemaVersion: 999, workspaces: [] }),
  ]) {
    const storage = memory();
    storage.setItem(STORAGE_KEY, raw);
    const store = createStore(() => {}, { storage, adapter: null });
    assert.equal(store.blocked, true);
    assert.equal(await store.persist(emptyState()), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
    assert.equal(JSON.parse(store.export()).raw, raw);
  }
  assert.throws(() =>
    migrateArchive({ ...emptyState(), tasks: [task(1), task(1)] }),
  );
  assert.throws(() =>
    validateState({
      ...emptyState(),
      workouts: [
        {
          id: 1,
          name: "Bad",
          duration: -1,
          date: "2026-12-21",
          type: "Strength",
        },
      ],
    }),
  );
});
test("optimistic data survives rejected remote writes and later reconnects", async () => {
  const storage = memory();
  let online = false,
    remote = { revision: 0, state: emptyState() };
  const adapter = {
    read: async () => structuredClone(remote),
    write: async (_id, state, revision) => {
      if (!online) throw new Error("offline");
      if (revision !== remote.revision)
        return { conflict: structuredClone(remote) };
      remote = { revision: revision + 1, state: structuredClone(state) };
      return structuredClone(remote);
    },
  };
  const store = createStore(() => {}, { storage, adapter });
  await store.load();
  store.cached.tasks.push(task(1));
  assert.equal(await store.persist(store.cached), false);
  assert.equal(
    JSON.parse(storage.getItem(STORAGE_KEY)).workspaces[0].state.tasks.length,
    1,
  );
  online = true;
  await store.load();
  assert.equal(remote.state.tasks.length, 1);
});
test("concurrent independent edits merge; edit/delete conflicts retain both versions", () => {
  const base = { ...emptyState(), tasks: [task(1), task(2)] };
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.tasks[0].title = "Ours";
  theirs.tasks[1].title = "Theirs";
  const merged = mergeStates(base, ours, theirs);
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(
    merged.state.tasks.map((t) => t.title),
    ["Ours", "Theirs"],
  );
  theirs.tasks = theirs.tasks.filter((t) => t.id !== 1);
  assert.deepEqual(mergeStates(base, ours, theirs).conflicts, ["tasks:1"]);
});
test("conflicts pause sync until explicit resolution; remote copy is backed up", async () => {
  const storage = memory();
  let remote = { revision: 1, state: { ...emptyState(), tasks: [task(1)] } };
  const adapter = {
    read: async () => structuredClone(remote),
    write: async (_id, state, revision) => {
      if (revision !== remote.revision)
        return { conflict: structuredClone(remote) };
      remote = { revision: revision + 1, state: structuredClone(state) };
      return structuredClone(remote);
    },
  };
  const store = createStore(() => {}, { storage, adapter });
  await store.load();
  store.cached.tasks[0].title = "Device";
  remote.state.tasks[0].title = "Other tab";
  remote.revision++;
  assert.equal(await store.persist(store.cached), false);
  assert.deepEqual(store.conflict.keys, ["tasks:1"]);
  assert.equal(store.cached.tasks[0].title, "Device");
  await store.resolve("local");
  assert.equal(remote.state.tasks[0].title, "Device");
  assert.ok(storage.getItem(`${STORAGE_KEY}-before-conflict`));
});
test("workspaces, account caches and import snapshots remain isolated", async () => {
  const storage = memory();
  const store = createStore(() => {}, { storage, adapter: null });
  store.cached.tasks.push(task(1));
  await store.persist(store.cached);
  store.createWorkspace("Second");
  assert.equal(store.cached.tasks.length, 0);
  store.switchWorkspace("local");
  assert.equal(store.cached.tasks.length, 1);
  const other = createStore(() => {}, {
    storage,
    adapter: null,
    accountId: "another-account",
  });
  assert.equal(other.cached.tasks.length, 0);
  await other.persist(other.cached);
  assert.ok(storage.getItem(`${STORAGE_KEY}-another-account`));
  const backup = store.export();
  store.import(migrateArchive(emptyState()));
  assert.ok(storage.getItem(`${STORAGE_KEY}-before-import`));
  assert.equal(JSON.parse(backup).workspaces.length, 2);
});
test("quota failure reports unsaved state and never pretends to sync", async () => {
  let writes = 0;
  const store = createStore(() => {}, {
    storage: {
      ...memory(),
      setItem() {
        throw new Error("quota");
      },
    },
    adapter: {
      read: async () => ({ revision: 0, state: emptyState() }),
      write: async () => {
        writes++;
        return { revision: 1 };
      },
    },
  });
  assert.equal(await store.persist(emptyState()), false);
  assert.equal(writes, 0);
});
test("entitlements require verified sessions; CSV neutralizes formulas and escapes content", () => {
  assert.equal(canUse("calendar"), true);
  assert.equal(canUse("cloud-sync", { plan: "pro" }), false);
  assert.equal(
    canUse("cloud-sync", { plan: "pro", authenticated: true }),
    true,
  );
  assert.equal(
    canUse("team-members", { plan: "pro", authenticated: true }),
    false,
  );
  const csv = toCSV([{ title: '=HYPERLINK("bad")', body: "Line 1\nLine 2" }]);
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")"'));
  assert.ok(csv.includes('"Line 1\nLine 2"'));
});

test("real-time staging persists synchronously without waiting on a remote provider", () => {
  const storage = memory();
  let writes = 0;
  const store = createStore(() => {}, {
    storage,
    adapter: {
      read: async () => ({ revision: 0, state: emptyState() }),
      write: async () => {
        writes++;
        return { revision: 1 };
      },
    },
  });
  store.cached.notes.push({
    id: 1,
    title: "Live",
    body: "Typed text",
    date: "2026-12-21",
  });
  assert.equal(store.stage(store.cached), true);
  assert.equal(
    JSON.parse(storage.getItem(STORAGE_KEY)).workspaces[0].state.notes[0].body,
    "Typed text",
  );
  assert.equal(writes, 0);
});
test("restore leaves the previous workspace active if final storage write fails", () => {
  const storage = memory();
  const originalSet = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === STORAGE_KEY) throw new Error("quota");
    originalSet(key, value);
  };
  const store = createStore(() => {}, { storage, adapter: null });
  store.cached.tasks.push(task(99));
  assert.throws(
    () => store.import(migrateArchive(emptyState())),
    /previous workspace/,
  );
  assert.equal(store.cached.tasks[0].id, 99);
  assert.ok(storage.getItem(`${STORAGE_KEY}-before-import`));
});
