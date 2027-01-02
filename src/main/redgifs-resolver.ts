import { parseRedgifsGifResponse, parseRedgifsTempToken } from '../core/redgifs-parser'
import type { RedgifsResolveResult } from '../core/reddit-types'

const TEMP_AUTH_URL = 'https://api.redgifs.com/v2/auth/temporary'
const GIF_API_PREFIX = 'https://api.redgifs.com/v2/gifs/'
const POSITIVE_TTL_MS = 6 * 60 * 60 * 1000
const NEGATIVE_TTL_MS = 3 * 1000
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000
const MAX_CACHE_ENTRIES = 128
const MAX_PREFETCH_PENDING = 2

interface CacheEntry {
  result: RedgifsResolveResult
  expiresAtMs: number
}

export interface RedgifsResolverOptions {
  retryDelayMs?: number
  timeoutMs?: number
}

export class RedgifsResolver {
  private readonly userAgent: string
  private readonly fetchFn: typeof fetch
  private readonly retryDelayMs: number
  private readonly timeoutMs: number

  private tempToken: string | null = null
  private tempTokenFetchedAtMs = 0
  private tokenPromise: Promise<string | null> | null = null
  private readonly cache = new Map<string, CacheEntry>()
  private readonly inFlight = new Map<string, Promise<RedgifsResolveResult>>()
  private prefetchPending = 0
  private disposed = false

  constructor(
    userAgent: string,
    fetchFn: typeof fetch = globalThis.fetch,
    options: RedgifsResolverOptions = {}
  ) {
    this.userAgent = userAgent
    this.fetchFn = fetchFn
    this.retryDelayMs = options.retryDelayMs ?? 250
    this.timeoutMs = options.timeoutMs ?? 6000
  }

  private headers(bearerToken?: string): Record<string, string> {
    const hdrs: Record<string, string> = {
      'User-Agent': this.userAgent,
      Accept: 'application/json',
      Referer: 'https://www.redgifs.com/',
      Origin: 'https://www.redgifs.com'
    }
    if (bearerToken) {
      hdrs.Authorization = `Bearer ${bearerToken}`
    }
    return hdrs
  }

  private async fetchWithTimeout(url: string, bearerToken?: string): Promise<Response> {
    const init: RequestInit = {
      headers: this.headers(bearerToken)
    }
    if (this.timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      init.signal = AbortSignal.timeout(this.timeoutMs)
    }
    return this.fetchFn(url, init)
  }

  private async getOrFetchToken(forceRefresh: boolean): Promise<string | null> {
    const now = Date.now()
    if (!forceRefresh && this.tempToken && now - this.tempTokenFetchedAtMs < TOKEN_TTL_MS) {
      return this.tempToken
    }
    if (!forceRefresh && this.tokenPromise) {
      return this.tokenPromise
    }

    let request!: Promise<string | null>
    request = (async () => {
      try {
        const res = await this.fetchWithTimeout(TEMP_AUTH_URL)
        if (!res.ok) return null
        const token = parseRedgifsTempToken(await res.json())
        if (!token || this.disposed) return null
        this.tempToken = token
        this.tempTokenFetchedAtMs = Date.now()
        return token
      } catch {
        return null
      } finally {
        if (this.tokenPromise === request) {
          this.tokenPromise = null
        }
      }
    })()

    this.tokenPromise = request
    return request
  }

  private getFreshCache(slug: string): RedgifsResolveResult | null {
    const entry = this.cache.get(slug)
    if (!entry) return null
    if (Date.now() < entry.expiresAtMs) return entry.result
    this.cache.delete(slug)
    return null
  }

  private setCache(slug: string, result: RedgifsResolveResult): void {
    if (this.disposed) return
    const now = Date.now()
    if (!result.ok) {
      const existing = this.cache.get(slug)
      if (existing?.result.ok && now < existing.expiresAtMs) return
    }
    this.cache.delete(slug)
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      for (const [key, entry] of this.cache) {
        if (now >= entry.expiresAtMs) {
          this.cache.delete(key)
        }
      }
    }
    while (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey === undefined) break
      this.cache.delete(oldestKey)
    }
    this.cache.set(slug, {
      result,
      expiresAtMs: now + (result.ok ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS)
    })
  }

  private async fetchGif(slug: string): Promise<RedgifsResolveResult> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (this.disposed) return { ok: false }
      let token = await this.getOrFetchToken(false)
      if (this.disposed) return { ok: false }
      if (token) {
        try {
          let res = await this.fetchWithTimeout(`${GIF_API_PREFIX}${encodeURIComponent(slug)}`, token)
          if (this.disposed) return { ok: false }
          if (res.status === 401) {
            token = await this.getOrFetchToken(true)
            if (this.disposed) return { ok: false }
            if (token) {
              res = await this.fetchWithTimeout(`${GIF_API_PREFIX}${encodeURIComponent(slug)}`, token)
              if (this.disposed) return { ok: false }
            }
          }
          if (res.ok) {
            const info = parseRedgifsGifResponse(await res.json())
            if (info) {
              return {
                ok: true,
                hdUrl: info.hdUrl,
                sdUrl: info.sdUrl,
                posterUrl: info.posterUrl,
                hasAudio: info.hasAudio
              }
            }
            return { ok: false }
          }
          const retryable = res.status === 429 || res.status >= 500
          if (!retryable) {
            return { ok: false }
          }
        } catch {
          // Retry once on transient network error
        }
      }

      if (attempt === 0 && !this.disposed && this.retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs))
      }
    }

    return { ok: false }
  }

  public async resolve(rawSlug: string): Promise<RedgifsResolveResult> {
    if (this.disposed) return { ok: false }
    const slug = rawSlug.trim().toLowerCase()
    if (!slug) return { ok: false }

    const cached = this.getFreshCache(slug)
    if (cached) return cached

    const existing = this.inFlight.get(slug)
    if (existing) return existing

    const promise = this.fetchGif(slug)
      .then((result) => {
        if (!this.disposed) {
          this.setCache(slug, result)
        }
        return result
      })
      .finally(() => {
        this.inFlight.delete(slug)
      })

    this.inFlight.set(slug, promise)
    return promise
  }

  public prefetch(rawSlug: string): void {
    if (this.disposed) return
    const slug = rawSlug.trim().toLowerCase()
    if (!slug) return
    if (this.getFreshCache(slug)) return
    if (this.inFlight.has(slug)) return
    if (this.prefetchPending >= MAX_PREFETCH_PENDING) return

    this.prefetchPending += 1
    void this.resolve(slug).finally(() => {
      this.prefetchPending = Math.max(0, this.prefetchPending - 1)
    })
  }

  public dispose(): void {
    this.disposed = true
    this.tempToken = null
    this.tempTokenFetchedAtMs = 0
    this.tokenPromise = null
    this.cache.clear()
    this.inFlight.clear()
    this.prefetchPending = 0
  }
}
