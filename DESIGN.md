# MRGA Design System

> Reading this as: high-density split-pane desktop Reddit client for power readers, in a calm matte Obsidian Studio visual language (with an Editorial Paper light companion), dial `ENERGY 1 / RHYTHM 2 / MOTION 2`.

## Dials

- **ENERGY 1 (Calm):** matte flat surfaces, no neon glows, no gradients, content leads.
- **RHYTHM 2 (Balanced):** uniform dense post rows in the feed paired with generous readable measure and vertical indentation rhythm in the thread reader.
- **MOTION 2 (Balanced transitions):** crisp 150-180ms cubic-bezier ease-out transitions on sidebar collapse, drawer slide, modal enter/exit, and hover/active states for spatial continuity; zero decorative loops, zero bounces. Respects `prefers-reduced-motion: reduce`.

## Palette (Max 2 core neutrals + 1 accent)

All text and UI border pairings were verified mathematically with WCAG 2.x luminance ratio checks (`antislop-human/contrast-check.py`).

### Obsidian Studio (Dark, default)

| Token | Value | Role & Verified Contrast |
| --- | --- | --- |
| `--bg-canvas` | `#131416` | Main feed and thread reading surface |
| `--bg-sidebar` | `#191B1E` | Left navigation rail and top chrome |
| `--bg-elevated` | `#22252A` | Selected row, active controls, modal panels |
| `--bg-hover` | `#1D2025` | Subtle hover surface |
| `--border-subtle` | `#2B2F36` | Flat 1px structural hairlines |
| `--border-strong` | `#636B78` | Input and control boundaries (3.43:1 on canvas, 3.21:1 on sidebar) |
| `--text-primary` | `#ECEEEF` | Titles, body, comments (15.84:1 on canvas, 13.21:1 on elevated) |
| `--text-secondary` | `#9AA1A9` | Subreddit tags, timestamps, metadata (7.06:1 on canvas, 6.61:1 on sidebar, 5.89:1 on elevated) |
| `--accent` | `#E06D3B` | Active nav edge, active post marker, upvote state (5.63:1 on canvas, 4.70:1 on elevated) |
| `--accent-hover` | `#F08252` | Accent hover and focus ring (7.04:1 on canvas, 6.59:1 on sidebar, 5.87:1 on elevated) |
| `--accent-text` | `#131416` | Text placed on solid `--accent` buttons (5.63:1) |
| `--downvote` | `#7CA8F8` | Downvote state and informational links (7.74:1 on canvas, 6.45:1 on elevated) |
| `--focus-ring` | `#F08252` | Keyboard `:focus-visible` outline (`2px solid`, 2px offset) |

### Editorial Paper (Light, companion)

| Token | Value | Role & Verified Contrast |
| --- | --- | --- |
| `--bg-canvas` | `#F7F4EE` | Warm paper reading surface |
| `--bg-sidebar` | `#EFECE4` | Muted linen navigation rail |
| `--bg-elevated` | `#EAE4D8` | Selected row, active controls, modal panels |
| `--bg-hover` | `#E5DFD2` | Subtle hover surface |
| `--border-subtle` | `#DDD7CC` | Flat 1px structural hairlines |
| `--border-strong` | `#8C8478` | Input and control boundaries (3.36:1 on canvas) |
| `--text-primary` | `#1B1A18` | Titles, body, comments (15.84:1 on canvas) |
| `--text-secondary` | `#5C5852` | Subreddit tags, timestamps, metadata (6.43:1 on canvas, 5.98:1 on sidebar, 5.58:1 on elevated) |
| `--accent` | `#A63812` | Active nav edge, active post marker, upvote state (5.99:1 on canvas, 5.57:1 on sidebar, 5.19:1 on elevated) |
| `--accent-hover` | `#8C2D0D` | Accent hover state |
| `--accent-text` | `#FFFFFF` | Text placed on solid `--accent` buttons (6.57:1) |
| `--downvote` | `#2557B8` | Downvote state and informational links (6.10:1 on canvas, 5.29:1 on elevated) |
| `--focus-ring` | `#A63812` | Keyboard `:focus-visible` outline (`2px solid`, 2px offset) |

## Typography & Geometry

- **UI & Feed Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif` (zero external font latency, native macOS/Windows/Linux optical sizing).
- **Numerals:** `font-variant-numeric: tabular-nums` on vote scores, comment counts, and unread badges so columns align straight vertically.
- **Border Radius:** `6px` on controls and modal cards, `4px` on inline badges/thumbnails, `0px` on full-bleed pane dividers. No pill-everything styling.
- **Spacing:** `4px` base unit (`44px` top bar, `228px` sidebar, `6px` draggable splitter, `40px` detail header).

## Key Design Decisions (R-31)

- **Why Obsidian Studio dark default:** Long-form desktop Reddit sessions benefit from matte graphite luminance that minimizes glare while keeping crisp contrast on typography.
- **Why Editorial Paper light companion:** A working high-contrast light mode ensures comfortable daylight reading and satisfies user choice (R-21, R-34).
- **Why one warm copper-orange accent:** Preserves a subtle nod to Reddit heritage while keeping visual noise low so only active states and upvotes draw the eye.
- **Why flat hairlines instead of shadows:** Pane separation is structural, not floating; reserving elevation shadow strictly for overlays (Quick Switcher, Settings Drawer, Shortcuts Modal) keeps hierarchy sharp.
- **Why left edge stripe on active rows only:** The `2px` `--accent` bar on the selected post/nav item encodes real active selection state, never decoration.
- **Why geometric 1.5px stroke inline SVGs:** Matches the matte editorial utility tone with zero external icon dependency and consistent weight (`aria-hidden="true"`).
- **Why wordmark `MRGA` only:** No custom logo asset was specified (R-23), so a clean uppercase typographic wordmark represents the app honestly.
