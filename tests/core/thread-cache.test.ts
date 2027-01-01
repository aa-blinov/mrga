import { describe, expect, it } from 'vitest'
import type { ThreadResult } from '@core/reddit-types'
import { ThreadCache } from '@core/thread-cache'

function makeThread(id: string, title = `Post ${id}`, score = 10): ThreadResult {
  return {
    post: {
      id,
      fullname: `t3_${id}`,
      title,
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
    },
    comments: [],
    sort: 'confidence'
  }
}

describe('ThreadCache', () => {
  it('stores, promotes on hit, expires by TTL, and evicts oldest entry', () => {
    const cache = new ThreadCache(2, 1000)
    const t1 = makeThread('a')
    const t2 = makeThread('b')
    const t3 = makeThread('c')

    cache.set(t1.post.permalink, 'confidence', t1, 100)
    cache.set(t2.post.permalink, 'confidence', t2, 200)
    // Promote t1 to MRU
    expect(cache.get(t1.post.permalink, 'confidence', 300)).toBe(t1)

    // Inserting t3 evicts t2 (LRU)
    cache.set(t3.post.permalink, 'confidence', t3, 400)
    expect(cache.get(t2.post.permalink, 'confidence', 500)).toBeNull()
    expect(cache.get(t1.post.permalink, 'confidence', 500)).toBe(t1)

    // TTL expiration
    expect(cache.get(t1.post.permalink, 'confidence', 1200)).toBeNull()
    expect(cache.get(t3.post.permalink, 'confidence', 1300)).toBe(t3)
  })

  it('updates posts across sort variants, updates thread in place, invalidates, and clears', () => {
    const cache = new ThreadCache(5, 10_000)
    const tConf = makeThread('x', 'Hello', 5)
    const tNew = { ...makeThread('x', 'Hello', 5), sort: 'new' as const }
    cache.set(tConf.post.permalink, 'confidence', tConf, 100)
    cache.set(tNew.post.permalink, 'new', tNew, 100)

    cache.updatePost('x', (post) => ({ ...post, score: 6, likes: true, saved: true }))
    expect(cache.get(tConf.post.permalink, 'confidence', 200)?.post.score).toBe(6)
    expect(cache.get(tNew.post.permalink, 'new', 200)?.post.saved).toBe(true)

    cache.updateThread(tConf.post.permalink, 'confidence', (th) => ({
      ...th,
      post: { ...th.post, title: 'Updated' }
    }))
    expect(cache.get(tConf.post.permalink, 'confidence', 200)?.post.title).toBe('Updated')
    expect(cache.get(tNew.post.permalink, 'new', 200)?.post.title).toBe('Hello')

    cache.invalidatePermalink(tConf.post.permalink)
    expect(cache.size).toBe(0)

    cache.set(tConf.post.permalink, 'confidence', tConf, 100)
    cache.clear()
    expect(cache.size).toBe(0)
  })
})
