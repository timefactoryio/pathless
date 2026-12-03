# Mechanics

Implementation notes for the API in [README.md](README.md).

## Go lifecycle

1. `NewPathless` creates `zero.Zero`, renders the client with `fx.NewFx`, and
   shares both with `one.NewOne`. Nothing listens during construction.
2. Application code loads or generates resources. `Frame(entry)` validates HTML
   and defaults an absent tag without loading content; `Frames` registers the
   resource. `Output` registers public collections.
3. `Pathless()` builds a client server with cached gzip HTML. `Path(origin)`
   encodes and gzips frames and public collections, builds a mux, and wraps
   it in CORS. Each factory call creates a new server and payload snapshot.
4. `Start` starts those servers on `:1000` and `:1001`. Alternatively, the
   caller can configure and run the returned servers directly.

Registration and resource mutation are not synchronized. Complete both before
creating servers. Returned collections share their slices and resource pointers;
they are not independent snapshots.

Public lookup uses the first entry's `name` as a map key. It removes one leading
slash from the request path and otherwise matches exactly. Queries do not
participate. The exact circuit root serves frames, not a public collection;
unknown keys return `404`. Standard `http.ServeMux` path cleaning still applies.

CORS headers also apply to errors. OPTIONS returns `204` before routing and
does not carry payload headers. Other methods pass through. Gzip uses best
compression once per server build, not once per request. There is no
`Accept-Encoding` negotiation or built-in shutdown coordination.

## Input

[zero/input.go](zero/input.go) dispatches HTTP(S) URLs to a GET helper and
local paths through `os.Stat` to a file reader or recursive directory walk.

Directory normalization keeps one root header and groups files by directory
in traversal order. Child directory headers are omitted. It strips final file
extensions unless the shortened relative name collides with another file or
child directory name; extensionless dotfiles are preserved.

A normalized `sequence` file contains newline-separated local file names.
Listed files come first, unknown/repeated names are ignored, and remaining
files keep traversal order. Sequence files are not included in the result.
MIME detection happens before name normalization.

Input returns bytes without decoding or registration. The private implementation
also has a `Load` method, but it is not exposed by `Zero`; public callers use
`zero.Decode` when needed.

## Binary transport

Both frames and public collections use the same format, repeated until EOF:

```text
unsigned-varint metadata-pair count
for each pair:
    unsigned-varint key byte length; UTF-8 key
    unsigned-varint value byte length; UTF-8 value
unsigned-varint data byte length; raw data
```

There is no outer entry count, nesting, version, or magic prefix. Metadata keys
are sorted by Go's encoder. Empty bytes represent an empty collection.

`N.Encode()` produces raw bytes. `zero.Decode` reads them, bounds-checks fields,
rejects duplicate metadata keys, and copies resource data. The browser's
`pathless.decode` reads the same format into entries with `meta` and byte views
for `data`. It checks counts and lengths against the remaining bytes as it
reads them. `pathless.source` adds Blob `url` values only when its second
argument is `true`.
Neither decoder performs gzip decompression.

HTTP handlers add `Content-Encoding: gzip`; browser HTTP handling decompresses
before `response.bytes()` runs. Unmarked gzip bytes are not valid input to the
binary decoders. HTTP reads have no application-defined total-size cap.

## Browser lifecycle

On `DOMContentLoaded`, [the shell](fx/zero.html) creates `window.pathless`,
constructs Input, registers default controls, and calls `init()`.
Initialization fetches circuit root entries, separates `"frame"` and `"panel"`
tags, parses their HTML into fragments, and mounts index zero in every
nonempty space, including hidden spaces. Unknown tags throw.

`source` caches one fetch/decode promise per path across all spaces. Each
returned entry retains raw bytes and exposes a lazy `url` getter, creating
one Blob URL on first access. Repeated reads reuse it, including after a
frame remounts. Failed requests are evicted so later calls can retry.
Templates do not need per-space resource caches or Blob conversion. Shared
entries should be treated as read-only; URLs remain valid for the page lifetime.

Only the first main space starts visible. Each space retains its own index and
state maps. Navigation mounts a clone of the selected fragment, replacing DOM;
visibility changes retain existing DOM. Rendering temporarily supplies the
default `frame()` context, which returns to focus afterward. Capture context
before asynchronous work. There is no ready event or idempotent reset API.

`layout` is a `[current, previous]` array, not a callable method. Current is
`null` for single-space mode, `0`/`1` for `x`/`y`, and `2` through `5` for
`up`/`right`/`down`/`left`. The panel occupies a separate `15dvh` bottom region.
`observable` includes all visible spaces. The `show` and `hide` setters accept
space records or arrays; `hide` never hides focus.

## Input dispatch

Bindings are held in a `WeakMap` keyed by DOM element. Frame bindings take
precedence over universe bindings; explicit clicks use the nearest registered
ancestor. Successful dispatch prevents the native default. Callbacks are not
awaited, and custom listeners or timers are not disposed automatically.

Keyboard input ignores prevented events, editable controls, composition, and
Ctrl/Meta/Alt shortcuts. Pointer input tracks one primary button-zero gesture
with capture. Cancellation, lost capture, replaced frame, hidden space, or
changed universe bounds discards it.

Coordinates use the whole universe: left/right are `-1`/`1`, top/bottom are
`1`/`-1`, with each axis clamped independently.

- Movement of at least `0.1` is a swipe if horizontal displacement dominates
  or ties; vertical-dominant movement is ignored.
- Smaller gestures with both endpoints at `y <= -0.8` and `abs(x) >= 0.8`
  dispatch `bottomcorner`, preserving focus.
- Other taps choose direction from the endpoint's offset from the space center.
  These gestures focus their originating space before dispatch.

Keyboard and click callbacks receive null `start`/`end`; gestures receive
coordinate pairs. A focused panel participates in navigation and cannot be
hidden until focus moves.
