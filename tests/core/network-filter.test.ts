import { describe, expect, it } from 'vitest'
import { shouldBlockRequest } from '@core/network-filter'

describe('network-filter', () => {
  it('blocks known Reddit and third-party ad and telemetry hosts when enabled', () => {
    const blockedUrls = [
      'https://alb.reddit.com/rp.gif?v=1',
      'https://events.redditmedia.com/v1',
      'https://e.reddit.com/track',
      'https://googleads.g.doubleclick.net/pagead/ads',
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
      'https://www.googleadservices.com/pagead/conversion',
      'https://s.amazon-adsystem.com/aax2/apstag.js',
      'https://widgets.outbrain.com/outbrain.js',
      'https://cdn.taboola.com/libtrc/loader.js',
      'https://static.criteo.net/js/ld/ld.js',
      'https://ib.adnxs.com/ut/v3',
      'https://id.rlcdn.com/460176.gif',
      'https://sb.scorecardresearch.com/b',
      'https://z.moatads.com/pixel'
    ]

    for (const url of blockedUrls) {
      expect(shouldBlockRequest(url, true), `expected blocked: ${url}`).toBe(true)
    }
  })

  it('blocks Shreddit telemetry event endpoints on reddit hosts', () => {
    expect(shouldBlockRequest('https://www.reddit.com/svc/shreddit/events', true)).toBe(true)
    expect(shouldBlockRequest('https://old.reddit.com/api/v2/pixel', true)).toBe(true)
  })

  it('never blocks core Reddit, auth, static assets, or media CDN hosts', () => {
    const allowedUrls = [
      'https://old.reddit.com/r/programming/',
      'https://www.reddit.com/login/',
      'https://www.reddit.com/chat',
      'https://i.redd.it/abc123.jpg',
      'https://v.redd.it/abc123/DASH_720.mp4',
      'https://preview.redd.it/image.png?width=640',
      'https://external-preview.redd.it/thumb.jpg',
      'https://www.redditstatic.com/desktop2x/runtime.js',
      'https://styles.redditmedia.com/t5_2qh1i/styles/banner.png'
    ]

    for (const url of allowedUrls) {
      expect(shouldBlockRequest(url, true), `expected allowed: ${url}`).toBe(false)
    }
  })

  it('allows everything when filtering is disabled', () => {
    expect(shouldBlockRequest('https://alb.reddit.com/rp.gif', false)).toBe(false)
    expect(shouldBlockRequest('https://googleads.g.doubleclick.net/pagead/ads', false)).toBe(false)
  })

  it('does not block malformed or non-http URLs', () => {
    expect(shouldBlockRequest('not-a-url', true)).toBe(false)
    expect(shouldBlockRequest('data:image/png;base64,abc', true)).toBe(false)
  })
})
