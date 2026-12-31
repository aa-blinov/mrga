---
name: MRGA
description: Misha's Reddit Great Again, matte Obsidian Studio split-pane desktop Reddit client with an Editorial Paper light companion
colors:
  primary: "#e06d3b"
  primary-hover: "#f08252"
  primary-light: "#a63812"
  downvote: "#7ca8f8"
  brand-crimson: "#c81e1e"
  neutral-bg: "#131416"
  neutral-sidebar: "#191b1e"
  neutral-elevated: "#22252a"
  neutral-hover: "#1d2025"
  border-subtle: "#2b2f36"
  border-strong: "#636b78"
  text-primary: "#eceeef"
  text-secondary: "#9aa1a9"
  light-bg: "#f7f4ee"
  light-sidebar: "#efece4"
  light-elevated: "#eae4d8"
  light-text: "#1b1a18"
  light-text-secondary: "#5c5852"
typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
rounded:
  sm: "4px"
  md: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
---

# Design System: MRGA

Reading this as: high-density split-pane desktop Reddit client for power readers, in a calm matte Obsidian Studio visual language (with an Editorial Paper light companion), dial `ENERGY 1 / RHYTHM 2 / MOTION 2`.

## Overview

**Creative North Star: "Matte Reading Desk"**

MRGA replaces the bright, crowded modern Reddit web interface with a quiet graphite desk built for long reading sessions. Flat surfaces sit side by side behind crisp hairline dividers so post titles, thumbnails, and comment hierarchies hold full attention.

Motion stays disciplined (`150-180ms` cubic-bezier ease-out) for sidebar collapse, drawer slide, and modal transitions, with zero decorative loops or bounces, and fully respects `prefers-reduced-motion: reduce`.

Key characteristics:
- Calm matte surfaces with no neon glows or heavy gradients.
- High information density in the feed paired with comfortable reading measure in the thread pane.
- One functional copper-orange accent encoding active selection and upvote state only.
- Verified WCAG AA contrast ratios across both Dark and Light themes.

## Colors

All text and UI border pairings were verified mathematically with WCAG 2.x luminance ratio checks.

### Primary

- **Copper Accent** (`#e06d3b`, dark theme): Active nav edge, active post marker, upvote state (`5.63:1` on canvas, `4.70:1` on elevated).
- **Copper Hover** (`#f08252`, dark theme): Accent hover and `:focus-visible` ring (`7.04:1` on canvas, `6.59:1` on sidebar, `5.87:1` on elevated).
- **Rust Accent** (`#a63812`, light theme): Active state and upvote accent on Editorial Paper (`5.99:1` on canvas, `5.57:1` on sidebar, `5.19:1` on elevated).
- **Downvote Slate Blue** (`#7ca8f8` dark / `#2557b8` light): Downvote state and informational links (`7.74:1` dark canvas, `6.10:1` light canvas).
- **Brand Crimson** (`#c81e1e`): Reserved for the `MRGA` app icon and release landing page primary CTA.

### Neutral

| Token | Obsidian Studio (Dark, default) | Editorial Paper (Light, companion) | Role |
| --- | --- | --- | --- |
| `--bg-canvas` | `#131416` | `#f7f4ee` | Main feed and thread reading surface |
| `--bg-sidebar` | `#191b1e` | `#efece4` | Left navigation rail and top chrome |
| `--bg-elevated` | `#22252a` | `#eae4d8` | Selected row, active controls, modal panels |
| `--bg-hover` | `#1d2025` | `#e5dfd2` | Subtle hover surface |
| `--border-subtle` | `#2b2f36` | `#ddd7cc` | Flat 1px structural hairlines |
| `--border-strong` | `#636b78` | `#8c8478` | Input and control boundaries (`>= 3.2:1`) |
| `--text-primary` | `#eceeef` | `#1b1a18` | Titles, body, comments (`15.84:1` on canvas) |
| `--text-secondary` | `#9aa1a9` | `#5c5852` | Subreddit tags, timestamps, metadata (`>= 5.5:1`) |
| `--accent-text` | `#131416` | `#ffffff` | Text on solid `--accent` buttons (`>= 5.6:1`) |

### Named Rules

**The One-Accent Rule.** In the desktop reading UI, copper-orange marks real active selection or upvote state only. It is never used for decorative borders, background washes, or idle buttons.

## Typography

**Display Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif`
**Body Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif`

System UI fonts eliminate external font latency and match native macOS, Windows, and Linux optical sizing. Vote scores, comment counts, and unread badges use `font-variant-numeric: tabular-nums` so numbers align cleanly in vertical columns.

Hierarchy at `1x` UI scale:
- **Wordmark (`MRGA`):** uppercase, bold, tight tracking inside the `44px` top bar.
- **Post / thread title:** `18px` (`600`) in reader pane, compact balanced weight in feed rows.
- **Body / comment text:** `13px` (`400`, `1.5` line height), scalable from `85%` to `150%` via Settings plus automatic `--ui-scale` adjustment on 2K and 4K viewports.
- **Meta labels:** secondary color with tabular numerals for scores, timestamps, and counts.

## Layout

Three-column Split-Pane Master-Detail geometry:
- **Top bar:** `44px` base height (scales with `--ui-scale` up to `54px` on 4K).
- **Left sidebar:** `228px` base width (responsive up to `292px` on 4K), collapsible with `Cmd/Ctrl+B`.
- **Feed column:** scrollable list separated by a `6px` draggable splitter, capped cleanly on ultrawide screens.
- **Thread reader pane:** centered readable article measure, aspect-ratio reserved media stages (`clamp(320px, 56vh, 760px)`), and indented comment guide rails.

Breakpoints scale chrome, icons, wordmark, sort tabs, and typography automatically:
- Mac HD (`1280x800`) and Full HD (`1920x1080`): `1.0x` UI scale.
- 2K QHD (`>= 2200x1200`): `1.12x` UI scale.
- 4K UHD (`>= 3200x1700`): `1.32x` UI scale.

## Elevation & Depth

Pane separation is flat and structural using `1px` `--border-subtle` hairlines rather than drop shadows. Elevation shadows are reserved exclusively for floating overlays (Quick Switcher, Settings Drawer, Shortcuts Modal, image lightbox) so background depth stays visually quiet.

## Shapes

- **Controls and modal cards:** `6px` border radius (`--radius-md`).
- **Inline badges, thumbnails, and keyboard hints:** `4px` border radius (`--radius-sm`).
- **Full-bleed pane dividers and rails:** `0px` square edges.
- **Active row indicator:** `2px` solid `--accent` left edge stripe on selected nav items and feed rows.

## Components

### Buttons

- **Shape:** crisp rectangle with subtle corner rounding (`6px`).
- **Primary:** solid `--accent` fill with `--accent-text` (`5.63:1` dark, `6.57:1` light) for decisive actions like Sign in or Submit.
- **Icon buttons:** ghost surface with geometric `1.5px` stroke inline SVGs (`aria-hidden="true"`), hover elevated fill, and `2px solid` `--focus-ring` with `2px` offset on `:focus-visible`.

### Inputs / Fields

- **Style:** `--bg-canvas` or `--bg-elevated` ground with `1px` `--border-strong` boundary and `6px` radius.
- **Focus:** `2px solid` `--focus-ring` outline with `2px` offset, never relying on color change alone.
- **Error / Disabled:** muted opacity for disabled actions and explicit inline text copy for failure states.

### Media Stage & Video Player

- Aspect-ratio reserved container prevents layout shift while media loads.
- Preview-resolution images (`<= 1080px` posts, `<= 640px` comments) decode asynchronously (`decoding="async"`), with full resolution opened on demand in a lightbox.
- Custom stylized `VideoPlayer` supports play/pause, mute/volume, quality toggle, playback speed, fullscreen, and tears down decoder buffers on unmount.

## Do's and Don'ts

### Do:

- **Do** keep `font-variant-numeric: tabular-nums` on scores, counts, and unread badges.
- **Do** reserve aspect ratio before images or videos load to prevent vertical layout shift.
- **Do** verify every new foreground/background pairing against WCAG AA (`>= 4.5:1` text, `>= 3.0:1` UI borders).
- **Do** scale top-bar chrome, icons, and text via `--ui-scale` and test at HD, FHD, 2K, and 4K.

### Don't:

- **Don't** add duplicate toolbar controls that already live inside Settings or the feed header.
- **Don't** use drop shadows to separate main split panes; use `1px` hairlines.
- **Don't** introduce decorative emojis or unverified external webfont requests in the desktop shell.
- **Don't** ignore `prefers-reduced-motion: reduce` on new drawers, modals, or hover transitions.
