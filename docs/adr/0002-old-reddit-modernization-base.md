# ADR 0002: Modernize `old.reddit.com` as the Base Layer

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Modern Reddit (`www.reddit.com`, internally "Shreddit") ships heavy JS bundles, nested Shadow DOM web components, frequent A/B tests that break DOM selectors weekly, algorithmic recommendation injection, and infinite "Trending" tails beneath comment threads.

`old.reddit.com` serves lightweight server-rendered HTML with stable, semantic class names (`.thing`, `.comment`, `.expando`, `.submitter`, `.arrow`), no Shadow DOM, fast scrolling, and minimal algorithmic clutter.

## Decision

Use **`old.reddit.com`** as the primary rendering base for both the Feed and Thread views, rewritten via CSS and a minimal preload DOM enhancer. Keep an explicit **safe escape hatch** ("Open in New Reddit") using a dedicated modern `WebContentsView` for rare features unavailable on `old.reddit.com` (such as Chat or certain modern galleries/forms) and never redirect auth/OAuth/media routes.

## Rationale

- Solves performance lag, low information density, unstable A/B tests, and endless recommendation tails at the root rather than fighting Shreddit's JS runtime.
- Keeps full authenticated Reddit functionality (voting, saving, commenting, replying, subscriptions, inbox) using standard browser cookies inside the shared `persist:mrga` session without API key limits.

## Consequences

- Requires a strict URL classifier (`src/core/url-router.ts`) so login, OAuth, chat, gallery, and direct media URLs are never broken by blind redirects.
- If Reddit ever deprecates `old.reddit.com`, the shell, layout bounds, settings, and network filter remain reusable while the DOM enhancer module would need a Shreddit adapter.

## Amendment (2026-12-31)

Live testing revealed that Reddit now redirects anonymous (logged-out) requests to `old.reddit.com/*` with `302 -> https://old.reddit.com/login/?reason=lor2&dest=...`, and `old.reddit.com/login/` returns `HTTP 403` on its own `/svc/shreddit/partial/.../login-step` fragment.

A silent fallback to `www.reddit.com` (Shreddit) looked misleading and broke the promise of a pure Old Reddit client. The updated Auth-First flow is:
- Strip `mrga/<version>` and `Electron/<version>` tokens from the session User-Agent (`sanitizeUserAgent`) so Reddit serves standard Chromium pages.
- Intercept `lor2` / auth redirects (`isAuthRedirectUrl`), hide the native views, and display the React Shell **AuthGate** screen explaining why sign-in is required for `old.reddit.com`.
- Route "Sign in with Reddit" through a clean two-stage bootstrap (`https://www.reddit.com/` -> `https://www.reddit.com/login/`, never `old.reddit.com/login/`). Once authentication completes and redirects away from auth routes, automatically close the login view and load authentic modernized `old.reddit.com`.
