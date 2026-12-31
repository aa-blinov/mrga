import type { RedditPost } from './reddit-types'
import type { MrgaSettings } from './settings-store'
import type { NavSection } from './url-router'

export interface FeedFilterContext {
  activeSection?: NavSection | null
  activeSubreddit?: string | null
}

function domainMatches(postDomain: string, filterDomain: string): boolean {
  const host = postDomain.trim().replace(/^www\./i, '').toLowerCase()
  const filter = filterDomain.trim().replace(/^www\./i, '').toLowerCase()
  if (!host || !filter) return false
  return host === filter || host.endsWith(`.${filter}`)
}

export function shouldHidePost(
  post: RedditPost,
  settings: Pick<
    MrgaSettings,
    'hiddenPostIds' | 'mutedSubreddits' | 'mutedDomains' | 'mutedKeywords' | 'mutedFlairs'
  >,
  context: FeedFilterContext = {}
): boolean {
  const isPersonalSection =
    context.activeSection === 'saved' ||
    context.activeSection === 'upvoted' ||
    context.activeSection === 'history'

  if (!isPersonalSection && settings.hiddenPostIds.includes(post.id)) {
    return true
  }

  const activeSub = context.activeSubreddit?.trim().replace(/^\/?r\//i, '').toLowerCase() || null
  const postSub = post.subreddit.trim().toLowerCase()

  if (postSub && postSub !== activeSub && settings.mutedSubreddits.includes(postSub)) {
    return true
  }

  if (post.domain && settings.mutedDomains.some((d) => domainMatches(post.domain, d))) {
    return true
  }

  const titleLower = post.title.toLowerCase()
  const flairLower = (post.flairText || '').trim().toLowerCase()

  if (
    settings.mutedKeywords.some((kw) => {
      const clean = kw.trim().toLowerCase()
      if (!clean) return false
      return titleLower.includes(clean) || flairLower.includes(clean)
    })
  ) {
    return true
  }

  if (
    flairLower &&
    settings.mutedFlairs.some((f) => f.trim().toLowerCase() === flairLower)
  ) {
    return true
  }

  return false
}

export function filterFeedPosts(
  posts: RedditPost[],
  settings: Pick<
    MrgaSettings,
    'hiddenPostIds' | 'mutedSubreddits' | 'mutedDomains' | 'mutedKeywords' | 'mutedFlairs'
  >,
  context: FeedFilterContext = {}
): RedditPost[] {
  if (
    settings.hiddenPostIds.length === 0 &&
    settings.mutedSubreddits.length === 0 &&
    settings.mutedDomains.length === 0 &&
    settings.mutedKeywords.length === 0 &&
    settings.mutedFlairs.length === 0
  ) {
    return posts
  }
  return posts.filter((post) => !shouldHidePost(post, settings, context))
}
