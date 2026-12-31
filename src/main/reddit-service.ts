import type { Session } from 'electron'
import type { AccountSnapshot } from '../core/reddit-dom'
import { parseOldRedditHtmlFeed } from '../core/reddit-html-parser'
import {
  parseCustomFeeds,
  parseFeedListing,
  parseInboxListing,
  parseThreadResponse
} from '../core/reddit-parser'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  RedditCustomFeed,
  ThreadResult
} from '../core/reddit-types'
import { isLoggedOutRedirectUrl, type NavSection } from '../core/url-router'

export interface FetchFeedParams {
  section: NavSection | null
  subreddit: string | null
  customFeed?: RedditCustomFeed | null
  query: string | null
  sort: FeedSort
  after?: string | null
  username?: string | null
}

function appendAfter(baseUrl: string, after?: string | null): string {
  if (!after) return baseUrl
  const sep = baseUrl.includes('?') ? '&' : '?'
  return `${baseUrl}${sep}after=${encodeURIComponent(after)}`
}

export class RedditService {
  private readonly ses: Session
  private readonly userAgent: string
  private modhash: string | null = null

  constructor(ses: Session, userAgent: string) {
    this.ses = ses
    this.userAgent = userAgent
  }

  private jsonHeaders(): Record<string, string> {
    return {
      'User-Agent': this.userAgent,
      Accept: 'application/json'
    }
  }

  private htmlHeaders(): Record<string, string> {
    return {
      'User-Agent': this.userAgent,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    }
  }

  public async fetchAccount(): Promise<{
    account: AccountSnapshot
    modhash: string | null
    authRequired: boolean
  }> {
    const empty: AccountSnapshot = { loggedIn: false, username: null, unreadCount: 0, subreddits: [] }
    try {
      const meRes = await this.ses.fetch('https://old.reddit.com/api/me.json', {
        headers: this.jsonHeaders()
      })
      if (meRes.status === 401 || isLoggedOutRedirectUrl(meRes.url)) {
        return { account: empty, modhash: null, authRequired: true }
      }
      if (!meRes.ok) {
        return { account: empty, modhash: null, authRequired: false }
      }
      const meData = (await meRes.json()) as {
        data?: { name?: string; modhash?: string; inbox_count?: number }
      }
      const username = meData?.data?.name
      if (typeof username !== 'string' || !username) {
        return { account: empty, modhash: null, authRequired: true }
      }
      this.modhash = typeof meData?.data?.modhash === 'string' ? meData.data.modhash : this.modhash

      const subsSet = new Set<string>()
      let customFeeds: RedditCustomFeed[] = []
      const [subsRes, multiRes] = await Promise.all([
        this.ses
          .fetch('https://old.reddit.com/subreddits/mine/subscriber.json?limit=100', {
            headers: this.jsonHeaders()
          })
          .catch(() => null),
        this.ses
          .fetch('https://old.reddit.com/api/multi/mine.json?expand_srs=false', {
            headers: this.jsonHeaders()
          })
          .catch(() => null)
      ])
      if (subsRes?.ok) {
        const subsData = (await subsRes.json()) as {
          data?: { children?: Array<{ data?: { display_name?: string } }> }
        }
        for (const child of subsData?.data?.children ?? []) {
          const name = child?.data?.display_name?.trim().toLowerCase()
          if (name) subsSet.add(name)
        }
      }
      if (multiRes?.ok) {
        try {
          customFeeds = parseCustomFeeds(await multiRes.json())
        } catch {
          customFeeds = []
        }
      }

      return {
        account: {
          loggedIn: true,
          username,
          unreadCount:
            typeof meData?.data?.inbox_count === 'number' && meData.data.inbox_count > 0
              ? meData.data.inbox_count
              : 0,
          subreddits: Array.from(subsSet).sort((a, b) => a.localeCompare(b)),
          customFeeds
        },
        modhash: this.modhash,
        authRequired: false
      }
    } catch {
      return { account: empty, modhash: null, authRequired: false }
    }
  }

  private async fetchHtmlFeed(url: string, sourceTitle: string): Promise<FeedPageResult> {
    const res = await this.ses.fetch(url, { headers: this.htmlHeaders() })
    if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
      return { items: [], after: null, sourceTitle, authRequired: true }
    }
    if (!res.ok) {
      throw new Error(`Reddit returned HTTP ${res.status} while loading ${sourceTitle}.`)
    }
    const html = await res.text()
    if (html.includes('reason=lor2') && !html.includes('id="siteTable"')) {
      return { items: [], after: null, sourceTitle, authRequired: true }
    }
    return parseOldRedditHtmlFeed(html, sourceTitle)
  }

  public async fetchFeed(params: FetchFeedParams): Promise<FeedPageResult> {
    const { section, subreddit, customFeed, query, sort, after, username } = params

    if (query && query.trim()) {
      const q = query.trim()
      const url = appendAfter(
        `https://old.reddit.com/search/?q=${encodeURIComponent(q)}`,
        after
      )
      return this.fetchHtmlFeed(url, `Search: ${q}`)
    }

    if (section === 'inbox') {
      const url = appendAfter('https://old.reddit.com/message/inbox/.json?limit=25&raw_json=1', after)
      const res = await this.ses.fetch(url, { headers: this.jsonHeaders() })
      if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
        return { items: [], inboxItems: [], after: null, sourceTitle: 'Inbox', authRequired: true }
      }
      if (!res.ok) {
        throw new Error(`Reddit returned HTTP ${res.status} while loading Inbox.`)
      }
      return parseInboxListing(await res.json())
    }

    let sourceTitle = 'Home'
    let jsonUrl: string | null = null
    let htmlUrl = 'https://old.reddit.com/best/'

    if (customFeed) {
      const cleanPath = `/${customFeed.path.trim().replace(/^\/+|\/+$/g, '')}`
      sourceTitle = customFeed.displayName || customFeed.name
      if (sort === 'top') {
        jsonUrl = `https://old.reddit.com${cleanPath}/top/.json?t=week&limit=25&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/top/?t=week`
      } else if (sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com${cleanPath}/${sort}/.json?limit=25&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/${sort}/`
      } else {
        jsonUrl = `https://old.reddit.com${cleanPath}/.json?limit=25&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/`
      }
    } else if (subreddit) {
      const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '')
      sourceTitle = `r/${clean}`
      if (sort === 'top') {
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/top/.json?t=week&limit=25&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/top/?t=week`
      } else if (sort === 'new' || sort === 'rising') {
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/${sort}/`
      } else {
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/.json?limit=25&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/`
      }
    } else if (section === 'popular') {
      sourceTitle = 'Popular'
      if (sort === 'top') {
        jsonUrl = 'https://old.reddit.com/r/popular/top/.json?t=day&limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/popular/top/?t=day'
      } else if (sort === 'new' || sort === 'rising') {
        htmlUrl = `https://old.reddit.com/r/popular/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/r/popular/.json?limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/popular/'
      }
    } else if (section === 'all') {
      sourceTitle = 'All'
      if (sort === 'top') {
        jsonUrl = 'https://old.reddit.com/r/all/top/.json?t=day&limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/all/top/?t=day'
      } else if (sort === 'new' || sort === 'rising') {
        htmlUrl = `https://old.reddit.com/r/all/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/r/all/.json?limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/all/'
      }
    } else if (section === 'saved' || section === 'upvoted' || section === 'history') {
      const userSlug = username?.trim() || 'me'
      const pathSeg = section === 'history' ? 'overview' : section
      sourceTitle = section === 'saved' ? 'Saved' : section === 'upvoted' ? 'Upvoted' : 'History'
      jsonUrl = `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/${pathSeg}/.json?limit=25&raw_json=1`
      htmlUrl = `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/${pathSeg}/`
    } else {
      sourceTitle = 'Home'
      if (sort === 'top') {
        jsonUrl = 'https://old.reddit.com/top/.json?t=day&limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/top/?t=day'
      } else if (sort === 'hot' || sort === 'new' || sort === 'rising') {
        htmlUrl = `https://old.reddit.com/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/best/.json?limit=25&raw_json=1'
        htmlUrl = 'https://old.reddit.com/best/'
      }
    }

    if (jsonUrl) {
      const target = appendAfter(jsonUrl, after)
      const res = await this.ses.fetch(target, { headers: this.jsonHeaders() })
      if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
        return { items: [], after: null, sourceTitle, authRequired: true }
      }
      if (res.ok) {
        return parseFeedListing(await res.json(), sourceTitle)
      }
      if (res.status !== 403) {
        throw new Error(`Reddit returned HTTP ${res.status} while loading ${sourceTitle}.`)
      }
    }

    return this.fetchHtmlFeed(appendAfter(htmlUrl, after), sourceTitle)
  }

  public async fetchThread(permalink: string, sort: CommentSort): Promise<ThreadResult> {
    const cleanPath = permalink
      .replace(/^https?:\/\/[^/]+/i, '')
      .split('?')[0]
      .split('#')[0]
      .replace(/\.json$/i, '')
      .replace(/\/+$/, '')

    const url = `https://old.reddit.com${cleanPath.startsWith('/') ? '' : '/'}${cleanPath}.json?raw_json=1&sort=${encodeURIComponent(sort)}&limit=200`
    const res = await this.ses.fetch(url, { headers: this.jsonHeaders() })
    if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
      throw new Error('Authentication required to read this thread.')
    }
    if (!res.ok) {
      throw new Error(`Reddit returned HTTP ${res.status} while loading thread.`)
    }
    return parseThreadResponse(await res.json(), sort)
  }

  private async ensureModhash(): Promise<string | null> {
    if (this.modhash) return this.modhash
    const { modhash } = await this.fetchAccount()
    return modhash
  }

  public async vote(fullname: string, dir: 1 | 0 | -1): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }
    const body = new URLSearchParams({ id: fullname, dir: String(dir), uh })
    const res = await this.ses.fetch('https://old.reddit.com/api/vote', {
      method: 'POST',
      headers: {
        ...this.jsonHeaders(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    })
    return { ok: res.ok }
  }

  public async save(fullname: string, saved: boolean): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }
    const endpoint = saved ? 'save' : 'unsave'
    const body = new URLSearchParams({ id: fullname, uh })
    const res = await this.ses.fetch(`https://old.reddit.com/api/${endpoint}`, {
      method: 'POST',
      headers: {
        ...this.jsonHeaders(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    })
    return { ok: res.ok }
  }

  public async submitComment(
    parentFullname: string,
    text: string
  ): Promise<{ ok: boolean; error?: string }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to post comments.' }
    const body = new URLSearchParams({
      thing_id: parentFullname,
      text,
      uh,
      api_type: 'json'
    })
    const res = await this.ses.fetch('https://old.reddit.com/api/comment', {
      method: 'POST',
      headers: {
        ...this.jsonHeaders(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status} submitting comment.` }
    const json = (await res.json()) as {
      json?: { errors?: Array<[string, string, string]> }
    }
    const firstError = json?.json?.errors?.[0]
    if (firstError) return { ok: false, error: firstError[1] || firstError[0] }
    return { ok: true }
  }
}
