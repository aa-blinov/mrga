# Architecture

How MRGA is put together.

## The shape

MRGA is an Electron desktop shell with a React 19 split-pane reader fed by structured JSON and HTML parsers over `old.reddit.com`. Heavy browser rendering is kept out of the hot path; a lazy, disposable `WebContentsView` is used only for sign-in or explicit modern-Reddit escapes.

| Module | What it is responsible for |
| --- | --- |
| `src/core/` | Pure TypeScript domain logic: URL routing, network ad/tracker filter, layout geometry, app security guards, settings validation, RedGIFs v2 resolver, JSON and HTML Reddit parsers. |
| `src/shared/` | Shared IPC channel constants, state snapshot types, and the `MrgaBridge` contract. |
| `src/main/` | Electron main process, single-instance lock, session permission guards, `ViewManager`, RedGIFs header filter, IPC registration, and settings persistence. |
| `src/preload/` | Sandboxed single-file preload scripts (`shell-preload.ts` exposing `window.mrga`, and `reddit-preload.ts` for CSS/DOM injection inside auth/escape views). |
| `src/renderer/` | React 19 UI shell (`TopBar`, `Sidebar`, `FeedPane`, `ThreadPane`, `InboxView`, `QuickSwitcher`, `SettingsDrawer`, `ShortcutsModal`, `VideoPlayer`) and CSS token sheets. |
| `tests/` | Vitest unit and component suite covering `src/core/` and `src/renderer/`. |

## The data flow

```text
User action (React shell)
  -> window.mrga IPC call (shell-preload)
  -> ViewManager / RedditService (main process, persist:mrga cookies)
  -> old.reddit.com JSON (HTML fallback on 403/search) + RedGIFs v2 API
  -> src/core parsers (normalize media previews, links, markdown, comments)
  -> typed state snapshot -> React split-pane reader
```

## Decisions worth knowing about

The full decision history lives in [adr/README.md](adr/README.md). Key invariants:

### Authentic `old.reddit.com` data instead of Shreddit

Shreddit adds heavy client bundles and aggressive hydration overhead. Parsing `old.reddit.com` JSON with an HTML fallback keeps idle memory near `~200 MB` physical and CPU near `~1.6%` (`docs/adr/0008-low-end-pc-media-and-memory-optimization.md`).

### Single-file sandboxed preloads

Preload bundles cannot split into shared ESM chunks when `sandbox: true` is active. `electron.vite.config.ts` keeps both preload entry points standalone.

### Preserved `userData` partition

Keeping `"name": "mrga"` in `package.json` ensures Electron resolves the same `userData/mrga/Partitions/mrga/` directory across upgrades so authenticated cookies stay intact.

## Boundaries

- `src/core/` must remain pure TypeScript with zero Electron or React imports so every parser, guard, and layout helper is testable directly under Node/Vitest.
- `src/renderer/` must never import from `electron` or `src/main/`; all host communication goes through `window.mrga` typed in `src/shared/ipc.ts`.
- External navigation is allowed only for `http:`, `https:`, and `mailto:` targets after validation.
