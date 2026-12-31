# Changelog

All notable changes to MRGA (Misha's Reddit Great Again) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added

- Split-pane master-detail desktop Reddit client over `old.reddit.com` with Obsidian Studio (Dark) and Editorial Paper (Light) themes.
- Full Custom Feeds (multireddits) CRUD, subreddit search/subscribe modal, and live subreddit/post search inside `Cmd/Ctrl+K` Quick Switcher.
- RedGIFs v2 video resolution with audio and cascading Reddit preview fallback, plus custom stylized `VideoPlayer` with quality toggle, playback speed, and keyboard controls.
- Comment inline media rendering, aspect-ratio reserved stages to prevent layout shift, and fullscreen lightbox for original-resolution images.
- Inbox unread sync, `All`/`Unread` filter, `Mark read`/`Mark all read`, Markdown rendering with relative links, private message reader with reply form, and Notifications overlay access.
- Red MAGA-style `MRGA` icon suite (`png`, `icns`, `ico`) and custom DMG/NSIS installer artwork for macOS (`arm64`, `x64`), Windows (`x64` setup and portable), and Linux (`AppImage`, `deb`).
- Pre-release security hardening: single-instance lock, default-deny permission handler, blocked `<webview>` attachment, safe external URL handling, disabled production DevTools, and macOS Hardened Runtime entitlements.

### Changed

- Rebranded tagline to **Misha's Reddit Great Again** with clean metadata, `LICENSE`, `README.md`, and `CHANGELOG.md`.
- Removed redundant `TopBar` theme/density toggles and built-in browser globe buttons; replaced the Settings icon with a clear gear cog.
- Fixed HTML search result parsing for live `old.reddit.com/search/` markup where `href` precedes `class="search-title"`.

### Performance

- Lazy, disposable `WebContentsView` lifecycle, resolution-aware preview images (`<= 1080px` posts/galleries, `<= 640px` comments), `decoding="async"`, `content-visibility: auto`, video auto-pause and decoder teardown on unmount, and timeout-bounded network fetches.
