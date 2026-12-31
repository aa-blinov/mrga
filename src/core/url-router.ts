export type UrlClass = 'feed' | 'thread' | 'auth' | 'media' | 'modern-only' | 'external'

export type NavSection =
  | 'home'
  | 'popular'
  | 'all'
  | 'saved'
  | 'history'
  | 'upvoted'
  | 'inbox'

export type FeedSort = 'hot' | 'new' | 'top' | 'rising'

const REDDIT_PAGE_HOSTS = new Set([
  'reddit.com',
  'www.reddit.com',
  'old.reddit.com',
  'new.reddit.com',
  'sh.reddit.com',
  'np.reddit.com',
  'm.reddit.com'
])

const MEDIA_HOSTS = new Set([
  'i.redd.it',
  'v.redd.it',
  'preview.redd.it',
  'external-preview.redd.it',
  'i.redditmedia.com',
  'i.reddituploads.com'
])

const AUTH_PATH_PREFIXES = ['/login', '/register', '/account', '/prefs', '/api/v1/authorize', '/sso']

const MODERN_ONLY_PATH_PREFIXES = ['/chat', '/gallery', '/settings', '/notifications', '/poll']

function safeParseUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function classifyUrl(rawUrl: string): UrlClass {
  const url = safeParseUrl(rawUrl)
  if (!url) return 'external'

  const host = url.hostname.toLowerCase()
  const path = url.pathname.toLowerCase()

  if (MEDIA_HOSTS.has(host)) return 'media'
  if (host === 'chat.reddit.com') return 'modern-only'
  if (!REDDIT_PAGE_HOSTS.has(host)) return 'external'

  if (AUTH_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) return 'auth'
  if (path === '/media' || path.startsWith('/media/')) return 'media'
  if (MODERN_ONLY_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) return 'modern-only'
  if (/^\/(?:r\/[^/]+\/)?comments\/[a-z0-9]+/i.test(url.pathname)) return 'thread'

  return 'feed'
}

export function toOldRedditUrl(rawUrl: string): string | null {
  const url = safeParseUrl(rawUrl)
  if (!url) return null

  const host = url.hostname.toLowerCase()
  if (host === 'old.reddit.com') return null

  const kind = classifyUrl(rawUrl)
  if (kind !== 'feed' && kind !== 'thread') return null

  url.protocol = 'https:'
  url.hostname = 'old.reddit.com'
  return url.toString()
}

export function toModernRedditUrl(rawUrl: string): string {
  const url = safeParseUrl(rawUrl)
  if (!url) return rawUrl

  if (url.hostname.toLowerCase() === 'old.reddit.com') {
    url.protocol = 'https:'
    url.hostname = 'www.reddit.com'
    return url.toString()
  }

  return rawUrl
}

export function buildSubredditUrl(input: string, sort?: FeedSort): string {
  const trimmed = input.trim()
  if (!trimmed) {
    return sort ? `https://old.reddit.com/${sort}/` : 'https://old.reddit.com/'
  }

  if (/\s/.test(trimmed)) {
    return `https://old.reddit.com/search/?q=${encodeURIComponent(trimmed)}`
  }

  const cleaned = trimmed
    .replace(/^\/?r\//i, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()

  if (!cleaned || !/^[a-z0-9_]+$/i.test(cleaned)) {
    return `https://old.reddit.com/search/?q=${encodeURIComponent(trimmed)}`
  }

  return sort
    ? `https://old.reddit.com/r/${cleaned}/${sort}/`
    : `https://old.reddit.com/r/${cleaned}/`
}

export function buildSectionUrl(section: NavSection, username?: string | null): string {
  const userSlug = username?.trim() || 'me'
  switch (section) {
    case 'home':
      return 'https://old.reddit.com/'
    case 'popular':
      return 'https://old.reddit.com/r/popular/'
    case 'all':
      return 'https://old.reddit.com/r/all/'
    case 'inbox':
      return 'https://old.reddit.com/message/inbox/'
    case 'saved':
      return `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/saved/`
    case 'upvoted':
      return `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/upvoted/`
    case 'history':
      return `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/overview/`
  }
}
