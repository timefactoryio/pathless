class Pathless {
	#cache = new Map();
	#rendering = null;
	static #range = new Range();
	static #decoder = new TextDecoder();
	static #layouts = ['x', 'y', 'up', 'right', 'down', 'left'];

	constructor() {
		this.el = document.getElementById('universe');
		this.layout = [null, null];
		this.spaces = Array.from(this.el.children, (el) => ({
			el,
			index: 0,
			states: new Map(),
		}));
		this.focused = this.spaces[0];
		this.frames = [];
		this.panels = [];
	}

	async init() {
		for (const {
			meta: { tag },
			data,
		} of await this.source()) {
			if (tag !== 'frame' && tag !== 'panel')
				throw new Error(`Unknown template tag: ${tag}`);
			const templates = tag === 'frame' ? this.frames : this.panels;
			const html = Pathless.#decoder.decode(data);
			templates.push(Pathless.#range.createContextualFragment(html));
		}
		const panel = this.spaces[3];
		for (const space of this.spaces)
			space.frames = space === panel ? this.panels : this.frames;
		this.#mount(this.spaces);
		return this;
	}

	decode(bytes) {
		let offset = 0;
		const end = bytes.length;
		const uint = () => {
			let value = 0;
			for (let place = 1; offset < end && place < 2 ** 53; place *= 128) {
				const byte = bytes[offset++];
				value += (byte & 127) * place;
				if (value > end - offset) break;
				if (byte < 128) return value;
			}
			throw new Error('Invalid payload');
		};
		const field = () => {
			const length = uint();
			return bytes.subarray(offset, (offset += length));
		};
		const text = () => Pathless.#decoder.decode(field());
		const entries = [];
		while (offset < end) {
			const meta = Object.create(null);
			for (let count = uint(); count > 0; count--) meta[text()] = text();
			entries.push({ meta, data: field() });
		}
		return entries;
	}
	source(path = '', blobUrls = false) {
		let cached = this.#cache.get(path);
		if (!cached) {
			const raw = fetch(path ? `${circuit}/${path}` : circuit)
				.then(async (response) => {
					if (!response.ok)
						throw new Error(
							`HTTP ${response.status}: ${response.url}`,
						);
					return this.decode(await response.bytes());
				})
				.catch((error) => {
					this.#cache.delete(path);
					throw error;
				});
			cached = { raw };
			this.#cache.set(path, cached);
		}
		if (!blobUrls) return cached.raw;
		return (cached.withUrls ??= cached.raw.then((entries) =>
			entries.map(({ meta, data }) => ({
				meta,
				data,
				url: URL.createObjectURL(new Blob([data], { type: meta.type })),
			})),
		));
	}

	async post(path) {
		if (!path.startsWith('/'))
			throw new Error('Expected a POST path starting with /');
		const response = await fetch(`${circuit}${path}`, {
			method: 'POST',
			cache: 'no-store',
			redirect: 'error',
		});
		if (!response.ok)
			throw new Error(`HTTP ${response.status}: ${response.url}`);
	}

	get observable() {
		return this.spaces.filter((space) => !space.el.hidden);
	}
	set show(spaces) {
		for (const space of Array.isArray(spaces) ? spaces : [spaces])
			space.el.hidden = false;
	}
	set hide(spaces) {
		for (const space of Array.isArray(spaces) ? spaces : [spaces])
			if (space !== this.focused) space.el.hidden = true;
	}

	focus(direction = 1, space = this.focused) {
		const spaces = this.observable;
		if (spaces.includes(space))
			this.focused = spaces.at(
				(spaces.indexOf(space) + direction) % spaces.length,
			);
		return this;
	}
	panel(visible = this.spaces[3].el.hidden) {
		const space = this.spaces[3];
		if (visible) this.show = space;
		else {
			if (this.focused === space)
				this.focused = this.observable.find((entry) => entry !== space);
			this.hide = space;
		}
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
		if (!states.has(index)) states.set(index, new Map());
		return { space, el: el.firstElementChild, state: states.get(index) };
	}

	one(space = this.focused) {
		this.focused = space;
		return this.#layout(this.layout[0] === null ? this.layout[1] : null);
	}
	two() {
		return this.#layout(this.layout[0] === 0 ? 1 : 0);
	}
	three() {
		const layout = this.layout[0];
		return this.#layout(layout >= 2 ? ((layout - 1) % 4) + 2 : 2);
	}

	#mount(spaces) {
		const rendering = this.#rendering;
		try {
			for (const space of Array.isArray(spaces) ? spaces : [spaces]) {
				const frame = space.frames[space.index];
				if (!frame) continue;
				this.#rendering = space;
				space.el.replaceChildren(frame.cloneNode(true));
			}
		} finally {
			this.#rendering = rendering;
		}
	}
	#layout(layout) {
		const count = layout === null ? 0 : layout < 2 ? 2 : 3;
		if (count === 2 && this.focused === this.spaces[2])
			this.focused = this.spaces[0];
		this.show = count ? this.spaces.slice(0, count) : this.focused;
		this.hide = this.spaces.slice(count, 3);
		this.layout = [layout, this.layout[0]];
		this.el.className = Pathless.#layouts[layout] ?? '';
		return this;
	}
}
