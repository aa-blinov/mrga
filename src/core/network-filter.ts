const ALLOWED_REDDIT_HOSTS = new Set([
  'old.reddit.com',
  'www.reddit.com',
  'reddit.com',
  'chat.reddit.com',
  'i.redd.it',
  'v.redd.it',
  'preview.redd.it',
  'external-preview.redd.it',
  'www.redditstatic.com',
  'styles.redditmedia.com',
  'i.redditmedia.com',
  'i.reddituploads.com'
])

const BLOCKED_HOST_SUFFIXES = [
  'alb.reddit.com',
  'events.redditmedia.com',
  'e.reddit.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'amazon-adsystem.com',
  'outbrain.com',
  'taboola.com',
  'criteo.com',
  'criteo.net',
  'adnxs.com',
  'rlcdn.com',
  'scorecardresearch.com',
  'moatads.com'
]

const BLOCKED_REDDIT_PATH_PREFIXES = ['/svc/shreddit/events', '/api/v2/pixel']

function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`)
}

export function shouldBlockRequest(rawUrl: string, enabled: boolean): boolean {
  if (!enabled) return false

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false
  }

  const host = parsed.hostname.toLowerCase()
  const path = parsed.pathname.toLowerCase()

  if (ALLOWED_REDDIT_HOSTS.has(host)) {
    return BLOCKED_REDDIT_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))
  }

  return BLOCKED_HOST_SUFFIXES.some((suffix) => hostMatches(host, suffix))
}
