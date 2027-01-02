import { describe, expect, it } from 'vitest'
import { buildFeedCacheKey, FeedCache } from '@core/feed-cache'
import type { RedditPost } from '@core/reddit-types'

function makePost(id: string, score = 10): RedditPost {
  return {
    id,
    fullname: `t3_${id}`,
    title: `Post ${id}`,
    author: 'alice',
    subreddit: 'rust',
    domain: 'self.rust',
    permalink: `/r/rust/comments/${id}/test/`,
    url: `https://old.reddit.com/r/rust/comments/${id}/test/`,
    score,
    likes: null,
    numComments: 0,
    createdUtc: 1700000000,
    thumbnailUrl: null,
    flairText: null,
    isSelf: true,
    selftext: '',
    saved: false,
    stickied: false,
    over18: false,
    spoiler: false,
    media: { kind: 'none' }
  }
}

describe('FeedCache', () => {
  it('builds normalized deterministic cache keys', () => {
    const a = buildFeedCacheKey({ subreddit: 'r/Rust/', sort: 'top', timeRange: 'week' })
    const b = buildFeedCacheKey({ subreddit: 'rust', sort: 'top', timeRange: 'week' })
    const c = buildFeedCacheKey({ subreddit: 'rust', sort: 'new' })
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('stores, promotes LRU, expires by TTL, updates scrollTop and posts, and invalidates by section', () => {
    const cache = new FeedCache(2, 1000)
    const homeKey = buildFeedCacheKey({ section: 'home', sort: 'best' })
    const savedKey = buildFeedCacheKey({ section: 'saved', sort: 'best' })
    const rustKey = buildFeedCacheKey({ subreddit: 'rust', sort: 'hot' })

    const p1 = makePost('p1', 5)
    cache.set(
      homeKey,
      { items: [p1], inboxItems: [], after: 't3_1', sourceTitle: 'Home', scrollTop: 120 },
      100
    )
    cache.set(
      savedKey,
      { items: [p1], inboxItems: [], after: null, sourceTitle: 'Saved', scrollTop: 0 },
      200
    )

    cache.updatePost('p1', (p) => ({ ...p, score: 6, saved: true }))
    expect(cache.get(homeKey, 300)?.items[0].score).toBe(6)
    expect(cache.get(savedKey, 300)?.items[0].saved).toBe(true)

    cache.updateScrollTop(homeKey, 480)
    expect(cache.get(homeKey, 350)?.scrollTop).toBe(480)

    // homeKey was promoted to MRU, so inserting rustKey evicts savedKey
    cache.set(
      rustKey,
      { items: [], inboxItems: [], after: null, sourceTitle: 'r/rust', scrollTop: 0 },
      400
    )
    expect(cache.get(savedKey, 450)).toBeNull()
    expect(cache.get(homeKey, 450)).not.toBeNull()

    // TTL expiration
    expect(cache.get(homeKey, 1200)).toBeNull()

    // Invalidate section
    cache.set(
      savedKey,
      { items: [p1], inboxItems: [], after: null, sourceTitle: 'Saved', scrollTop: 0 },
      1250
    )
    cache.invalidateSection('saved')
    expect(cache.get(savedKey, 1260)).toBeNull()
    expect(cache.get(rustKey, 1260)).not.toBeNull()

    cache.clear()
    expect(cache.size).toBe(0)
  })

  it('encodes delimiter characters so queries cannot collide across segments', () => {
    const k1 = buildFeedCacheKey({ section: null, query: 'foo|sort=new', sort: 'best' })
    const k2 = buildFeedCacheKey({ section: null, query: 'foo', sort: 'new' })
    expect(k1).not.toBe(k2)
  })
})
