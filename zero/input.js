class Input extends Pathless {
	#bindings = new WeakMap();
	#spaces = new WeakMap(this.spaces.map((space) => [space.el, space]));
	#active = null;
	#stepping = false;
	static #pinch = 0.2;
	static #slide = 0.3;
	#bounds = this.el.getBoundingClientRect();
	onlayout = () => {
		if (!this.#stepping) this.#active = null;
	};

	constructor() {
		super();
		new ResizeObserver(([{ contentRect: bounds }]) => {
			const { width, height } = this.#bounds;
			if (bounds.width === width && bounds.height === height) return;
			this.#bounds = bounds;
			this.#active = null;
		}).observe(this.el);
		for (const type of [
			'pointerdown',
			'pointermove',
			'pointerup',
			'pointercancel',
			'lostpointercapture',
			'click',
		])
			this.el.addEventListener(type, this);
		document.addEventListener('keydown', this);
	}

	x = this.#axis(['a', 'left'], ['d', 'right']);
	y = this.#axis(['w', 'up'], ['s', 'down']);
	click = (el, callback) => this.register(['click'], callback, el);

	#axis(negative, positive) {
		return (a, b) => {
			const { el } = this.frame();
			return this.register(negative, a, el).register(positive, b, el);
		};
	}
	register = (triggers, callback, el = this.el) => {
		if (typeof callback !== 'function') return this;
		const callbacks = Pathless.getOrInsert(
			this.#bindings,
			el,
			() => new Map(),
		);
		for (const trigger of triggers)
			callbacks.set(trigger.toLowerCase(), callback);
		return this;
	};
	#dispatch(trigger, event, { space, el, start = null, end = null }) {
		const frame = !space.el.hidden && space.el.firstElementChild;
		const local = this.#bindings.get(el ?? frame)?.get(trigger);
		const owner = el ?? (local ? frame : this.el);
		const callback = local ?? this.#bindings.get(owner)?.get(trigger);
		if (!callback) return;
		event.preventDefault();
		callback.call(owner, { trigger, space, el: owner, start, end });
	}

	handleEvent(event) {
		if (event.type === 'keydown') return this.#keydown(event);
		if (event.type === 'pointerdown') return this.#pointerdown(event);
		if (event.type === 'click') return this.#click(event);
		const active = this.#active;
		if (!active) return;
		if (event.type === 'pointermove') return this.#move(event, active);
		const first = active.id === event.pointerId;
		if (!first && active.other?.id !== event.pointerId) return;
		this.#active = null;
		if (event.type !== 'pointerup') return;
		if (active.other) {
			const { id, point } = first ? active.other : active;
			this.#active = { id, point, touch: true, anchor: point[0] };
		} else if (active.anchor === undefined) this.#pointerup(event, active);
	}
	#keydown(event) {
		const { key, isComposing, ctrlKey, metaKey, altKey } = event;
		if (isComposing || ctrlKey || metaKey || altKey || this.#blocked(event))
			return;
		this.#dispatch(key.toLowerCase(), event, { space: this.focused });
	}
	#pointerdown(event) {
		const active = this.#active;
		const touch = event.pointerType === 'touch';
		if (active && (!touch || !active.touch || active.other)) return;
		if (!active && !event.isPrimary) return;
		if (event.button !== 0) return;
		if (this.#blocked(event)) return;
		if (!this.#bounds.width || !this.#bounds.height) return;
		const { space, el } = this.#target(event);
		if (!space || el) return;
		const point = this.#point(event);
		const { pointerId: id } = event;
		if (active) {
			active.other = { id, point };
			active.anchor = this.#distance(active.point, point);
			const [x, y] = active.point;
			const inside =
				Math.abs(x - space.x) <= space.w &&
				Math.abs(y - space.y) <= space.h;
			active.solo = inside && space !== this.panelSpace ? space : null;
			active.history = [];
		} else {
			const frame = space.el.firstElementChild;
			this.#active = { id, space, frame, start: point, touch, point };
		}
		this.el.setPointerCapture(id);
	}
	#distance([x, y], [a, b]) {
		return Math.hypot(x - a, y - b);
	}
	#move(event, active) {
		if (!active.touch || this.#blocked(event)) return;
		const finger = event.pointerId === active.id ? active : active.other;
		if (finger?.id !== event.pointerId) return;
		finger.point = this.#point(event);
		const { other, point, anchor } = active;
		if (anchor === undefined) return;
		const position = other ? this.#distance(point, other.point) : point[0];
		const delta = position - anchor;
		if (Math.abs(delta) < (other ? Input.#pinch : Input.#slide)) return;
		active.anchor = position;
		this.#stepping = true;
		try {
			if (!other) this.variant(Math.sign(delta));
			else if (
				this.stepLayout(-Math.sign(delta), active.solo, active.history)
			)
				active.solo = null;
		} finally {
			this.#stepping = false;
		}
	}
	#pointerup(event, { space, frame, start }) {
		if (this.#blocked(event)) return;
		if (space.el.hidden || space.el.firstElementChild !== frame) return;
		const end = this.#point(event);
		const trigger = this.#gesture(start, end, space);
		if (!trigger) return;
		if (trigger !== 'bottomcorner') this.focus(0, space);
		this.#dispatch(trigger, event, { space, start, end });
	}
	#click(event) {
		if (this.#blocked(event)) return;
		const { space, el } = this.#target(event);
		if (!space || !el) return;
		const point = event.detail ? this.#point(event) : null;
		this.focus(0, space);
		this.#dispatch('click', event, { space, el, start: point, end: point });
	}
	#target(event) {
		let el;
		for (const node of event.composedPath()) {
			if (node === this.el) break;
			if (!el && this.#bindings.get(node)?.has('click')) el = node;
			const space = this.#spaces.get(node);
			if (space && !node.hidden) return { space, el };
		}
		return {};
	}
	#blocked({ defaultPrevented, target }) {
		return (
			defaultPrevented ||
			target?.isContentEditable ||
			target?.closest?.('input, textarea, select')
		);
	}
	#point({ clientX, clientY }) {
		const { left, top, width, height } = this.#bounds;
		return [
			Math.max(-1, Math.min(1, (2 * (clientX - left)) / width - 1)),
			Math.max(-1, Math.min(1, 1 - (2 * (clientY - top)) / height)),
		];
	}
	#gesture([sx, sy], [x, y], { x: cx, y: cy }) {
		const dx = Math.abs(x - sx);
		const dy = Math.abs(y - sy);
		if (dy >= 0.1 && dy > dx) return null;
		if (dx >= 0.1) return x < sx ? 'swipe left' : 'swipe right';
		if (
			Math.max(sy, y) <= -0.8 &&
			Math.min(Math.abs(sx), Math.abs(x)) >= 0.8
		)
			return 'bottomcorner';
		if (Math.abs(x - cx) >= Math.abs(y - cy))
			return x < cx ? 'left' : 'right';
		return y < cy ? 'down' : 'up';
	}
}
