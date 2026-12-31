import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  recordRecentSubreddit,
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
    expect(out.fontScale).toBe(1.3)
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
})
