# MRGA

Misha's Reddit Great Again: lightweight cross-platform desktop Reddit client built on Electron, React, TypeScript, and `old.reddit.com`.

[![MRGA desktop split-pane interface](docs/screenshots/mrga-desktop.png)](https://aa-blinov.github.io/mrga/)

Downloads and overview: [aa-blinov.github.io/mrga](https://aa-blinov.github.io/mrga/) | Releases: [GitHub Releases](https://github.com/aa-blinov/mrga/releases)

## Install

Download prebuilt installers for `v1.1.4` from [GitHub Releases](https://github.com/aa-blinov/mrga/releases/tag/v1.1.4):

| Platform | Package |
| --- | --- |
| macOS (Apple Silicon) | `MRGA-1.1.4-mac-arm64.dmg` or `MRGA-1.1.4-mac-arm64.zip` |
| macOS (Intel) | `MRGA-1.1.4-mac-x64.dmg` or `MRGA-1.1.4-mac-x64.zip` |
| Windows (x64) | `MRGA-1.1.4-win-x64-setup.exe` or `MRGA-1.1.4-win-x64-portable.exe` |
| Linux (x64) | `MRGA-1.1.4-linux-x86_64.AppImage` or `MRGA-1.1.4-linux-amd64.deb` |

Every release publishes `SHA256SUMS.txt` so you can verify downloads locally:

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
```

Note: current builds are unsigned (`identity: null` on macOS, no EV certificate on Windows). On macOS, you can clear quarantine if Gatekeeper prompts:

```bash
xattr -dr com.apple.quarantine /Applications/MRGA.app
```

## What it does

- **Split-pane reader:** Three-column desktop layout (`Sidebar | Feed | Reader`) that keeps feed scroll position intact while inspecting threads and comments.
- **Obsidian Studio and Editorial Paper themes:** Matte dark default paired with a warm light companion theme, both calibrated for WCAG AA contrast and automatic scaling on HD, Full HD, 2K, and 4K displays.
- **Authentic `old.reddit.com` data:** Uses structured JSON and HTML parsers with zero Shreddit bloat, keeping idle footprint low on older hardware (`~200 MB phys / ~1.6% CPU` measured after ADR 0008 optimization).
- **Custom Feeds and live search:** Full multireddit CRUD, subreddit autocomplete via `Cmd/Ctrl+K` or `/`, and direct post search with HTML fallback.
- **Power-user reading and filtering:** Read-post dimming, post hiding (`H`), `Top` time range filters, clickable flair filters, local mute filters (subreddits, domains, keywords, flairs), NSFW and spoiler blur toggles, and in-app `u/username` profiles.
- **Comments and publishing:** In-thread comment search (`Cmd/Ctrl+F`), `Next branch` jump (`N` / `P`), loading deeper reply branches, Markdown `Write | Preview`, quote/copy/edit/delete own comments, subreddit info and rules modal, and new post composer.
- **Media and video optimization:** Aspect-ratio reserved stages (zero layout shift), zoomable lightbox (1x to 4x with pan), one-click `Copy image` and `Save` (with `ffmpeg` muxing when installed), RedGIFs v2 video resolution with audio and Reddit fallback, and a custom stylized `VideoPlayer` with `Auto` / `Click` playback and automatic decoder teardown.
- **Inbox, links, and updates:** Real unread count sync, `All`/`Unread` filtering, `Mark read`/`Mark all read`, internal Reddit link and URL routing, silent GitHub release update check, and account sign-out inside Settings.

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Quick switcher, URLs, and live search | `Cmd/Ctrl+K` or `/` |
| Find in comments | `Cmd/Ctrl+F` |
| Next / previous branch | `N` / `P` |
| Hide selected post | `H` |
| Toggle sidebar | `Cmd/Ctrl+B` |
| Expand reading pane | `Cmd/Ctrl+\` |
| Refresh feed | `Cmd/Ctrl+R` |
| Next / previous post | `J` / `K` |
| Open selected post | `Enter` / `O` |
| Upvote / downvote post | `U` / `D` |
| Save post | `S` |
| Close dialog or thread | `Esc` |
| Keyboard shortcuts help | `?` |

### Security defaults

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, single-file preloads, strict CSP, and blocked `<webview>` attachment.
- Default-deny Electron permission handler allowing only `fullscreen` and `clipboard-sanitized-write`.
- Single-instance lock, production DevTools disabled, and safe external URL validation (`http:`, `https:`, `mailto:` only).
- Network-level ad and tracker filtering, capped 80 MB disk cache, `content-visibility: auto`, and automatic video decoder release.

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

Further documentation lives in [docs/README.md](docs/README.md), [DESIGN.md](DESIGN.md), [PRODUCT.md](PRODUCT.md), and [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) Copyright (c) 2026 Alexander Blinov.
