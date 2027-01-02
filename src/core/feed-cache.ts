import type { FeedSort, FeedTimeRange, InboxFilter, RedditInboxItem, RedditPost } from './reddit-types'
import type { NavSection } from './url-router'

export interface FeedCacheEntry {
  items: RedditPost[]
  inboxItems: RedditInboxItem[]
  after: string | null
  sourceTitle: string
  scrollTop: number
  storedAt: number
}

export interface FeedCacheKeyParams {
  section?: NavSection | null
  subreddit?: string | null
  flair?: string | null
  customFeedPath?: string | null
  query?: string | null
  sort?: FeedSort
  timeRange?: FeedTimeRange
  inboxFilter?: InboxFilter
}

export const DEFAULT_FEED_CACHE_MAX = 16
export const DEFAULT_FEED_CACHE_TTL_MS = 300_000

export function buildFeedCacheKey(params: FeedCacheKeyParams): string {
  const section = params.section ?? ''
  const sub = (params.subreddit ?? '').trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
  const flair = (params.flair ?? '').trim().toLowerCase()
  const custom = (params.customFeedPath ?? '').trim().replace(/^\/+|\/+$/g, '').toLowerCase()
  const query = (params.query ?? '').trim().toLowerCase()
  const sort = params.sort ?? 'best'
  const timeRange = params.timeRange ?? ''
  const inboxFilter = params.inboxFilter ?? 'all'
  return [
    `sec=${encodeURIComponent(section)}`,
    `sub=${encodeURIComponent(sub)}`,
    `fl=${encodeURIComponent(flair)}`,
    `cf=${encodeURIComponent(custom)}`,
    `q=${encodeURIComponent(query)}`,
    `sort=${encodeURIComponent(sort)}`,
    `t=${encodeURIComponent(timeRange)}`,
    `ib=${encodeURIComponent(inboxFilter)}`
  ].join('|')
}

export class FeedCache {
  private readonly entries = new Map<string, FeedCacheEntry>()
  private readonly maxEntries: number
  private readonly ttlMs: number

  constructor(maxEntries = DEFAULT_FEED_CACHE_MAX, ttlMs = DEFAULT_FEED_CACHE_TTL_MS) {
    this.maxEntries = Math.max(1, maxEntries)
    this.ttlMs = Math.max(1, ttlMs)
  }

  public get(key: string, now = Date.now()): FeedCacheEntry | null {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (now - entry.storedAt > this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry
  }

  public set(
    key: string,
    entry: Omit<FeedCacheEntry, 'storedAt'>,
    now = Date.now()
  ): void {
    this.entries.delete(key)
    if (this.entries.size >= this.maxEntries) {
      for (const [k, existing] of this.entries) {
        if (now - existing.storedAt > this.ttlMs) {
          this.entries.delete(k)
        }
      }
    }
    while (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
    }
    this.entries.set(key, { ...entry, storedAt: now })
  }

  public updateScrollTop(key: string, scrollTop: number): void {
    const entry = this.entries.get(key)
    if (!entry) return
    entry.scrollTop = Math.max(0, scrollTop)
  }

  public updatePost(postId: string, updater: (post: RedditPost) => RedditPost): void {
    for (const entry of this.entries.values()) {
      const idx = entry.items.findIndex((p) => p.id === postId)
      if (idx === -1) continue
      const nextItems = entry.items.slice()
      nextItems[idx] = updater(entry.items[idx])
      entry.items = nextItems
    }
  }

  public invalidateSection(section: NavSection): void {
    const prefix = `sec=${section}|`
    for (const key of Array.from(this.entries.keys())) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key)
      }
    }
  }

  public delete(key: string): void {
    this.entries.delete(key)
  }

  public clear(): void {
    this.entries.clear()
  }

  public get size(): number {
    return this.entries.size
  }
}
