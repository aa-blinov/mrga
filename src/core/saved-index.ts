import type { RedditMedia, RedditPost } from './reddit-types'

export const MAX_SAVED_INDEX_POSTS = 1000
const MAX_SELFTEXT_CHARS = 20_000
const MAX_TITLE_CHARS = 500
const MAX_GALLERY_ITEMS = 50

export interface SavedIndexState {
  version: 1
  username: string | null
  posts: RedditPost[]
  tailCursor: string | null
  complete: boolean
}

export function emptySavedIndexState(username: string | null = null): SavedIndexState {
  const cleanUser = typeof username === 'string' && username.trim() ? username.trim().toLowerCase() : null
  return {
    version: 1,
    username: cleanUser,
    posts: [],
    tailCursor: null,
    complete: false
  }
}

export function isValidThreadPermalink(raw: string): boolean {
  const s = raw.trim()
  if (!s || s.startsWith('//')) return false
  if (/[\r\n\0]/.test(s)) return false
  if (!/^\/(?:(?:r|user)\/[^/?#]+\/)?comments\/[^/?#]+/i.test(s)) return false
  return true
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const s = raw.trim()
  if (!s) return false
  try {
    const parsed = new URL(s)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

function sanitizePostUrl(raw: unknown, fallbackPermalink: string): string {
  if (isSafeHttpUrl(raw)) return raw.trim()
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (s.startsWith('/') && !s.startsWith('//')) return s
  }
  return `https://old.reddit.com${fallbackPermalink}`
}

function sanitizePositiveDim(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : undefined
}

function sanitizeMedia(raw: unknown): RedditMedia {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { kind: 'none' }
  const rec = raw as Record<string, unknown>
  switch (rec.kind) {
    case 'none':
      return { kind: 'none' }
    case 'image': {
      if (!isSafeHttpUrl(rec.url)) return { kind: 'none' }
      const out: Extract<RedditMedia, { kind: 'image' }> = { kind: 'image', url: rec.url.trim() }
      if (isSafeHttpUrl(rec.fullUrl)) out.fullUrl = rec.fullUrl.trim()
      const w = sanitizePositiveDim(rec.width)
      const h = sanitizePositiveDim(rec.height)
      if (w) out.width = w
      if (h) out.height = h
      return out
    }
    case 'gallery': {
      if (!Array.isArray(rec.items)) return { kind: 'none' }
      const items: Extract<RedditMedia, { kind: 'gallery' }>['items'] = []
      for (const entry of rec.items) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
        const it = entry as Record<string, unknown>
        if (!isSafeHttpUrl(it.url)) continue
        const cleanItem: Extract<RedditMedia, { kind: 'gallery' }>['items'][number] = {
          url: it.url.trim()
        }
        if (isSafeHttpUrl(it.fullUrl)) cleanItem.fullUrl = it.fullUrl.trim()
        if (typeof it.caption === 'string' && it.caption.trim()) {
          cleanItem.caption = it.caption.trim().slice(0, 500)
        }
        const w = sanitizePositiveDim(it.width)
        const h = sanitizePositiveDim(it.height)
        if (w) cleanItem.width = w
        if (h) cleanItem.height = h
        items.push(cleanItem)
        if (items.length >= MAX_GALLERY_ITEMS) break
      }
      return items.length > 0 ? { kind: 'gallery', items } : { kind: 'none' }
    }
    case 'video': {
      const hasRedgifsSlug = typeof rec.redgifsSlug === 'string' && rec.redgifsSlug.trim().length > 0
      const cleanUrl = isSafeHttpUrl(rec.url) ? rec.url.trim() : hasRedgifsSlug ? '' : null
      if (cleanUrl === null) return { kind: 'none' }
      const out: Extract<RedditMedia, { kind: 'video' }> = { kind: 'video', url: cleanUrl }
      if (isSafeHttpUrl(rec.posterUrl)) out.posterUrl = rec.posterUrl.trim()
      const w = sanitizePositiveDim(rec.width)
      const h = sanitizePositiveDim(rec.height)
      if (w) out.width = w
      if (h) out.height = h
      if (typeof rec.redgifsSlug === 'string' && rec.redgifsSlug.trim()) {
        out.redgifsSlug = rec.redgifsSlug.trim().slice(0, 120)
      }
      if (isSafeHttpUrl(rec.fallbackUrl)) out.fallbackUrl = rec.fallbackUrl.trim()
      if (isSafeHttpUrl(rec.fallbackGifUrl)) out.fallbackGifUrl = rec.fallbackGifUrl.trim()
      if (typeof rec.hasAudio === 'boolean') out.hasAudio = rec.hasAudio
      if (Array.isArray(rec.audioUrls)) {
        const audioUrls = rec.audioUrls.filter(isSafeHttpUrl).map((u) => u.trim()).slice(0, 6)
        if (audioUrls.length > 0) out.audioUrls = audioUrls
      }
      return out
    }
    case 'link': {
      if (!isSafeHttpUrl(rec.url)) return { kind: 'none' }
      const out: Extract<RedditMedia, { kind: 'link' }> = {
        kind: 'link',
        url: rec.url.trim(),
        domain: typeof rec.domain === 'string' ? rec.domain.trim().slice(0, 120) : ''
      }
      if (isSafeHttpUrl(rec.previewUrl)) out.previewUrl = rec.previewUrl.trim()
      const w = sanitizePositiveDim(rec.width)
      const h = sanitizePositiveDim(rec.height)
      if (w) out.width = w
      if (h) out.height = h
      return out
    }
    default:
      return { kind: 'none' }
  }
}

export function sanitizeSavedPost(raw: unknown, forceSaved = false): RedditPost | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = raw as Record<string, unknown>
  if (!forceSaved && rec.saved === false) return null
  const id = typeof rec.id === 'string' ? rec.id.trim() : ''
  const fullname = typeof rec.fullname === 'string' ? rec.fullname.trim() : ''
  const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, MAX_TITLE_CHARS) : ''
  const permalink = typeof rec.permalink === 'string' ? rec.permalink.trim() : ''
  if (!id || !fullname || !title || !isValidThreadPermalink(permalink)) return null

  return {
    id,
    fullname,
    title,
    author: typeof rec.author === 'string' && rec.author.trim() ? rec.author.trim().slice(0, 80) : '[deleted]',
    subreddit: typeof rec.subreddit === 'string' ? rec.subreddit.trim().slice(0, 80) : '',
    domain: typeof rec.domain === 'string' ? rec.domain.trim().slice(0, 120) : '',
    permalink,
    url: sanitizePostUrl(rec.url, permalink),
    score: typeof rec.score === 'number' && Number.isFinite(rec.score) ? rec.score : 0,
    likes: rec.likes === true ? true : rec.likes === false ? false : null,
    numComments:
      typeof rec.numComments === 'number' && Number.isFinite(rec.numComments) && rec.numComments >= 0
        ? Math.floor(rec.numComments)
        : 0,
    createdUtc:
      typeof rec.createdUtc === 'number' && Number.isFinite(rec.createdUtc) ? rec.createdUtc : 0,
    thumbnailUrl: isSafeHttpUrl(rec.thumbnailUrl) ? rec.thumbnailUrl.trim() : null,
    flairText: typeof rec.flairText === 'string' && rec.flairText.trim() ? rec.flairText.trim().slice(0, 120) : null,
    isSelf: Boolean(rec.isSelf),
    selftext: typeof rec.selftext === 'string' ? rec.selftext.slice(0, MAX_SELFTEXT_CHARS) : '',
    saved: true,
    stickied: Boolean(rec.stickied),
    over18: Boolean(rec.over18),
    spoiler: Boolean(rec.spoiler),
    media: sanitizeMedia(rec.media)
  }
}

export function sanitizeSavedIndex(
  raw: unknown,
  limit = MAX_SAVED_INDEX_POSTS
): RedditPost[] {
  if (!Array.isArray(raw)) return []
  const cap = Math.max(1, limit)
  const seen = new Set<string>()
  const result: RedditPost[] = []
  for (const item of raw) {
    const clean = sanitizeSavedPost(item, false)
    if (!clean || seen.has(clean.id)) continue
    seen.add(clean.id)
    result.push(clean)
    if (result.length >= cap) break
  }
  return result
}

export function sanitizeSavedIndexState(
  raw: unknown,
  expectedUsername?: string | null,
  limit = MAX_SAVED_INDEX_POSTS
): SavedIndexState {
  const expected =
    typeof expectedUsername === 'string' && expectedUsername.trim()
      ? expectedUsername.trim().toLowerCase()
      : null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptySavedIndexState(expected)
  }
  const rec = raw as Record<string, unknown>
  if (rec.version !== 1) {
    return emptySavedIndexState(expected)
  }
  const storedUser =
    typeof rec.username === 'string' && rec.username.trim()
      ? rec.username.trim().toLowerCase()
      : null
  if (expected !== null && storedUser !== expected) {
    return emptySavedIndexState(expected)
  }
  const tailCursor =
    typeof rec.tailCursor === 'string' && rec.tailCursor.trim() ? rec.tailCursor.trim() : null
  const complete = Boolean(rec.complete) && tailCursor === null
  return {
    version: 1,
    username: storedUser ?? expected,
    posts: sanitizeSavedIndex(rec.posts, limit),
    tailCursor,
    complete
  }
}

export function mergeSavedIndexPage(
  state: SavedIndexState,
  incoming: RedditPost[],
  after: string | null,
  mode: 'page1' | 'append',
  limit = MAX_SAVED_INDEX_POSTS
): { state: SavedIndexState; resumeAfter: string | null } {
  const cap = Math.max(1, limit)
  const cleanAfter = typeof after === 'string' && after.trim() ? after.trim() : null
  const seenIn = new Set<string>()
  const cleanIncoming: RedditPost[] = []
  for (const item of incoming) {
    const clean = sanitizeSavedPost(item, true)
    if (!clean || seenIn.has(clean.id)) continue
    seenIn.add(clean.id)
    cleanIncoming.push(clean)
  }

  if (mode === 'page1') {
    if (cleanAfter === null) {
      return {
        state: {
          version: 1,
          username: state.username,
          posts: cleanIncoming.slice(0, cap),
          tailCursor: null,
          complete: true
        },
        resumeAfter: null
      }
    }
    const existingIds = new Set(state.posts.map((p) => p.id))
    const overlapped = cleanIncoming.some((p) => existingIds.has(p.id))
    const incomingIds = new Set(cleanIncoming.map((p) => p.id))
    const tail = state.posts.filter((p) => !incomingIds.has(p.id))
    const mergedPosts = [...cleanIncoming, ...tail].slice(0, cap)
    if (overlapped) {
      const resumeAfter = state.complete ? null : (state.tailCursor ?? cleanAfter)
      return {
        state: {
          version: 1,
          username: state.username,
          posts: mergedPosts,
          tailCursor: resumeAfter,
          complete: state.complete
        },
        resumeAfter
      }
    }
    return {
      state: {
        version: 1,
        username: state.username,
        posts: mergedPosts,
        tailCursor: cleanAfter,
        complete: false
      },
      resumeAfter: cleanAfter
    }
  }

  const incomingById = new Map(cleanIncoming.map((p) => [p.id, p]))
  const updatedExisting = state.posts.map((p) => incomingById.get(p.id) ?? p)
  const existingIds = new Set(state.posts.map((p) => p.id))
  const unseen = cleanIncoming.filter((p) => !existingIds.has(p.id))
  const mergedPosts = [...updatedExisting, ...unseen].slice(0, cap)
  return {
    state: {
      version: 1,
      username: state.username,
      posts: mergedPosts,
      tailCursor: cleanAfter,
      complete: cleanAfter === null
    },
    resumeAfter: cleanAfter
  }
}

export function upsertSavedIndexState(
  state: SavedIndexState,
  post: RedditPost,
  limit = MAX_SAVED_INDEX_POSTS
): SavedIndexState {
  const clean = sanitizeSavedPost(post, true)
  if (!clean) return state
  const cap = Math.max(1, limit)
  const posts = [clean, ...state.posts.filter((p) => p.id !== clean.id)].slice(0, cap)
  return { ...state, posts }
}

export function removeSavedIndexState(
  state: SavedIndexState,
  postId: string
): SavedIndexState {
  const clean = postId.trim()
  if (!clean) return state
  const posts = state.posts.filter((p) => p.id !== clean)
  return posts.length === state.posts.length ? state : { ...state, posts }
}

export function mergeSavedIndex(
  existing: RedditPost[],
  incoming: RedditPost[],
  mode: 'prepend' | 'append',
  limit = MAX_SAVED_INDEX_POSTS
): RedditPost[] {
  const cap = Math.max(1, limit)
  const cleanExisting = sanitizeSavedIndex(existing, cap)
  const state: SavedIndexState = {
    version: 1,
    username: null,
    posts: cleanExisting,
    tailCursor: null,
    complete: false
  }
  if (mode === 'prepend') {
    const incomingIds = new Set<string>()
    const incomingClean: RedditPost[] = []
    for (const p of incoming) {
      const clean = sanitizeSavedPost(p, true)
      if (!clean || incomingIds.has(clean.id)) continue
      incomingIds.add(clean.id)
      incomingClean.push(clean)
    }
    return [...incomingClean, ...cleanExisting.filter((p) => !incomingIds.has(p.id))].slice(0, cap)
  }
  return mergeSavedIndexPage(state, incoming, null, 'append', cap).state.posts
}

export function upsertSavedIndexPost(
  existing: RedditPost[],
  post: RedditPost,
  limit = MAX_SAVED_INDEX_POSTS
): RedditPost[] {
  const clean = sanitizeSavedPost(post, true)
  if (!clean) return sanitizeSavedIndex(existing, limit)
  return mergeSavedIndex(existing, [clean], 'prepend', limit)
}

export function removeSavedIndexPost(existing: RedditPost[], postId: string): RedditPost[] {
  const clean = postId.trim()
  if (!clean) return existing
  const next = existing.filter((p) => p.id !== clean)
  return next.length === existing.length ? existing : next
}
