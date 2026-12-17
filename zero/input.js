class Input {
  #bindings = new WeakMap();
  #pointers = [];
  #bounds;

  constructor(el) {
    this.el = el;
    this.#bounds = el.getBoundingClientRect();
    this.register = this.register.bind(this);
    const axis = (negative, positive) => (a, b) => {
      const { el } = this.frame();
      this.register(negative, a, el);
      return this.register(positive, b, el);
    };
    this.x = axis(["a", "left"], ["d", "right"]);
    this.y = axis(["w", "up"], ["s", "down"]);
    this.click = (el, callback) => this.register(["click"], callback, el);

    new ResizeObserver(() => this.#resize()).observe(el, { box: "border-box" });
    document.addEventListener("keydown", this);
    for (const type of ["click", "pointerdown", "pointerup", "pointercancel", "lostpointercapture"])
      el.addEventListener(type, this);
  }

  #resize() {
    const bounds = this.el.getBoundingClientRect();
    if (["left", "top", "width", "height"].some(key => bounds[key] !== this.#bounds[key]))
      this.#pointers = [];
    this.#bounds = bounds;
  }

  #point(x, y) {
    const { left, top, width, height } = this.#bounds;
    const clamp = value => Math.max(-1, Math.min(1, value));
    return [clamp(2 * (x - left) / width - 1), clamp(1 - 2 * (y - top) / height)];
  }

  #compare([x1, y1], [x2, y2]) {
    const { width, height } = this.#bounds;
    const dx = x2 - x1, dy = y2 - y1;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const direction = horizontal ? (dx < 0 ? "left" : "right") : (dy < 0 ? "down" : "up");
    return {
      direction,
      moved: Math.abs(horizontal ? dx : dy) >= 0.1,
      pixels: Math.hypot(dx * width, dy * height) / 2,
    };
  }

  register(triggers, callback, el = this.el) {
    if (typeof callback !== "function") return this;
    let callbacks = this.#bindings.get(el);
    if (!callbacks) this.#bindings.set(el, (callbacks = new Map()));
    for (const trigger of triggers) callbacks.set(trigger.toLowerCase(), callback);
    return this;
  }

  #dispatch(event, trigger, context = {}) {
    const { space = this.focused, el: target, start = null, end = null } = context;
    const frame = space && !space.el.hidden ? space.el.firstElementChild : null;
    for (const el of target ? [target] : [frame, this.el]) {
      const callback = this.#bindings.get(el)?.get(trigger);
      if (!callback) continue;
      event.preventDefault();
      return callback.call(el, { trigger, space, el, start, end });
    }
  }

  handleEvent(event) {
    const { target, type, pointerId } = event;
    const blocked = event.defaultPrevented || target.isContentEditable ||
      target.closest?.("input, textarea, select");
    switch (type) {
      case "keydown":
        if (!blocked && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey)
          this.#dispatch(event, event.key.toLowerCase());
        return;
      case "click":
      case "pointerdown":
        return this.#press(event, blocked);
      case "pointercancel":
      case "lostpointercapture":
      case "pointerup": {
        const pointer = this.#pointers.find(p => p.id === pointerId);
        if (!pointer || pointer.end) return;
        if (type === "pointerup" && !blocked) this.#release(event, pointer);
        else this.#pointers = [];
      }
    }
  }

  #press(event, blocked) {
    const { target, pointerId, pointerType } = event;
    const space = this.observable.find(space => space.el.contains(target));
    const el = this.#clickTarget(target);
    if (event.type === "click") {
      if (blocked || !space || !el) return;
      this.focus(0, space);
      return this.#dispatch(event, "click", { space, el });
    }
    const [first, second] = this.#pointers;
    if (event.button !== 0 || this.#pointers.some(p => p.id === pointerId)) return;
    if (first ? first.type !== pointerType : !event.isPrimary) return;
    if (blocked || !space || el || second) {
      this.#pointers = [];
      return;
    }
    if (!this.#bounds.width || !this.#bounds.height) return;
    const start = this.#point(event.clientX, event.clientY);
    const frame = space.el.firstElementChild;
    this.#pointers.push({ id: pointerId, type: pointerType, space, frame, start });
    this.el.setPointerCapture(pointerId);
  }

  #clickTarget(el) {
    for (; el && el !== this.el; el = el.parentElement)
      if (this.#bindings.get(el)?.has("click")) return el;
  }

  #release(event, pointer) {
    // A release can arrive before the observer reports a resize.
    this.#resize();
    const [first, second] = this.#pointers;
    if (!first) return;
    if (this.#pointers.some(({ space, frame }) => space.el.hidden || space.el.firstElementChild !== frame)) {
      this.#pointers = [];
      return;
    }
    pointer.end = this.#point(event.clientX, event.clientY);
    if (this.#pointers.some(p => !p.end)) return;
    this.#pointers = [];

    const trigger = this.#gesture(first, second);
    if (!trigger) return;
    const useFocused = second || trigger === "topleftcorner" || trigger === "toprightcorner";
    const space = useFocused ? this.focused : first.space;
    if (!useFocused && trigger !== "bottomcorner") this.focus(0, space);
    this.#dispatch(event, trigger, { ...first, space });
  }

  #gesture({ start, end, space }, second) {
    if (second) {
      const { width, height } = this.#bounds;
      const initial = this.#compare(start, second.start).pixels;
      const change = this.#compare(end, second.end).pixels - initial;
      if (Math.abs(change) < 0.05 * Math.min(width, height)) return;
      return change > 0 ? "spread" : "pinch";
    }

    const { moved, direction } = this.#compare(start, end);
    if (moved) {
      if (direction === "up" || direction === "down") return;
      return `swipe ${direction}`;
    }
    const [x1, y1] = start, [x2, y2] = end;
    if (Math.min(Math.abs(x1), Math.abs(x2)) >= 0.8) {
      if (Math.min(y1, y2) >= 0.8) return x1 < 0 ? "topleftcorner" : "toprightcorner";
      if (Math.max(y1, y2) <= -0.8) return "bottomcorner";
    }
    const { left, top, width, height } = space.el.getBoundingClientRect();
    const center = this.#point(left + width / 2, top + height / 2);
    return this.#compare(center, end).direction;
  }
}
