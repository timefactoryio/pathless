# Model

Pathless is a closed runtime with an open-ended content surface. Its shell,
resource pipeline, screen allocation, navigation, state, and interaction model
stay constant. Frames define the application.

Building on Pathless means composing frames rather than rebuilding the
infrastructure around each screen. A frame's complexity belongs to its feature:
it can be a document, controls, a visualization, an editor, or another experience.

## Terms

| Term | Meaning |
| --- | --- |
| Entry | Metadata and bytes: `zero.One`. |
| Collection | Entry pointers: `zero.N`. |
| Universe | The whole application surface, `#universe`. |
| Space | A screen region with its own navigation index and per-frame state. |
| Frame | Trusted HTML supplying content and behavior. The first three spaces share the main frame collection. |
| Panel | A frame tagged `panel`, allocated to the fourth space. |
| Focus | The visible space receiving default navigation and keyboard commands. |
| Layout | The arrangement of spaces, independent of their content. |
| Circuit | The server delivering encoded frames and named public collections. |

Spaces own navigation and state. Frames own content and behavior. Layouts
allocate screen area. The interaction layer dispatches keyboard and pointer
input to the frame or the shared runtime.

## Boundaries

**`zero` prepares content.** `Input` loads entries. `Frame` begins composition;
`Frames` renders, removes temporary metadata, and registers the result.
`Output` registers public collections. Encoding supplies a common transport.

**`fx` presents content.** The shell fetches and decodes frames, allocates them
to spaces, and supplies navigation, focus, layouts, state, and input dispatch.

**`one` delivers content.** It serves the generated shell and snapshots of
the registered collections. `pathless` connects all three packages.

The circuit is a built-in source, not a restriction. Frames can fetch external
URLs or APIs, generate their own content, and use browser capabilities.
"Closed" describes the runtime contract, not isolation from external data or
a security sandbox.

See [README.md](README.md) to build frames and [mechanics.md](mechanics.md)
for implementation details.
