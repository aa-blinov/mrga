# ADR 0003: Three-Column Split-Pane Master-Detail Layout

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Three desktop navigation layouts were presented to the user:

1. Sidebar + Browser Tabs.
2. Three-column Split-Pane (Sidebar + Feed + Thread).
3. Sidebar + Single Content View.

The user explicitly selected **Split-Pane (option B)**.

## Decision

Implement a three-column layout:

1. **Collapsible Left Sidebar (React Shell, `228px`):** quick sections (`Home`, `Popular`, `All`, `Saved`, `History`, `Upvoted`, `Inbox`), Favorites, and alphabetical real subscriptions.
2. **Middle Feed Pane (`WebContentsView`):** high-density `old.reddit.com` listing that keeps scroll position intact when selecting posts.
3. **Right Detail/Thread Pane (`WebContentsView` + React header bar):** opens the selected post and comments side by side, separated by a draggable and keyboard-accessible splitter (`6px`).

On narrow windows (`< 920px`), the layout collapses cleanly into a single-pane toggle between Feed and Thread with a Back button. Users can also toggle Focus Mode (`Cmd/Ctrl+\`) to expand the thread across the content area.

## Rationale

- Eliminates context-switching lag between scanning posts and reading discussions.
- Preserves feed scroll position natively in a separate `WebContentsView` process without hacky history state restoration.
- Because `WebContentsView` sits above HTML in z-order, modals/drawers explicitly hide the views while open (`shellOverlayOpen: true`), and Empty/Loading/Error states appear cleanly underneath when `threadStatus !== 'ready'`.

## Consequences

- Shell overlays hide underlying views while open, preventing native z-order clipping bugs across all platforms.
- Pane ratio (`splitRatio`) is clamped (`[0.26, 0.65]`) and persisted in user settings.
