import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const empty = () => ({ tasks: [], workouts: [], notes: [], reminders: false });
const fixture = () => ({
  ...empty(),
  tasks: [
    {
      id: 1,
      title: "Ship the proposal",
      date: "2026-12-21",
      priority: "high",
      done: false,
      reminder: "none",
    },
  ],
  workouts: [
    {
      id: 2,
      name: "Strength session",
      date: "2026-12-20",
      duration: 40,
      type: "Strength",
    },
  ],
  notes: [
    {
      id: 3,
      title: "Pinned reflection",
      body: "Reflect",
      date: "2026-12-21",
      pinned: true,
    },
    {
      id: 4,
      title: "Private undated draft",
      body: "Not on calendar",
      date: "2026-12-21",
    },
  ],
});
async function load(page, route = "home") {
  await page.goto(`/#/${route}`);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
}
test.beforeEach(async ({ page, request }) => {
  await request.put("/api/state", { data: fixture() });
  await page.clock.setFixedTime(new Date("2026-12-21T04:00:00Z"));
  page.on("pageerror", (error) => {
    throw error;
  });
});
test("workspace switching isolates records, preserves note drafts and exports complete backups", async ({
  page,
}) => {
  await load(page, "notes");
  await page.locator("#noteBody").fill("Unsaved original workspace text");
  await page.goto("/#/settings");
  await expect(page.locator("#workspacePicker")).toHaveValue("local");
  await page.locator("#workspaceName").fill("Studio");
  await page
    .getByRole("button", { name: "Create workspace", exact: true })
    .click();
  await expect(page.locator("#platformMessage")).toHaveText(
    "New local workspace created.",
  );
  await page.goto("/#/tasks");
  await expect(page.locator("#taskCount")).toHaveText("0 tasks");
  await page.goto("/#/settings");
  await page.locator("#workspacePicker").selectOption("local");
  await expect(page.locator("#platformMessage")).toHaveText(
    "Workspace switched.",
  );
  await page.goto("/#/notes");
  await expect(page.locator("#noteBody")).toHaveValue(
    "Unsaved original workspace text",
  );
  await page.goto("/#/settings");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON", exact: true }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const backup = JSON.parse(Buffer.concat(chunks).toString());
  expect(backup.schemaVersion).toBe(2);
  expect(backup.workspaces).toHaveLength(2);
  expect(
    backup.workspaces.find((w) => w.id === "local").state.tasks[0].title,
  ).toBe("Ship the proposal");
});
test("calendar filters and modes share source records and rescheduling updates tasks", async ({
  page,
  request,
}, testInfo) => {
  await load(page, "calendar");
  await expect(page.locator(".calendar-cell")).toHaveCount(42);
  await expect(page.locator("#calendarDayEntries")).toContainText(
    "Ship the proposal",
  );
  await expect(page.locator("#calendarDayEntries")).toContainText(
    "Pinned reflection",
  );
  await expect(page.locator("#calendarDayEntries")).not.toContainText(
    "Private undated draft",
  );
  await page.locator('[data-reschedule="task-1"] input').fill("2026-12-23");
  await page.locator('[data-reschedule="task-1"] button').click();
  await expect(page.locator("#calendarStatus")).toHaveText("Date updated.");
  expect((await (await request.get("/api/state")).json()).tasks[0].date).toBe(
    "2026-12-23",
  );
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator(".calendar-cell")).toHaveCount(7);
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  await expect(page.locator(".calendar-agenda-row")).toHaveCount(1);
  await page.getByLabel("Tasks", { exact: true }).uncheck();
  await expect(page.locator(".calendar-agenda-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.locator("#taskDate")).toHaveValue("2026-12-21");
  await page.locator("#taskModal [data-close]").click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: `artifacts/platform-calendar-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
test("flame lights on actual completion and extinguishes after undo without a qualifying log", async ({
  page,
  request,
}) => {
  await request.put("/api/state", {
    data: { ...empty(), tasks: fixture().tasks },
  });
  await load(page, "tasks");
  await expect(page.locator("#headerStreak")).not.toHaveClass(/lit/);
  await expect(page.locator(".icon-flame")).toHaveCSS("mask-size", "contain");
  await page
    .getByRole("checkbox", { name: "Ship the proposal", exact: true })
    .click();
  await expect(page.locator("#headerStreak")).toHaveClass(/lit/);
  await expect(page.locator("#headerStreakCount")).toHaveText("1");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).tasks[0].completedAt,
    )
    .toBeTruthy();
  await page
    .getByRole("checkbox", { name: "Ship the proposal", exact: true })
    .click();
  await expect(page.locator("#headerStreak")).not.toHaveClass(/lit/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".icon-flame")).toHaveCSS("animation-name", "none");
});
test("notes autosave immediately across reload without scheduling or suggestions", async ({
  page,
  request,
}, testInfo) => {
  await request.put("/api/state", { data: empty() });
  await load(page, "notes");
  await expect(
    page.getByRole("button", { name: "Suggest note additions", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("#noteCalendarDate")).toHaveCount(0);
  await page.locator("#noteTitle").fill("Today’s plan");
  await page.locator("#noteBody").fill("This is saved as I type.");
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#noteBody")).toHaveValue(
    "This is saved as I type.",
  );
  await expect
    .poll(
      async () => (await (await request.get("/api/state")).json()).notes.length,
    )
    .toBe(1);
  const note = (await (await request.get("/api/state")).json()).notes[0];
  expect(note.calendarDate).toBeUndefined();
  expect(note.pinned).toBeUndefined();
  await expect(page.locator("#headerStreak")).toHaveClass(/lit/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: `artifacts/platform-notes-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/#/calendar");
  await expect(page.locator("#calendarDayEntries")).not.toContainText(
    "Today’s plan",
  );
});
test("structured workout presets steppers and suggested exercises persist through reload", async ({
  page,
  request,
}, testInfo) => {
  await request.put("/api/state", { data: empty() });
  await load(page, "train");
  await page.getByRole("button", { name: "Log workout", exact: true }).click();
  await page.locator("#workoutName").fill("Structured strength");
  await page.locator("#exerciseSearch").fill("p");
  await expect(page.locator("#exercisePicker")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Push-up", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#exerciseSearch")).toHaveAttribute(
    "placeholder",
    "Search exercises",
  );
  const firstMatch = await page
    .locator(".exercise-match")
    .first()
    .textContent();
  await page.locator("#exerciseSearch").press("ArrowDown");
  await expect(page.locator(".exercise-match").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#workoutModal")).toBeVisible();
  await expect(page.locator(".exercise-row legend")).toHaveText(firstMatch);
  await page
    .getByRole("button", { name: `Remove ${firstMatch}`, exact: true })
    .click();
  await page.locator("#exerciseSearch").fill("goblet");
  await page.getByRole("button", { name: "Goblet squat", exact: true }).click();
  await page.getByRole("button", { name: "3 × 12", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Increase sets for Goblet squat",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", {
      name: "Increase weight for Goblet squat",
      exact: true,
    })
    .click();
  await expect(page.locator('input[data-exercise-field="sets"]')).toHaveValue(
    "4",
  );
  await expect(page.locator('input[data-exercise-field="reps"]')).toHaveValue(
    "12",
  );
  await page
    .getByRole("button", { name: "Suggest exercises", exact: true })
    .click();
  await expect(page.locator(".workout-suggestion")).toHaveCount(3);
  await page.locator(".workout-suggestion").nth(1).click();
  await expect(page.locator(".exercise-row")).toHaveCount(2);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: `artifacts/platform-builder-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save workout", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).workouts.length,
    )
    .toBe(1);
  await page.reload();
  await page
    .getByRole("button", { name: "Edit Structured strength", exact: true })
    .click();
  await expect(page.locator(".exercise-row")).toHaveCount(2);
  await expect(
    page.locator('input[data-exercise-field="sets"]').first(),
  ).toHaveValue("4");
  await expect(
    page.locator('input[data-exercise-field="weight"]').first(),
  ).toHaveValue("0.5");
});
test("API validates revisions account boundary and malformed data without destructive writes", async ({
  request,
}) => {
  const headers = { "X-Taskflow-Account": "local" };
  const before = await (
    await request.get("/api/workspaces/local", { headers })
  ).json();
  const denied = await request.put("/api/workspaces/local", {
    headers: { "X-Taskflow-Account": "another" },
    data: { schemaVersion: 2, revision: before.revision, state: empty() },
  });
  expect(denied.status()).toBe(409);
  const stale = await request.put("/api/workspaces/local", {
    headers,
    data: { schemaVersion: 2, revision: before.revision - 1, state: empty() },
  });
  expect(stale.status()).toBe(409);
  const bad = await request.put("/api/workspaces/local", {
    headers,
    data: {
      schemaVersion: 2,
      revision: before.revision,
      state: { ...empty(), tasks: [{ id: 1 }] },
    },
  });
  expect(bad.status()).toBe(400);
  expect(
    (await (await request.get("/api/workspaces/local", { headers })).json())
      .revision,
  ).toBe(before.revision);
});

test("workspace settings remain accessible at narrow widths and reject unsafe imports", async ({
  page,
}, testInfo) => {
  await load(page, "settings");
  await expect(
    page.getByRole("link", { name: "Workspace settings", exact: true }),
  ).toBeVisible();
  for (const width of [320, testInfo.project.name === "mobile" ? 390 : 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page
    .locator("#importJSON")
    .setInputFiles({
      name: "future.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ schemaVersion: 999, workspaces: [] }),
      ),
    });
  await expect(page.locator("#importPreview")).toContainText(
    "Unsupported backup version",
  );
  await expect(page.locator("#restoreBackup")).toBeHidden();
  await expect(page.locator("#workspacePicker")).toHaveValue("local");
  await page.screenshot({
    path: `artifacts/platform-settings-${testInfo.project.name}.png`,
    fullPage: true,
  });
});
