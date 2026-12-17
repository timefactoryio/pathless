class Input {
  #bindings = new WeakMap();
  #active = null;

  constructor() {
    pathless.register = this.register.bind(this);
    const axis = (negative, positive) => (a, b) => {
      const { el } = pathless.frame();
      this.register(negative, a, el);
      return this.register(positive, b, el);
    };
    pathless.x = axis(["a", "left"], ["d", "right"]);
    pathless.y = axis(["w", "up"], ["s", "down"]);
    pathless.click = (el, callback) => this.register(["click"], callback, el);

    const { el } = pathless;
    el.addEventListener("pointerdown", this.#pointerdown.bind(this));
    el.addEventListener("pointerup", this.#pointerup.bind(this));
    const cancel = this.#cancel.bind(this);
    for (const type of ["pointercancel", "lostpointercapture"])
      el.addEventListener(type, cancel);
    el.addEventListener("click", this.#click.bind(this));
    document.addEventListener("keydown", this.#keydown.bind(this));
  }

  register(triggers, callback, el = pathless.el) {
    if (typeof callback !== "function") return pathless;
    let callbacks = this.#bindings.get(el);
    if (!callbacks) this.#bindings.set(el, (callbacks = new Map()));
    for (const trigger of triggers)
      callbacks.set(trigger.toLowerCase(), callback);
    return pathless;
  }
  #dispatch(trigger, event, { space, el, start = null, end = null }) {
    trigger = trigger.toLowerCase();
    const frame =
      !el && pathless.observable.includes(space)
        ? space.el.firstElementChild
        : null;
    for (const owner of el ? [el] : [frame, pathless.el]) {
      const callback = this.#bindings.get(owner)?.get(trigger);
      if (!callback) continue;
      event.preventDefault();
      callback.call(owner, { trigger, space, el: owner, start, end });
      return;
    }
  }

  #keydown(event) {
    const { key, isComposing, ctrlKey, metaKey, altKey } = event;
    if (isComposing || ctrlKey || metaKey || altKey || this.#blocked(event))
      return;
    this.#dispatch(key, event, { space: pathless.focused });
  }
  #pointerdown(event) {
    const active = this.#active;
    if (event.button !== 0) return;
    if (active ? active.type !== event.pointerType : !event.isPrimary) return;
    if (active?.pointers.some(({ id }) => id === event.pointerId)) return;
    const { space, el } = this.#target(event.target);
    if (active?.pointers.length === 2 || !space || el || this.#blocked(event)) {
      this.#active = null;
      return;
    }
    const bounds = active?.bounds ?? pathless.el.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    this.#active ??= { bounds, type: event.pointerType, pointers: [] };
    this.#active.pointers.push({
      id: event.pointerId,
      space,
      frame: space.el.firstElementChild,
      start: this.#coordinate(event.clientX, event.clientY, bounds),
    });
    pathless.el.setPointerCapture(event.pointerId);
  }
  #pointerup(event) {
    const active = this.#active;
    const pointer = active?.pointers.find(({ id }) => id === event.pointerId);
    if (!pointer || pointer.end) return;
    const { bounds, pointers } = active;
    const current = pathless.el.getBoundingClientRect();
    const keys = ["left", "top", "width", "height"];
    if (
      this.#blocked(event) ||
      keys.some((key) => bounds[key] !== current[key]) ||
      pointers.some(
        ({ space, frame }) =>
          !pathless.observable.includes(space) ||
          space.el.firstElementChild !== frame,
      )
    ) {
      this.#active = null;
      return;
    }
    pointer.end = this.#coordinate(event.clientX, event.clientY, bounds);
    if (pointers.some(({ end }) => !end)) return;
    this.#active = null;
    const [first, second] = pointers;
    const context = { ...first, bounds };
    if (second) {
      const trigger = this.#twoPointerGesture(first, second, bounds);
      if (trigger)
        this.#dispatch(trigger, event, { ...context, space: pathless.focused });
      return;
    }
    const trigger = this.#gesture(context);
    if (!trigger) return;
    if (trigger === "topleftcorner" || trigger === "toprightcorner")
      return this.#dispatch(trigger, event, {
        ...context,
        space: pathless.focused,
      });
    if (trigger !== "bottomcorner") pathless.focus(0, first.space);
    this.#dispatch(trigger, event, context);
  }
  #cancel(event) {
    if (
      this.#active?.pointers.some(({ id, end }) => id === event.pointerId && !end)
    )
      this.#active = null;
  }
  #click(event) {
    if (this.#blocked(event)) return;
    const context = this.#target(event.target);
    if (!context.space || !context.el) return;
    pathless.focus(0, context.space);
    this.#dispatch("click", event, context);
  }

  #target(el) {
    const space = pathless.observable.find((space) => space.el.contains(el));
    for (; el && el !== pathless.el; el = el.parentElement)
      if (this.#bindings.get(el)?.has("click")) return { space, el };
    return { space };
  }
  #twoPointerGesture(first, second, { width, height }) {
    const distance = ([x1, y1], [x2, y2]) =>
      Math.hypot((x2 - x1) * width, (y2 - y1) * height) / 2;
    const change =
      distance(first.end, second.end) -
      distance(first.start, second.start);
    if (Math.abs(change) < 0.05 * Math.min(width, height)) return null;
    return change > 0 ? "spread" : "pinch";
  }
  #gesture({ start: [startX, startY], end: [endX, endY], space, bounds }) {
    const deltaX = Math.abs(endX - startX);
    const deltaY = Math.abs(endY - startY);
    if (Math.max(deltaX, deltaY) >= 0.1)
      return deltaY > deltaX
        ? null
        : endX < startX
          ? "swipe left"
          : "swipe right";
    if (Math.min(startY, endY) >= 0.8) {
      if (Math.max(startX, endX) <= -0.8) return "topleftcorner";
      if (Math.min(startX, endX) >= 0.8) return "toprightcorner";
    }
    if (
      Math.max(startY, endY) <= -0.8 &&
      Math.min(Math.abs(startX), Math.abs(endX)) >= 0.8
    )
      return "bottomcorner";

    const { left, top, width, height } = space.el.getBoundingClientRect();
    const [horizontal, vertical] = this.#coordinate(
      left + width / 2,
      top + height / 2,
      bounds,
    );
    const offsetX = endX - horizontal;
    const offsetY = endY - vertical;
    if (Math.abs(offsetX) >= Math.abs(offsetY))
      return offsetX < 0 ? "left" : "right";
    return offsetY < 0 ? "down" : "up";
  }
  #blocked(event) {
    return (
      event.defaultPrevented ||
      event.target?.isContentEditable ||
      event.target?.closest?.("input, textarea, select")
    );
  }
  #coordinate(clientX, clientY, { left, top, width, height }) {
    return [
      Math.max(-1, Math.min(1, (2 * (clientX - left)) / width - 1)),
      Math.max(-1, Math.min(1, 1 - (2 * (clientY - top)) / height)),
    ];
  }
}
