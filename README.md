# pathless

A fixed runtime. An open-ended frame.

Build the screens your app needs without rebuilding navigation, layout, and
input for every screen. 

## Mechanics

Pathless is a closed runtime with an open-ended content surface. Its shell,
screen allocation, navigation, state, and interaction model stay constant.
Frames define the application.

Building on Pathless means composing frames rather than rebuilding the
infrastructure around each screen. A frame's complexity belongs to its feature:
it can be a document, controls, a visualization, an editor, or another experience.

### Terms

| Term       | Meaning                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| Entry      | Metadata and bytes decoded by the browser as `{ meta, data }`.                                       |
| Collection | A sequence of entries delivered by FX.                                                               |
| Universe   | The whole application surface, `#universe`.                                                          |
| Space      | A screen region with its own navigation index and per-frame state.                                   |
| Frame      | Trusted HTML supplying content and behavior. The first three spaces share the main frame collection. |
| Panel      | A frame tagged `panel`, allocated to the fourth space.                                               |
| Focus      | The visible space receiving default navigation and keyboard commands.                                |
| Layout     | The arrangement of spaces, independent of their content.                                             |
| FX         | The separate server that delivers encoded frames and resources and handles actions.                  |

Spaces own navigation and state. Frames own content and behavior. Layouts
allocate screen area. The interaction layer dispatches keyboard and pointer
input to the frame or the shared runtime.

### Boundaries

**Pathless serves the shell at `/`.** The shell fetches and decodes frames,
allocates them to spaces, and supplies navigation, focus, layouts, state, and
input dispatch. Frame navigation does not change the URL.

**[FX](https://github.com/timefactoryio/fx) serves application content.**
The browser connects to FX directly. A deployed FX server has its own hostname
and allows the shell origin through CORS.

FX is the default source for frames and resources. Frames can still fetch external
URLs or APIs, generate their own content, and use browser capabilities.
"Closed" describes the runtime contract, not isolation from external data or
a security sandbox.

## Configuration and shell delivery

| Environment variable | Purpose                                             | Default                 |
| -------------------- | --------------------------------------------------- | ----------------------- |
| `FX`                 | Browser-reachable FX URL, without a trailing slash. | `http://localhost:1001` |
| `LISTEN_ADDR`        | Shell HTTP bind address in `host:port` form.        | `:1000`                 |

Deploy Pathless and FX on separate hostnames, for example
`https://app.example.com` and `https://fx.example.com`. Set
`FX=https://fx.example.com` and configure FX's CORS policy to allow the exact
**shell origin** (`https://app.example.com` in this example). CORS is not
authentication. If a reverse proxy terminates HTTPS on the same host, bind the
shell to loopback with `LISTEN_ADDR=127.0.0.1:1000`.

Pathless is a Go executable. `NewPathless` renders the embedded
[`zero.html`](zero/zero.html) with the `FX` URL and inlines both browser scripts
from [`zero/`](zero/). It compresses the output once and returns an HTTP
handler. `main` starts the listener at `LISTEN_ADDR`.

The handler serves the precompressed HTML at `/` without negotiating
compression. Other paths or nonempty query strings get a `303` redirect to `/`.
Pathless does not terminate TLS or forward FX requests.

## FX transport

The browser fetches the initial collection from the configured FX URL.
`source('assets')` fetches `/assets` from FX, and
`post('/rebuild')` sends a bodyless POST to FX's `/rebuild` endpoint.
Neither request goes through the Pathless server. FX server configuration
belongs in the [FX repository](https://github.com/timefactoryio/fx).

Frames and public collections use the same binary format, repeated until EOF:

```text
unsigned-varint metadata-pair count
for each pair:
    unsigned-varint key byte length; UTF-8 key
    unsigned-varint value byte length; UTF-8 value
unsigned-varint data byte length; raw data
```

There is no outer count or version header. `pathless.decode` returns
`{ meta, data }` entries with byte views. It expects raw bytes: the browser
handles HTTP content encoding before passing the response bytes to the decoder.

## Browser lifecycle

The shell creates `window.pathless`, installs input handling and default
controls, then calls `init()`. Initialization fetches entries from the FX root,
separates `frame` and `panel` tags, parses HTML into fragments, and mounts the
first available frame in each space, including hidden spaces. Unknown tags throw.

The first three spaces share frames; the fourth uses panels. Only the first
space starts visible. Each space retains its own navigation index and per-index
state maps. Navigation clones a fragment and replaces DOM. Visibility changes
retain DOM. Capture `pathless.frame()` synchronously before asynchronous work;
its default context is the mounting space during rendering, otherwise focus.

`source(path, blobUrls)` caches one fetch/decode promise per FX path.
Failures clear the cache for retry. The default returns raw entries; passing
`true` also gives each entry a cached `url` for images, audio, or other browser
resources, using the entry's `type` to create the Blob. Both modes share the
fetch. Treat shared entries as read-only and do not revoke shared URLs.
The cache and URLs last for the page lifetime.

Use ordinary `fetch()` for external sources; `pathless.source()` expects the FX
binary format. External sources remain subject to browser CORS, permissions,
and network availability. Connect only to trusted FX servers: frames share the
shell's document and are not sandboxed. Custom listeners, timers, and resources
have no automatic disposal API.

## Inside a frame

Give each frame an element root. Frame scripts use `window.pathless`:

```js
const { el, state } = pathless.frame();
const button = el.querySelector('button');
button.textContent = state.get('count') ?? 0;
pathless.click(button, () => {
	const count = (state.get('count') ?? 0) + 1;
	state.set('count', count);
	button.textContent = count;
});
```

Register element bindings again when a frame mounts.

| Browser API                           | Purpose                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `frame(space?)`                       | Current `{ space, el, state }`.                                                              |
| `navigate(direction = 1, space?)`     | Move through a space's frame collection, wrapping at either end.                             |
| `focus(direction = 1, space?)`        | Move focus among visible spaces; `focus(0, space)` selects one.                              |
| `layout(index, space?)`               | Switch or cycle the layout at index 0, 1, or 2.                                               |
| `panel(visible?)`                     | Toggle or set panel visibility; closing a focused panel moves focus to a visible main space. |
| `x(left, right)`, `y(up, down)`       | Bind directional taps and corresponding letter keys to the current frame.                    |
| `click(el, callback)`                 | Bind element activation.                                                                     |
| `register(triggers, callback, el?)`   | Bind trigger aliases to an element, defaulting to the universe.                              |
| `source(path = '', blobUrls = false)` | Fetch and cache an FX collection as `{ meta, data }` entries; optionally add Blob URLs.      |
| `post(path)`                          | Send a bodyless POST to an FX action.                                                        |
| `decode(bytes)`                       | Decode a raw binary collection.                                                              |

## Layout and interaction

Default controls: **Tab** changes focus; **Q/E** or horizontal swipes navigate;
**Z** or a bottom-corner tap toggles the panel; **1/2/3** change layouts.
Repeated taps in the top-left corner cycle the two-space layouts (**2**);
repeated taps in the top-right corner cycle the three-space layouts (**3**).
Like **1**, either a two-finger pinch or spread toggles between single-space
view for the focused space and the previous layout.
**A/D** and **W/S** are available through `x` and `y`.

The **1/2/3** keys map to layout indices `0/1/2`. `layout(0, space?)` toggles
single-space view, defaulting to the focused space. `layout(1)` and `layout(2)`
cycle the two-space and three-space orientations without changing content.
`layout()` controls main-space visibility; `panel()` controls the separate bottom
region. `observable` lists visible spaces. Focus cannot be hidden.
Use space records from `pathless.spaces`, not DOM elements, as API arguments.

Bindings are keyed by element. Frame bindings take precedence over universe
bindings; clicks use the nearest registered ancestor. Callbacks receive
`{ trigger, space, el, start, end }`; ordinary functions also receive the binding
element as `this`. Handled input prevents the native default.

Keyboard handling leaves editable controls, composition, and Ctrl/Meta/Alt
shortcuts alone. Pointer handling recognizes directional taps, horizontal
swipes, corner taps, and two-pointer pinches and spreads on release.
Gestures are discarded when capture is lost,
the frame changes, the space hides, or the universe bounds change.

Use a modern browser supporting `Response.bytes()`, contextual HTML fragments,
CSS nesting, and container query units. The runtime provides shared interaction
and geometry; each frame remains responsible for its own responsive content.
