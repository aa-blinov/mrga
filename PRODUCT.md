# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

Desktop Electron application targeting macOS (`arm64`, `x64`), Windows (`x64` installer and portable), and Linux (`x64` AppImage and Debian package). The layout adapts across Mac HD (`1280x800`), Full HD (`1920x1080`), 2K QHD (`2560x1440`), and 4K UHD (`3840x2160`).

## Users

Power Reddit readers who dislike the low-density, ad-heavy modern web UI (Shreddit) and want a fast, keyboard-first desktop client that runs comfortably on older or low-memory machines.

## Product Purpose

MRGA ("Misha's Reddit Great Again") replaces the noisy modern Reddit web experience with a calm three-column Split-Pane Master-Detail desktop client backed by authentic `old.reddit.com` data and the user's own session cookies. Success means instant feed browsing, preserved scroll position while reading threads, working inline media/RedGIFs playback, reliable Inbox reading, and low idle memory/CPU consumption.

## Positioning

Unlike Tampermonkey user scripts or browser wrappers around Shreddit, MRGA runs a native React 19 split-pane reader fed by structured JSON and HTML parsers over `old.reddit.com`, with network-level ad/tracker blocking and strict video decoder teardown. It does not require custom Reddit OAuth API keys.

## Operating Context

1. User launches MRGA and signs in through a dedicated isolated `persist:mrga` session when needed.
2. User browses Home, Popular, All, Saved, Upvoted, Inbox, Custom Feeds (multireddits), or subscribed subreddits from the left rail while keeping feed scroll position intact.
3. User navigates with mouse or keyboard (`J`/`K`, `Enter`/`O`, `U`/`D`, `S`, `Cmd/Ctrl+K` or `/`, `Cmd/Ctrl+B`, `Cmd/Ctrl+\`, `Esc`, `?`).
4. User views inline images, galleries, and RedGIFs/Reddit videos directly in the reader pane without layout shift, opening full-resolution images in a lightbox or external URLs in the system browser.

## Capabilities and Constraints

Confirmed capabilities:
- Three-column split-pane layout (`Sidebar | Feed | Reader`) with resizable feed/thread divider and focus expansion mode.
- Obsidian Studio (Dark, default) and Editorial Paper (Light, companion) themes with WCAG AA verified contrast ratios.
- Custom Feeds (multireddits) CRUD, live subreddit autocomplete (`Cmd/Ctrl+K` or `/`), and direct post search with HTML fallback.
- RedGIFs v2 video resolution with audio and cascading Reddit preview fallback, plus a custom stylized `VideoPlayer` with auto-pause and decoder teardown.
- Comment inline media rendering, aspect-ratio reserved media stages, and fullscreen image lightbox.
- Inbox unread sync, `All`/`Unread` filtering, `Mark read`/`Mark all read`, Markdown rendering with relative links, private message reader with reply form, and quick access to Reddit notifications.
- Default-deny Electron permission policy, single-instance lock, blocked `<webview>` attachment, safe external URL handling (`http:`, `https:`, `mailto:` only), disabled production DevTools, and macOS Hardened Runtime entitlements.

Constraints and non-goals:
- No custom OAuth API client or API key management.
- Preserves `"name": "mrga"` so existing `userData/mrga` cookies remain intact.
- Cross-platform builds currently ship unsigned (macOS `identity: null`, no Windows EV cert), so OS SmartScreen/Gatekeeper warnings may appear on first run.
- Auto-updater server integration is not configured; updates are downloaded from GitHub Releases.

Open questions not yet answered:
- Whether to invest in Apple Developer ID notarization and Windows code signing certificates for future releases.

## Brand Commitments

- Name: **MRGA** (**Misha's Reddit Great Again**).
- App icon: red MAGA-inspired `MRGA` icon suite across `build/icon.png`, `build/icon.icns`, and `build/icon.ico`.
- UI shell visual identity: matte Obsidian Studio dark default with Editorial Paper light companion and warm copper-orange `#E06D3B` / `#A63812` functional accent.
- Wordmark in top bar: clean uppercase `MRGA`.

## Evidence on Hand

- Measured live low-end optimization profile (`docs/adr/0008-low-end-pc-media-and-memory-optimization.md`): idle footprint dropped from `517-536 MB phys / 8-11% CPU` (`712 MB RSS`) to `199-207 MB phys / ~1.6% CPU` (`504 MB RSS`).
- Measured 4-resolution scaling captures: verified zero horizontal overflow on `1280x800`, `1920x1080`, `2560x1440`, and `3840x2160`.
- Automated test suite: Vitest unit and component tests covering `src/core/` parsers, security guards, layout math, settings store, and UI components.
- Built artifacts: `dist/` cross-platform installers for macOS (`arm64`, `x64`), Windows (`x64`), and Linux (`x64`), plus `docs/screenshots/mrga-desktop.png` and `site/assets/app-preview.png`.
- What does not exist and must not be claimed: no user testimonials, no telemetry analytics, no signed/notarized builds, no mobile app, and no built-in Reddit Chat replacement.

## Product Principles

1. **Speed and low overhead first.** Avoid heavy runtime bloat, decode media conservatively, and release video decoders immediately on unmount.
2. **Reading density without clutter.** Keep feed rows scannable, comment threads structured with collapse rails, and redundant controls out of the chrome.
3. **Keyboard-first parity.** Core reading, voting, saving, searching, and pane toggles must work without reaching for the mouse.
4. **Honest authentication and state.** Do not show empty broken feeds before sign-in; distinguish empty, loading, logged-out, and error states explicitly.
5. **Security by default.** Sandbox renderers, isolate preloads, deny permissions by default, and validate every external navigation target.

## Accessibility & Inclusion

- Both Obsidian Studio (Dark) and Editorial Paper (Light) themes meet WCAG AA luminance contrast ratios for text, secondary metadata, borders, and focus rings (documented in `DESIGN.md`).
- Full keyboard navigation with visible `2px solid` `:focus-visible` outlines.
- `prefers-reduced-motion: reduce` disables non-essential transitions and scroll animations.
- User-adjustable font scale (`85%` to `150%`) plus automatic viewport scaling on 2K and 4K displays.
- Formal screen-reader audit across NVDA/VoiceOver has not yet been performed.
