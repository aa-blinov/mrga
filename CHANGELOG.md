# Changelog

All notable changes to MRGA (Misha's Reddit Great Again) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.16] - 2027-01-03

### Changed

- Replaced the `Read` pill badge next to post flairs with a subtle `1px` strikethrough on read post titles.

## [1.1.15] - 2027-01-02

### Fixed

- Rendered post body (`selftext`) for text crossposts by falling back to `crosspost_parent_list[0].selftext` in `parsePostData`.
- Waited for the write stream `close` event before deleting `.part` files when a translation model download fails.

## [1.1.14] - 2027-01-02

### Fixed

- Hardened core parsers and routing: guarded `resolveMedia` crosspost recursion, normalized `reddit_video.fallback_url` to preserve HTTPS and audio tracks, fixed HTML entity decoding order and numeric/Unicode handling, fixed `getAttr` matching `data-*` attributes, restricted `isRedgifsDomain` to exact `redgifs.com` domains, prevented `parseMoreChildrenResponse` depth drift and multi-node cycles, fixed `markdown-parser` heading/table/excerpt/preview-image edge cases, blocked `__proto__` pollution in `saved-organizer`, preserved RedGIFs saved videos with empty URLs, added `/user/.../comments/...` routing, escaped `buildFeedCacheKey` delimiters, handled prerelease semver tags, and guarded `ThreadCache` against `NaN` limits.
- Hardened main process security and concurrency: restricted `isSafeAppNavigation` `file://` URLs to the bundled renderer HTML, enforced main-window sender checks across IPC handlers, added `authGeneration` guards across `ViewManager` and `RedditService` to prevent sign-out races, cleared `aboutInFlight` and stale `modhash`, added `try/catch` guards around Reddit JSON/mutation requests and `customFeed.path` validation, eliminated search/flair `t=week` silent truncation when `sort !== 'top'`, serialized `TranslationService` cache clears and worker `postMessage` errors, streamed translation model downloads to disk without floating error promises, used unique `.async.tmp` files for persistence, deduplicated update checks, and enforced protocol/timeout/size guards in `media-actions`.
- Fixed renderer UI races and stuck states: invalidated all in-flight fetches and loading states on sign-out, added sequence guards to post/comment voting and saving, fixed stale closures in `handleMarkInboxItemRead`/`handleMarkAllInboxRead` and `onShellCommand('find-in-thread')`, invalidated the Inbox feed cache after marking read, guarded `ThreadPane` find bar focus and post-switch updates, fixed `VideoPlayer` `globalMuted` visibility and `<audio onError>` empty-`src` handling, forwarded `onOpenImage` inside inline Markdown styles, and wrapped modal/drawer async actions in `try/catch/finally`.

## [1.1.13] - 2027-01-02

### Added

- Full keyboard reading controls in Reader: `Space` / `Shift+Space` page scrolling (auto-loading deferred comments on first scroll down), `Home` / `End` jump to top/bottom, `T` to translate the active post, `M` to toggle global Silent mode, `L` to open image/gallery fullscreen (revealing blurred NSFW/Spoiler media first instead of bypassing blur), and `[` / `]` to step gallery slides inline.
- `Cmd/Ctrl+1..9` shortcuts for the first 9 `Favorites` subreddits (with shortcut hints in Sidebar tooltips) and automatic last-session restore (`lastSession`: feed/subreddit, sort, time range) in `ViewManager` before initial fetch.
- `Recent threads` history (up to 20 opened threads) inside `QuickSwitcher` (`Cmd/Ctrl+K`), searchable by title or subreddit (`r/sub` supported).
- Batch `Translate top comments` button in `ThreadPane` (sequential local Bergamot WASM translation up to 25 visible top-level comments with `Stop` progress, already-in-language notice, and stale-edit protection).
- Main-process-owned local `Saved` index (`saved-index.json`, up to 1,000 posts) with strict post/media/URL validation, overlap `tailCursor` resume, full `page1` reconciliation, debounced async persistence, sync flush on exit, and per-account isolation cleared on sign-out.
- Reading progress strip under the Reader header (updated via `rAF` and `ResizeObserver`) and floating `Top` button after scrolling past `420px`.

### Fixed

- Prevented `Cmd/Ctrl+1..9` key repeat and redundant active-favorite triggers from sending unthrottled feed fetches, added 150ms throttling to same-location navigation, and blocked `M`, `T`, `L`, `[`, `]`, `Space`, `Home`, `End`, and `Cmd/Ctrl+1..9` while `Lightbox` is open.
- Prevented stale nonce replay (`Lightbox`, translate, gallery step) when `ThreadPane` remounts, prevented `L` from bypassing NSFW/Spoiler blur, guarded `T`/`L`/`[`/`]`/`M` against key repeat, Shift variants, and fullscreen video, enabled `Space`/`Home`/`End` in narrow and focus modes, and fixed slow `getSavedIndex` navigation races and overlapping save rollback.
- Deduplicated `recordRecentThread` writes (skipping IPC when the top entry is unchanged), moved IPC outside `setState` updaters, validated thread permalinks against `//host` and non-thread paths, and recorded `ThreadCache` hits in `Recent threads`.

## [1.1.12] - 2027-01-02

### Added

- Directional `ArrowLeft` / `ArrowRight` focus switching between the feed and the open Reader pane, automatically mirroring with `paneOrder` (`feed-left`: Right enters Reader, Left returns to feed; `feed-right`: Left enters Reader, Right returns to feed).
- While focused in Reader, `ArrowDown` / `ArrowUp` scroll the post and comments (with `ArrowDown` loading deferred comments automatically), accompanied by a subtle accent bottom border on the active Reader header. Clicking back into the feed releases Reader focus cleanly.
- Documented `Switch focus between feed and reader` (`Left / Right`) in `ShortcutsModal`.

## [1.1.11] - 2027-01-01

### Changed

- Switched arrow-key browsing (`ArrowDown` / `ArrowUp`) to lazy on-demand comment loading: post body and media render immediately from feed data with 0 comment HTTP requests until scrolling down in Reader, clicking `Load comments`, pressing `Enter` / `o` / `Cmd+F` / `n` / `p`, or changing comment sort, and skipping comment requests entirely for posts with `numComments === 0`.
- Removed speculative background next-post thread prefetching.
- Raised feed listing page size to `limit=50` across Home, subreddits, Popular, All, custom feeds, and Library feeds to cut pagination requests in half; skipped startup `/message/unread/.json` when `/api/me.json` reports `inbox_count === 0`.
- Scoped `Refresh` cache invalidation to the current feed and active thread so unrelated cached feeds and threads stay warm, and expanded `ThreadCache` (50 threads / 5 min) and `FeedCache` (16 feeds / 5 min).

### Fixed

- Stopped HTTP 429 request amplification across `www.reddit.com` and HTML fallbacks when Reddit provides `Retry-After` or `x-ratelimit-reset`.
- Disabled Chromium HTTP caching (`cache: 'no-store'`) on Reddit requests so `Retry` always receives fresh server responses instead of cached 429s.
- Added a live 1-second rate-limit countdown across Feed, Thread, and Profile error banners that resets cleanly from fresh server headers on `Retry` and displays `Cooldown finished. Click Retry.` when the wait ends.
- Paused auto-pagination and Reader scroll comment triggers during active rate-limit cooldown, and updated `afterRef` synchronously when feed cursors change to prevent duplicate page requests.

## [1.1.10] - 2027-01-01

### Added

- Built-in offline neural translation (`EN <-> RU` via local `@anylang/bergamot-wasm` worker): bundled `en-ru` model shipped in release installers, on-demand `ru-en` model download with streaming SHA-256 verification and 3-minute idle worker shutdown, placeholder-preserving Markdown translation, active orange toggle state in Reader and comments, and `THIRD_PARTY_NOTICES.md` attribution.
- Saved posts organizer: instant multi-token local search, custom folders/tags with inline validation and delete confirmation, `Search older saved posts` manual pagination, and `limit=50` Saved feed fetches.
- Split-pane and browsing features: swappable `Pane order` (`Feed left` / `Feed right`), `Start with sidebar collapsed` setting, mail-style `ArrowDown` / `ArrowUp` post browsing with 160ms debounce and bottom auto-pagination, scoped subreddit search bar (`restrict_sr=1` + `flair:"..."`), AutoModerator auto-collapse (`collapseAutoModerator`), System `Auto` theme mode, and Settings JSON Export/Import backup.

### Changed

- Performance and loading optimizations: `esbuild` JS/CSS minification (60% smaller renderer bundle), LRU+TTL `FeedCache` (instant back-navigation with preserved scroll) and `ThreadCache` (24 threads), instant `seedPost` thread rendering, parallel cold-start feed + account loading, polite background next-post prefetching (paused on HTTP 429), `RedditService.fetchSubredditAbout` caching and in-flight deduplication, `React.memo` on heavy panes and Markdown components, conditional modal mounting, and async serialized settings saves.
- Unified `40px` pane headers across Reader and feeds with responsive `ResizeObserver` tab relocation, `Join` next to the subreddit title, `Hide read` and `Refresh` aligned right, uniform gallery control heights, spinning `.mrga-spinner` indicators across feeds/threads/sidebar/translation, and `Font scale` placed directly under `Theme` in `Appearance`.

### Fixed

- Eliminated Home feed scroll jitter and layout shifts by replacing `content-visibility: auto` on rows with `contain: layout style`, adding deterministic `16/9` fallback `aspectRatio` for video cards, preserving video aspect ratios across pagination appends, adding placeholder fade-in for block Markdown preview images, removing 1-frame cache flashes on feed switch, and resetting thread `scrollTop = 0` when switching posts or inbox items.
- Fixed Mozilla CDN HTTP 406 errors during on-demand `ru-en` translation model downloads by setting an explicit `MRGA/<version>` `User-Agent` header on `partitionSession.fetch`.
- Hardened translation worker lifecycle, cancellation, Markdown placeholder handling, Saved organizer validation, Settings partial import safety, AutoModerator search expansion, and feed/thread cache isolation across two full security and reliability audits.

## [1.1.9] - 2027-01-01

### Fixed

- Two-step `Escape` handling across media and reader overlays: pressing `Escape` in image `Lightbox`, fullscreen `VideoPlayer` (including immediately after `fullscreenchange`), or `Find in comments` (even when focus leaves the input) closes only the overlay on the first press and closes the post on the second press, while blocking background feed shortcuts while `Lightbox` is open.
- Added `www.reddit.com` HTTP 429/403 fallback across all `RedditService` JSON endpoints (`fetchThread`, Inbox, `fetchUserProfile`, `fetchSubredditAbout`, `searchSubreddits`, and secondary `fetchAccount` calls) via `fetchJsonResponseWithFallback`.
- Prevented accidental and stuck text selections on click-and-drag across feed tiles, UI chrome, and splitter resize (`user-select: none` on chrome, `.is-dragging` lock, `pointercancel`/`blur` cleanup, and global `pointerdown` stale-selection reset preserving Quote/Reply selections).
- Fixed `QuickSwitcher` and `AddSubredditModal` autofocus under `useAnimatedPresence`, routed invalid subreddit names (such as `c++`) to search, stabilized `closeModal` across all 7 modals so background state updates never wipe typed input, and moved modal `Escape` handlers to capture phase.
- Isolated `VideoPlayer` state across posts (`key={post.id}` in `ThreadPane` and `FeedPane`) and removed unintended `pendingSeekRef` carry-over on source changes.
- Added optimistic rollback for comment votes, post votes/saves, and inbox read status on failed or rejected IPC calls, plus `try/finally` loading reset and inline error reporting for `Load more replies`, root `Load more comments`, and comment deletion.
- Reset `UndoToast` `toastPaused` state on Undo/Dismiss so auto-dismiss continues to work on subsequent hides, guarded feed shortcuts while viewing `UserProfilePane` or `Inbox`, and separated `profileLoadMoreError` so pagination failures keep already-loaded profile items visible with inline retry.
- Stabilized `FeedPane` scroll and `IntersectionObserver` listeners via refs (`readPostIdsRef`, `manualPlayIdRef`) and fixed the all-filtered empty state message when no more pages exist.
- Made Dark/Light theme switching atomic (`is-theme-switching`) to prevent mismatched gray transitions, pinned dark-surface variables inside `.mrga-lightbox` for crisp toolbar contrast in Light theme, replaced passive Lightbox wheel handling with a non-passive listener plus `pointercancel`/`blur` drag release, showed platform-accurate `Cmd+K` / `Ctrl+K` in `TopBar`, and fixed `ViewManager.navigateQuery` to use `/search/?q=...`.

## [1.1.8] - 2027-01-01

### Added

- Full-width feed preview mode (`Feed preview: Compact | Full`) with single-active inline video playback synced to global Silent mode, inline Markdown excerpts for self-posts, and embedded `preview.redd.it` / `external-preview.redd.it` / `i.redd.it` image rendering in `FeedPane` and `MarkdownText`.
- `Library -> Hidden` section with `Unhide` actions (`H` shortcut, row and thread buttons) and LIFO `UndoToast` (`Cmd/Ctrl+Z`, up to 10 entries) for single and bulk post hiding.
- Read-post tracking and exclusion workflow: `Hide read posts` and `Mark read on scroll` settings, bulk `Hide read posts` sweep button (batched `/api/hide` and `/api/unhide`), auto-advancing across all-filtered pages, clear `Read` pill and dimmed row treatment, and marking posts read on inline video play.
- Clickable full post tiles in `FeedPane` and `UserProfilePane`, and clickable OpenGraph link preview cards plus clickable header domains in `ThreadPane`.
- Reorganized `SettingsDrawer` into 6 semantic groups (`Appearance`, `Reading and feed`, `Media and video`, `Content filters`, `History and data`, `Account`).

### Changed

- Replaced text action controls on posts and comments with compact icon action bars (keeping vote counts alongside comment votes) and unified ASCII `-` metadata separators across feeds, threads, and inbox reader.
- Removed artificial client-side post count cap in `mergeFeedPosts` so pagination follows Reddit's `after` cursor cleanly, with keyboard `j` auto-pagination, spinning `Loading more...` indicator, auto-advance on append, and `End of feed` marker.
- Raised JSON video poster resolution cap to 1080px, ignored 96p `CMAF_96.mp4` seek previews in HTML fallback, and rendered `<video preload="metadata">` frames when only tiny thumbnails are available.

### Fixed

- `Open in browser` button in `ThreadPane` now calls `window.mrga.openExternal` directly instead of being intercepted by MRGA's internal Reddit link router.
- External link posts with OpenGraph social cards (such as GitHub repositories) now remain `kind: 'link'` with clickable preview cards and URLs instead of being swallowed as plain images.
- Added `www.reddit.com` JSON fallback before HTML fallback on HTTP 429/403 in `RedditService.fetchFeed`, resilient `loadMoreError` retry, clean `formatBridgeError` messages, and cold-start transient 429 recovery.
- Guarded `handleLoadMore`, `handleLoadMoreProfile`, and `triggerRefresh` with synchronous in-flight refs, ID deduplication, 150ms refresh dedupe, instant scroll-to-top, atomic session-read reset on refresh success, and narrow-viewport `.is-solo` feed sizing.

## [1.1.7] - 2027-01-01

### Fixed

- Right-aligned tooltips for all `TopBar` right-cluster controls (`Silent mode`, `Keyboard shortcuts`, `Settings`) and `ThreadPane` header actions (`Find in comments`, `Expand reading pane`, `Open in browser`, `Close thread`), left-aligned `Community info and rules` and profile `Refresh feed`, and capped tooltip `max-width` so hints never clip past the window edge.
- Gated `:focus-visible` button outlines and focus-triggered tooltips on real keyboard navigation (`Tab` sets `data-focus-modality="keyboard"`, cleared on `pointerdown` and window `blur`) so mouse clicks and `Cmd+Tab` refocusing no longer show stray square orange borders or stuck tooltips.
- Prevented stale subreddit posts and titles from lingering when switching back to `Home`: `fetchFeed` now accepts explicit `FetchFeedRequest` target fields (`section`, `subreddit`, `flair`, `customFeed`, `query`, `sort`, `timeRange`), `App.tsx` tracks in-flight navigation IPC (`pendingNavCountRef`) to avoid older `onStateUpdated` snapshots rolling back optimistic navigation, and changing feed location cancels stale in-flight feed requests and resets the visible title and list immediately.

## [1.1.6] - 2027-01-01

### Added

- Infinite scroll in `FeedPane` and `UserProfilePane` using `IntersectionObserver` plus a passive scroll-threshold fallback so additional pages append automatically while scrolling.

### Changed

- Moved the `Refresh feed` button from `TopBar` into the feed header next to the active feed title (and user profile header), with a spinning loading indicator.
- Temporarily hid the `New post` buttons from `TopBar` and `FeedPane` (`SubmitPostModal` stays in the codebase).
- Replaced the dark bordered box around sidebar subscription loading/empty messages with plain borderless status text (`.mrga-sidebar-status`).

### Fixed

- Feed refresh (`Refresh feed` button and `Cmd/Ctrl+R`) now reloads only the active feed or profile instead of triggering `syncAccount()`, preventing the sidebar subreddit list from flashing into a loading state.
- `ViewManager.syncAccount()` no longer sets `accountLoading = true` when already signed in, so background account refreshes keep loaded subreddits visible.
- Made `extractNextAfter` in `src/core/reddit-html-parser.ts` attribute-order-independent so pagination cursors work when `href` precedes `rel="nofollow next"` on live `old.reddit.com` HTML feeds.

## [1.1.5] - 2027-01-01

### Fixed

- Fixed `Cmd/Ctrl+R` so it reloads the active feed (or user profile) and syncs account metadata instead of only refreshing the account snapshot.

### Added

- Spinning refresh icon (`aria-busy`) and smooth scroll-to-top when refreshing the feed via `TopBar` or `Cmd/Ctrl+R`.
- Layout-independent keyboard shortcut resolution (`src/core/keyboard-layout.ts`) so all shortcuts work identically in English and Russian ЙЦУКЕН layouts across the shell (`App.tsx`), `VideoPlayer`, `Lightbox`, and `reddit-dom.ts` (including physical `event.code`, Cyrillic fallback, and Russian macOS `Shift+7` for `?`).

## [1.1.4] - 2026-12-31

### Added

- Global silent mode toggle (`videoMuted`, persisted in `settings.json`) accessible from a one-click speaker button in `TopBar` (with active highlight and themed hover tooltip) and inside `SettingsDrawer` (`MEDIA AND SAFETY`).
- All newly opened videos and companion `v.redd.it` audio tracks start muted while silent mode is enabled, toggling live for the currently open video while still allowing per-video unmuting on demand.

## [1.1.3] - 2026-12-31

### Added

- Full Reddit Markdown parser (`src/core/markdown-parser.ts`) and renderer (`MarkdownText.tsx`) with zero external dependencies and safe React rendering.
- GFM / Reddit tables (compact `|:-|:-:` delimiters, left/center/right alignment, escaped pipes, pipes inside inline code, and horizontal scrolling wrapper).
- Ordered lists with custom `start` numbers, nested sub-lists, headings `h1` through `h6`, horizontal rules (`---`, `***`, `___`), fenced (` ``` ` / `~~~`) and 4-space indented code blocks, and recursive blockquotes.
- Inline syntax support: bold+italic (`***`), underscore emphasis outside word boundaries (preserving `snake_case`), strikethrough (`~~`), superscript (`^(...)` and `^word`), interactive click-to-reveal spoilers (`>!text!<`), double-backtick inline code, backslash escapes, balanced-parenthesis links with protocol safety, and `r/` / `u/` auto-linking into MRGA's internal router.
- Obsidian Studio (Dark) and Editorial Paper (Light) styles for all new Markdown elements.

## [1.1.2] - 2026-12-31

### Added

- Themed hover and keyboard-focus tooltips (`data-tooltip`) styled in the active Obsidian Studio / Editorial Paper theme for `TopBar`, `FeedPane`, and `ThreadPane` header controls, replacing native OS `title` popups.

### Changed

- Clicking `Settings`, `Keyboard shortcuts`, or `New post` in `TopBar` again now closes the open overlay instead of leaving it stuck open, and marks the active button with `aria-pressed`.

## [1.1.1] - 2026-12-31

### Fixed

- Prevented sign-in redirect loops when `old.reddit.com/api/me.json` returns `HTTP 429` by adding a fallback chain (`old.reddit.com/api/me.json?raw_json=1`, `www.reddit.com/api/me.json?raw_json=1`, and `old.reddit.com/` HTML account parsing).
- Preserved authenticated state in `ViewManager` on transient `429` / network errors instead of forcing the sign-in screen when already logged in or holding a `reddit_session` cookie.
- Short-circuited `openSignInFlow()` when an active Reddit session already exists so users no longer see the *"Welcome back! You are already logged in"* redirect flash.
- Updated `checkSignInCompleted()` to record the verified `username` before re-syncing account details.

## [1.1.0] - 2026-12-31

### Added

- Read-post dimming (`readPostIds`, capped at 500) and post hiding (local hide list plus Reddit `/api/hide`, `H` shortcut, and hover-only hide button on feed rows).
- Time range filter (`Hour`, `Day`, `Week`, `Month`, `Year`, `All`) for `Top` feeds and search.
- One-click media `Save` (native dialog with optional `ffmpeg` video and audio muxing for `v.redd.it`) and `Copy image` to clipboard.
- Internal Reddit link resolution opening threads, subreddits, and user profiles directly inside MRGA, plus pasting Reddit URLs or `u/username` into Quick Switcher (`Cmd/Ctrl+K`).
- Load deeper comment branches (`Load more replies`) at both comment and root levels via `POST /api/morechildren`.
- In-thread comment search (`Cmd/Ctrl+F`) with live match counter, next/previous navigation, auto-expanding collapsed ancestor branches, and `Next branch` jump (`N` / `P`).
- Local feed mute filters (`mutedSubreddits`, `mutedDomains`, `mutedKeywords`, `mutedFlairs`) with chip editors in Settings.
- `NSFW` and `Spoiler` blur toggles with one-click reveal and video autoplay mode (`Auto` / `Click`).
- Clickable flair filtering on posts and `SubredditInfoModal` showing member counts, active users, description, rules, and clickable flairs.
- `UserProfilePane` (`u/username`, karma, account age, `Overview`, `Posts`, and `Comments` tabs) integrated with Back navigation.
- Edit and delete own comments (`/api/editusertext`, `/api/del` with inline confirmation), Markdown `Write | Preview`, `Quote`, and `Copy` comment text.
- `SubmitPostModal` (`Text` / `Link`, Markdown `Write | Preview`, instant subreddit flair loading on open, `NSFW` and `Spoiler` flags).
- Silent GitHub Releases update check (24h cache) with a dismissible update pill in `TopBar`.
- Upgraded zoomable `Lightbox` (1x to 4x zoom, drag pan, gallery arrow navigation, `Copy` and `Save` controls).
- Sign out and switch account flow inside `SettingsDrawer` with inline confirmation.

### Fixed

- Fixed `Load more replies` against live `old.reddit.com` by switching from `GET /api/morechildren.json` (403 HTML) to `POST /api/morechildren` with modhash, adding an HTML-wrapped `t1` parser fallback, and preserving the retry button when a request fails or returns empty.
- Removed the initial 250ms debounce delay when `SubmitPostModal` opens inside a subreddit so flairs load immediately.
- Moved the feed row `Hide` button out of post metadata into a clean top-right hover/focus-visible corner control so metadata never wraps awkwardly.

## [1.0.3] - 2026-12-31

### Changed

- Replaced the app icon with the new Bot Cap icon in the native Obsidian Studio terracotta palette (`build/icon.png`, `build/icon.icns`, `build/icon.ico`, and site icon assets).
- Updated DMG and NSIS installer artwork accents to match the terracotta-orange palette (`#e06d3b`) and replaced the hardcoded repo path in `scripts/build-icons.py`.
- Redesigned the GitHub Pages landing page to match sibling projects with light editorial styling, self-hosted `Onest` typography, bilingual `EN | RU` switching, an uncropped full-width app preview, simplified user-friendly copy, and a refreshed `og-cover.png`.

## [1.0.2] - 2026-12-31

### Fixed

- Fixed `VideoPlayer` showing an empty black stage in React `<StrictMode>` / dev mode by restoring `src` on remount instead of leaving the element stripped after cleanup.
- Added synchronized companion audio track playback (`CMAF_AUDIO_128.mp4` / `CMAF_AUDIO_64.mp4` / `DASH_AUDIO_128.mp4` / `DASH_audio.mp4`) for `v.redd.it` videos and recursive `crosspost_parent_list` media parsing.
- Removed the duplicate `Open link` button from post actions (keeping the single `Open in browser` icon button in the thread header).
- Treated every Sidebar item as a top-level root (clearing drill-down history) so the Back button appears only when drilling into a subreddit, custom feed, or search from the feed or Quick Switcher.
- Fixed responsive sidebar animation width on 2K/4K displays when `modernView` is visible, added smooth Lightbox fade-out, and prevented double-dark backdrop stacking when switching directly between overlays.

### Added

- `Copy link` button in the post action bar to copy the canonical shareable Reddit URL with inline `Copied` confirmation.

## [1.0.1] - 2026-12-31

### Fixed

- Active post highlight no longer appears duplicated while a newly clicked post is loading; keyboard focus cursor now uses a distinct subtle rail style.
- macOS unsigned packages now force `NSAppTransportSecurity.NSAllowsArbitraryLoads` to `false` in `Contents/Info.plist` and apply a valid ad-hoc signature seal via `scripts/after-pack.cjs` so `codesign --verify --deep --strict` passes on Apple Silicon.
- Excluded TypeScript incremental build caches (`out/tsc-*/*.tsbuildinfo`) from `app.asar`.

### Added

- Feed navigation history with a Back button in the feed header, `Cmd+[` / `Alt+Left` shortcuts, and hardware mouse Back button support.
- React `ErrorBoundary` around both the app shell and the thread reader pane with `Try again` / `Reload app` recovery and automatic reset when switching posts.
- Electron main-process crash and hang guards (`uncaughtException`, `unhandledRejection`, `child-process-gone`, `unresponsive`, and bounded `render-process-gone` auto-reload).

### Performance

- Debounced settings persistence (`settings.json`) and moved splitter drag IPC emission to `pointerup`, eliminating synchronous disk writes on every pointer frame.
- Added `AbortController` cancellation for superseded feed and thread requests in `ViewManager` / `RedditService`.
- Capped appended feed list memory (`MAX_FEED_POSTS = 250`), rendered top-level comments in batches of `40` with a `Show more comments` button, and computed hidden descendant counts only for collapsed branches.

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
