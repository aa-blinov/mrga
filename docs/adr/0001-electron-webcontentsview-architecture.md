# ADR 0001: Electron with `WebContentsView` Architecture

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

The user wants a cross-platform desktop Reddit application that wraps the live website and customizes everything via CSS and JS to remove modern Reddit UI pain points. Options evaluated:

1. Browser userscript (Tampermonkey) on top of Chrome.
2. Tauri desktop wrapper using platform system webviews (WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux).
3. Electron using legacy `BrowserView` or `<webview>` tags.
4. Electron using modern `WebContentsView` with `electron-vite`, TypeScript, and React 19 shell.

## Decision

Build MRGA on **Electron 35+** using **`WebContentsView`** managed by the main process, paired with **`electron-vite`**, **Vite**, **TypeScript (strict)**, **React 19**, and **`electron-builder`** for macOS/Windows/Linux packaging.

## Rationale

- Tampermonkey cannot provide native split-pane chrome, persistent app-level shortcuts, or network-level `webRequest` interception across views cleanly.
- Tauri uses three different web engines across OSes, causing CSS injection inconsistencies, differing media/video codec behavior, and weaker `webRequest` hooks.
- `BrowserView` is deprecated and `<webview>` has well-known process/focus overhead. `WebContentsView` is the supported Electron primitive with explicit bounds control, shared session partitions (`persist:mrga`), sandboxed preloads, and reliable event hooks.

## Consequences

- Larger bundle size compared to Tauri (acceptable for a desktop reading client).
- Explicit layout math (`src/core/layout-bounds.ts`) is required to resize and hide views on window resize or when React shell modals open above the views.
- Layout math becomes a pure, 100% unit-testable module under Vitest.
