import { describe, expect, it } from 'vitest'
import { filterFeedPosts, shouldHidePost } from '@core/feed-filters'
import type { RedditPost } from '@core/reddit-types'
import { DEFAULT_SETTINGS } from '@core/settings-store'

function makePost(overrides: Partial<RedditPost> = {}): RedditPost {
  return {
    id: 'abc',
    fullname: 't3_abc',
    title: 'Electron desktop reader release notes',
    author: 'dev',
    subreddit: 'programming',
    domain: 'blog.example.com',
    permalink: '/r/programming/comments/abc/test/',
    url: 'https://blog.example.com/post',
    score: 100,
    likes: null,
    numComments: 12,
    createdUtc: 1700000000,
    thumbnailUrl: null,
    flairText: 'News',
    isSelf: false,
    selftext: '',
    saved: false,
    stickied: false,
    over18: false,
    spoiler: false,
    media: { kind: 'none' },
    ...overrides
  }
}

describe('feed-filters', () => {
  it('hides posts in hiddenPostIds except inside personal sections', () => {
    const post = makePost({ id: 'p1' })
    const settings = { ...DEFAULT_SETTINGS, hiddenPostIds: ['p1'] }
    expect(shouldHidePost(post, settings, { activeSection: 'home' })).toBe(true)
    expect(shouldHidePost(post, settings, { activeSection: 'saved' })).toBe(false)
    expect(shouldHidePost(post, settings, { activeSection: 'upvoted' })).toBe(false)
    expect(shouldHidePost(post, settings, { activeSection: 'hidden' })).toBe(false)
    expect(shouldHidePost(post, settings, { activeSection: 'history' })).toBe(false)
  })

  it('hides read posts only when hideReadPosts is enabled, keeping session-read and personal sections visible', () => {
    const post = makePost({ id: 'r1' })
    const settings = { ...DEFAULT_SETTINGS, hideReadPosts: true, readPostIds: ['r1'] }
    expect(filterFeedPosts([post], settings, { activeSection: 'home' })).toEqual([])
    expect(
      filterFeedPosts([post], settings, {
        activeSection: 'home',
        keepVisibleReadIds: new Set(['r1'])
      })
    ).toEqual([post])
    expect(filterFeedPosts([post], settings, { activeSection: 'saved' })).toEqual([post])
    expect(filterFeedPosts([post], settings, { activeSection: 'history' })).toEqual([post])
    expect(
      filterFeedPosts([post], { ...settings, hideReadPosts: false }, { activeSection: 'home' })
    ).toEqual([post])
  })

  it('mutes subreddits except when actively viewing that subreddit', () => {
    const post = makePost({ subreddit: 'politics' })
    const settings = { ...DEFAULT_SETTINGS, mutedSubreddits: ['politics'] }
    expect(shouldHidePost(post, settings, { activeSection: 'popular' })).toBe(true)
    expect(shouldHidePost(post, settings, { activeSubreddit: 'r/Politics' })).toBe(false)
  })

  it('matches muted domains including subdomains', () => {
    const settings = { ...DEFAULT_SETTINGS, mutedDomains: ['example.com'] }
    expect(shouldHidePost(makePost({ domain: 'example.com' }), settings)).toBe(true)
    expect(shouldHidePost(makePost({ domain: 'sub.example.com' }), settings)).toBe(true)
    expect(shouldHidePost(makePost({ domain: 'notexample.com' }), settings)).toBe(false)
  })

  it('matches muted keywords in title or flair and exact muted flairs', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      mutedKeywords: ['crypto'],
      mutedFlairs: ['meme']
    }
    expect(shouldHidePost(makePost({ title: 'New Crypto debate' }), settings)).toBe(true)
    expect(shouldHidePost(makePost({ flairText: 'Crypto News' }), settings)).toBe(true)
    expect(shouldHidePost(makePost({ flairText: 'Meme' }), settings)).toBe(true)
    expect(shouldHidePost(makePost({ title: 'Normal post', flairText: 'Guide' }), settings)).toBe(false)
  })

  it('returns the original array reference when no filters are configured', () => {
    const list = [makePost()]
    expect(filterFeedPosts(list, DEFAULT_SETTINGS)).toBe(list)
  })
})
