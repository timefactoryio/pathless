# pathless

Pathless serves a browser shell and a separate resource server (the circuit).
Frames change inside screen regions without changing the page URL.

See [define.md](define.md) for concepts and [mechanics.md](mechanics.md) for
transport and runtime details.

## Quick start

Use the Go version in [go.mod](go.mod).

```go
package main

import (
	"log"

	"github.com/timefactoryio/pathless"
)

func main() {
	p := pathless.NewPathless()
	entries, err := p.Input("./home.html")
	if err != nil {
		log.Fatal(err)
	}
	frame, err := p.Frame(entries[0])
	if err != nil {
		log.Fatal(err)
	}
	p.Frames(frame)
	p.Start()
}
```

Create `home.html` first, then open `http://localhost:1000`.
The circuit listens on `:1001`. Register content before starting servers.

## Go API

### Construction

```go
func NewPathless(args ...string) *Pathless

type Pathless struct {
	zero.Zero
	fx.Fx
	one.One
	// private configuration
}
```

The embedded interfaces expose resource, client, and server methods on `p`.
Use the constructor; the zero-value struct has no implementations.

| Constructor arguments | Circuit CORS origin | Circuit URL in the client |
| --- | --- | --- |
| None | `*` | `http://localhost:1001` |
| `"client.example", "data.example"` | `https://client.example` | `https://data.example` |

Other argument counts panic. Pass hosts, not full URLs. Hosted mode changes
advertised origins, not listening addresses or TLS: listeners remain HTTP on
`:1000` and `:1001`. Supply HTTPS externally. The browser replaces `localhost`
in the circuit URL with its current hostname.

### Resources: `zero`

```go
type One struct {
	Meta map[string]string
	Data []byte
}

type N []*One

type Zero interface {
	Input(string) (N, error)
	Frame(*One) (*One, error)
	Frames(...*One) N
	Output(...N) []N
}

func NewZero() Zero
func (entries N) Encode() []byte
func Decode([]byte) (N, error)
```

These types and functions belong to
`github.com/timefactoryio/pathless/zero`. `zero.One` is a resource, distinct
from the HTTP interface `one.One`.

| Method | Behavior |
| --- | --- |
| `Input(uri)` | Reads a local file, directory, or HTTP(S) URL. Does not register content. |
| `Frame(entry)` | Validates an HTML resource and defaults an absent `tag` to `"frame"`. Returns the same `*One` without registering it. |
| `Frames(frames...)` | Appends frame pointers and returns the full collection. No arguments returns it unchanged. |
| `Output(collections...)` | Appends resource collections and returns all of them. No arguments returns them unchanged. |

`Frame` does not load content or render templates. Pass a resource from `Input`
or construct one yourself. Modify its `Meta` map directly; existing tags are
preserved. HTML MIME parameters are allowed; nil or non-HTML input returns an
error.

Use `"tag": "panel"` for panel content:

```go
entries, err := p.Input("./controls.html")
if err != nil {
	log.Fatal(err)
}
entries[0].Meta["tag"] = "panel"
panel, err := p.Frame(entries[0])
if err != nil {
	log.Fatal(err)
}
p.Frames(panel)
```

For generated or embedded HTML, render it yourself and register it directly:

```go
p.Frames(&zero.One{
	Meta: map[string]string{"type": "text/html", "tag": "frame"},
	Data: renderedHTML,
})
```

Frame registration does not render templates, rewrite scripts, or sanitize
HTML. Only `"frame"` and `"panel"` tags are understood by the client.

Publish a collection by its first entry's `name`:

```go
assets, err := p.Input("./assets")
if err != nil {
	log.Fatal(err)
}
p.Output(assets) // available at the circuit's /assets
```

`Frames` and `Output` retain references, not copies, and do not validate inputs.
Public collections must have a non-nil first entry with the intended route
name; encoded entries must be non-nil. Use names without a leading slash.
Duplicate public names resolve to the last registered collection when the
server is built. The circuit root is reserved for frames.

Input naming:

- Files preserve their basename and extension. MIME detection uses the
  extension, then content sniffing.
- URLs return one raw resource named by the supplied URL. Requests have a
  ten-second timeout and require a `2xx` response. MIME detection uses a valid
  response header, then the final URL's extension, then content sniffing.
- Directories return a root name record followed by files with relative names.
  Final extensions are removed where unambiguous. Per-directory `sequence`
  files order entries and are omitted. Child directory records are omitted.

`Encode()` and `zero.Decode()` operate on raw binary bytes, not gzip.
There is no public `Load`, `Save`, `Panel`, or `Public` method.

### Client generation: `fx`

```go
type Fx interface {
	Origin() []byte
}

func NewFx(path string) Fx
```

`github.com/timefactoryio/pathless/fx` embeds the shell and browser scripts,
renders them once with the circuit URL, and returns the cached, uncompressed
HTML through `Origin()`. Rebuild after changing embedded files.

### HTTP servers: `one`

```go
type One interface {
	Pathless() *http.Server
	Path(string) *http.Server
}

func NewOne(z zero.Zero, f fx.Fx) One
```

`github.com/timefactoryio/pathless/one` creates new, unstarted servers:

| Factory | Address | Routes |
| --- | --- | --- |
| `p.Pathless()` | `:1000` | `/` serves client HTML; other paths or nonempty queries redirect to `/` with `303`. |
| `p.Path(origin)` | `:1001` | `/` serves frames; `/name` serves a public collection; unknown names return `404`. |

The circuit wraps all routes in CORS for the supplied origin, advertises GET,
and answers OPTIONS with `204`. It does not enforce GET-only access or provide
authentication. Both servers gzip successful content responses before serving;
compression is not negotiated per request.

Servers capture content when created. Finish registration and template
rendering first; later collection changes do not update existing payloads.

`p.Start()` creates both servers, starts the client server in a goroutine,
and blocks serving the circuit. Errors panic, including normal server closure.
For custom addresses, timeouts, or graceful shutdown, obtain the servers
yourself and manage `ListenAndServe` and `Shutdown` instead.

## Browser API

Frame scripts use `window.pathless`, initialized by the shell. Each main space
has independent navigation and state; the fourth space uses panel frames.

```js
const { space, el, state } = pathless.frame();
state.set('count', (state.get('count') ?? 0) + 1);
el.textContent = state.get('count');

pathless.x(() => previous(), () => next());
pathless.click(button, () => activate());
```

Give each frame an element root. Capture `frame()` synchronously for use in
later callbacks: its default context is the rendering space, otherwise focus.
Navigation rebuilds DOM but retains its state `Map`. Register bindings again
for new DOM. Frame scripts are trusted code in the shared document.

| API | Behavior |
| --- | --- |
| `frame(space?)` | Returns `{ space, el, state }`; space arguments are records from `pathless.spaces`, not DOM elements. |
| `source(path = '', blobUrls = false)` | Returns a cached promise of entries with `meta` and raw `data`. Pass `true` to also assign Blob URLs as `url`. |
| `decode(bytes)` | Returns entries with `meta` and `Uint8Array` views for `data`, without Blob URLs. |
| `navigate(direction = 1, space?)` | Wraps navigation in a space; a zero step does not rerender. |
| `focus(direction = 1, space?)` | Cycles visible spaces, including the panel. `focus(0, space)` selects one. |
| `one(space?)` | Toggles single-space mode and the previous arrangement. |
| `two()` / `three()` | Cycle the two-space / three-space arrangements. |
| `panel(visible?)` | Toggles or explicitly sets panel visibility; a focused panel cannot be hidden. |
| `register(triggers, callback, el?)` | Registers lowercase-matched trigger aliases; defaults to the universe element. |
| `x(left, right)` / `y(up, down)` | Bind directional taps and `a`/`d` or `w`/`s` on the current frame element. |
| `click(el, callback)` | Registers delegated activation for an element. |

Controls and registration methods return `pathless` for chaining. Input
callbacks receive `{ trigger, space, el, start, end }`; ordinary functions
also receive the binding element as `this`.

Default controls: Tab focuses; `q`/`e` and horizontal swipes navigate;
`z` or a bottom-corner tap toggles the panel; `1`/`2`/`3` select layouts.

`source('assets')` fetches a named collection; `source()` fetches frames.
Responses with unsuccessful HTTP status reject. Requests are cached by path,
including in-flight promises; failures clear the cache for retry.
Both modes share one fetch per path. The default mode creates no Blob URLs.
The opt-in mode creates one URL per entry from its bytes and MIME type, and
reuses those URLs for later opt-in calls. Raw `entry.data` remains available.
The cache and its URLs last for the page lifetime; templates should not revoke them.

```js
const { el } = pathless.frame();
const [image] = await pathless.source('logo.png', true);
el.querySelector('img').src = image.url;
```

Use a modern browser supporting `Response.bytes()`, contextual HTML fragments,
CSS nesting, and container query units. There is no coordinated cleanup API
for custom timers, listeners, state, or cached resources.
