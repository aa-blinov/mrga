# ADR 0006: Structured JSON/HTML Parsers and Native React Reader

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Rendering `old.reddit.com` HTML directly inside two embedded `WebContentsView`s produced awkward layout artifacts (nested repost tables inside listing rows, misaligned headers, raw textareas, and occasional in-feed navigation quirks where clicking a post inside the left view replaced the feed or showed raw `as-is` old HTML).

Live probing against the authenticated `persist:mrga` session confirmed:
- `old.reddit.com` JSON endpoints work cleanly for `/api/me.json` (with `modhash`), `/subreddits/mine/subscriber.json`, `/best/.json`, `/top/.json`, `/r/popular/.json`, `/r/all/.json`, `/r/<sub/>/.json`, `/message/inbox/.json`, `/user/<u>/saved/.json`, `/user/<u>/upvoted/.json`, `/user/<u>/overview/.json`, and comment threads (`/<permalink>.json`).
- Endpoints that return `403` for `.json` (`/hot/`, `/new/`, `/rising/`, `/search/`) return full `200 OK` HTML on `old.reddit.com`.

## Decision

Parse `old.reddit.com` data into typed domain models (`RedditPost`, `RedditComment`, `RedditInboxItem`) inside the main process (`src/main/reddit-service.ts`, `src/core/reddit-parser.ts`, `src/core/reddit-html-parser.ts`) and render BOTH the Feed pane (`FeedPane.tsx`) and the Reader pane (`ThreadPane.tsx`) natively in React 19 using the **Obsidian Studio** / **Editorial Paper** design system.

Keep a single `WebContentsView` (`modernView`) exclusively for Sign-In and the optional "Open in New Reddit" escape hatch.

## Rationale

- Guarantees 100% consistent Obsidian Studio / Editorial Paper typography, spacing, tabular numerals, Compact/Cozy density, and smooth resizing across both split panes.
- Eliminates in-feed navigation bugs completely because feed items are typed React buttons that always open discussions in `ThreadPane` while preserving scroll position natively.
- Supports safe Markdown rendering without `dangerouslySetInnerHTML`, native media previews (images with fullscreen lightbox, galleries, `<video>`), collapsible comment branches with `(+N replies)` counts, real voting/saving/commenting via `modhash`, and instant keyboard navigation (`J/K/Enter/O/U/D/S`).

## Consequences

- `src/main/view-manager.ts` is significantly simpler (one `WebContentsView` instead of three).
- When `old.reddit.com` serves HTML-only routes (`/hot/`, `/new/`, `/rising/`, `/search/`), `parseOldRedditHtmlFeed()` transparently converts them into the exact same `FeedPageResult` model.
- Existing `old.reddit.com` session cookies in `persist:mrga` remain unchanged.
