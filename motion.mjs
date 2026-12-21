/** Presentation only: no state writes, timers, or persistence hooks. */
export function createMotion() {
  const root = document.documentElement;
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const surfaces = ".card, .stat-card, .task-row, .workout-log, .note-tile";
  /** @type {HTMLElement | null} */
  let hovered = null;
  /** @type {HTMLElement | null} */
  let painted = null;
  let pointerX = 0;
  let pointerY = 0;
  let frame = 0;
  let rangeDirty = true;
  let scrollRange = 0;

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function paint() {
    frame = 0;
    // Read phase. No style writes precede geometry reads in this frame.
    if (rangeDirty) {
      scrollRange = Math.max(0, root.scrollHeight - innerHeight);
      rangeDirty = false;
    }
    const progress = scrollRange
      ? Math.min(1, Math.max(0, scrollY / scrollRange))
      : 0;
    const target =
      !preference.matches && finePointer.matches && hovered?.isConnected
        ? hovered
        : null;
    const bounds = target?.getBoundingClientRect();
    // Write phase. Pointer events only update coordinates and request this frame.
    root.style.setProperty("--reading-progress", String(progress));
    if (painted !== target) painted?.removeAttribute("data-sheen-active");
    if (target && bounds) {
      target.style.setProperty(
        "--sheen-x",
        `${Math.round(pointerX - bounds.left)}px`,
      );
      target.style.setProperty(
        "--sheen-y",
        `${Math.round(pointerY - bounds.top)}px`,
      );
      target.setAttribute("data-sheen-active", "");
    }
    painted = target;
  }
  function clearPointer() {
    hovered = null;
    schedule();
  }
  document.addEventListener(
    "pointermove",
    (event) => {
      if (
        event.pointerType === "touch" ||
        preference.matches ||
        !finePointer.matches
      )
        return;
      hovered =
        event.target instanceof Element ? event.target.closest(surfaces) : null;
      pointerX = event.clientX;
      pointerY = event.clientY;
      schedule();
    },
    { passive: true },
  );
  document.addEventListener(
    "pointerout",
    (event) => {
      if (!event.relatedTarget) clearPointer();
    },
    { passive: true },
  );
  window.addEventListener("blur", clearPointer);
  window.addEventListener("scroll", clearPointer, { passive: true });
  function invalidate() {
    rangeDirty = true;
    schedule();
  }
  window.addEventListener("resize", invalidate, { passive: true });
  const resize = new ResizeObserver(invalidate);
  resize.observe(document.body);
  function updatePreference() {
    root.dataset.motion = preference.matches ? "reduced" : "full";
    clearPointer();
  }
  preference.addEventListener("change", updatePreference);
  finePointer.addEventListener("change", clearPointer);
  function refresh() {
    document
      .querySelectorAll(surfaces)
      .forEach((element) => element.setAttribute("data-sheen", ""));
    invalidate();
  }
  updatePreference();
  refresh();
  return { refresh };
}
