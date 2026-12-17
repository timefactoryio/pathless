class Pathless extends Input {
	#cache = new Map();
	#rendering = null;
	#layout = [0, 0, null];
	static #range = new Range();
	static #decoder = new TextDecoder();
	static #layouts = [
		['x'],
		['y', 'yy'],
		['z', 'zz', 'zzz', 'zzzz'],
	];

	constructor() {
		super(document.getElementById('universe'));
		this.el.className = Pathless.#layouts[0][0];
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
			const raw = fetch(path ? `${fx}/${path}` : fx)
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
		const response = await fetch(`${fx}${path}`, {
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

	focus(direction = 1, space = this.focused) {
		const spaces = this.observable;
		const index = spaces.indexOf(space);
		if (index !== -1)
			this.focused = spaces.at((index + direction) % spaces.length);
		return this;
	}
	panel(visible = this.spaces[3].el.hidden) {
		const panel = this.spaces[3];
		if (!visible && this.focused === panel) {
			const main = this.spaces.find((space) => space !== panel && !space.el.hidden);
			if (main) this.focused = main;
			else this.layout(0, this.spaces[0]);
		}
		panel.el.hidden = !visible;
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

	layout(index, space = this.focused) {
		if (!Number.isInteger(index) || index < 0 || index >= Pathless.#layouts.length)
			throw new RangeError('Expected a layout index of 0, 1, or 2');

		const [currentIndex, currentVariant, previousSplit] = this.#layout;
		let next = [index, 0, null];
		if (index === 0) {
			this.focused = space;
			if (currentIndex !== 0) next[2] = [currentIndex, currentVariant];
			else if (previousSplit) next = [...previousSplit, null];
		} else if (currentIndex === index) {
			next[1] = (currentVariant + 1) % Pathless.#layouts[index].length;
		}

		const [active, variant] = next;
		const spaces = active + 1;
		const single = active === 0;
		if (spaces === 2 && this.focused === this.spaces[2])
			this.focused = this.spaces[0];
		for (let i = 0; i < 3; i++) {
			const main = this.spaces[i];
			main.el.hidden = single ? main !== this.focused : i >= spaces;
		}
		if (single && this.focused === this.spaces[3]) this.panel(true);
		this.#layout = next;
		this.el.className = Pathless.#layouts[active][variant];
		return this;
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
}
