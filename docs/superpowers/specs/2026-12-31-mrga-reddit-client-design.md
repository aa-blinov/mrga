# MRGA Desktop Client Design Spec

- **Date:** 2026-12-31
- **Product:** MRGA (cross-platform desktop Reddit client)
- **Visual Direction:** Obsidian Studio (Dark, default) + Editorial Paper (Light, companion)
- **Related ADRs:** [ADR 0001](../../adr/0001-electron-webcontentsview-architecture.md), [ADR 0002](../../adr/0002-old-reddit-modernization-base.md), [ADR 0003](../../adr/0003-split-pane-master-detail-layout.md), [ADR 0004](../../adr/0004-network-filtering-and-preload-injection.md), [ADR 0005](../../adr/0005-obsidian-studio-design-system-and-a11y.md)

## Intent & Goals

Replace the noisy, low-density modern Reddit web UI (Shreddit) with a fast, high-density, keyboard-first desktop reading experience using modernized `old.reddit.com` inside a three-column Split-Pane Electron shell.

Core goals:
- High information density (`Compact` and `Cozy` modes) without wasted screen margins.
- Persistent feed scroll position while inspecting threads side by side.
- One-click sidebar access to core feeds, pinned favorites, and real alphabetical subscriptions.
- Readable comment threads with crisp vertical collapse guide rails and no infinite "Trending" tail.
- Network-level ad/tracker blocking and safe escape hatch for modern-only Reddit features (e.g. Chat).
- Full WCAG AA contrast across both Dark and Light themes and complete keyboard operation.

## Non-Goals

- Implementing a custom OAuth API client with Reddit API rate-limit keys.
- Rewriting Reddit's backend or comment submission protocol (uses native authenticated session cookies).
- Shipping fake placeholder feeds, invented analytics, or decorative dashboards.

## Architecture Overview

```text
+----------------------------------------------------------------------+
| TopBar (44px): [Sidebar] MRGA | [Search / Jump Cmd+K] | Compact|Cozy |
+---------------+--------------------------+---+-----------------------+
| Sidebar       | Feed WebContentsView     |   | Detail Header (40px)  |
| (228px)       | (old.reddit.com listing) | S |-----------------------|
| - Quick Nav   |                          | p | Thread WebContentsView|
| - Favorites   |                          | l | (old.reddit.com post  |
| - Subreddits  |                          | i |  & comments)          |
|   (real subs) |                          | t | or Empty/Loading/Err  |
+---------------+--------------------------+---+-----------------------+
```

When a Shell modal/drawer (`QuickSwitcher`, `SettingsDrawer`, `ShortcutsModal`) is open, native `WebContentsView` children are hidden so overlays render reliably without z-order clipping. When "Open in New Reddit" is active, the dedicated `modern` `WebContentsView` occupies the content area to the right of the sidebar.

## Module Boundaries

- `src/core/` (pure TypeScript, 100% unit-tested with Vitest):
  - `url-router.ts`: URL classification, safe `old.reddit.com` rewrites, subreddit/section builders.
  - `network-filter.ts`: ad and telemetry request blocker with safe Reddit/media allowlist.
  - `layout-bounds.ts`: deterministic rectangle computation for all `WebContentsView` panes and narrow/focus/overlay modes.
  - `settings-store.ts`: validated defaults, sanitization, favorites and recents helpers.
  - `reddit-dom.ts`: DOM cleanup, account/subscription extraction, delegated feed handlers, comment collapse rails, and keyboard navigation.
- `src/shared/ipc.ts`: shared IPC channel constants, state types, and `MrgaBridge` interface.
- `src/styles/reddit-injected.css`: Obsidian Studio & Editorial Paper theme injection for `old.reddit.com`.
- `src/preload/`: `shell-preload.ts` (`window.mrga`) and `reddit-preload.ts` (CSS/DOM injection and IPC sync).
- `src/main/`: `index.ts`, `view-manager.ts`, `settings-persistence.ts`.
- `src/renderer/src/`: React 19 shell components (`TopBar`, `Sidebar`, `DetailPane`, `QuickSwitcher`, `SettingsDrawer`, `ShortcutsModal`, `Icons`, `App`).

## UI States (R-27)

- **Empty Thread Pane:** explains no post is selected and mentions `J/K` + `Enter` or clicking a post.
- **Loading Thread Pane:** states which thread is loading.
- **Error Thread Pane:** states the failure reason and provides a Retry button and Open in Browser action.
- **Logged-Out Sidebar:** states subscriptions require sign-in and shows a working "Sign in to Reddit" button.
- **Loading Sidebar:** shows calm text status while reading account state from the loaded page.
