import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  normalizeDomainFilter,
  normalizeTextFilter,
  recordHiddenPostId,
  recordHiddenPostIds,
  recordReadPostId,
  recordReadPostIds,
  recordRecentSubreddit,
  removeHiddenPostId,
  removeHiddenPostIds,
  sanitizeSettings,
  toggleFavorite
} from '@core/settings-store'

describe('settings-store', () => {
  it('returns default Obsidian Studio settings when input is null or invalid', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings('broken')).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.theme).toBe('dark')
    expect(DEFAULT_SETTINGS.density).toBe('compact')
    expect(DEFAULT_SETTINGS.fontScale).toBe(1)
    expect(DEFAULT_SETTINGS.splitRatio).toBe(0.42)
    expect(DEFAULT_SETTINGS.adBlockEnabled).toBe(true)
    expect(DEFAULT_SETTINGS.videoMuted).toBe(false)
  })

  it('clamps fontScale and splitRatio and validates enums', () => {
    const out = sanitizeSettings({
      theme: 'purple',
      density: 'huge',
      fontScale: 5,
      splitRatio: 0.01,
      sidebarCollapsed: true,
      adBlockEnabled: false,
      favorites: ['r/Programming', 'DESIGN', 'programming', '', '   '],
      recentSubreddits: ['/r/Rust/', 'science']
    })

    expect(out.theme).toBe('dark')
    expect(out.density).toBe('compact')
    expect(out.fontScale).toBe(1.5)
    expect(out.splitRatio).toBe(0.26)
    expect(out.sidebarCollapsed).toBe(true)
    expect(out.adBlockEnabled).toBe(false)
    expect(out.favorites).toEqual(['programming', 'design'])
    expect(out.recentSubreddits).toEqual(['rust', 'science'])
  })

  it('toggles favorite subreddits immutably and normalizes casing/prefix', () => {
    const added = toggleFavorite(DEFAULT_SETTINGS, 'r/Typography')
    expect(added.favorites).toEqual(['typography'])
    expect(DEFAULT_SETTINGS.favorites).toEqual([])

    const removed = toggleFavorite(added, 'typography')
    expect(removed.favorites).toEqual([])
  })

  it('records recent subreddits deduplicated at the front with a limit', () => {
    let s = recordRecentSubreddit(DEFAULT_SETTINGS, 'r/design', 3)
    s = recordRecentSubreddit(s, 'programming', 3)
    s = recordRecentSubreddit(s, 'hardware', 3)
    s = recordRecentSubreddit(s, 'Design', 3)
    expect(s.recentSubreddits).toEqual(['design', 'hardware', 'programming'])

    s = recordRecentSubreddit(s, 'science', 3)
    expect(s.recentSubreddits).toEqual(['science', 'design', 'hardware'])
  })

  it('sanitizes v1.1 media, mute filters, and bounded read/hidden post ID lists', () => {
    const out = sanitizeSettings({
      blurNsfw: false,
      blurSpoilers: false,
      videoAutoplay: 'click-to-play',
      videoMuted: true,
      mutedSubreddits: ['r/Politics', 'politics'],
      mutedDomains: ['https://www.Example.COM/foo', 'example.com'],
      mutedKeywords: ['  AI   Hype ', 'ai hype'],
      mutedFlairs: ['Meme', 'meme'],
      readPostIds: ['p1', 'p2', 'p1'],
      hiddenPostIds: ['h1', 'h2', '']
    })

    expect(out.blurNsfw).toBe(false)
    expect(out.blurSpoilers).toBe(false)
    expect(out.videoAutoplay).toBe('click-to-play')
    expect(out.videoMuted).toBe(true)
    expect(out.mutedSubreddits).toEqual(['politics'])
    expect(out.mutedDomains).toEqual(['example.com'])
    expect(out.mutedKeywords).toEqual(['ai hype'])
    expect(out.mutedFlairs).toEqual(['meme'])
    expect(out.readPostIds).toEqual(['p1', 'p2'])
    expect(out.hiddenPostIds).toEqual(['h1', 'h2'])

    expect(normalizeDomainFilter('https://www.Sub.Example.com/path?a=1')).toBe('sub.example.com')
    expect(normalizeTextFilter('  Hello   World  ')).toBe('hello world')
    expect(recordReadPostId(['a', 'b'], 'c', 2)).toEqual(['b', 'c'])
    expect(recordHiddenPostId(['a', 'b'], 'a', 2)).toEqual(['b', 'a'])
    expect(removeHiddenPostId(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
    expect(removeHiddenPostId(['a', 'b'], 'missing')).toEqual(['a', 'b'])
    expect(DEFAULT_SETTINGS.feedPreview).toBe('thumbnail')
    expect(sanitizeSettings({ feedPreview: 'full' }).feedPreview).toBe('full')
    expect(sanitizeSettings({ feedPreview: 'invalid' }).feedPreview).toBe('thumbnail')
    expect(DEFAULT_SETTINGS.hideReadPosts).toBe(false)
    expect(DEFAULT_SETTINGS.markReadOnScroll).toBe(false)
    expect(sanitizeSettings({ hideReadPosts: true, markReadOnScroll: true })).toMatchObject({
      hideReadPosts: true,
      markReadOnScroll: true
    })
    expect(recordReadPostIds(['a', 'b'], ['b', 'c', 'd'], 3)).toEqual(['b', 'c', 'd'])
    expect(recordHiddenPostIds(['x'], ['y', 'z'], 2)).toEqual(['y', 'z'])
    expect(removeHiddenPostIds(['a', 'b', 'c', 'd'], ['b', 'd'])).toEqual(['a', 'c'])
  })
})
