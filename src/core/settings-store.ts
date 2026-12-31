import { MAX_SPLIT_RATIO, MIN_SPLIT_RATIO } from './layout-bounds'

export type ThemeMode = 'dark' | 'light'
export type DensityMode = 'compact' | 'cozy'

export interface MrgaSettings {
  theme: ThemeMode
  density: DensityMode
  fontScale: number
  splitRatio: number
  sidebarCollapsed: boolean
  adBlockEnabled: boolean
  favorites: string[]
  recentSubreddits: string[]
}

export const MIN_FONT_SCALE = 0.85
export const MAX_FONT_SCALE = 1.3

export const DEFAULT_SETTINGS: MrgaSettings = {
  theme: 'dark',
  density: 'compact',
  fontScale: 1,
  splitRatio: 0.42,
  sidebarCollapsed: false,
  adBlockEnabled: true,
  favorites: [],
  recentSubreddits: []
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizeSubredditName(raw: string): string {
  return raw
    .trim()
    .replace(/^\/?r\//i, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
}

function sanitizeSubredditList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const normalized = normalizeSubredditName(item)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    result.push(normalized)
  }
  return result
}

export function sanitizeSettings(raw: unknown): MrgaSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS, favorites: [], recentSubreddits: [] }
  }

  const input = raw as Record<string, unknown>
  const theme: ThemeMode = input.theme === 'light' || input.theme === 'dark' ? input.theme : DEFAULT_SETTINGS.theme
  const density: DensityMode =
    input.density === 'cozy' || input.density === 'compact' ? input.density : DEFAULT_SETTINGS.density
  const fontScale =
    typeof input.fontScale === 'number' && Number.isFinite(input.fontScale)
      ? clamp(Number(input.fontScale.toFixed(2)), MIN_FONT_SCALE, MAX_FONT_SCALE)
      : DEFAULT_SETTINGS.fontScale
  const splitRatio =
    typeof input.splitRatio === 'number' && Number.isFinite(input.splitRatio)
      ? clamp(Number(input.splitRatio.toFixed(3)), MIN_SPLIT_RATIO, MAX_SPLIT_RATIO)
      : DEFAULT_SETTINGS.splitRatio
  const sidebarCollapsed =
    typeof input.sidebarCollapsed === 'boolean'
      ? input.sidebarCollapsed
      : DEFAULT_SETTINGS.sidebarCollapsed
  const adBlockEnabled =
    typeof input.adBlockEnabled === 'boolean' ? input.adBlockEnabled : DEFAULT_SETTINGS.adBlockEnabled

  return {
    theme,
    density,
    fontScale,
    splitRatio,
    sidebarCollapsed,
    adBlockEnabled,
    favorites: sanitizeSubredditList(input.favorites),
    recentSubreddits: sanitizeSubredditList(input.recentSubreddits)
  }
}

export function toggleFavorite(settings: MrgaSettings, subreddit: string): MrgaSettings {
  const normalized = normalizeSubredditName(subreddit)
  if (!normalized) return settings

  const exists = settings.favorites.includes(normalized)
  const favorites = exists
    ? settings.favorites.filter((item) => item !== normalized)
    : [...settings.favorites, normalized]

  return { ...settings, favorites }
}

export function recordRecentSubreddit(
  settings: MrgaSettings,
  subreddit: string,
  limit = 10
): MrgaSettings {
  const normalized = normalizeSubredditName(subreddit)
  if (!normalized) return settings

  const recentSubreddits = [
    normalized,
    ...settings.recentSubreddits.filter((item) => item !== normalized)
  ].slice(0, Math.max(1, limit))

  return { ...settings, recentSubreddits }
}
