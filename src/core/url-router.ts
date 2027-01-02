export type UrlClass = 'feed' | 'thread' | 'auth' | 'media' | 'modern-only' | 'external'

export type NavSection =
  | 'home'
  | 'popular'
  | 'all'
  | 'saved'
  | 'history'
  | 'upvoted'
  | 'hidden'
  | 'inbox'

export type FeedSort = 'best' | 'hot' | 'new' | 'top' | 'rising'
export type RedditHost = 'old.reddit.com' | 'www.reddit.com'

export type InternalRedditTarget =
  | { kind: 'thread'; permalink: string }
  | { kind: 'subreddit'; subreddit: string }
  | { kind: 'user'; username: string }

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
  if (/^\/(?:(?:r|user|u)\/[^/]+\/)?comments\/[a-z0-9]+/i.test(url.pathname)) return 'thread'

  return 'feed'
}

export function parseInternalRedditTarget(rawInput: string): InternalRedditTarget | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  const shortUserMatch = trimmed.match(/^\/?(?:u|user)\/([a-z0-9_-]{1,40})\/?$/i)
  if (shortUserMatch) {
    return { kind: 'user', username: shortUserMatch[1] }
  }

  const shortSubMatch = trimmed.match(/^\/?r\/([a-z0-9_]{2,40})\/?$/i)
  if (shortSubMatch) {
    return { kind: 'subreddit', subreddit: shortSubMatch[1].toLowerCase() }
  }

  let candidate = trimmed
  if (/^\/(?:r|u|user|comments)\//i.test(candidate)) {
    candidate = `https://old.reddit.com${candidate}`
  } else if (/^(?:(?:old|www|new|sh|np|m)\.)?reddit\.com\//i.test(candidate)) {
    candidate = `https://${candidate}`
  } else if (/^redd\.it\//i.test(candidate)) {
    candidate = `https://${candidate}`
  }

  const url = safeParseUrl(candidate)
  if (!url) return null

  const host = url.hostname.toLowerCase()
  const pathname = url.pathname

  if (host === 'redd.it') {
    const shortPost = pathname.match(/^\/([a-z0-9]+)\/?$/i)
    if (shortPost) {
      return { kind: 'thread', permalink: `/comments/${shortPost[1]}/` }
    }
    return null
  }

  if (!REDDIT_PAGE_HOSTS.has(host)) return null

  const lowerPath = pathname.toLowerCase()
  if (
    AUTH_PATH_PREFIXES.some((p) => lowerPath.startsWith(p)) ||
    MODERN_ONLY_PATH_PREFIXES.some((p) => lowerPath.startsWith(p)) ||
    lowerPath === '/media' ||
    lowerPath.startsWith('/media/') ||
    lowerPath.includes('/wiki/') ||
    lowerPath.endsWith('/wiki')
  ) {
    return null
  }

  const threadMatch = pathname.match(/^(\/(?:(?:r|user|u)\/[^/]+\/)?comments\/[a-z0-9]+(?:\/[^/?#]*)?(?:\/[a-z0-9]+)?\/?)/i)
  if (threadMatch) {
    const permalink = threadMatch[1].endsWith('/') ? threadMatch[1] : `${threadMatch[1]}/`
    return { kind: 'thread', permalink }
  }

  const userMatch = pathname.match(/^\/(?:u|user)\/([a-z0-9_-]{1,40})(?:\/(?:overview|submitted|comments))?\/?$/i)
  if (userMatch) {
    return { kind: 'user', username: userMatch[1] }
  }

  const subMatch = pathname.match(/^\/r\/([a-z0-9_]{2,40})(?:\/(?:hot|new|top|best|rising))?\/?$/i)
  if (subMatch) {
    return { kind: 'subreddit', subreddit: subMatch[1].toLowerCase() }
  }

  return null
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
  if (url.pathname === '/') {
    url.pathname = '/best/'
  }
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

export function sanitizeUserAgent(ua: string): string {
  return ua
    .replace(/\s+mrga\/[^\s]+/gi, '')
    .replace(/\s+Electron\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function isAuthRedirectUrl(rawUrl: string): boolean {
  const url = safeParseUrl(rawUrl)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (!REDDIT_PAGE_HOSTS.has(host)) return false
  const path = url.pathname.toLowerCase()
  return (
    path.startsWith('/login') ||
    path.startsWith('/register') ||
    path.startsWith('/account') ||
    path.startsWith('/sso') ||
    url.searchParams.get('reason') === 'lor2'
  )
}

const OAUTH_POPUP_HOSTS = new Set([
  'accounts.google.com',
  'appleid.apple.com',
  'appleid.cdn-apple.com'
])

const SIGN_IN_INTERMEDIATE_PREFIXES = [
  '/login',
  '/register',
  '/account',
  '/sso',
  '/auth',
  '/oauth',
  '/verification',
  '/onboarding',
  '/svc/'
]

export function isSignInCompleteUrl(rawUrl: string): boolean {
  const url = safeParseUrl(rawUrl)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (!REDDIT_PAGE_HOSTS.has(host)) return false
  if (url.searchParams.get('js_challenge') === '1') return false
  const path = url.pathname.toLowerCase()
  if (SIGN_IN_INTERMEDIATE_PREFIXES.some((prefix) => path.startsWith(prefix))) return false
  return classifyUrl(rawUrl) === 'feed'
}

export function isLoggedOutRedirectUrl(rawUrl: string): boolean {
  const url = safeParseUrl(rawUrl)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (!REDDIT_PAGE_HOSTS.has(host)) return false
  const path = url.pathname.toLowerCase()
  if (path.startsWith('/account/sso') || path.startsWith('/sso')) return false
  return url.searchParams.get('reason') === 'lor2' || path.startsWith('/login')
}

export function isOAuthPopupUrl(rawUrl: string): boolean {
  if (rawUrl === 'about:blank') return true
  const url = safeParseUrl(rawUrl)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (OAUTH_POPUP_HOSTS.has(host)) return true
  if (REDDIT_PAGE_HOSTS.has(host)) {
    return classifyUrl(rawUrl) === 'auth'
  }
  return false
}

export function buildSubredditUrl(
  input: string,
  sort?: FeedSort,
  host: RedditHost = 'old.reddit.com'
): string {
  const base = `https://${host}`
  const trimmed = input.trim()
  if (!trimmed) {
    if (sort) return `${base}/${sort}/`
    return host === 'old.reddit.com' ? `${base}/best/` : `${base}/`
  }

  if (/\s/.test(trimmed)) {
    return `${base}/search/?q=${encodeURIComponent(trimmed)}`
  }

  const cleaned = trimmed
    .replace(/^\/?r\//i, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()

  if (!cleaned || !/^[a-z0-9_]+$/i.test(cleaned)) {
    return `${base}/search/?q=${encodeURIComponent(trimmed)}`
  }

  return sort ? `${base}/r/${cleaned}/${sort}/` : `${base}/r/${cleaned}/`
}

export function buildSectionUrl(
  section: NavSection,
  username?: string | null,
  host: RedditHost = 'old.reddit.com'
): string {
  const base = `https://${host}`
  const userSlug = username?.trim() || 'me'
  switch (section) {
    case 'home':
      return host === 'old.reddit.com' ? `${base}/best/` : `${base}/`
    case 'popular':
      return `${base}/r/popular/`
    case 'all':
      return `${base}/r/all/`
    case 'inbox':
      return `${base}/message/inbox/`
    case 'saved':
      return `${base}/user/${encodeURIComponent(userSlug)}/saved/`
    case 'upvoted':
      return `${base}/user/${encodeURIComponent(userSlug)}/upvoted/`
    case 'hidden':
      return `${base}/user/${encodeURIComponent(userSlug)}/hidden/`
    case 'history':
      return `${base}/user/${encodeURIComponent(userSlug)}/overview/`
  }
}
