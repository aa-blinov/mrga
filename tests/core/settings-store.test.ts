import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  normalizeDomainFilter,
  normalizeTextFilter,
  parseSettingsBackup,
  recordHiddenPostId,
  recordHiddenPostIds,
  recordReadPostId,
  recordReadPostIds,
  recordRecentSubreddit,
  recordRecentThread,
  removeHiddenPostId,
  removeHiddenPostIds,
  resolveEffectiveTheme,
  sanitizeSettings,
  serializeSettingsBackup,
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
    expect(DEFAULT_SETTINGS.paneOrder).toBe('feed-left')
    expect(DEFAULT_SETTINGS.sidebarDefaultCollapsed).toBe(false)
    expect(sanitizeSettings({ paneOrder: 'feed-right', sidebarDefaultCollapsed: true })).toMatchObject({
      paneOrder: 'feed-right',
      sidebarDefaultCollapsed: true
    })
    expect(sanitizeSettings({ paneOrder: 'invalid', sidebarDefaultCollapsed: 'yes' })).toMatchObject({
      paneOrder: 'feed-left',
      sidebarDefaultCollapsed: false
    })
  })

  it('supports system theme resolution and collapseAutoModerator setting', () => {
    expect(DEFAULT_SETTINGS.collapseAutoModerator).toBe(true)
    expect(sanitizeSettings({ theme: 'system' }).theme).toBe('system')
    expect(sanitizeSettings({ collapseAutoModerator: false }).collapseAutoModerator).toBe(false)
    expect(sanitizeSettings({ collapseAutoModerator: 'nope' }).collapseAutoModerator).toBe(true)

    expect(resolveEffectiveTheme('dark', false)).toBe('dark')
    expect(resolveEffectiveTheme('light', true)).toBe('light')
    expect(resolveEffectiveTheme('system', true)).toBe('dark')
    expect(resolveEffectiveTheme('system', false)).toBe('light')
  })

  it('serializes and parses settings backups safely', () => {
    const custom = {
      ...DEFAULT_SETTINGS,
      theme: 'system' as const,
      favorites: ['rust'],
      collapseAutoModerator: false,
      mutedDomains: ['example.com']
    }
    const serialized = serializeSettingsBackup(custom, '2027-01-01T00:00:00.000Z')
    const envelope = JSON.parse(serialized)
    expect(envelope.format).toBe('mrga-settings')
    expect(envelope.version).toBe(1)
    expect(envelope.exportedAt).toBe('2027-01-01T00:00:00.000Z')

    const parsed = parseSettingsBackup(serialized)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.settings.theme).toBe('system')
      expect(parsed.settings.favorites).toEqual(['rust'])
      expect(parsed.settings.collapseAutoModerator).toBe(false)
      expect(parsed.settings.mutedDomains).toEqual(['example.com'])
    }

    const rawParsed = parseSettingsBackup(
      JSON.stringify({ theme: 'light', fontScale: 99, favorites: ['r/Design'] })
    )
    expect(rawParsed.ok).toBe(true)
    if (rawParsed.ok) {
      expect(rawParsed.settings.theme).toBe('light')
      expect(rawParsed.settings.fontScale).toBe(1.5)
      expect(rawParsed.settings.favorites).toEqual(['design'])
      expect(rawParsed.partial).toEqual({
        theme: 'light',
        fontScale: 1.5,
        favorites: ['design']
      })
      expect('savedFolders' in rawParsed.partial).toBe(false)
      expect('readPostIds' in rawParsed.partial).toBe(false)
    }

    const partialItemFolders = parseSettingsBackup(
      JSON.stringify({ savedItemFolders: { p1: ['AI'] } })
    )
    expect(partialItemFolders.ok).toBe(true)
    if (partialItemFolders.ok) {
      expect(partialItemFolders.partial).toEqual({ savedItemFolders: { p1: ['AI'] } })
    }

    const mixedInvalid = parseSettingsBackup(
      JSON.stringify({ theme: 'neon', fontScale: 'big', density: 'cozy', blurNsfw: 'yes' })
    )
    expect(mixedInvalid.ok).toBe(true)
    if (mixedInvalid.ok) {
      expect(mixedInvalid.partial).toEqual({ density: 'cozy' })
    }

    expect(parseSettingsBackup(JSON.stringify({ theme: 'neon', fontScale: null })).ok).toBe(false)

    expect(parseSettingsBackup('{broken json').ok).toBe(false)
    expect(parseSettingsBackup('[]').ok).toBe(false)
    expect(parseSettingsBackup('{}').ok).toBe(false)
    expect(parseSettingsBackup('{"hello":"world"}').ok).toBe(false)
    expect(parseSettingsBackup(JSON.stringify({ format: 'mrga-settings', settings: null })).ok).toBe(
      false
    )
  })

  it('sanitizes saved folders, assignments, and translationTarget', () => {
    expect(DEFAULT_SETTINGS.savedFolders).toEqual([])
    expect(DEFAULT_SETTINGS.savedItemFolders).toEqual({})
    expect(DEFAULT_SETTINGS.translationTarget).toBe('auto')

    const out = sanitizeSettings({
      savedFolders: ['AI', 'ai', 'Linux'],
      savedItemFolders: { p1: ['ai', 'Unknown'], p2: ['linux'] },
      translationTarget: 'ru'
    })
    expect(out.savedFolders).toEqual(['AI', 'Linux'])
    expect(out.savedItemFolders).toEqual({ p1: ['AI'], p2: ['Linux'] })
    expect(out.translationTarget).toBe('ru')

    expect(sanitizeSettings({ translationTarget: 'de' }).translationTarget).toBe('auto')
  })

  it('sanitizes lastSession and recentThreads, deduplicates recent threads, and round-trips backup', () => {
    expect(DEFAULT_SETTINGS.lastSession).toBeNull()
    expect(DEFAULT_SETTINGS.recentThreads).toEqual([])

    const sanitized = sanitizeSettings({
      lastSession: { section: 'home', subreddit: 'r/Rust/', sort: 'top', timeRange: 'month' },
      recentThreads: [
        { id: '1', title: 'First', subreddit: 'r/Rust', permalink: '/r/rust/comments/1/first/' },
        { id: '1', title: 'Dup', subreddit: 'rust', permalink: '/r/rust/comments/1/first/' },
        { id: 'bad', title: 'Bad link', subreddit: 'rust', permalink: 'https://evil.example/' }
      ]
    })
    expect(sanitized.lastSession).toEqual({
      section: null,
      subreddit: 'rust',
      sort: 'top',
      timeRange: 'month'
    })
    expect(sanitized.recentThreads).toEqual([
      { id: '1', title: 'First', subreddit: 'rust', permalink: '/r/rust/comments/1/first/' }
    ])

    let next = recordRecentThread(sanitized, {
      id: '2',
      title: 'Second',
      subreddit: 'TypeScript',
      permalink: '/r/typescript/comments/2/second/'
    })
    next = recordRecentThread(
      next,
      {
        id: '3',
        title: 'Third',
        subreddit: 'linux',
        permalink: '/r/linux/comments/3/third/'
      },
      2
    )
    expect(next.recentThreads.map((t) => t.id)).toEqual(['3', '2'])

    const reparsed = parseSettingsBackup(serializeSettingsBackup(next))
    expect(reparsed.ok).toBe(true)
    if (reparsed.ok) {
      expect(reparsed.partial.lastSession).toEqual(next.lastSession)
      expect(reparsed.partial.recentThreads).toEqual(next.recentThreads)
    }
  })
})
