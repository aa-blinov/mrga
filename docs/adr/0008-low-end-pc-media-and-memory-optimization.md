# ADR 0008: Low-End PC Media, Memory, and Leak Optimization

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

MRGA is intended to run smoothly on low-end PCs with limited RAM and integrated GPUs. Profiling the live Electron app (HEAD `2fa54ab`) and auditing the main and renderer processes exposed several concrete resource waste and leak vectors:

1. `ViewManager` eagerly instantiated `modernView` (`WebContentsView`) at startup and kept it alive indefinitely after closing New Reddit or completing Sign-In.
2. `src/main/index.ts` registered `ipcMain` handlers and `webRequest.onBeforeSendHeaders` inside `createWindow()`, causing duplicate registration errors and listener leaks on macOS `activate` window re-open.
3. `ViewManager` and `RedgifsResolver` left listeners (`resize`, `onBeforeRequest`), cached entries (full-map `.clear()` eviction), and up to 6 concurrent prefetch requests alive across lifecycle transitions.
4. High-resolution `i.redd.it` images and gallery slides (for example 4000x3000) were decoded directly into inline reader stages instead of appropriately sized Reddit preview resolutions (`<= 1080px` for posts, `<= 960px` for video posters, `<= 640px` for comment images).
5. `App.tsx` passed an inline `onResolveRedgifs` arrow function into `ThreadPane`, causing `VideoMediaPlayer` to re-run its effect and reset active videos on every parent re-render.
6. `<video>` elements did not release hardware decoder buffers on unmount, continued playing when hidden/covered by modals/scrolled out of view, and triggered unthrottled React state updates on every `timeupdate` tick.
7. Long feeds and deep comment trees lacked `content-visibility: auto`, sidebar layers pinned permanent `will-change` backing stores, and video overlays used GPU-heavy `backdrop-filter: blur(...)`.

## Decision

1. **Lazy, disposable `WebContentsView`:** Create `modernView` only inside `openModern()` and `openSignInFlow()`, and detach plus `webContents.close()` it when closing overlays, navigating natively, completing sign-in, or disposing `ViewManager`.
2. **One-time app-level registration and disk cache cap:** Register IPC handlers and RedGIFs header overrides once in `app.whenReady()`, referencing the active `ViewManager` dynamically. Cap Chromium disk cache to 80 MB via `disk-cache-size`.
3. **Strict teardown and timeout bounds:** Remove `resize` and `cookies` listeners, clear `onBeforeRequest(null)`, and dispose `RedgifsResolver` inside `ViewManager.dispose()`. Route all remaining `RedditService` network calls through `fetchWithTimeout` (8s timeout). Cap `RedgifsResolver` prefetch concurrency at 2, cap cache size at 128 entries, and evict expired then oldest entries instead of clearing the entire cache.
4. **Resolution-aware media and async decoding:** Parse preview display URLs (`<= 1080px` post/gallery, `<= 960px` video poster, `<= 640px` comment image) while preserving original `fullUrl` for fullscreen lightbox viewing and skipping animated GIFs. Add `decoding="async"` on all rendered `<img>` elements.
5. **Lifecycle-aware `VideoPlayer`:** Set `preload="metadata"`, throttle `onTimeUpdate` React writes to 0.25s intervals, pause automatically on `document.hidden`, external overlay (`modal` / `modernOverlayUrl` / lightbox), or offscreen scroll (`IntersectionObserver`) without overriding manual user pause, and explicitly call `pause()`, `removeAttribute('src')`, and `load()` on unmount.
6. **Render and GPU restraint:** Stabilize `App.tsx` callbacks with `useCallback` (fixing the `onResolveRedgifs` reset bug), track only the `isNarrow` breakpoint boolean on resize, memoize `FeedPostRow`, `CommentNode`, `CommentMediaItem`, `PostMedia`, and `VideoPlayer`, add `content-visibility: auto` and `contain: layout style`, remove permanent `will-change` on the sidebar, and replace video overlay `backdrop-filter: blur(...)` with crisp opaque translucent fills.

## Measured Results (macOS ARM64, `electron-vite dev`)

| Process | Baseline Phys (`top`) | After Phys (`top`) | Baseline RSS (`ps`) | After RSS (`ps`) | Baseline CPU | After CPU |
| --- | --- | --- | --- | --- | --- | --- |
| Main (`Electron`) | 53 MB | 56 MB | 196 MB | 182 MB | 0.1% | 0.0% to 0.1% |
| GPU (`Helper (GPU)`) | 257 MB | 68 MB | 124 MB | 104 MB | 4.5% to 6.2% | 0.0% |
| Network (`Helper`) | 21 MB | 16 MB | 70 MB | 64 MB | 0.0% | 0.0% to 0.4% |
| Renderer (`Helper (Renderer)`) | 186 to 205 MB | 59 to 67 MB | 322 MB | 154 MB | 3.4% to 4.6% | 1.6% |
| **Total** | **517 to 536 MB** | **199 to 207 MB** | **712 MB** | **504 MB** | **8% to 11%** | **~1.6%** |

*Measurement note:* Baseline was sampled on the previously running dev session after active browsing; the post-optimization sample was collected on the live authenticated feed shortly after launch with no video actively playing.

## Consequences

- Substantially lower baseline RAM and idle GPU/CPU usage, especially on low-end laptops and integrated GPUs.
- Opening "New Reddit" or Sign-In incurs a short one-time view creation cost, traded for zero permanent idle process overhead.
- Full-resolution images remain available in the lightbox while inline feeds and threads stay lightweight.
