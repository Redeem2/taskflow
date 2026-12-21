import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";

const empty = () => ({ tasks: [], workouts: [], notes: [], reminders: false });
const fixture = () => ({
  tasks: [
    {
      id: 1,
      title: "Finalize the project brief",
      date: "2026-12-21",
      priority: "high",
      done: false,
      reminder: "morning",
      repeat: "none",
    },
    {
      id: 2,
      title: "Review the next release",
      date: "2026-12-21",
      priority: "medium",
      done: false,
      reminder: "none",
      repeat: "none",
    },
    {
      id: 3,
      title: "Send design notes",
      date: "2026-12-21",
      priority: "low",
      done: true,
      reminder: "none",
      repeat: "none",
    },
    {
      id: 4,
      title: "Plan next week’s priorities",
      date: "2026-12-23",
      priority: "medium",
      done: false,
      reminder: "none",
      repeat: "none",
    },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: i + 10,
      title: `Previous task ${i + 1}`,
      date: `2026-12-${15 + Math.floor(i / 2)}`,
      priority: "low",
      done: i % 3 !== 0,
      reminder: "none",
      repeat: "none",
    })),
  ],
  workouts: [
    {
      id: 1,
      name: "Upper body strength",
      type: "Strength",
      duration: 45,
      date: "2026-12-21",
    },
    {
      id: 2,
      name: "Evening mobility",
      type: "Mobility",
      duration: 15,
      date: "2026-12-21",
    },
    {
      id: 3,
      name: "Easy 5K run",
      type: "Cardio",
      duration: 32,
      date: "2026-12-19",
    },
  ],
  notes: [
    {
      id: 1,
      title: "Weekly reflection",
      body: "Keep the important work visible. Leave space between the commitments.\n\nThis week: finish the brief, train consistently, and take a proper break.",
      date: "2026-12-21",
    },
    {
      id: 2,
      title: "Release checklist",
      body: "Confirm the final review.\nShare the release notes.\nSchedule the retrospective.",
      date: "2026-12-19",
    },
  ],
  reminders: false,
});

async function load(page, route = "home") {
  await page.goto(`/#/${route}`);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
}
async function assertNoOverflow(page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function reset(request, state) {
  const result = await request.put("/api/state", { data: state });
  expect(result.ok()).toBe(true);
}

test.beforeEach(async ({ page, request }) => {
  await reset(request, fixture());
  await request.put("/api/motivation", {
    data: { text: "Give the important work your clearest hour." },
  });
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+08:00"));
  page.taskflowErrors = [];
  page.on("pageerror", (error) => page.taskflowErrors.push(error.message));
});
test.afterEach(async ({ page }) => {
  expect(page.taskflowErrors).toEqual([]);
});

test("all main views render without overflow or axe violations", async ({
  page,
}, testInfo) => {
  for (const [index, route] of ["home", "tasks", "train", "notes"].entries()) {
    await load(page, route);
    await assertNoOverflow(page);
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({
      path: `artifacts/after/${testInfo.project.name}/0${index + 1}-${route}.png`,
      fullPage: true,
    });
  }
  if (testInfo.project.name === "mobile") {
    await expect(page.locator(".bottom-nav a")).toHaveCount(5);
    const boxes = await page.locator(".bottom-nav a").evaluateAll((elements) =>
      elements.map((element) => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right, bottom: r.bottom };
      }),
    );
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right);
    await expect(page.locator(".bottom-nav b")).toHaveCount(0);
  } else {
    await load(page);
    const pulse = await page.locator(".progress-card").boundingBox();
    const timeline = await page.locator(".timeline-card").boundingBox();
    const moving = await page.locator(".task-card").boundingBox();
    const training = await page.locator(".workout-card").boundingBox();
    expect(pulse.y).toBe(timeline.y);
    expect(moving.y).toBe(training.y);
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(
      page.getByRole("button", { name: "Expand sidebar" }),
    ).toHaveAttribute("aria-expanded", "false");
    await page.reload();
    await expect(page.locator(".app-shell")).toHaveClass(/rail/);
  }
});

test("empty views share clear actions and truthful zero-workout copy", async ({
  page,
  request,
}, testInfo) => {
  await reset(request, empty());
  for (const route of ["home", "tasks", "train", "notes"]) {
    await load(page, route);
    await expect(
      page.locator(".view.active .empty-state").first(),
    ).toBeVisible();
    await assertNoOverflow(page);
    await page.screenshot({
      path: `artifacts/after/${testInfo.project.name}/empty-${route}.png`,
      fullPage: true,
    });
  }
  await load(page);
  await expect(page.locator("#workoutRing")).toHaveText("0/4");
  await expect(page.locator("#trainingTitle")).toHaveText(
    "Your week starts here.",
  );
  await expect(page.locator("#homeGoal")).toHaveAttribute("value", "0");
  await page
    .locator("#timelineList")
    .getByRole("button", { name: "Add a task" })
    .click();
  await expect(page.getByRole("dialog", { name: "Add a task" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#taskModal")).not.toBeVisible();
});

test("task creation, keyboard completion, recurrence, filters, editing and deletion persist", async ({
  page,
  request,
}) => {
  await reset(request, empty());
  await load(page, "tasks");
  await page.getByRole("button", { name: "New task", exact: true }).click();
  const literal = "<img src=x onerror=alert(1)> Review";
  await page.getByRole("textbox", { name: "Task name" }).fill(literal);
  await page
    .getByRole("combobox", { name: "Repeat", exact: true })
    .selectOption("weekly");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  const checkbox = page.getByRole("checkbox", { name: literal, exact: true });
  await expect(checkbox).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#fullTaskList img")).toHaveCount(0);
  await checkbox.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("checkbox", { name: literal, exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByRole("checkbox", { name: literal, exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("#fullTaskList [role=checkbox]")).toHaveCount(2);
  await page.locator("#fullTaskList [data-edit-task]").first().click();
  await page
    .getByRole("textbox", { name: "Task name" })
    .fill("Updated project brief");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator("#fullTaskList")).toContainText(
    "Updated project brief",
  );
  await page.locator("#fullTaskList [data-delete-task]").first().click();
  await expect(page.locator("#taskCount")).toHaveText("1 task");
  await expect
    .poll(
      async () => (await (await request.get("/api/state")).json()).tasks.length,
    )
    .toBe(1);
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("#fullTaskList [role=checkbox]")).toHaveCount(1);
});

test("workout create edit delete and weekly boundaries update both views", async ({
  page,
  request,
}) => {
  const state = empty();
  state.workouts = [
    {
      id: 1,
      name: "Last Sunday",
      type: "Cardio",
      duration: 90,
      date: "2026-12-20",
    },
  ];
  await reset(request, state);
  await load(page, "train");
  await expect(page.locator("#workoutBig")).toHaveText("0");
  await expect(page.locator("#sessionCount")).toHaveText("1 session");
  await expect(page.locator("#workoutGoalCopy")).toContainText("first session");
  await page.getByRole("button", { name: "Log workout", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Workout name" })
    .fill("Strength session");
  await page.getByLabel("Duration (minutes)", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Save workout", exact: true }).click();
  await expect(page.locator("#workoutModal")).toBeVisible();
  await page.getByLabel("Duration (minutes)", { exact: true }).fill("45");
  await page.getByRole("button", { name: "Save workout", exact: true }).click();
  await expect(page.locator("#workoutBig")).toHaveText("1");
  await page
    .getByRole("button", { name: "Edit Strength session", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Workout name" })
    .fill("Strength, revised");
  await page.getByLabel("Duration (minutes)", { exact: true }).fill("60");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator("#workoutBig")).toHaveText("1");
  await expect(page.locator("#workoutList")).toContainText("60 min");
  await load(page);
  await expect(page.locator("#focusStat")).toHaveText("60 min");
  await expect(page.locator("#trainingDetail")).toContainText(
    "3 more sessions",
  );
  await load(page, "train");
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Delete Strength, revised", exact: true })
    .click();
  await expect(page.locator("#workoutBig")).toHaveText("0");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).workouts.length,
    )
    .toBe(1);
});

test("notes autosave safely and retain keyboard selection and save shortcut", async ({
  page,
  request,
}) => {
  await load(page, "notes");
  const second = page.getByRole("button", { name: /Release checklist/ });
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("textbox", { name: "Note title", exact: true })
    .fill("A draft <script>");
  await page
    .getByRole("textbox", { name: "Note content", exact: true })
    .fill("Keep this while switching notes.");
  await expect(page.locator("#noteStatus")).toContainText(
    /Saved|saved|syncing/,
  );
  await page.getByRole("button", { name: /Weekly reflection/ }).click();
  await page.getByRole("button", { name: /A draft <script>/ }).click();
  await expect(
    page.getByRole("textbox", { name: "Note title", exact: true }),
  ).toHaveValue("A draft <script>");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.locator("#noteStatus")).toHaveText(
    "Saved to your workspace",
  );
  await expect(page.locator("#notesList")).toContainText("A draft <script>");
  await expect(page.locator("#notesList script")).toHaveCount(0);
  const notes = (await (await request.get("/api/state")).json()).notes;
  expect(notes.find((note) => note.id === 2).title).toBe("A draft <script>");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Note title", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("textbox", { name: "Note title", exact: true })
    .fill("One more thought");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.locator("#notesList .note-tile")).toHaveCount(3);
});

test("navigation, history, skip link and reduced motion work without saving state", async ({
  page,
}) => {
  let writes = 0;
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api/workspaces/local") &&
      request.method() === "PUT"
    )
      writes++;
  });
  await load(page, "tasks");
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
  expect(
    await page
      .locator(".skip-link")
      .evaluate((element) => getComputedStyle(element).outlineStyle),
  ).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(page.locator("#pageTitle")).toBeFocused();
  await expect(page).toHaveURL(/#\/tasks$/);
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await page.getByLabel("Filter tasks by priority").selectOption("high");
  const nav = page.viewportSize().width > 800 ? ".nav-list" : ".bottom-nav";
  await page.locator(`${nav} a[href="#/notes"]`).click();
  await expect(page.locator("#pageTitle")).toBeFocused();
  await page.locator("#notesList .note-tile").last().click();
  await page.goBack();
  await expect(page.locator("#tasksView")).toBeVisible();
  await page.goForward();
  await expect(page.locator("#notesView")).toBeVisible();
  expect(writes).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await load(page);
  expect(
    await page
      .locator(".bar")
      .first()
      .evaluate((element) => getComputedStyle(element).animationName),
  ).toBe("none");
  expect(
    await page
      .locator("#quickAddBtn")
      .evaluate((element) => getComputedStyle(element).transitionDuration),
  ).toBe("0s");
  await page.goto("/#/missing");
  await expect(page).toHaveURL(/#\/home$/);
});

test("long entries fit at narrow mobile and tablet widths", async ({
  page,
  request,
}) => {
  const state = fixture();
  state.tasks[0].title = "AnUnbrokenTaskTitle".repeat(12);
  state.workouts[0].name = "AnUnbrokenWorkoutName".repeat(12);
  state.notes[0].title = "AnUnbrokenNoteTitle".repeat(12);
  state.notes[0].body = "AnUnbrokenNoteBody".repeat(30);
  await reset(request, state);
  for (const width of [320, 375, 800, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["home", "tasks", "train", "notes"]) {
      await load(page, route);
      await assertNoOverflow(page);
      await expect(
        page.getByRole("link", { name: "Workspace settings" }),
      ).toBeVisible();
      if (width <= 800 && route === "tasks") {
        const edges = await page
          .locator("#fullTaskList .task-row")
          .evaluateAll((rows) =>
            rows.map((row) => ({
              row: row.getBoundingClientRect().right,
              actions: row
                .querySelector(".task-actions")
                .getBoundingClientRect().right,
            })),
          );
        for (const edge of edges)
          expect(Math.abs(edge.row - edge.actions)).toBeLessThan(1);
      }
    }
  }
});

test("offline shell restores local state and syncs queued changes on reconnect", async ({
  page,
  context,
  request,
}) => {
  await reset(request, empty());
  await load(page, "tasks");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Task name" })
    .fill("Created offline");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(page.locator("#fullTaskList")).toContainText("Created offline");
  await page.reload();
  await expect(page.locator("#fullTaskList")).toContainText("Created offline");
  await page.goto("/#/train");
  await page.getByRole("button", { name: "Log workout", exact: true }).click();
  await page.locator("#exerciseSearch").fill("pullups");
  await expect(
    page.getByRole("button", { name: "Pull-up", exact: true }),
  ).toBeVisible();
  await page.locator("#workoutModal [data-close]").click();
  await context.setOffline(false);
  // Installed Chrome on macOS 12 does not emit online after an offline reload.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect
    .poll(
      async () => (await (await request.get("/api/state")).json()).tasks.length,
    )
    .toBe(1);
  await expect(page.locator("#appStatus")).toHaveText(
    "Saved to your workspace",
  );
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const requests = await Promise.all(
      keys.map(async (key) =>
        (await (await caches.open(key)).keys()).map(
          (request) => new URL(request.url).pathname,
        ),
      ),
    );
    return requests.flat();
  });
  expect(cached.some((path) => path.startsWith("/api/"))).toBe(false);
  expect(cached).toContain("/styles.css");
  expect(cached).toContain("/motion.mjs");
  expect(cached).toContain("/client/exercises.mjs");
  expect(cached).toContain("/textures/grain.png");
  expect(cached).toContain("/public/favicon.svg");
  expect(cached).toContain("/public/brand/tf-crimson.svg");
  expect(cached).toContain("/public/brand/tf-bone.svg");
  expect(cached).toContain("/public/brand/tf-mono.svg");
  expect(cached).toContain("/public/icons/icon-maskable-512.png");
});

test("rapid changes are serialized and goal completion stays capped", async ({
  page,
  request,
}) => {
  const state = fixture();
  state.workouts = Array.from({ length: 5 }, (_, index) => ({
    id: index + 1,
    name: `Session ${index + 1}`,
    date: "2026-12-21",
    type: "Strength",
    duration: 20,
  }));
  await reset(request, state);
  await page.route("**/api/workspaces/local", async (route) => {
    if (route.request().method() === "PUT")
      await new Promise((resolve) => setTimeout(resolve, 80));
    await route.continue();
  });
  await load(page, "tasks");
  await page
    .getByRole("checkbox", { name: "Finalize the project brief", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Review the next release", exact: true })
    .click();
  await expect
    .poll(async () => {
      const state = await (await request.get("/api/state")).json();
      return state.tasks.filter((task) => [1, 2].includes(task.id) && task.done)
        .length;
    })
    .toBe(2);
  await load(page);
  await expect(page.locator("#trainingTitle")).toHaveText(
    "Weekly goal complete.",
  );
  await expect(page.locator("#trainingDetail")).toContainText("5 sessions");
  await expect(page.locator("#homeGoal")).toHaveAttribute("value", "4");
  await expect(page.locator("#workoutRing")).toHaveText("5/4");
});

await mkdir("artifacts", { recursive: true });

test("reading progress and pointer highlights follow the page and motion preference", async ({
  page,
}, testInfo) => {
  await load(page);
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        Number(
          document.documentElement.style.getPropertyValue("--reading-progress"),
        ),
      ),
    )
    .toBeCloseTo(1, 2);
  const nav = testInfo.project.name === "mobile" ? ".bottom-nav" : ".nav-list";
  await page.locator(`${nav} a[href="#/tasks"]`).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Number(
          document.documentElement.style.getPropertyValue("--reading-progress"),
        ),
      ),
    )
    .toBe(0);
  const row = page.locator("#fullTaskList .task-row").first();
  const box = await row.boundingBox();
  await page.mouse.move(box.x + 12, box.y + 12);
  if (testInfo.project.name === "desktop") {
    await expect(row).toHaveAttribute("data-sheen-active", "");
    expect(
      await row.evaluate(
        (element) => getComputedStyle(element, "::after").pointerEvents,
      ),
    ).toBe("none");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(row).not.toHaveAttribute("data-sheen-active");
  } else {
    await expect(row).not.toHaveAttribute("data-sheen-active");
  }
});

test("metric transitions preserve final accessible values and retained chart bars", async ({
  page,
}) => {
  await load(page);
  const typography = await page.locator("#workoutBig").evaluate((element) => ({
    display: getComputedStyle(element).fontSize,
    number: getComputedStyle(element.querySelector(".counter-number")).fontSize,
  }));
  expect(typography.number).toBe(typography.display);
  await page
    .locator(".bar")
    .first()
    .evaluate((element) => element.setAttribute("data-retained", "true"));
  await page
    .getByRole("button", { name: "Log a session", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Workout name" })
    .fill("Motion check");
  const update = await page.locator("#workoutForm").evaluate((form) => {
    form.requestSubmit();
    const counter = document.querySelector("#workoutStat");
    return {
      number: counter.querySelector(".counter-number").textContent,
      previousHidden: counter
        .querySelector(".counter-previous")
        ?.getAttribute("aria-hidden"),
      progress: document.querySelector("#homeGoal").value,
      animated:
        counter.querySelector(".counter-number").getAnimations().length > 0,
    };
  });
  expect(update).toEqual({
    number: "3",
    previousHidden: "true",
    progress: 3,
    animated: true,
  });
  await expect(page.locator("#workoutStat")).toHaveText("3 / 4");
  await expect(page.locator(".bar").first()).toHaveAttribute(
    "data-retained",
    "true",
  );
  await expect(page.locator("#homeGoalFill")).toHaveCSS(
    "transform",
    "matrix(0.75, 0, 0, 1, 0, 0)",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((animation) => animation.playState === "running").length,
    ),
  ).toBe(0);
  await page
    .getByRole("button", { name: "Log a session", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Workout name" })
    .fill("Reduced motion check");
  const reduced = await page.locator("#workoutForm").evaluate((form) => {
    form.requestSubmit();
    return {
      previous: document.querySelectorAll(".counter-previous").length,
      animations: document
        .getAnimations()
        .filter((animation) => animation.playState === "running").length,
      count: document.querySelector("#workoutStat").textContent,
    };
  });
  expect(reduced).toEqual({ previous: 0, animations: 0, count: "4 / 4" });
});

test("editorial surfaces share tokens and reveal rules without blocking input", async ({
  page,
}) => {
  await load(page);
  const appearance = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const grain = getComputedStyle(document.body, "::before");
    return {
      canvas: root.getPropertyValue("--bg-canvas").trim(),
      surface: root.getPropertyValue("--bg-surface").trim(),
      primary: root.getPropertyValue("--text-primary").trim(),
      muted: root.getPropertyValue("--text-muted").trim(),
      accent: root.getPropertyValue("--text-accent").trim(),
      grain: grain.backgroundImage,
      pointer: grain.pointerEvents,
      opacity: Number(grain.opacity),
    };
  });
  expect(appearance).toMatchObject({
    canvas: "#090809",
    surface: "#120e10",
    primary: "#f5f2f2",
    muted: "#a39a9d",
    accent: "#f43f5e",
    pointer: "none",
  });
  expect(appearance.grain).toContain("grain.png");
  expect(appearance.opacity).toBeLessThan(0.05);
  await page.locator(".workout-card .card-head").scrollIntoViewIfNeeded();
  await expect(page.locator(".workout-card .card-head")).toHaveAttribute(
    "data-revealed",
    "",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator(".workout-card .card-head")
      .evaluate(
        (element) => getComputedStyle(element, "::after").transitionDuration,
      ),
  ).toBe("0s");
  await load(page, "notes");
  await expect(page.locator("#notesView .section-index")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await page
    .getByRole("textbox", { name: "Note content", exact: true })
    .fill("The grain does not capture input.");
  await expect(
    page.getByRole("textbox", { name: "Note content", exact: true }),
  ).toHaveValue("The grain does not capture input.");
});

test("mobile dock stays above embedded badges and clears the notes editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, "notes");
  const initialSave = await page.locator("#saveNoteBtn").boundingBox();
  const initialDock = await page.locator(".bottom-nav").boundingBox();
  expect(initialSave.y + initialSave.height).toBeLessThan(initialDock.y - 8);
  await page.evaluate(() => {
    const badge = document.createElement("iframe");
    badge.title = "Embedded host badge";
    badge.srcdoc = "<p>Host badge</p>";
    badge.style.cssText =
      "position:fixed;bottom:0;right:0;width:180px;height:96px;z-index:2147483647;border:0;background:#eee;";
    document.body.append(badge);
  });
  await expect
    .poll(() =>
      page
        .locator(".bottom-nav")
        .evaluate((element) => element.matches(":popover-open")),
    )
    .toBe(true);
  for (const route of ["home", "tasks", "train", "notes"]) {
    const link = page.locator(`.bottom-nav a[href="#/${route}"]`);
    const clear = await link.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return (
        document
          .elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          ?.closest("a") === element
      );
    });
    expect(clear).toBe(true);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`#/${route}$`));
  }
  await page
    .getByRole("textbox", { name: "Note content", exact: true })
    .fill("Still editable with a host badge.");
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const save = await page.locator("#saveNoteBtn").boundingBox();
  const dock = await page.locator(".bottom-nav").boundingBox();
  expect(save.y + save.height).toBeLessThan(dock.y - 8);
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.locator("#noteStatus")).toHaveText(
    "Saved to your workspace",
  );
  await page.locator('.bottom-nav a[href="#/tasks"]').click();
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await expect(page.locator(".bottom-nav")).not.toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".bottom-nav")).toBeVisible();
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(page.locator(".bottom-nav")).not.toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.locator(".bottom-nav")).toBeVisible();
  await assertNoOverflow(page);
});

test("modal exits preserve fields, prevent duplicate submits and restore keyboard focus", async ({
  page,
  request,
}) => {
  await load(page, "tasks");
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Task name" })
    .fill("One animated submission");
  const exit = await page.locator("#taskForm").evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
    const dialog = form.closest("dialog");
    return {
      open: dialog.open,
      phase: dialog.dataset.dialogPhase,
      inert: dialog.inert,
      name: form.querySelector("#taskName").value,
    };
  });
  expect(exit).toEqual({
    open: true,
    phase: "closing",
    inert: true,
    name: "One animated submission",
  });
  await expect(page.locator("#taskModal")).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "New task", exact: true }),
  ).toBeFocused();
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).tasks.filter(
          (task) => task.title === "One animated submission",
        ).length,
    )
    .toBe(1);
  await page
    .getByRole("button", { name: "Edit One animated submission", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Task name" })
    .fill("Edited through a transition");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator("#taskModal")).not.toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Edit Edited through a transition",
      exact: true,
    }),
  ).toBeFocused();
  await page.evaluate(() => {
    document.querySelector("#addTaskBtn").click();
    document.querySelector("#taskModal [data-close]").click();
    document.querySelector("#addTaskBtn").click();
  });
  await page.waitForFunction(() => {
    const dialog = document.querySelector("#taskModal");
    return dialog.open && !dialog.dataset.dialogPhase;
  });
  await expect(page.locator("#taskModal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#taskModal")).not.toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await page.evaluate(() => {
    document.querySelector("#addTaskBtn").click();
    const dialog = document.querySelector("#taskModal");
    const animations = dialog.getAnimations().length;
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    return { open: dialog.open, inert: dialog.inert, animations };
  });
  expect(reduced).toEqual({ open: false, inert: false, animations: 0 });
});
