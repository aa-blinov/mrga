import { describe, expect, it, vi } from 'vitest'
import { RedgifsResolver } from '../../src/main/redgifs-resolver'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('RedgifsResolver', () => {
  it('fetches temporary token once, sends RedGIFs headers, and caches positive results', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const urlStr = String(url)
      const headers = new Headers(init?.headers)
      expect(headers.get('Accept')).toBe('application/json')
      expect(headers.get('Referer')).toBe('https://www.redgifs.com/')
      expect(headers.get('Origin')).toBe('https://www.redgifs.com')

      if (urlStr === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-1' })
      }
      if (urlStr === 'https://api.redgifs.com/v2/gifs/shinybluefox') {
        expect(headers.get('Authorization')).toBe('Bearer tok-1')
        return jsonResponse({
          gif: {
            id: 'shinybluefox',
            hasAudio: true,
            urls: {
              hd: 'https://media.redgifs.com/ShinyBlueFox.mp4',
              sd: 'https://media.redgifs.com/ShinyBlueFox-mobile.mp4',
              poster: 'https://media.redgifs.com/ShinyBlueFox-poster.jpg'
            }
          }
        })
      }
      if (urlStr === 'https://api.redgifs.com/v2/gifs/calmgreenwolf') {
        expect(headers.get('Authorization')).toBe('Bearer tok-1')
        return jsonResponse({
          gif: {
            id: 'calmgreenwolf',
            hasAudio: false,
            urls: {
              sd: 'https://media.redgifs.com/CalmGreenWolf-mobile.mp4'
            }
          }
        })
      }
      return jsonResponse({}, 404)
    })

    const resolver = new RedgifsResolver('Mozilla/5.0 Chrome/131.0.0.0', fetchMock, {
      retryDelayMs: 0,
      timeoutMs: 0
    })

    const first = await resolver.resolve('ShinyBlueFox')
    expect(first).toEqual({
      ok: true,
      hdUrl: 'https://media.redgifs.com/ShinyBlueFox.mp4',
      sdUrl: 'https://media.redgifs.com/ShinyBlueFox-mobile.mp4',
      posterUrl: 'https://media.redgifs.com/ShinyBlueFox-poster.jpg',
      hasAudio: true
    })

    const cached = await resolver.resolve('shinybluefox')
    expect(cached).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const second = await resolver.resolve('calmgreenwolf')
    expect(second).toEqual({
      ok: true,
      hdUrl: undefined,
      sdUrl: 'https://media.redgifs.com/CalmGreenWolf-mobile.mp4',
      posterUrl: undefined,
      hasAudio: false
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('refreshes temporary token and retries once on 401', async () => {
    let tokenCount = 0
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const urlStr = String(url)
      const headers = new Headers(init?.headers)
      if (urlStr === 'https://api.redgifs.com/v2/auth/temporary') {
        tokenCount += 1
        return jsonResponse({ token: `tok-${tokenCount}` })
      }
      if (headers.get('Authorization') === 'Bearer tok-1') {
        return jsonResponse({}, 401)
      }
      return jsonResponse({
        gif: {
          hasAudio: true,
          urls: { hd: 'https://media.redgifs.com/Refreshed.mp4' }
        }
      })
    })

    const resolver = new RedgifsResolver('Mozilla/5.0', fetchMock, {
      retryDelayMs: 0,
      timeoutMs: 0
    })

    const res = await resolver.resolve('refreshed')
    expect(res).toEqual({
      ok: true,
      hdUrl: 'https://media.redgifs.com/Refreshed.mp4',
      sdUrl: undefined,
      posterUrl: undefined,
      hasAudio: true
    })
    expect(tokenCount).toBe(2)
  })

  it('deduplicates concurrent in-flight requests for the same slug', async () => {
    let resolveGif!: (res: Response) => void
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (String(url) === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-dedupe' })
      }
      return new Promise<Response>((resolve) => {
        resolveGif = resolve
      })
    })

    const resolver = new RedgifsResolver('Mozilla/5.0', fetchMock, {
      retryDelayMs: 0,
      timeoutMs: 0
    })

    const p1 = resolver.resolve('SameSlug')
    const p2 = resolver.resolve('sameslug')
    await vi.waitFor(() => {
      expect(typeof resolveGif).toBe('function')
    })
    resolveGif(
      jsonResponse({
        gif: {
          hasAudio: true,
          urls: { hd: 'https://media.redgifs.com/SameSlug.mp4' }
        }
      })
    )

    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toEqual(r2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('returns { ok: false } cleanly on API errors or network failures', async () => {
    const fetchError = vi.fn<typeof fetch>(async () => {
      throw new Error('Network down')
    })
    const r1 = new RedgifsResolver('Mozilla/5.0', fetchError, { retryDelayMs: 0, timeoutMs: 0 })
    expect(await r1.resolve('downslug')).toEqual({ ok: false })

    const fetch404 = vi.fn<typeof fetch>(async (url) => {
      if (String(url) === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-404' })
      }
      return jsonResponse({}, 404)
    })
    const r2 = new RedgifsResolver('Mozilla/5.0', fetch404, { retryDelayMs: 0, timeoutMs: 0 })
    expect(await r2.resolve('missing')).toEqual({ ok: false })

    const fetch403 = vi.fn<typeof fetch>(async (url) => {
      if (String(url) === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-403' })
      }
      return jsonResponse({}, 403)
    })
    const r3 = new RedgifsResolver('Mozilla/5.0', fetch403, { retryDelayMs: 0, timeoutMs: 0 })
    expect(await r3.resolve('blocked')).toEqual({ ok: false })
  })

  it('caps prefetch concurrency at 2, evicts oldest cache entries, and cleans up on dispose', async () => {
    const pendingResolvers: Array<(res: Response) => void> = []
    let gifCalls = 0
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (String(url) === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-cap' })
      }
      gifCalls += 1
      return new Promise<Response>((resolve) => {
        pendingResolvers.push(resolve)
      })
    })

    const resolver = new RedgifsResolver('Mozilla/5.0', fetchMock, {
      retryDelayMs: 0,
      timeoutMs: 0
    })

    resolver.prefetch('slug1')
    resolver.prefetch('slug2')
    resolver.prefetch('slug3')
    resolver.prefetch('slug4')

    await vi.waitFor(() => {
      expect(pendingResolvers).toHaveLength(2)
    })
    expect(gifCalls).toBe(2)

    // Dispose stops further processing and resolves cleanly
    resolver.dispose()
    for (const done of pendingResolvers) {
      done(
        jsonResponse({
          gif: { hasAudio: true, urls: { hd: 'https://media.redgifs.com/x.mp4' } }
        })
      )
    }

    // After dispose, resolve returns { ok: false } without network calls
    const beforeDisposeCalls = fetchMock.mock.calls.length
    expect(await resolver.resolve('slug1')).toEqual({ ok: false })
    expect(fetchMock.mock.calls.length).toBe(beforeDisposeCalls)
  })

  it('evicts oldest entry instead of wiping entire cache when exceeding MAX_CACHE_ENTRIES', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url)
      if (urlStr === 'https://api.redgifs.com/v2/auth/temporary') {
        return jsonResponse({ token: 'tok-lru' })
      }
      const id = urlStr.split('/').pop()!
      return jsonResponse({
        gif: {
          hasAudio: false,
          urls: { sd: `https://media.redgifs.com/${id}.mp4` }
        }
      })
    })

    const resolver = new RedgifsResolver('Mozilla/5.0', fetchMock, {
      retryDelayMs: 0,
      timeoutMs: 0
    })

    // Fill 129 entries (MAX_CACHE_ENTRIES = 128)
    for (let i = 0; i < 129; i += 1) {
      await resolver.resolve(`clip${i}`)
    }
    const callsAfterFill = fetchMock.mock.calls.length

    // Most recent entry (clip128) should still be cached (no full cache wipe!)
    await resolver.resolve('clip128')
    expect(fetchMock.mock.calls.length).toBe(callsAfterFill)

    // Oldest entry (clip0) should have been evicted and refetched
    await resolver.resolve('clip0')
    expect(fetchMock.mock.calls.length).toBe(callsAfterFill + 1)
  })
})
