import type { RedditCustomFeed } from './reddit-types'
import type { NavSection } from './url-router'

export type FeedLocation =
  | { kind: 'section'; section: NavSection; label: string }
  | { kind: 'subreddit'; subreddit: string; label: string }
  | { kind: 'custom-feed'; feed: RedditCustomFeed; label: string }
  | { kind: 'search'; query: string; label: string }

export const MAX_FEED_HISTORY = 30

const SECTION_LABELS: Record<NavSection, string> = {
  home: 'Home',
  popular: 'Popular',
  all: 'All',
  saved: 'Saved',
  history: 'History',
  upvoted: 'Upvoted',
  inbox: 'Inbox'
}

export function feedLocationKey(loc: FeedLocation): string {
  switch (loc.kind) {
    case 'section':
      return `section:${loc.section}`
    case 'subreddit':
      return `sub:${loc.subreddit.trim().replace(/^\/?r\//i, '').toLowerCase()}`
    case 'custom-feed':
      return `multi:${loc.feed.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase()}`
    case 'search':
      return `search:${loc.query.trim().toLowerCase()}`
  }
}

export function getCurrentFeedLocation(snapshot: {
  activeSection: NavSection | null
  activeSubreddit: string | null
  activeCustomFeed: RedditCustomFeed | null
  activeQuery: string | null
}): FeedLocation {
  if (snapshot.activeQuery && snapshot.activeQuery.trim()) {
    const query = snapshot.activeQuery.trim()
    return { kind: 'search', query, label: `Search: ${query}` }
  }
  if (snapshot.activeCustomFeed) {
    const label = snapshot.activeCustomFeed.displayName || snapshot.activeCustomFeed.name
    return { kind: 'custom-feed', feed: snapshot.activeCustomFeed, label }
  }
  if (snapshot.activeSubreddit && snapshot.activeSubreddit.trim()) {
    const clean = snapshot.activeSubreddit.trim().replace(/^\/?r\//i, '').toLowerCase()
    return { kind: 'subreddit', subreddit: clean, label: `r/${clean}` }
  }
  const section = snapshot.activeSection ?? 'home'
  return { kind: 'section', section, label: SECTION_LABELS[section] ?? 'Home' }
}

export function pushFeedHistory(
  stack: FeedLocation[],
  current: FeedLocation | null,
  next: FeedLocation,
  maxDepth = MAX_FEED_HISTORY
): FeedLocation[] {
  if (!current) return stack
  if (feedLocationKey(current) === feedLocationKey(next)) return stack
  const updated = [...stack, current]
  if (updated.length <= maxDepth) return updated
  return updated.slice(updated.length - maxDepth)
}

export function popFeedHistory(stack: FeedLocation[]): {
  previous: FeedLocation | null
  rest: FeedLocation[]
} {
  if (stack.length === 0) return { previous: null, rest: stack }
  return {
    previous: stack[stack.length - 1],
    rest: stack.slice(0, -1)
  }
}

export function resolveBackTarget(
  stack: FeedLocation[],
  current: FeedLocation
): {
  target: FeedLocation | null
  rest: FeedLocation[]
} {
  if (stack.length > 0) {
    return {
      target: stack[stack.length - 1],
      rest: stack.slice(0, -1)
    }
  }
  if (current.kind !== 'section') {
    return {
      target: { kind: 'section', section: 'home', label: 'Home' },
      rest: []
    }
  }
  return { target: null, rest: [] }
}
