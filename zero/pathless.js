class Pathless {
	#cache = new Map();
	#templates = { __proto__: null, frame: [], panel: [] };
	#rendering = null;
	static #range = new Range();
	static #decoder = new TextDecoder();
	#lastMain;
	#previous;
	// Each preset region extends from its center to the nearest outer edges.
	static #layouts = {
		x: [[0, 0]],
		y: [
			[-0.5, 0],
			[0.5, 0],
		],
		yy: [
			[0, 0.5],
			[0, -0.5],
		],
		z: [
			[0, 0.5],
			[-0.5, -0.5],
			[0.5, -0.5],
		],
		zz: [
			[0.5, 0],
			[-0.5, 0.5],
			[-0.5, -0.5],
		],
		zzz: [
			[0, -0.5],
			[-0.5, 0.5],
			[0.5, 0.5],
		],
		zzzz: [
			[-0.5, 0],
			[0.5, 0.5],
			[0.5, -0.5],
		],
	};

	constructor() {
		this.el = document.getElementById('universe');
		this.spaces = Array.from(this.el.children, (el, i) => ({
			el,
			frames: i === 3 ? this.#templates.panel : this.#templates.frame,
			index: 0,
			states: [],
		}));
		this.main = this.spaces.slice(0, 3);
		this.panelSpace = this.spaces[3];
		this.#layout('x');
	}

	async init() {
		for (const { meta, data } of await this.source()) {
			const frames = this.#templates[meta.tag];
			if (!frames) throw new Error(`Unknown template tag: ${meta.tag}`);
			const html = Pathless.#decoder.decode(data);
			frames.push(Pathless.#range.createContextualFragment(html));
		}
		for (const space of this.spaces) this.#mount(space);
		return this;
	}

	decode(bytes) {
		let offset = 0;
		const end = bytes.length;
		const uint = () => {
			let byte = bytes[offset++];
			let value = byte & 127;
			for (let place = 128; byte >= 128; place *= 128) {
				if (place >= 2 ** 53) throw new Error('Invalid payload');
				byte = bytes[offset++];
				value += (byte & 127) * place;
			}
			if (value > end - offset) throw new Error('Invalid payload');
			return value;
		};
		const text = () => {
			const length = uint();
			const start = offset;
			offset += length;
			// Short ASCII metadata (tag, frame, panel, type) needs no byte view.
			let ascii = '';
			for (let i = start; i < offset; i++) {
				if (length > 16 || bytes[i] >= 128)
					return Pathless.#decoder.decode(
						bytes.subarray(start, offset),
					);
				ascii += String.fromCharCode(bytes[i]);
			}
			return ascii;
		};
		const entries = [];
		while (offset < end) {
			const meta = Object.create(null);
			for (let count = uint(); count > 0; count--) meta[text()] = text();
			const length = uint();
			const data = bytes.subarray(offset, offset + length);
			offset += length;
			entries.push({ meta, data });
		}
		return entries;
	}
	async #request(path, options) {
		const response = await fetch(fx + path, options);
		if (!response.ok)
			throw new Error(`HTTP ${response.status}: ${response.url}`);
		return response;
	}
	static getOrInsert(map, key, create) {
		if (map.getOrInsertComputed)
			return map.getOrInsertComputed(key, create);
		if (!map.has(key)) map.set(key, create(key));
		return map.get(key);
	}
	source(path = '', blobUrls = false) {
		const cached = Pathless.getOrInsert(this.#cache, path, () => {
			const raw = this.#request(path ? `/${path}` : '')
				.then(async (response) => this.decode(await response.bytes()))
				.catch((error) => {
					this.#cache.delete(path);
					throw error;
				});
			return { raw };
		});
		if (!blobUrls) return cached.raw;
		return (cached.withUrls ??= cached.raw.then((entries) =>
			entries.map(this.#blob),
		));
	}
	#blob({ meta, data }) {
		const url = URL.createObjectURL(new Blob([data], { type: meta.type }));
		return { meta, data, url };
	}

	async post(path) {
		if (!path.startsWith('/'))
			throw new Error('Expected a POST path starting with /');
		await this.#request(path, {
			method: 'POST',
			cache: 'no-store',
			redirect: 'error',
		});
	}

	get observable() {
		return this.spaces.filter((space) => !space.el.hidden);
	}
	get #visibleMain() {
		return this.main.filter((space) => !space.el.hidden);
	}
	set show(spaces) {
		this.#visibility(spaces, true);
	}
	set hide(spaces) {
		this.#visibility(spaces, false);
	}
	#visibility(spaces, visible) {
		let changed = false;
		for (const space of Array.isArray(spaces) ? spaces : [spaces]) {
			if (space.el.hidden !== visible) continue;
			if (!visible && space === this.focused) continue;
			space.el.hidden = !visible;
			changed = true;
		}
		if (!changed) return;
		const main = this.#visibleMain;
		if (!main.length) main.push(this.#lastMain);
		this.#layout(this.layout, main);
	}

	focus(direction = 1, space = this.focused) {
		if (!this.spaces.includes(space) || space.el.hidden) return this;
		if (direction) {
			const spaces = this.observable;
			space = spaces.at(
				(spaces.indexOf(space) + direction) % spaces.length,
			);
		}
		this.focused = space;
		if (space !== this.panelSpace) this.#lastMain = space;
		return this;
	}
	panel(visible = this.panelSpace.el.hidden) {
		if (!visible && this.focused === this.panelSpace)
			this.focus(0, this.#lastMain);
		this.#visibility(this.panelSpace, visible);
		return this;
	}
	navigate(direction = 1, space = this.focused) {
		const { length } = space.frames;
		const step = direction % length;
		if (!step) return this;
		space.index = (space.index + step + length) % length;
		this.#mount(space);
		return this;
	}
	frame(space = this.#rendering ?? this.focused) {
		const { el, index, states } = space;
		const state = (states[index] ??= new Map());
		return { space, el: el.firstElementChild, state };
	}

	one(space = this.focused) {
		if (space === this.panelSpace) space.el.hidden = false;
		this.focused = space;
		if (this.#previous) return this.#layout(...this.#previous);
		if (this.layout !== 'x')
			this.#previous = [this.layout, this.#visibleMain];
		const main = space === this.panelSpace ? this.#lastMain : space;
		return this.#layout('x', [main]);
	}
	two() {
		return this.#cycle('y');
	}
	three() {
		return this.#cycle('z');
	}
	variant(direction = 1) {
		return this.layout === 'x'
			? this
			: this.#cycle(this.layout[0], direction);
	}
	#cycle(key, direction = 1) {
		const variants = Object.keys(Pathless.#layouts).filter((name) =>
			name.startsWith(key),
		);
		const index = variants.indexOf(this.layout);
		if (index < 0) return this.#layout(key);
		const next = variants.at((index + direction) % variants.length);
		return this.#layout(next, this.#visibleMain);
	}
	stepLayout(direction, solo, history = []) {
		// Reversing within a pinch retraces the exact variants and spaces.
		if (history.at(-1)?.direction === -direction) {
			const { name, main, focused, previous, lastMain } = history.pop();
			this.#lastMain = lastMain;
			this.#layout(name, main);
			this.#previous = previous;
			this.focus(0, focused);
			return true;
		}
		const name = this.layout;
		const main = this.#visibleMain;
		if (direction > 0 ? main.length === 3 : main.length === 1) return false;
		history.push({
			direction,
			name,
			main,
			focused: this.focused,
			previous: this.#previous,
			lastMain: this.#lastMain,
		});
		if (direction < 0 && (solo || main.length === 2))
			this.one(solo ?? this.focused);
		else if (name === 'x' && this.#previous) this.one();
		else if (main.length === 2) this.three();
		else {
			// Keep the current content in view when entering a split.
			const companion = this.main.find(
				(space) => space !== this.#lastMain,
			);
			this.#layout(
				'y',
				this.main.filter(
					(s) => s === this.#lastMain || s === companion,
				),
			);
		}
		return true;
	}

	#mount(space) {
		const frame = space.frames[space.index];
		if (!frame) return;
		const rendering = this.#rendering;
		try {
			this.#rendering = space;
			space.el.replaceChildren(frame.cloneNode(true));
		} finally {
			this.#rendering = rendering;
		}
	}
	#layout(name, main = this.main.slice(0, Pathless.#layouts[name].length)) {
		if (main.length !== Pathless.#layouts[name].length) {
			const [a, b] = main;
			if (!b) name = 'x';
			else if (main.length === 3) name = name === 'y' ? 'zzzz' : 'z';
			else {
				const vertical =
					name !== 'x' && Math.abs(a.y - b.y) > Math.abs(a.x - b.x);
				name = vertical ? 'yy' : 'y';
			}
		}
		if (name !== 'x') this.#previous = null;
		this.layout = name;
		const panel = this.panelSpace.el.hidden ? 0 : 0.15;
		const scale = 1 - panel;
		for (const space of this.main) space.el.hidden = !main.includes(space);
		if (!main.includes(this.#lastMain)) this.#lastMain = main[0];
		if (this.focused !== this.panelSpace) this.focused = this.#lastMain;
		Pathless.#layouts[name].forEach(([x, y], i) => {
			const h = (1 - Math.abs(y)) * scale;
			this.#allocate(main[i], x, y * scale + panel, 1 - Math.abs(x), h);
		});
		if (panel) this.#allocate(this.panelSpace, 0, panel - 1, 1, panel);
		this.onlayout?.();
		return this;
	}
	#allocate(space, x, y, w, h) {
		const region = { x, y, w, h };
		Object.assign(space, region);
		for (const key in region)
			space.el.style.setProperty(`--${key}`, region[key]);
	}
}
