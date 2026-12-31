# ADR 0007: RedGIFs v2 API Resolution and Reddit Preview Fallback

## Context
RedGIFs posts on Reddit frequently lack an audio track or direct MP4 inside Reddit's own post JSON, and direct requests to `media.redgifs.com` fail with HTTP 403 unless sent with RedGIFs `Referer`/`Origin` headers and a clean browser `User-Agent`. When RedGIFs is unavailable, blocked, or rate-limited, users still expect the post preview to play inside the reader rather than showing a broken player.

## Decision
Modeled on `aa-blinov/romaddit` (`RedgifsParser`, `RedgifsResolver`, and CDN header injection):

1. **Pure slug and payload parser (`src/core/redgifs-parser.ts`)**: detects RedGIFs domains/URLs, normalizes slugs from `/watch/`, `/ifr/`, and CDN paths (stripping `-mobile`, `-silent`, `-hd`, `-sd`, `-poster`, etc.), and parses `/v2/auth/temporary` and `/v2/gifs/{slug}` responses.
2. **Reddit parser fallback extraction (`src/core/reddit-parser.ts`)**: captures `preview.reddit_video_preview.fallback_url`, `preview.images[0].variants.mp4.source.url`, `preview.images[0].variants.gif.source.url`, and `crosspost_parent_list[0]` media alongside `redgifsSlug`.
3. **Main-process resolver (`src/main/redgifs-resolver.ts`)**: fetches and caches temporary bearer tokens (12h TTL), caches positive gif resolutions (6h TTL) and short negative entries (3s TTL), refreshes once on HTTP 401, deduplicates concurrent requests per slug, and performs bounded non-blocking prefetch on feed loads.
4. **CDN header injection (`src/main/index.ts`)**: attaches `Referer: https://www.redgifs.com/`, `Origin: https://www.redgifs.com`, and sanitized `User-Agent` to `https://*.redgifs.com/*` requests on the renderer session so HTML5 `<video>` streams MP4 with audio directly.
5. **Cascading playback (`src/renderer/src/components/ThreadPane.tsx`)**: attempts `HD MP4` -> `SD MP4` (with audio when `hasAudio !== false`) -> Reddit `fallbackUrl` MP4 -> Reddit `fallbackGifUrl` image -> browser link card, showing a subtle notice when falling back to Reddit preview.

## Consequences
- RedGIFs posts play natively with audio when RedGIFs API/CDN is reachable.
- If RedGIFs fails or blocks access, playback gracefully falls back to Reddit's hosted MP4/GIF preview without breaking the reader.
- All resolver logic runs in the main process behind a narrow IPC method (`mrga:resolve-redgifs`), keeping the sandboxed renderer free of token management.
