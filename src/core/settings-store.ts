import { MAX_SPLIT_RATIO, MIN_SPLIT_RATIO } from './layout-bounds'
import type { VideoAutoplayMode } from './reddit-types'

export type ThemeMode = 'dark' | 'light'
export type DensityMode = 'compact' | 'cozy'
export type FeedPreviewMode = 'thumbnail' | 'full'

export interface MrgaSettings {
  theme: ThemeMode
  density: DensityMode
  feedPreview: FeedPreviewMode
  fontScale: number
  splitRatio: number
  sidebarCollapsed: boolean
  adBlockEnabled: boolean
  favorites: string[]
  recentSubreddits: string[]
  blurNsfw: boolean
  blurSpoilers: boolean
  videoAutoplay: VideoAutoplayMode
  videoMuted: boolean
  mutedSubreddits: string[]
  mutedDomains: string[]
  mutedKeywords: string[]
  mutedFlairs: string[]
  readPostIds: string[]
  hiddenPostIds: string[]
  hideReadPosts: boolean
  markReadOnScroll: boolean
}

export const MIN_FONT_SCALE = 0.85
export const MAX_FONT_SCALE = 1.5
export const MAX_TRACKED_POST_IDS = 500

export const DEFAULT_SETTINGS: MrgaSettings = {
  theme: 'dark',
  density: 'compact',
  feedPreview: 'thumbnail',
  fontScale: 1,
  splitRatio: 0.42,
  sidebarCollapsed: false,
  adBlockEnabled: true,
  favorites: [],
  recentSubreddits: [],
  blurNsfw: true,
  blurSpoilers: true,
  videoAutoplay: 'autoplay-muted',
  videoMuted: false,
  mutedSubreddits: [],
  mutedDomains: [],
  mutedKeywords: [],
  mutedFlairs: [],
  readPostIds: [],
  hiddenPostIds: [],
  hideReadPosts: false,
  markReadOnScroll: false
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

export function normalizeDomainFilter(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .replace(/\.+$/, '')
    .toLowerCase()
}

export function normalizeTextFilter(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase()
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

function sanitizeStringList(
  raw: unknown,
  normalizer: (s: string) => string,
  limit?: number
): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const normalized = normalizer(item)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    result.push(normalized)
  }
  if (limit && result.length > limit) {
    return result.slice(result.length - limit)
  }
  return result
}

function sanitizePostIdList(raw: unknown, limit = MAX_TRACKED_POST_IDS): string[] {
  return sanitizeStringList(raw, (s) => s.trim(), limit)
}

export function sanitizeSettings(raw: unknown): MrgaSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_SETTINGS,
      favorites: [],
      recentSubreddits: [],
      mutedSubreddits: [],
      mutedDomains: [],
      mutedKeywords: [],
      mutedFlairs: [],
      readPostIds: [],
      hiddenPostIds: []
    }
  }

  const input = raw as Record<string, unknown>
  const theme: ThemeMode = input.theme === 'light' || input.theme === 'dark' ? input.theme : DEFAULT_SETTINGS.theme
  const density: DensityMode =
    input.density === 'cozy' || input.density === 'compact' ? input.density : DEFAULT_SETTINGS.density
  const feedPreview: FeedPreviewMode =
    input.feedPreview === 'full' ? 'full' : DEFAULT_SETTINGS.feedPreview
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
  const blurNsfw =
    typeof input.blurNsfw === 'boolean' ? input.blurNsfw : DEFAULT_SETTINGS.blurNsfw
  const blurSpoilers =
    typeof input.blurSpoilers === 'boolean' ? input.blurSpoilers : DEFAULT_SETTINGS.blurSpoilers
  const videoAutoplay: VideoAutoplayMode =
    input.videoAutoplay === 'click-to-play' || input.videoAutoplay === 'autoplay-muted'
      ? input.videoAutoplay
      : DEFAULT_SETTINGS.videoAutoplay
  const videoMuted =
    typeof input.videoMuted === 'boolean' ? input.videoMuted : DEFAULT_SETTINGS.videoMuted
  const hideReadPosts =
    typeof input.hideReadPosts === 'boolean' ? input.hideReadPosts : DEFAULT_SETTINGS.hideReadPosts
  const markReadOnScroll =
    typeof input.markReadOnScroll === 'boolean'
      ? input.markReadOnScroll
      : DEFAULT_SETTINGS.markReadOnScroll

  return {
    theme,
    density,
    feedPreview,
    fontScale,
    splitRatio,
    sidebarCollapsed,
    adBlockEnabled,
    favorites: sanitizeSubredditList(input.favorites),
    recentSubreddits: sanitizeSubredditList(input.recentSubreddits),
    blurNsfw,
    blurSpoilers,
    videoAutoplay,
    videoMuted,
    mutedSubreddits: sanitizeSubredditList(input.mutedSubreddits),
    mutedDomains: sanitizeStringList(input.mutedDomains, normalizeDomainFilter),
    mutedKeywords: sanitizeStringList(input.mutedKeywords, normalizeTextFilter),
    mutedFlairs: sanitizeStringList(input.mutedFlairs, normalizeTextFilter),
    readPostIds: sanitizePostIdList(input.readPostIds),
    hiddenPostIds: sanitizePostIdList(input.hiddenPostIds),
    hideReadPosts,
    markReadOnScroll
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

function appendBoundedUnique(list: string[], id: string, limit = MAX_TRACKED_POST_IDS): string[] {
  const clean = id.trim()
  if (!clean) return list
  const next = [...list.filter((item) => item !== clean), clean]
  if (next.length <= limit) return next
  return next.slice(next.length - limit)
}

export function recordReadPostId(
  list: string[],
  postId: string,
  limit = MAX_TRACKED_POST_IDS
): string[] {
  return appendBoundedUnique(list, postId, limit)
}

export function recordHiddenPostId(
  list: string[],
  postId: string,
  limit = MAX_TRACKED_POST_IDS
): string[] {
  return appendBoundedUnique(list, postId, limit)
}

export function removeHiddenPostId(list: string[], postId: string): string[] {
  const clean = postId.trim()
  if (!clean || !list.includes(clean)) return list
  return list.filter((item) => item !== clean)
}

function appendBoundedUniqueBatch(
  list: string[],
  ids: string[],
  limit = MAX_TRACKED_POST_IDS
): string[] {
  const cleaned = ids.map((id) => id.trim()).filter(Boolean)
  if (cleaned.length === 0) return list
  const removeSet = new Set(cleaned)
  const uniqueNew = Array.from(removeSet)
  const next = [...list.filter((item) => !removeSet.has(item)), ...uniqueNew]
  if (next.length <= limit) return next
  return next.slice(next.length - limit)
}

export function recordReadPostIds(
  list: string[],
  postIds: string[],
  limit = MAX_TRACKED_POST_IDS
): string[] {
  return appendBoundedUniqueBatch(list, postIds, limit)
}

export function recordHiddenPostIds(
  list: string[],
  postIds: string[],
  limit = MAX_TRACKED_POST_IDS
): string[] {
  return appendBoundedUniqueBatch(list, postIds, limit)
}

export function removeHiddenPostIds(list: string[], postIds: string[]): string[] {
  const removeSet = new Set(postIds.map((id) => id.trim()).filter(Boolean))
  if (removeSet.size === 0) return list
  const next = list.filter((item) => !removeSet.has(item))
  return next.length === list.length ? list : next
}
