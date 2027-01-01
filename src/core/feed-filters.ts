import type { RedditPost } from './reddit-types'
import type { MrgaSettings } from './settings-store'
import type { NavSection } from './url-router'

export interface FeedFilterContext {
  activeSection?: NavSection | null
  activeSubreddit?: string | null
  keepVisibleReadIds?: ReadonlySet<string>
}

type FeedFilterSettings = Pick<
  MrgaSettings,
  'hiddenPostIds' | 'mutedSubreddits' | 'mutedDomains' | 'mutedKeywords' | 'mutedFlairs'
> &
  Partial<Pick<MrgaSettings, 'readPostIds' | 'hideReadPosts'>>

function domainMatches(postDomain: string, filterDomain: string): boolean {
  const host = postDomain.trim().replace(/^www\./i, '').toLowerCase()
  const filter = filterDomain.trim().replace(/^www\./i, '').toLowerCase()
  if (!host || !filter) return false
  return host === filter || host.endsWith(`.${filter}`)
}

export function shouldHidePost(
  post: RedditPost,
  settings: FeedFilterSettings,
  context: FeedFilterContext = {}
): boolean {
  const isPersonalSection =
    context.activeSection === 'saved' ||
    context.activeSection === 'upvoted' ||
    context.activeSection === 'hidden' ||
    context.activeSection === 'history'

  if (!isPersonalSection && settings.hiddenPostIds.includes(post.id)) {
    return true
  }

  if (
    !isPersonalSection &&
    settings.hideReadPosts &&
    settings.readPostIds?.includes(post.id) &&
    !context.keepVisibleReadIds?.has(post.id)
  ) {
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
  settings: FeedFilterSettings,
  context: FeedFilterContext = {}
): RedditPost[] {
  const checkRead = Boolean(settings.hideReadPosts && (settings.readPostIds?.length ?? 0) > 0)
  if (
    !checkRead &&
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
