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
    if (
      this.#active ||
      !event.isPrimary ||
      event.button !== 0 ||
      this.#blocked(event)
    )
      return;
    const { space, el } = this.#target(event.target);
    if (!space || el) return;
    const bounds = pathless.el.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    this.#active = {
      id: event.pointerId,
      space,
      frame: space.el.firstElementChild,
      start: this.#coordinate(event.clientX, event.clientY, bounds),
      bounds,
    };
    pathless.el.setPointerCapture(event.pointerId);
  }
  #pointerup(event) {
    const active = this.#active;
    if (!active || active.id !== event.pointerId) return;
    this.#active = null;
    if (this.#blocked(event)) return;
    const { space, frame, bounds } = active;
    if (!pathless.observable.includes(space)) return;
    if (space.el.firstElementChild !== frame) return;
    const current = pathless.el.getBoundingClientRect();
    const keys = ["left", "top", "width", "height"];
    if (keys.some((key) => bounds[key] !== current[key])) return;
    active.end = this.#coordinate(event.clientX, event.clientY, bounds);
    const trigger = this.#gesture(active);
    if (!trigger) return;
    if (trigger !== "bottomcorner") pathless.focus(0, space);
    this.#dispatch(trigger, event, active);
  }
  #cancel(event) {
    if (this.#active?.id === event.pointerId) this.#active = null;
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
  #gesture({ start: [startX, startY], end: [endX, endY], space, bounds }) {
    const deltaX = Math.abs(endX - startX);
    const deltaY = Math.abs(endY - startY);
    if (Math.max(deltaX, deltaY) >= 0.1)
      return deltaY > deltaX
        ? null
        : endX < startX
          ? "swipe left"
          : "swipe right";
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
