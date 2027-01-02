import type { CommentSort, RedditPost, ThreadResult } from './reddit-types'

interface ThreadCacheEntry {
  permalink: string
  sort: CommentSort
  result: ThreadResult
  storedAt: number
}

export const DEFAULT_THREAD_CACHE_MAX = 50
export const DEFAULT_THREAD_CACHE_TTL_MS = 300_000

function cacheKey(permalink: string, sort: CommentSort): string {
  return `${permalink}::${sort}`
}

export class ThreadCache {
  private readonly entries = new Map<string, ThreadCacheEntry>()
  private readonly maxEntries: number
  private readonly ttlMs: number

  constructor(maxEntries = DEFAULT_THREAD_CACHE_MAX, ttlMs = DEFAULT_THREAD_CACHE_TTL_MS) {
    this.maxEntries = Number.isFinite(maxEntries) ? Math.max(1, maxEntries) : DEFAULT_THREAD_CACHE_MAX
    this.ttlMs = Number.isFinite(ttlMs) ? Math.max(1, ttlMs) : DEFAULT_THREAD_CACHE_TTL_MS
  }

  public get(permalink: string, sort: CommentSort, now = Date.now()): ThreadResult | null {
    const key = cacheKey(permalink, sort)
    const entry = this.entries.get(key)
    if (!entry) return null
    if (now - entry.storedAt > this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry.result
  }

  public set(permalink: string, sort: CommentSort, result: ThreadResult, now = Date.now()): void {
    const key = cacheKey(permalink, sort)
    this.entries.delete(key)
    if (this.entries.size >= this.maxEntries) {
      for (const [k, entry] of this.entries) {
        if (now - entry.storedAt > this.ttlMs) {
          this.entries.delete(k)
        }
      }
    }
    while (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
    }
    this.entries.set(key, { permalink, sort, result, storedAt: now })
  }

  public updatePost(postId: string, updater: (post: RedditPost) => RedditPost): void {
    for (const entry of this.entries.values()) {
      if (entry.result.post.id === postId) {
        entry.result = {
          ...entry.result,
          post: updater(entry.result.post)
        }
      }
    }
  }

  public updateThread(
    permalink: string,
    sort: CommentSort,
    updater: (thread: ThreadResult) => ThreadResult
  ): void {
    const key = cacheKey(permalink, sort)
    const entry = this.entries.get(key)
    if (!entry) return
    entry.result = updater(entry.result)
  }

  public invalidatePermalink(permalink: string): void {
    for (const [key, entry] of this.entries) {
      if (entry.permalink === permalink) {
        this.entries.delete(key)
      }
    }
  }

  public clear(): void {
    this.entries.clear()
  }

  public get size(): number {
    return this.entries.size
  }
}
