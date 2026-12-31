import type { Session } from 'electron'
import type { AccountSnapshot } from '../core/reddit-dom'
import { parseOldRedditHtmlFeed } from '../core/reddit-html-parser'
import {
  buildCustomFeedSlug,
  parseCustomFeeds,
  parseFeedListing,
  parseInboxListing,
  parseSubredditSearch,
  parseThreadResponse
} from '../core/reddit-parser'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  InboxFilter,
  RedditCustomFeed,
  SubredditSuggestion,
  ThreadResult
} from '../core/reddit-types'
import { normalizeSubredditName } from '../core/settings-store'
import { isLoggedOutRedirectUrl, type NavSection } from '../core/url-router'

export interface FetchFeedParams {
  section: NavSection | null
  subreddit: string | null
  customFeed?: RedditCustomFeed | null
  query: string | null
  sort: FeedSort
  after?: string | null
  inboxFilter?: InboxFilter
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

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs = 10000,
    externalSignal?: AbortSignal
  ): Promise<Response> {
    const debug = process.env.MRGA_DEBUG_FETCH === '1'
    const started = Date.now()
    if (debug) {
      console.error(`[mrga-fetch] START ${url}`)
    }
    const controller = new AbortController()
    const onExternalAbort = () => controller.abort(externalSignal?.reason)
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason)
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true })
      }
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await this.ses.fetch(url, { ...init, signal: controller.signal })
      if (debug) {
        console.error(`[mrga-fetch] ${res.status} ${Date.now() - started}ms ${url} -> ${res.url}`)
      }
      return res
    } catch (err) {
      if (debug) {
        console.error(
          `[mrga-fetch] ERR ${Date.now() - started}ms ${url}: ${err instanceof Error ? err.name + ' ' + err.message : String(err)}`
        )
      }
      throw err
    } finally {
      clearTimeout(timer)
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort)
      }
    }
  }

  public async fetchAccount(): Promise<{
    account: AccountSnapshot
    modhash: string | null
    authRequired: boolean
  }> {
    const empty: AccountSnapshot = { loggedIn: false, username: null, unreadCount: 0, subreddits: [] }
    try {
      const meRes = await this.fetchWithTimeout(
        'https://old.reddit.com/api/me.json',
        { headers: this.jsonHeaders() },
        8000
      )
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
      let unreadCount =
        typeof meData?.data?.inbox_count === 'number' && meData.data.inbox_count > 0
          ? meData.data.inbox_count
          : 0
      const [subsRes, multiRes, unreadRes] = await Promise.all([
        this.fetchWithTimeout(
          'https://old.reddit.com/subreddits/mine/subscriber.json?limit=100',
          { headers: this.jsonHeaders() },
          5000
        ).catch(() => null),
        this.fetchWithTimeout(
          'https://old.reddit.com/api/multi/mine.json?expand_srs=false',
          { headers: this.jsonHeaders() },
          5000
        ).catch(() => null),
        this.fetchWithTimeout(
          'https://old.reddit.com/message/unread/.json?limit=100&raw_json=1',
          { headers: this.jsonHeaders() },
          5000
        ).catch(() => null)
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
      if (unreadRes?.ok) {
        try {
          const parsedUnread = parseInboxListing(await unreadRes.json())
          unreadCount = parsedUnread.inboxItems?.length ?? 0
        } catch {
          // Fall back to /api/me.json inbox_count
        }
      }

      return {
        account: {
          loggedIn: true,
          username,
          unreadCount,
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

  private async fetchHtmlFeed(
    url: string,
    sourceTitle: string,
    externalSignal?: AbortSignal
  ): Promise<FeedPageResult> {
    let res: Response
    try {
      res = await this.fetchWithTimeout(url, { headers: this.htmlHeaders() }, 10000, externalSignal)
    } catch (err) {
      if (externalSignal?.aborted) throw err
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Timed out loading ${sourceTitle} from old.reddit.com.`)
      }
      throw new Error(`Network error loading ${sourceTitle} from old.reddit.com.`)
    }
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

  public async fetchFeed(
    params: FetchFeedParams,
    externalSignal?: AbortSignal
  ): Promise<FeedPageResult> {
    const { section, subreddit, customFeed, query, sort, after, inboxFilter, username } = params

    if (query && query.trim()) {
      const q = query.trim()
      const sourceTitle = `Search: ${q}`
      const jsonSearchUrl = appendAfter(
        `https://old.reddit.com/search.json?q=${encodeURIComponent(q)}&limit=25&raw_json=1`,
        after
      )
      try {
        const res = await this.fetchWithTimeout(
          jsonSearchUrl,
          { headers: this.jsonHeaders() },
          10000,
          externalSignal
        )
        if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
          return { items: [], after: null, sourceTitle, authRequired: true }
        }
        if (res.ok) {
          return parseFeedListing(await res.json(), sourceTitle)
        }
        if (res.status !== 403) {
          throw new Error(`Reddit returned HTTP ${res.status} while loading ${sourceTitle}.`)
        }
      } catch (err) {
        if (externalSignal?.aborted) throw err
        if (err instanceof Error && err.message.startsWith('Reddit returned HTTP')) {
          throw err
        }
        // Fall back to HTML search on timeout or transient JSON error
      }
      const url = appendAfter(`https://old.reddit.com/search/?q=${encodeURIComponent(q)}`, after)
      return this.fetchHtmlFeed(url, sourceTitle, externalSignal)
    }

    if (section === 'inbox') {
      const base =
        inboxFilter === 'unread'
          ? 'https://old.reddit.com/message/unread/.json?limit=50&raw_json=1'
          : 'https://old.reddit.com/message/inbox/.json?limit=25&raw_json=1'
      const url = appendAfter(base, after)
      let res: Response
      try {
        res = await this.fetchWithTimeout(url, { headers: this.jsonHeaders() }, 10000, externalSignal)
      } catch (err) {
        if (externalSignal?.aborted) throw err
        if (err instanceof Error && err.name === 'AbortError') {
          throw new Error('Timed out loading Inbox from old.reddit.com.')
        }
        throw new Error('Network error loading Inbox from old.reddit.com.')
      }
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
      try {
        const res = await this.fetchWithTimeout(
          target,
          { headers: this.jsonHeaders() },
          10000,
          externalSignal
        )
        if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
          return { items: [], after: null, sourceTitle, authRequired: true }
        }
        if (res.ok) {
          return parseFeedListing(await res.json(), sourceTitle)
        }
        if (res.status !== 403) {
          throw new Error(`Reddit returned HTTP ${res.status} while loading ${sourceTitle}.`)
        }
      } catch (err) {
        if (externalSignal?.aborted) throw err
        if (err instanceof Error && err.message.startsWith('Reddit returned HTTP')) {
          throw err
        }
        // Fall back to HTML listing on timeout or transient JSON fetch error
      }
    }

    return this.fetchHtmlFeed(appendAfter(htmlUrl, after), sourceTitle, externalSignal)
  }

  public async fetchThread(
    permalink: string,
    sort: CommentSort,
    externalSignal?: AbortSignal
  ): Promise<ThreadResult> {
    const cleanPath = permalink
      .replace(/^https?:\/\/[^/]+/i, '')
      .split('?')[0]
      .split('#')[0]
      .replace(/\.json$/i, '')
      .replace(/\/+$/, '')

    const url = `https://old.reddit.com${cleanPath.startsWith('/') ? '' : '/'}${cleanPath}.json?raw_json=1&sort=${encodeURIComponent(sort)}&limit=200`
    let res: Response
    try {
      res = await this.fetchWithTimeout(url, { headers: this.jsonHeaders() }, 10000, externalSignal)
    } catch (err) {
      if (externalSignal?.aborted) throw err
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timed out loading thread from old.reddit.com.')
      }
      throw new Error('Network error loading thread from old.reddit.com.')
    }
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
    const res = await this.fetchWithTimeout(
      'https://old.reddit.com/api/vote',
      {
        method: 'POST',
        headers: {
          ...this.jsonHeaders(),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString()
      },
      8000
    )
    return { ok: res.ok }
  }

  public async save(fullname: string, saved: boolean): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }
    const endpoint = saved ? 'save' : 'unsave'
    const body = new URLSearchParams({ id: fullname, uh })
    const res = await this.fetchWithTimeout(
      `https://old.reddit.com/api/${endpoint}`,
      {
        method: 'POST',
        headers: {
          ...this.jsonHeaders(),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString()
      },
      8000
    )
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
    const res = await this.fetchWithTimeout(
      'https://old.reddit.com/api/comment',
      {
        method: 'POST',
        headers: {
          ...this.jsonHeaders(),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString()
      },
      8000
    )
    if (!res.ok) return { ok: false, error: `HTTP ${res.status} submitting comment.` }
    const json = (await res.json()) as {
      json?: { errors?: Array<[string, string, string]> }
    }
    const firstError = json?.json?.errors?.[0]
    if (firstError) return { ok: false, error: firstError[1] || firstError[0] }
    return { ok: true }
  }

  private normalizeMultiApiPath(rawPath: string): string {
    return `/${rawPath.trim().replace(/^\/+|\/+$/g, '')}`
  }

  public async createCustomFeed(
    username: string,
    displayName: string,
    subreddits: string[]
  ): Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }> {
    const cleanName = displayName.trim()
    if (!cleanName) return { ok: false, error: 'Feed name is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to create custom feeds.' }

    const slug = buildCustomFeedSlug(cleanName)
    const cleanSubs = Array.from(
      new Set(subreddits.map((s) => normalizeSubredditName(s)).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b))
    const apiPath = `/user/${encodeURIComponent(username)}/m/${encodeURIComponent(slug)}`
    const model = JSON.stringify({
      display_name: cleanName,
      subreddits: cleanSubs.map((name) => ({ name })),
      visibility: 'private'
    })
    const body = new URLSearchParams({ model, uh })

    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/multi${apiPath}`,
        {
          method: 'PUT',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      if (!res.ok) return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
      const parsed = parseCustomFeeds([await res.json()])[0]
      const feed: RedditCustomFeed = parsed ?? {
        name: slug,
        displayName: cleanName,
        path: `/user/${username}/m/${slug}/`,
        subreddits: cleanSubs
      }
      return { ok: true, feed }
    } catch {
      return { ok: false, error: 'Could not create custom feed.' }
    }
  }

  public async updateCustomFeed(
    path: string,
    displayName: string,
    subreddits: string[]
  ): Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }> {
    const cleanName = displayName.trim()
    if (!cleanName) return { ok: false, error: 'Feed name is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to update custom feeds.' }

    const cleanPath = this.normalizeMultiApiPath(path)
    const cleanSubs = Array.from(
      new Set(subreddits.map((s) => normalizeSubredditName(s)).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b))
    const model = JSON.stringify({
      display_name: cleanName,
      subreddits: cleanSubs.map((name) => ({ name }))
    })
    const body = new URLSearchParams({ model, uh })

    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/multi${cleanPath}`,
        {
          method: 'PUT',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      if (!res.ok) return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
      const parsed = parseCustomFeeds([await res.json()])[0]
      const feed: RedditCustomFeed = parsed ?? {
        name: cleanPath.split('/').pop() || cleanName,
        displayName: cleanName,
        path: `${cleanPath}/`,
        subreddits: cleanSubs
      }
      return { ok: true, feed }
    } catch {
      return { ok: false, error: 'Could not update custom feed.' }
    }
  }

  public async addSubredditToCustomFeed(
    path: string,
    subreddit: string,
    existingFeed?: RedditCustomFeed
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanSub = normalizeSubredditName(subreddit)
    if (!cleanSub) return { ok: false, error: 'Subreddit name is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to edit custom feeds.' }

    const cleanPath = this.normalizeMultiApiPath(path)
    const body = new URLSearchParams({
      model: JSON.stringify({ name: cleanSub }),
      uh
    })

    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/multi${cleanPath}/r/${encodeURIComponent(cleanSub)}`,
        {
          method: 'PUT',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      if (res.ok) return { ok: true }
      if ((res.status === 403 || res.status === 405) && existingFeed) {
        return this.updateCustomFeed(path, existingFeed.displayName, [
          ...existingFeed.subreddits,
          cleanSub
        ])
      }
      return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
    } catch {
      return { ok: false, error: 'Could not add subreddit to custom feed.' }
    }
  }

  public async removeSubredditFromCustomFeed(
    path: string,
    subreddit: string,
    existingFeed?: RedditCustomFeed
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanSub = normalizeSubredditName(subreddit)
    if (!cleanSub) return { ok: false, error: 'Subreddit name is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to edit custom feeds.' }

    const cleanPath = this.normalizeMultiApiPath(path)

    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/multi${cleanPath}/r/${encodeURIComponent(cleanSub)}`,
        {
          method: 'DELETE',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh
          }
        },
        8000
      )
      if (res.ok) return { ok: true }
      if ((res.status === 403 || res.status === 405) && existingFeed) {
        return this.updateCustomFeed(
          path,
          existingFeed.displayName,
          existingFeed.subreddits.filter((s) => s !== cleanSub)
        )
      }
      return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
    } catch {
      return { ok: false, error: 'Could not remove subreddit from custom feed.' }
    }
  }

  public async deleteCustomFeed(path: string): Promise<{ ok: boolean; error?: string }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to delete custom feeds.' }
    const cleanPath = this.normalizeMultiApiPath(path)

    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/multi${cleanPath}`,
        {
          method: 'DELETE',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh
          }
        },
        8000
      )
      if (!res.ok) return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not delete custom feed.' }
    }
  }

  public async setSubscription(
    subreddit: string,
    subscribe: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanSub = normalizeSubredditName(subreddit)
    if (!cleanSub) return { ok: false, error: 'Subreddit name is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to manage subscriptions.' }

    const body = new URLSearchParams({
      action: subscribe ? 'sub' : 'unsub',
      sr_name: cleanSub,
      uh,
      api_type: 'json'
    })

    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/subscribe',
        {
          method: 'POST',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      if (!res.ok) return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not update subscription.' }
    }
  }

  public async searchSubreddits(query: string): Promise<SubredditSuggestion[]> {
    const q = query.trim().replace(/^\/?r\//i, '')
    if (!q) return []
    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/subreddit_autocomplete_v2.json?query=${encodeURIComponent(q)}&include_over_18=true&include_profiles=false&limit=8`,
        { headers: this.jsonHeaders() },
        8000
      )
      if (!res.ok) return []
      return parseSubredditSearch(await res.json())
    } catch {
      return []
    }
  }

  public async markMessagesRead(fullnames: string[]): Promise<{ ok: boolean }> {
    const ids = fullnames.map((id) => id.trim()).filter(Boolean)
    if (ids.length === 0) return { ok: true }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }

    const body = new URLSearchParams({
      id: ids.join(','),
      uh
    })
    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/read_message',
        {
          method: 'POST',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      return { ok: res.ok }
    } catch {
      return { ok: false }
    }
  }

  public async markAllMessagesRead(knownFullnames?: string[]): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }

    const body = new URLSearchParams({ uh })
    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/read_all_messages',
        {
          method: 'POST',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        8000
      )
      const ok = res.ok || res.status === 202
      if (knownFullnames && knownFullnames.length > 0) {
        const direct = await this.markMessagesRead(knownFullnames)
        return { ok: ok || direct.ok }
      }
      return { ok }
    } catch {
      if (knownFullnames && knownFullnames.length > 0) {
        return this.markMessagesRead(knownFullnames)
      }
      return { ok: false }
    }
  }
}
