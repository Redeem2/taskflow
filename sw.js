const CACHE = "taskflow-platform-v10-exercise-library";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./domain.mjs",
  "./storage.mjs",
  "./motion.mjs",
  "./client/platform.mjs",
  "./client/platform-ui.mjs",
  "./client/calendar.mjs",
  "./client/calendar-ui.mjs",
  "./client/streaks.mjs",
  "./client/automation.mjs",
  "./client/exercises.mjs",
  "./client/automation-ui.mjs",
  "./icons/flame.svg",
  "./icons/x.svg",
  "./manifest.json",
  "./public/favicon.svg",
  "./public/brand/tf-crimson.svg",
  "./public/brand/tf-bone.svg",
  "./public/brand/tf-mono.svg",
  "./public/icons/app-maskable.svg",
  "./public/icons/favicon-16.png",
  "./public/icons/favicon-32.png",
  "./public/icons/apple-touch-icon.png",
  "./public/icons/icon-192.png",
  "./public/icons/icon-512.png",
  "./public/icons/icon-maskable-512.png",
  "./textures/grain.png",
  "./icons/house.svg",
  "./icons/list-todo.svg",
  "./icons/dumbbell.svg",
  "./icons/notebook-pen.svg",
  "./icons/panel-left-close.svg",
  "./icons/panel-left-open.svg",
  "./icons/settings.svg",
  "./icons/bell.svg",
  "./icons/plus.svg",
  "./icons/arrow-right.svg",
  "./icons/check.svg",
  "./icons/circle-check.svg",
  "./icons/timer.svg",
  "./icons/calendar-days.svg",
  "./icons/activity.svg",
  "./public/icons/app.svg",
];
const shellPaths = new Set(
  SHELL.map((asset) => new URL(asset, self.location.href).pathname),
);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("taskflow-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (request.mode !== "navigate" && !shellPaths.has(url.pathname)) return;
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        const copy = response.clone();
        if (response.ok)
          event.waitUntil(
            caches
              .open(CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {}),
          );
        return response;
      } catch {
        const cached = await caches.match(request);
        return (
          cached ||
          (request.mode === "navigate"
            ? await caches.match("./index.html")
            : null) ||
          Response.error()
        );
      }
    })(),
  );
});
