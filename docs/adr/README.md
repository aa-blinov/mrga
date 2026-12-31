# Architecture Decision Records (ADR)

This directory documents the key technical and design decisions for **MRGA** (desktop split-pane Reddit client).

| ID | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](./0001-electron-webcontentsview-architecture.md) | Electron with `WebContentsView` instead of Tampermonkey, Tauri, or `<webview>` | Accepted | 2026-12-31 |
| [0002](./0002-old-reddit-modernization-base.md) | Modernize `old.reddit.com` instead of patching Shreddit (`www.reddit.com`) | Accepted | 2026-12-31 |
| [0003](./0003-split-pane-master-detail-layout.md) | Three-column Split-Pane Master-Detail layout | Accepted | 2026-12-31 |
| [0004](./0004-network-filtering-and-preload-injection.md) | Network-level `webRequest` filtering plus sandboxed preload CSS/DOM injection | Accepted | 2026-12-31 |
| [0005](./0005-obsidian-studio-design-system-and-a11y.md) | Obsidian Studio (Dark) + Editorial Paper (Light) design system and WCAG AA accessibility | Accepted | 2026-12-31 |
| [0006](./0006-structured-json-html-parser-and-native-react-reader.md) | Structured JSON/HTML parsers and native React reader replacing raw `WebContentsView` HTML | Accepted | 2026-12-31 |
| [0007](./0007-redgifs-v2-api-and-reddit-fallback.md) | RedGIFs v2 API resolution with audio and Reddit preview fallback | Accepted | 2026-12-31 |
| [0008](./0008-low-end-pc-media-and-memory-optimization.md) | Low-end PC media, memory, and leak optimization | Accepted | 2026-12-31 |
