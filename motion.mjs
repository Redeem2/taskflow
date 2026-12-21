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

  /** @type {Set<Animation>} */
  const animations = new Set();
  /** @type {Map<HTMLElement, {value:number, animations:Animation[]}>} */
  const counters = new Map();
  /** @type {WeakMap<HTMLElement, {value:number, from:number, animation:Animation|null}>} */
  const fills = new WeakMap();

  /** @param {HTMLElement} element @param {Keyframe[]} frames @param {number} [duration] */
  function animate(element, frames, duration = 180) {
    if (preference.matches || typeof element.animate !== "function")
      return null;
    const view = element.closest(".view");
    if (view && !view.classList.contains("active")) return null;
    const animation = element.animate(frames, {
      duration,
      easing: "cubic-bezier(.22, 1, .36, 1)",
    });
    animations.add(animation);
    animation.finished.then(
      () => animations.delete(animation),
      () => animations.delete(animation),
    );
    return animation;
  }

  /** Crossfade tabular figures; the new accessible value is final from the start.
   * @param {HTMLElement} element @param {number} value @param {string} [suffix] @param {boolean} [smallUnit]
   */
  function counter(element, value, suffix = "", smallUnit = false) {
    const previous = counters.get(element);
    if (previous?.value === value) return;
    previous?.animations.forEach((animation) => animation.finish());
    const oldValue =
      previous?.value ?? (Number.parseFloat(element.textContent || "0") || 0);
    const number = document.createElement("span");
    number.className = "counter-number";
    number.textContent = String(value);
    const unit = document.createElement("span");
    unit.className = smallUnit ? "stat-unit" : "counter-suffix";
    unit.textContent = suffix;
    element.classList.add("counter");
    element.dataset.value = String(value);
    element.replaceChildren(number, unit);
    const state = { value, animations: /** @type {Animation[]} */ ([]) };
    counters.set(element, state);
    if (oldValue === value || preference.matches) return;
    const incoming = animate(number, [
      { opacity: 0, transform: "translateY(4px)" },
      { opacity: 1, transform: "translateY(0)" },
    ]);
    if (!incoming) return;
    const old = document.createElement("span");
    old.className = "counter-previous";
    old.setAttribute("aria-hidden", "true");
    old.textContent = String(oldValue);
    element.append(old);
    const outgoing = animate(old, [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(-4px)" },
    ]);
    state.animations = outgoing ? [incoming, outgoing] : [incoming];
    const cleanup = () => old.remove();
    incoming.finished.then(cleanup, cleanup);
  }

  /** @param {HTMLElement} element @param {number} value @param {'x'|'y'} [axis] */
  function fill(element, value, axis = "x") {
    value = Math.min(1, Math.max(0, value));
    const previous = fills.get(element);
    if (previous?.value === value) return;
    const progress =
      previous?.animation?.effect?.getComputedTiming().progress ?? 1;
    const from =
      previous?.animation?.playState === "running"
        ? previous.from + (previous.value - previous.from) * progress
        : (previous?.value ?? 0);
    previous?.animation?.cancel();
    const transform = (amount = value) =>
      `scale${axis.toUpperCase()}(${amount})`;
    element.style.transform = transform();
    const animation =
      from !== value
        ? animate(
            element,
            [{ transform: transform(from) }, { transform: transform() }],
            240,
          )
        : null;
    fills.set(element, { value, from, animation });
  }

  const observedRules = new WeakSet();
  const rules =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              entry.target.setAttribute("data-revealed", "");
              rules?.unobserve(entry.target);
            });
          },
          { threshold: 0.15 },
        )
      : null;

  const dock = document.querySelector(".bottom-nav");
  const mobile = matchMedia("(max-width: 800px)");
  let hasPopover =
    dock instanceof HTMLElement && typeof dock.showPopover === "function";
  if (dock instanceof HTMLElement && hasPopover) dock.popover = "manual";
  function syncDock() {
    if (!(dock instanceof HTMLElement)) return;
    const modalOpen = !!document.querySelector("dialog[open]");
    dock.toggleAttribute("data-modal-open", modalOpen);
    if (!mobile.matches) root.style.setProperty("--dock-height", "0px");
    if (!hasPopover) return;
    try {
      const visible = dock.matches(":popover-open");
      if (mobile.matches && !modalOpen && !visible) dock.showPopover();
      else if ((!mobile.matches || modalOpen) && visible) dock.hidePopover();
    } catch {
      hasPopover = false;
      dock.removeAttribute("popover");
    }
  }
  if (dock instanceof HTMLElement) {
    new ResizeObserver((entries) => {
      const height = entries[0]?.borderBoxSize[0]?.blockSize;
      if (mobile.matches && height)
        root.style.setProperty("--dock-height", `${Math.ceil(height)}px`);
    }).observe(dock);
  }
  const dialogs = new MutationObserver(syncDock);
  document
    .querySelectorAll("dialog")
    .forEach((element) =>
      dialogs.observe(element, { attributes: true, attributeFilter: ["open"] }),
    );
  mobile.addEventListener("change", () => {
    root.style.removeProperty("--dock-height");
    syncDock();
    invalidate();
  });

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
    if (preference.matches)
      animations.forEach((animation) => animation.finish());
    clearPointer();
  }
  preference.addEventListener("change", updatePreference);
  finePointer.addEventListener("change", clearPointer);
  function refresh() {
    syncDock();
    document
      .querySelectorAll(".hero-row, .section-head, .card-head")
      .forEach((element) => {
        if (observedRules.has(element)) return;
        element.setAttribute("data-rule", "");
        observedRules.add(element);
        if (rules) rules.observe(element);
        else element.setAttribute("data-revealed", "");
      });
    document
      .querySelectorAll(surfaces)
      .forEach((element) => element.setAttribute("data-sheen", ""));
    invalidate();
  }
  updatePreference();
  refresh();
  return { refresh, counter, fill, animate };
}
