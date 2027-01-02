# MRGA

**Misha's Reddit Great Again**: a fast, lightweight, cross-platform desktop Reddit client built on Electron, React, TypeScript, and `old.reddit.com`.

[![Latest Release](https://img.shields.io/github/v/release/aa-blinov/mrga?color=ff6b35&label=release)](https://github.com/aa-blinov/mrga/releases/latest)
[![CI](https://github.com/aa-blinov/mrga/actions/workflows/ci.yml/badge.svg)](https://github.com/aa-blinov/mrga/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-555555.svg)](https://github.com/aa-blinov/mrga/releases/latest)
[![GitHub Stars](https://img.shields.io/github/stars/aa-blinov/mrga?style=social)](https://github.com/aa-blinov/mrga/stargazers)

[![MRGA desktop split-pane interface](docs/screenshots/mrga-desktop.png)](https://aa-blinov.github.io/mrga/)

[Landing page](https://aa-blinov.github.io/mrga/) | [Latest release](https://github.com/aa-blinov/mrga/releases/latest) | [Changelog](CHANGELOG.md) | [Report a bug](https://github.com/aa-blinov/mrga/issues/new/choose) | [Discussions](https://github.com/aa-blinov/mrga/discussions)

## Install

Download prebuilt installers for `v1.1.15` from [GitHub Releases](https://github.com/aa-blinov/mrga/releases/tag/v1.1.15):

| Platform | Package |
| --- | --- |
| macOS (Apple Silicon) | `MRGA-1.1.15-mac-arm64.dmg` or `MRGA-1.1.15-mac-arm64.zip` |
| macOS (Intel) | `MRGA-1.1.15-mac-x64.dmg` or `MRGA-1.1.15-mac-x64.zip` |
| Windows (x64) | `MRGA-1.1.15-win-x64-setup.exe` or `MRGA-1.1.15-win-x64-portable.exe` |
| Linux (x64) | `MRGA-1.1.15-linux-x86_64.AppImage` or `MRGA-1.1.15-linux-amd64.deb` |

Every release publishes `SHA256SUMS.txt` so you can verify downloads locally:

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
```

Note: current builds are unsigned (`identity: null` on macOS, no EV certificate on Windows). On macOS, clear quarantine if Gatekeeper prompts:

```bash
xattr -dr com.apple.quarantine /Applications/MRGA.app
```

## What it does

Modern Reddit is heavy, ad-filled, and hard to scan on desktop. MRGA brings back the speed and signal density of `old.reddit.com` inside a native-feeling, keyboard-first split-pane app with zero trackers, local privacy, and offline conveniences.

- **Three-column split-pane reader (`Sidebar | Feed | Reader`)** with instant `paneOrder` swapping (feed left or right), collapsible sidebar, and preserved scroll position while reading threads.
- **Built for speed and low footprint:** authentic `old.reddit.com` JSON and HTML parsing, `content-visibility: auto`, capped 80 MB disk cache, automatic video decoder teardown, and zero Shreddit bloat (`~200 MB phys / ~1.6% CPU` idle after ADR 0008).
- **Offline EN to RU translation bundled locally:** powered by `@anylang/bergamot-wasm` in a dedicated worker thread so translating posts, individual comments, or batch top comments never freezes the UI and never leaves your machine.
- **Local Saved organizer:** main-process-owned index (up to 1,000 saved posts) with custom folders, instant local search, overlap cursor resume, and per-account isolation cleared on sign-out.
- **Eco-friendly Reddit API usage:** lazy on-demand comment loading when browsing with arrow keys, `limit=50` feeds, smart refresh, skipping empty threads/unread checks, and a live HTTP 429 rate-limit countdown.
- **Obsidian Studio, Editorial Paper, and System themes:** matte dark and warm light themes calibrated for WCAG AA contrast across HD, Full HD, 2K, and 4K displays.
- **Custom Feeds, search, and filtering:** full multireddit CRUD, subreddit autocomplete via `Cmd/Ctrl+K` or `/`, recent threads history, `Top` time ranges, clickable flair filters, read-post dimming, post hiding (`H`), and local mute filters (subreddits, domains, keywords, flairs).
- **Media and video player:** aspect-ratio reserved stages (zero layout shift), zoomable lightbox (1x to 4x with pan), one-click `Copy image` and `Save` (with `ffmpeg` audio muxing when installed), RedGIFs v2 resolution with audio, and custom `VideoPlayer` controls.
- **Inbox, profiles, and backups:** real unread sync, `All`/`Unread` filtering, `Mark read`/`Mark all read`, in-app `u/username` profiles, subreddit rules/info modal, new post composer, JSON settings export/import, and silent update checks.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Quick switcher, URLs, live search, recent threads | `Cmd/Ctrl+K` or `/` |
| Jump to Favorites 1 to 9 | `Cmd/Ctrl+1..9` |
| Switch focus between feed and reader | `Left` / `Right` |
| Browse posts (feed) or scroll post (reader) | `Up` / `Down` |
| Next / previous post | `J` / `K` |
| Open selected post | `Enter` / `O` |
| Scroll reader page down / up | `Space` / `Shift+Space` |
| Jump to top / bottom of reader | `Home` / `End` |
| Find in comments | `Cmd/Ctrl+F` |
| Next / previous comment branch | `N` / `P` |
| Translate active post (EN to RU offline) | `T` |
| Toggle global Silent (muted) mode | `M` |
| Open image or gallery fullscreen | `L` |
| Step gallery slides inline | `[` / `]` |
| Upvote / downvote post | `U` / `D` |
| Save / hide post | `S` / `H` |
| Toggle sidebar | `Cmd/Ctrl+B` |
| Expand reading pane | `Cmd/Ctrl+\` |
| Refresh feed | `Cmd/Ctrl+R` |
| Close lightbox, modal, or thread | `Esc` |
| Keyboard shortcuts help | `?` |

## Security defaults

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, single-file preloads, strict CSP, and blocked `<webview>` attachment.
- `will-navigate` locked to the bundled renderer HTML in production (and the Vite dev origin in development), plus main-window sender checks on IPC handlers.
- Default-deny Electron permission handler allowing only `fullscreen` and `clipboard-sanitized-write`.
- Single-instance lock, production DevTools disabled, and safe external URL validation (`http:`, `https:`, `mailto:` only).
- Network-level ad and tracker filtering, capped 80 MB disk cache, and verified SHA-256 checksums for bundled translation models.

## Development

Requires Node.js `>= 22.0.0` and `pnpm`.

```bash
pnpm install
pnpm dev          # Start Vite dev server and Electron shell
pnpm test         # Run Vitest unit and component suite
pnpm typecheck    # Typecheck main, preload, core, and renderer
pnpm build        # Build production bundles in out/
```

Build installers locally:

```bash
pnpm package:mac    # macOS arm64 + x64 (.dmg, .zip)
pnpm package:win    # Windows x64 NSIS setup + portable (.exe)
pnpm package:linux  # Linux x64 (.AppImage, .deb)
pnpm package:all    # Build all desktop targets into dist/
```

Further documentation lives in [docs/README.md](docs/README.md), [DESIGN.md](DESIGN.md), [PRODUCT.md](PRODUCT.md), [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and [CHANGELOG.md](CHANGELOG.md).

## Support the project

If MRGA makes Reddit faster and calmer for you, consider giving it a star on GitHub and sharing feedback or feature ideas in [Discussions](https://github.com/aa-blinov/mrga/discussions). Contributions are welcome via [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) Copyright (c) 2026 Alexander Blinov.
