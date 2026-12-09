# pathless

A fixed runtime. An open-ended frame.

Pathless supplies the shell, screen allocation, navigation, focus, state,
input handling, and resource transport. Developers build frames: HTML, styles,
scripts, and whatever content or behavior the application needs. Frames change
inside spaces without changing the page URL.

A frame can use Pathless resources, fetch URLs or APIs directly, generate
content, or use browser capabilities. The binary transport is included, not
mandatory for every resource. Browser permissions and CORS still apply.

The marginal frame adds its content, logic, and integrations, not another
router, layout system, or input layer.

## Quick start

Use the Go version in [go.mod](go.mod). Create `home.html`:

```html
<div class="frame">
	<h1>{{.title}}</h1>
</div>
```

Load, compose, and register it before starting the servers:

```go
package main

import (
	"log"

	"github.com/timefactoryio/pathless"
)

func main() {
	p := pathless.NewPathless()
	frame, err := p.Frame("./home.html")
	if err != nil {
		log.Fatal(err)
	}
	frame.Meta[".title"] = "Welcome"
	p.Frames(frame)
	p.Start()
}
```

Open `http://localhost:1000`. The resource server, called the circuit, listens
on `:1001`.

## Making frames

Begin a composition method with `Frame`; finish with `Frames`.

1. Call `Frame(uri)` to load entry zero, validate HTML, and set `tag` to `frame`.
2. Keep the `name` and `type` supplied by `Input`. Set `tag` to `panel` for a panel.
3. Add render-only metadata with dot-prefixed keys, such as `.title`.
4. Reference those values in HTML with `{{.title}}` or standard Go template logic.
5. Return `Frames(frame)` to render, clean up, register, and return the collection.

`Frame` returns `(*zero.One, error)`. A composition method that propagates the
error returns `(zero.N, error)` and ends with `return s.Frames(frame), nil`.
See [examples/frames](examples/frames) for Go methods and matching HTML.

`Frames` uses `text/template`: values, including HTML, are inserted verbatim.
Only dot-prefixed metadata enters the template context. Those keys are removed
after successful rendering; `name`, `type`, `tag`, and other metadata remain.
Missing values, invalid templates, and nil entries panic. Frames are trusted
content and execute in a shared document, not a sandbox.

## Resources

`zero.One` holds `Meta map[string]string` and `Data []byte`; `zero.N` is a
collection of entry pointers.

| Method | Purpose |
| --- | --- |
| `Input(uri) (N, error)` | Load a local file, directory, or HTTP(S) URL without registration. |
| `Frame(uri) (*One, error)` | Load the first entry as an HTML frame, ready for composition. |
| `Frames(...*One) N` | Render and register frames; no arguments retrieves the collection without rendering again. |
| `Output(...N) []N` | Register public collections; no arguments retrieves them. |
| `Post(name string, callback func()) error` | Register a callback at an exact POST path. |
| `Posts() []N` | Retrieve the registered POST collections in registration order. |

For example, `assets, err := p.Input("./assets")`, followed by error handling
and `p.Output(assets)`, publishes the collection at the circuit's `/assets`.
The route comes from its first entry's `name`. Browser code can retrieve it
with `await pathless.source('assets')`.

`N.Encode()` and `zero.Decode()` convert collections to and from raw binary.
Resources remain shared references until the HTTP servers snapshot them.

## Action routes

Register bodyless POST callbacks before calling `Start` or `Path`. For example,
bind an `index.Rebuild` method with signature `func()`:

```go
if err := p.Post("/rebuild", index.Rebuild); err != nil {
	log.Fatal(err)
}
```

In a frame, send a POST to `${circuit}/<name>` without a body or query string.
There is no required prefix:

```js
const response = await fetch(`${circuit}/rebuild`, { method: 'POST' });
if (!response.ok) throw new Error(`HTTP ${response.status}`);
```

When the callback returns normally, the server sends `200 OK` with an empty body.
The binary encoder never includes the callback.

Routes are exact and callbacks may run concurrently. Browser POSTs must come
from an allowed client origin.
The origin check is not authentication: clients without an `Origin` header can
also call these routes. Protect privileged actions before exposing the server.

## Inside a frame

Frame scripts use `window.pathless`:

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

Give each frame an element root. Capture `frame()` before asynchronous work:
it refers to the rendering space during mounting, otherwise the focused space.
Navigation replaces DOM but retains each space's per-frame state `Map`.
Register element bindings again when a frame mounts.

| Browser API | Purpose |
| --- | --- |
| `frame(space?)` | Current `{ space, el, state }`. |
| `navigate(direction = 1, space?)` | Move through a space's frame collection, wrapping at either end. |
| `focus(direction = 1, space?)` | Move focus among visible spaces; `focus(0, space)` selects one. |
| `one(space?)`, `two()`, `three()` | Switch or cycle screen arrangements. |
| `panel(visible?)` | Toggle or set panel visibility; closing a focused panel moves focus to a visible main space. |
| `x(left, right)`, `y(up, down)` | Bind directional taps and corresponding letter keys to the current frame. |
| `click(el, callback)` | Bind element activation. |
| `register(triggers, callback, el?)` | Bind trigger aliases to an element, defaulting to the universe. |
| `source(path = '', blobUrls = false)` | Fetch and cache a circuit collection as `{ meta, data }` entries; optionally add Blob URLs. |
| `decode(bytes)` | Decode a raw binary collection. |

Use ordinary `fetch()` for external sources; `pathless.source()` expects the
Pathless binary format. With `source('assets', true)`, each entry also has a
reusable `url` for images, audio, or other browser resources.

Default controls: **Tab** changes focus; **Q/E** or horizontal swipes navigate;
**Z** or a bottom-corner tap toggles the panel; **1/2/3** change layouts.
**A/D** and **W/S** are available through `x` and `y`.

## Runtime

| Package | Responsibility |
| --- | --- |
| `zero` | Load, compose, finalize, and encode resources. |
| `fx` | Build the browser shell and provide presentation and interaction. |
| `one` | Serve the shell, resource collections, and action routes over HTTP. |
| `pathless` | Connect the three packages. |

`NewPathless()` allows `http://localhost:1000` and `http://127.0.0.1:1000`
as local client origins.
The shell derives its local circuit URL from the page's protocol and hostname,
using port `1001`.
`NewPathless("client.example",
"data.example")` sets the allowed client origin and shared circuit URL
to HTTPS hosts; it does not configure TLS or change listening addresses.

`Start()` serves the shell on `:1000` and the circuit on `:1001`. The circuit
handles both GET resources and POST actions. For custom addresses or shutdown
handling, use `p.Pathless()` and `p.Path(origins...)` and manage the
`http.Server` values yourself. Finish registration before creating servers;
their payloads and routes do not update afterward.

The shared runtime targets modern browsers across screen sizes and pointer,
touch, and keyboard input. Frame-specific layout and device APIs remain the
frame's responsibility.

See [define.md](define.md) for the model and [mechanics.md](mechanics.md) for
transport, lifecycle, and runtime constraints.
