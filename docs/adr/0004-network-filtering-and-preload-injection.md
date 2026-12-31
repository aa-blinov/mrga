# ADR 0004: Network-Level Filtering and Sandboxed Preload Injection

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Blocking ads and trackers purely via CSS hides elements after they have already been fetched, wasting bandwidth and executing tracking scripts. Conversely, disabling sandboxing in web views rendering third-party/user content creates unnecessary security exposure.

## Decision

Combine two complementary layers:

1. **Network layer (`session.webRequest.onBeforeRequest`):** cancel known advertising and telemetry hosts/paths before download (`src/core/network-filter.ts`) while strictly allowlisting Reddit core, auth, CSS/static assets, and media CDN hosts (`i.redd.it`, `v.redd.it`, `preview.redd.it`, `external-preview.redd.it`, `www.redditstatic.com`, `styles.redditmedia.com`).
2. **Preload layer (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`):** inject `src/styles/reddit-injected.css` and run pure DOM helpers (`src/core/reddit-dom.ts`) for ad container cleanup, active row marking, accessible vertical comment collapse rails (`.mrga-thread-rail`), account/subreddit scraping, and keyboard navigation.

## Rationale

- Prevents ad/tracker network overhead and script execution before render.
- Preserves strict Electron security posture with context isolation and minimal IPC surface via `contextBridge`.
- Separating pure DOM logic (`src/core/reddit-dom.ts`) from Electron preload glue enables full TDD testing under Vitest + jsdom.

## Consequences

- Users can toggle the ad/tracker filter live from the Settings drawer.
- External links clicked with `Cmd/Ctrl+Click` or via "Open in Browser" open in the system default browser through `shell.openExternal` rather than polluting the feed pane.
