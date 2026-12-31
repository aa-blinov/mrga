# ADR 0005: Obsidian Studio Design System and WCAG AA Accessibility

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

After comparing three generated UI concepts (Editorial Paper, Obsidian Studio, and Swiss Slate), the user selected **Obsidian Studio** as the primary direction, while also needing a working light theme for daylight reading and strict anti-slop / accessibility compliance.

## Decision

Ship **Obsidian Studio (Dark)** as the default theme and **Editorial Paper (Light)** as the fully supported companion theme, sharing one semantic CSS variable contract across both the React shell (`src/renderer/src/styles/tokens.css`) and injected `old.reddit.com` styles (`src/styles/reddit-injected.css`).

All foreground/background pairs meet WCAG AA (4.5:1 normal text, 3:1 large text and non-text UI boundaries), verified with `contrast-check.py`:

- Dark canvas `#131416`: primary text `#ECEEEF` (15.84:1), secondary `#9AA1A9` (7.06:1), accent `#E06D3B` (5.63:1), border-strong `#636B78` (3.43:1).
- Light canvas `#F7F4EE`: primary text `#1B1A18` (15.84:1), secondary `#5C5852` (6.43:1), accent `#A63812` (5.99:1), border-strong `#8C8478` (3.36:1).

Dials are locked to `ENERGY 1 / RHYTHM 2 / MOTION 1`: matte surfaces, no glows, no gradients, no glassmorphism blur, no decorative emojis, no em dashes in copy, native `<button>`/`<a href>` controls, visible `:focus-visible` outlines, `cursor: pointer`, and `@media (prefers-reduced-motion: reduce)`.

## Rationale

- Prevents visual fatigue during long reading sessions and guarantees contrast parity across both themes.
- Shared tokens ensure the React shell and the embedded `old.reddit.com` panes feel like one cohesive desktop app instead of a browser wrapper.

## Consequences

- Light mode accent (`#A63812`) is slightly deeper than the raw concept hex (`#C84B1F`) because `#C84B1F` failed 4.5:1 on `#F7F4EE` (4.27:1). The darkened value passes across all light surfaces (5.19:1 to 5.99:1).
- All interactive chrome states (Empty, Loading, Error) are explicitly rendered and keyboard-navigable.
