import { describe, expect, it } from 'vitest'
import {
  feedLocationKey,
  getCurrentFeedLocation,
  MAX_FEED_HISTORY,
  popFeedHistory,
  pushFeedHistory,
  resolveBackTarget,
  type FeedLocation
} from '@core/feed-history'

describe('feed-history', () => {
  it('derives the current location with human-readable labels', () => {
    expect(
      getCurrentFeedLocation({
        activeSection: 'home',
        activeSubreddit: null,
        activeCustomFeed: null,
        activeQuery: null
      })
    ).toEqual({ kind: 'section', section: 'home', label: 'Home' })

    expect(
      getCurrentFeedLocation({
        activeSection: null,
        activeSubreddit: 'Rust',
        activeCustomFeed: null,
        activeQuery: null
      })
    ).toEqual({ kind: 'subreddit', subreddit: 'rust', label: 'r/rust' })

    const feed = { name: 'dev', displayName: 'Dev', path: '/user/a/m/dev/', subreddits: ['rust'] }
    expect(
      getCurrentFeedLocation({
        activeSection: null,
        activeSubreddit: null,
        activeCustomFeed: feed,
        activeQuery: null
      })
    ).toEqual({ kind: 'custom-feed', feed, label: 'Dev' })

    expect(
      getCurrentFeedLocation({
        activeSection: null,
        activeSubreddit: null,
        activeCustomFeed: null,
        activeQuery: ' sqlite '
      })
    ).toEqual({ kind: 'search', query: 'sqlite', label: 'Search: sqlite' })

    expect(
      getCurrentFeedLocation({
        activeSection: null,
        activeSubreddit: 'r/Rust',
        activeCustomFeed: null,
        activeQuery: ' async '
      })
    ).toEqual({ kind: 'search', query: 'async', subreddit: 'rust', label: 'r/rust: async' })

    expect(
      feedLocationKey({ kind: 'search', query: 'Async', subreddit: 'r/Rust', label: 'r/rust: async' })
    ).toBe('search:rust:async')

    expect(
      getCurrentFeedLocation({
        activeSection: null,
        activeSubreddit: null,
        activeCustomFeed: null,
        activeQuery: null,
        activeUser: 'u/Alice'
      })
    ).toEqual({ kind: 'user', username: 'Alice', label: 'u/Alice' })

    expect(
      feedLocationKey({ kind: 'subreddit', subreddit: 'rust', label: 'r/rust', flair: 'News' })
    ).toBe('sub:rust:flair:news')
    expect(feedLocationKey({ kind: 'user', username: 'Alice', label: 'u/Alice' })).toBe('user:alice')
  })

  it('pushes distinct locations, ignores duplicates, and enforces maxDepth', () => {
    expect(MAX_FEED_HISTORY).toBe(30)
    const home: FeedLocation = { kind: 'section', section: 'home', label: 'Home' }
    const rust: FeedLocation = { kind: 'subreddit', subreddit: 'rust', label: 'r/rust' }
    const rustUpper: FeedLocation = { kind: 'subreddit', subreddit: 'r/Rust', label: 'r/rust' }

    expect(feedLocationKey(rust)).toBe(feedLocationKey(rustUpper))
    expect(pushFeedHistory([], rust, rustUpper)).toEqual([])
    expect(pushFeedHistory([], null, rust)).toEqual([])

    const stack = pushFeedHistory([], home, rust)
    expect(stack).toEqual([home])

    const capped = pushFeedHistory(
      [
        { kind: 'section', section: 'popular', label: 'Popular' },
        { kind: 'section', section: 'all', label: 'All' }
      ],
      home,
      rust,
      2
    )
    expect(capped).toEqual([{ kind: 'section', section: 'all', label: 'All' }, home])
  })

  it('pops the most recent location cleanly', () => {
    expect(popFeedHistory([])).toEqual({ previous: null, rest: [] })

    const home: FeedLocation = { kind: 'section', section: 'home', label: 'Home' }
    const rust: FeedLocation = { kind: 'subreddit', subreddit: 'rust', label: 'r/rust' }
    expect(popFeedHistory([home, rust])).toEqual({ previous: rust, rest: [home] })
  })

  it('pops strictly from history stack and returns null when already at a root', () => {
    const popular: FeedLocation = { kind: 'section', section: 'popular', label: 'Popular' }
    const localLlama: FeedLocation = {
      kind: 'subreddit',
      subreddit: 'localllama',
      label: 'r/localllama'
    }

    expect(resolveBackTarget([popular], localLlama)).toEqual({ target: popular, rest: [] })
    expect(resolveBackTarget([], localLlama)).toEqual({ target: null, rest: [] })
  })
})
