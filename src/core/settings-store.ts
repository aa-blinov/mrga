import { MAX_SPLIT_RATIO, MIN_SPLIT_RATIO } from './layout-bounds'
import type { FeedSort, FeedTimeRange, VideoAutoplayMode } from './reddit-types'
import { isValidThreadPermalink } from './saved-index'
import { sanitizeSavedFolders, sanitizeSavedItemFolders } from './saved-organizer'
import type { TranslationTargetLang } from './translation'
import type { NavSection } from './url-router'

export type ThemeMode = 'system' | 'dark' | 'light'
export type DensityMode = 'compact' | 'cozy'
export type FeedPreviewMode = 'thumbnail' | 'full'
export type PaneOrder = 'feed-left' | 'feed-right'

export interface LastFeedSession {
  section: NavSection | null
  subreddit: string | null
  sort: FeedSort
  timeRange: FeedTimeRange
}

export interface RecentThreadEntry {
  id: string
  title: string
  subreddit: string
  permalink: string
}

export interface MrgaSettings {
  theme: ThemeMode
  density: DensityMode
  feedPreview: FeedPreviewMode
  paneOrder: PaneOrder
  fontScale: number
  splitRatio: number
  sidebarCollapsed: boolean
  sidebarDefaultCollapsed: boolean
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
  collapseAutoModerator: boolean
  savedFolders: string[]
  savedItemFolders: Record<string, string[]>
  translationTarget: TranslationTargetLang
  lastSession: LastFeedSession | null
  recentThreads: RecentThreadEntry[]
}

export const MIN_FONT_SCALE = 0.85
export const MAX_FONT_SCALE = 1.5
export const MAX_TRACKED_POST_IDS = 500
export const MAX_RECENT_THREADS = 20

export const DEFAULT_SETTINGS: MrgaSettings = {
  theme: 'dark',
  density: 'compact',
  feedPreview: 'thumbnail',
  paneOrder: 'feed-left',
  fontScale: 1,
  splitRatio: 0.42,
  sidebarCollapsed: false,
  sidebarDefaultCollapsed: false,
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
  markReadOnScroll: false,
  collapseAutoModerator: true,
  savedFolders: [],
  savedItemFolders: {},
  translationTarget: 'auto',
  lastSession: null,
  recentThreads: []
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

const VALID_NAV_SECTIONS = new Set<NavSection>([
  'home',
  'popular',
  'all',
  'saved',
  'history',
  'upvoted',
  'hidden',
  'inbox'
])
const VALID_FEED_SORTS = new Set<FeedSort>(['best', 'hot', 'new', 'top', 'rising'])
const VALID_FEED_TIME_RANGES = new Set<FeedTimeRange>([
  'hour',
  'day',
  'week',
  'month',
  'year',
  'all'
])

export function sanitizeLastSession(raw: unknown): LastFeedSession | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = raw as Record<string, unknown>
  const subreddit =
    typeof input.subreddit === 'string' ? normalizeSubredditName(input.subreddit) || null : null
  const section =
    !subreddit &&
    typeof input.section === 'string' &&
    VALID_NAV_SECTIONS.has(input.section as NavSection)
      ? (input.section as NavSection)
      : null
  if (!subreddit && !section) return null
  const sort: FeedSort =
    typeof input.sort === 'string' && VALID_FEED_SORTS.has(input.sort as FeedSort)
      ? (input.sort as FeedSort)
      : 'best'
  const timeRange: FeedTimeRange =
    typeof input.timeRange === 'string' &&
    VALID_FEED_TIME_RANGES.has(input.timeRange as FeedTimeRange)
      ? (input.timeRange as FeedTimeRange)
      : 'week'
  return { section, subreddit, sort, timeRange }
}

export function sanitizeRecentThreads(
  raw: unknown,
  limit = MAX_RECENT_THREADS
): RecentThreadEntry[] {
  if (!Array.isArray(raw)) return []
  const cap = Math.max(1, limit)
  const seen = new Set<string>()
  const result: RecentThreadEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const permalink = typeof rec.permalink === 'string' ? rec.permalink.trim() : ''
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 180) : ''
    if (!isValidThreadPermalink(permalink) || !title || seen.has(permalink)) continue
    seen.add(permalink)
    const subreddit =
      typeof rec.subreddit === 'string' ? normalizeSubredditName(rec.subreddit) : ''
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : permalink
    result.push({ id, title, subreddit, permalink })
    if (result.length >= cap) break
  }
  return result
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
      hiddenPostIds: [],
      savedFolders: [],
      savedItemFolders: {},
      lastSession: null,
      recentThreads: []
    }
  }

  const input = raw as Record<string, unknown>
  const theme: ThemeMode =
    input.theme === 'system' || input.theme === 'light' || input.theme === 'dark'
      ? input.theme
      : DEFAULT_SETTINGS.theme
  const density: DensityMode =
    input.density === 'cozy' || input.density === 'compact' ? input.density : DEFAULT_SETTINGS.density
  const feedPreview: FeedPreviewMode =
    input.feedPreview === 'full' ? 'full' : DEFAULT_SETTINGS.feedPreview
  const paneOrder: PaneOrder =
    input.paneOrder === 'feed-right' ? 'feed-right' : DEFAULT_SETTINGS.paneOrder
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
  const sidebarDefaultCollapsed =
    typeof input.sidebarDefaultCollapsed === 'boolean'
      ? input.sidebarDefaultCollapsed
      : DEFAULT_SETTINGS.sidebarDefaultCollapsed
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
  const collapseAutoModerator =
    typeof input.collapseAutoModerator === 'boolean'
      ? input.collapseAutoModerator
      : DEFAULT_SETTINGS.collapseAutoModerator
  const savedFolders = sanitizeSavedFolders(input.savedFolders)
  const savedItemFolders = sanitizeSavedItemFolders(input.savedItemFolders, savedFolders)
  const translationTarget: TranslationTargetLang =
    input.translationTarget === 'auto' ||
    input.translationTarget === 'ru' ||
    input.translationTarget === 'en'
      ? input.translationTarget
      : DEFAULT_SETTINGS.translationTarget

  return {
    theme,
    density,
    feedPreview,
    paneOrder,
    fontScale,
    splitRatio,
    sidebarCollapsed,
    sidebarDefaultCollapsed,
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
    markReadOnScroll,
    collapseAutoModerator,
    savedFolders,
    savedItemFolders,
    translationTarget,
    lastSession: sanitizeLastSession(input.lastSession),
    recentThreads: sanitizeRecentThreads(input.recentThreads)
  }
}

export function resolveEffectiveTheme(
  theme: ThemeMode,
  systemPrefersDark: boolean
): 'dark' | 'light' {
  if (theme === 'system') {
    return systemPrefersDark ? 'dark' : 'light'
  }
  return theme
}

export interface SettingsBackupEnvelope {
  format: 'mrga-settings'
  version: 1
  exportedAt: string
  settings: MrgaSettings
}

const SETTINGS_KEYS = new Set(Object.keys(DEFAULT_SETTINGS))

export function serializeSettingsBackup(
  settings: MrgaSettings,
  exportedAt = new Date().toISOString()
): string {
  const envelope: SettingsBackupEnvelope = {
    format: 'mrga-settings',
    version: 1,
    exportedAt,
    settings: sanitizeSettings(settings)
  }
  return JSON.stringify(envelope, null, 2)
}

const VALID_THEMES = new Set(['system', 'dark', 'light'])
const VALID_DENSITIES = new Set(['compact', 'cozy'])
const VALID_FEED_PREVIEWS = new Set(['thumbnail', 'full'])
const VALID_PANE_ORDERS = new Set(['feed-left', 'feed-right'])
const VALID_VIDEO_AUTOPLAY = new Set(['autoplay-muted', 'click-to-play'])
const VALID_TRANSLATION_TARGETS = new Set(['auto', 'ru', 'en'])

const BOOLEAN_SETTINGS_KEYS = new Set<keyof MrgaSettings>([
  'sidebarCollapsed',
  'sidebarDefaultCollapsed',
  'adBlockEnabled',
  'blurNsfw',
  'blurSpoilers',
  'videoMuted',
  'hideReadPosts',
  'markReadOnScroll',
  'collapseAutoModerator'
])

const ARRAY_SETTINGS_KEYS = new Set<keyof MrgaSettings>([
  'favorites',
  'recentSubreddits',
  'mutedSubreddits',
  'mutedDomains',
  'mutedKeywords',
  'mutedFlairs',
  'readPostIds',
  'hiddenPostIds',
  'savedFolders',
  'recentThreads'
])

function isValidSettingValue(key: keyof MrgaSettings, value: unknown): boolean {
  switch (key) {
    case 'theme':
      return typeof value === 'string' && VALID_THEMES.has(value)
    case 'density':
      return typeof value === 'string' && VALID_DENSITIES.has(value)
    case 'feedPreview':
      return typeof value === 'string' && VALID_FEED_PREVIEWS.has(value)
    case 'paneOrder':
      return typeof value === 'string' && VALID_PANE_ORDERS.has(value)
    case 'videoAutoplay':
      return typeof value === 'string' && VALID_VIDEO_AUTOPLAY.has(value)
    case 'translationTarget':
      return typeof value === 'string' && VALID_TRANSLATION_TARGETS.has(value)
    case 'fontScale':
    case 'splitRatio':
      return typeof value === 'number' && Number.isFinite(value)
    case 'savedItemFolders':
      return Boolean(value && typeof value === 'object' && !Array.isArray(value))
    case 'lastSession':
      return value === null || Boolean(value && typeof value === 'object' && !Array.isArray(value))
    default:
      if (BOOLEAN_SETTINGS_KEYS.has(key)) return typeof value === 'boolean'
      if (ARRAY_SETTINGS_KEYS.has(key)) return Array.isArray(value)
      return false
  }
}

export function parseSettingsBackup(
  rawText: string
):
  | { ok: true; settings: MrgaSettings; partial: Partial<MrgaSettings> }
  | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Selected file does not contain MRGA settings.' }
  }

  const record = parsed as Record<string, unknown>
  let sourceRecord: Record<string, unknown>
  if (record.format === 'mrga-settings') {
    if (!record.settings || typeof record.settings !== 'object' || Array.isArray(record.settings)) {
      return { ok: false, error: 'Settings backup is missing its settings object.' }
    }
    sourceRecord = record.settings as Record<string, unknown>
  } else {
    const hasKnownKey = Object.keys(record).some((key) => SETTINGS_KEYS.has(key))
    if (!hasKnownKey) {
      return { ok: false, error: 'Selected JSON does not match MRGA settings.' }
    }
    sourceRecord = record
  }

  const hasValidSavedFolders =
    Object.prototype.hasOwnProperty.call(sourceRecord, 'savedFolders') &&
    Array.isArray(sourceRecord.savedFolders)
  const sanitized = sanitizeSettings(
    hasValidSavedFolders ? sourceRecord : { ...sourceRecord, savedFolders: undefined }
  )
  const partial: Partial<MrgaSettings> = {}
  for (const key of Object.keys(sourceRecord)) {
    if (!SETTINGS_KEYS.has(key)) continue
    const typedKey = key as keyof MrgaSettings
    if (!isValidSettingValue(typedKey, sourceRecord[key])) continue
    if (typedKey === 'savedItemFolders' && !hasValidSavedFolders) {
      const normalizedFolders = sanitizeSavedItemFolders(sourceRecord.savedItemFolders)
      partial.savedItemFolders = normalizedFolders
      sanitized.savedItemFolders = normalizedFolders
      continue
    }
    ;(partial as Record<string, unknown>)[typedKey] = sanitized[typedKey]
  }

  if (Object.keys(partial).length === 0) {
    return { ok: false, error: 'Selected JSON contains no valid MRGA settings.' }
  }

  return { ok: true, settings: sanitized, partial }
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

export function recordRecentThread(
  settings: MrgaSettings,
  entry: RecentThreadEntry,
  limit = MAX_RECENT_THREADS
): MrgaSettings {
  const permalink = entry.permalink.trim()
  const title = entry.title.trim().slice(0, 180)
  if (!isValidThreadPermalink(permalink) || !title) return settings
  const subreddit = normalizeSubredditName(entry.subreddit)
  const id = entry.id.trim() || permalink
  const existing = Array.isArray(settings.recentThreads) ? settings.recentThreads : []
  if (
    existing.length > 0 &&
    existing[0].permalink === permalink &&
    existing[0].title === title &&
    existing[0].subreddit === subreddit &&
    existing[0].id === id
  ) {
    return settings
  }
  const recentThreads = [
    { id, title, subreddit, permalink },
    ...existing.filter((item) => item.permalink !== permalink)
  ].slice(0, Math.max(1, limit))
  return { ...settings, recentThreads }
}

function appendBoundedUnique(list: string[], id: string, limit = MAX_TRACKED_POST_IDS): string[] {
  const clean = id.trim()
  if (!clean) return list
  const cap = Math.max(1, limit)
  const next = [...list.filter((item) => item !== clean), clean]
  if (next.length <= cap) return next
  return next.slice(next.length - cap)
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
  const cap = Math.max(1, limit)
  const uniqueNew = Array.from(removeSet)
  const next = [...list.filter((item) => !removeSet.has(item)), ...uniqueNew]
  if (next.length <= cap) return next
  return next.slice(next.length - cap)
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
