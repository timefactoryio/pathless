# Model

Pathless changes content within a shared screen rather than navigating between
URL-based pages.

| Term | Meaning |
| --- | --- |
| Universe | The whole application surface, `#universe`. |
| Space | A record holding a DOM container, navigation index, frame collection, and per-index state maps. |
| Frame | Trusted HTML mounted into a space. The first three spaces share the main frame collection. |
| Panel | A frame tagged `"panel"`, displayed in the fourth space. |
| Focus | The visible space receiving default navigation and keyboard commands, including the panel when focused. |
| Layout | The arrangement of visible spaces, separate from their content. |
| Circuit | The HTTP server delivering encoded frames and named public resources. |

Spaces own navigation and state. Frames supply content and behavior. Layouts
supply geometry. Input dispatches interactions.

## Code boundaries

| Source | Responsibility |
| --- | --- |
| [pathless.go](pathless.go) | Composes the Go components and starts both servers. |
| [zero](zero/zero.go) | Imports resources and stores frames and output collections. |
| [zero/output.go](zero/output.go) | Resource types and binary serialization. |
| [fx/fx.go](fx/fx.go) | Renders embedded client HTML and scripts. |
| [one/one.go](one/one.go) | Builds HTTP servers, routes, CORS, and gzip responses. |
| [fx/pathless.js](fx/pathless.js) | Browser resources, mounting, state, navigation, focus, and layouts. |
| [fx/input.js](fx/input.js) | Keyboard, click, and pointer dispatch. |
| [fx/zero.html](fx/zero.html) | Geometry, startup, and default controls. |

Application templates live outside this module. They can render HTML into
`zero.One` values and register them with `Frames`; no special template API is
required. See [README.md](README.md) for usage.
