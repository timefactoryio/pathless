# Mechanics

Implementation details behind the [frame-building API](README.md).

## Preparation and delivery

1. `NewPathless` creates `zero`, builds the shell through `fx`, and shares both
   with `one`. Construction starts no listeners.
2. `Frame(uri)` calls `Input`, takes entry zero, validates `text/html`, and adds
   `tag: frame`. Composition code modifies the entry before registration.
3. `Frames(entries...)` renders each entry with `text/template`, exposing only
   dot-prefixed metadata under unprefixed names. It replaces `Data`, removes
   those keys, and appends the entry. `Frames()` only retrieves the collection.
4. `Output` registers public collections. The circuit server factory snapshots
   the routes and encodes and gzips registered content. Subsequent mutations
   do not update responses.
5. `Start` runs the shell on `:1000` and the shared GET and POST circuit
   on `:1001`.

`Frame` returns loading and type errors. `Frames` panics on nil entries,
template errors, or missing template values. A failed render leaves that
entry's data and metadata unchanged; earlier successful entries remain
registered. Substitutions are unescaped and all frame content is trusted.

Resources and collections share references. Preparation is not synchronized:
finish composition and registration before creating servers.

## Input and transport

`Input` returns `N` without decoding or registration:

- Files produce one entry, preserving basename and extension. MIME detection
  uses the extension, then content sniffing.
- HTTP(S) URLs produce one entry named by the source URL. GET requires a `2xx`
  response and has a ten-second timeout. MIME detection uses a valid response
  header, then the final URL's extension, then sniffing.
- Directories produce a root name record followed by files with relative names.
  Final extensions are removed where unambiguous; extensionless dotfiles remain.
  Per-directory `sequence` files list local names to order first and are omitted
  from the result. Unlisted files retain traversal order.

Frames and public collections use the same binary format, repeated until EOF:

```text
unsigned-varint metadata-pair count
for each pair:
    unsigned-varint key byte length; UTF-8 key
    unsigned-varint value byte length; UTF-8 value
unsigned-varint data byte length; raw data
```

There is no outer count or version header. `N.Encode()` sorts metadata keys.
`zero.Decode` reconstructs entries and copies their bytes; browser
`pathless.decode` returns `{ meta, data }` entries with byte views.

The codecs handle raw bytes, not gzip. GET resource responses carry
`Content-Encoding: gzip`, so the browser decompresses before decoding.

## HTTP

The shell serves `/`; other paths or nonempty queries redirect to `/`.
The circuit serves frames at `/` and public collections at `/name`, using
each collection's first entry's `name`. Unknown names return `404`.
Public collections must be nonempty with non-nil entries; route names should
have no leading slash. Duplicate names resolve to the last registered collection.

The circuit also calls registered Go callbacks on exact, bodyless POST
routes and acknowledges normal completion with `200 OK` and an empty body.
The callback is stored on the registered entry and is never encoded.
The circuit server in `one` applies CORS using the configured origins.
It advertises GET, HEAD, and POST and answers OPTIONS with `204`. It checks
the browser's origin before dispatching POSTs; this is not authentication.
Compression is precomputed, not negotiated. TLS, custom server settings, and
graceful shutdown belong to deployment code; `Start` panics on server errors.

## Browser lifecycle

The shell creates `window.pathless`, installs input handling and default
controls, then calls `init()`. Initialization fetches circuit root entries,
separates `frame` and `panel` tags, parses HTML into fragments, and mounts the
first available frame in each space, including hidden spaces. Unknown tags throw.

The first three spaces share frames; the fourth uses panels. Only the first
space starts visible. Each space retains its own navigation index and per-index
state maps. Navigation clones a fragment and replaces DOM. Visibility changes
retain DOM. Capture `pathless.frame()` synchronously before asynchronous work;
its default context is the mounting space during rendering, otherwise focus.

`source(path, blobUrls)` caches one fetch/decode promise per circuit path.
Failures clear the cache for retry. The default returns raw entries; passing
`true` also creates and caches Blob URLs using each entry's `type`. Both modes
share the fetch. Treat shared entries as read-only and do not revoke shared URLs.
The cache and URLs last for the page lifetime.

Frames can use ordinary `fetch` independently of this pipeline. External
sources remain subject to browser CORS, permissions, and network availability.
Frames share a document; custom listeners, timers, and resources have no
automatic disposal API.

## Layout and interaction

`one`, `two`, and `three` select arrangements without changing content.
The panel occupies a separate bottom region. `observable` contains visible
spaces; `show` and `hide` accept space records or arrays. Focus cannot be hidden.
Use space records from `pathless.spaces`, not DOM elements, as API arguments.

Bindings are keyed by element. Frame bindings take precedence over universe
bindings; clicks use the nearest registered ancestor. Callbacks receive
`{ trigger, space, el, start, end }`; ordinary functions also receive the binding
element as `this`. Handled input prevents the native default.

Keyboard handling leaves editable controls, composition, and Ctrl/Meta/Alt
shortcuts alone. Pointer handling recognizes directional taps, horizontal
swipes, and bottom-corner taps. Gestures are discarded when capture is lost,
the frame changes, the space hides, or the universe bounds change.

Use a modern browser supporting `Response.bytes()`, contextual HTML fragments,
CSS nesting, and container query units. The runtime provides shared interaction
and geometry; each frame remains responsible for its own responsive content.
