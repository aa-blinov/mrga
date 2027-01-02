import type { Session } from 'electron'
import type { AccountSnapshot } from '../core/reddit-dom'
import { parseOldRedditHtmlFeed } from '../core/reddit-html-parser'
import {
  buildCustomFeedSlug,
  parseCustomFeeds,
  parseFeedListing,
  parseInboxListing,
  parseMoreChildrenResponse,
  parseSubredditAbout,
  parseSubredditSearch,
  parseThreadResponse,
  parseUserProfileListing
} from '../core/reddit-parser'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  FeedTimeRange,
  InboxFilter,
  RedditComment,
  RedditCustomFeed,
  SubmitPostParams,
  SubmitPostResult,
  SubredditAbout,
  SubredditSuggestion,
  ThreadResult,
  UserProfileResult,
  UserProfileTab
} from '../core/reddit-types'
import { normalizeSubredditName } from '../core/settings-store'
import { isLoggedOutRedirectUrl, type NavSection } from '../core/url-router'

export interface FetchFeedParams {
  section: NavSection | null
  subreddit: string | null
  flair?: string | null
  customFeed?: RedditCustomFeed | null
  query: string | null
  sort: FeedSort
  timeRange?: FeedTimeRange
  after?: string | null
  inboxFilter?: InboxFilter
  username?: string | null
}

function appendAfter(baseUrl: string, after?: string | null): string {
  if (!after) return baseUrl
  const sep = baseUrl.includes('?') ? '&' : '?'
  return `${baseUrl}${sep}after=${encodeURIComponent(after)}`
}

const SUBREDDIT_ABOUT_CACHE_MAX = 30
const SUBREDDIT_ABOUT_CACHE_TTL_MS = 5 * 60 * 1000

export class RedditService {
  private readonly ses: Session
  private readonly userAgent: string
  private modhash: string | null = null
  private authGeneration = 0
  private readonly aboutCache = new Map<string, { data: SubredditAbout; storedAt: number; ttlMs?: number }>()
  private readonly aboutInFlight = new Map<string, Promise<SubredditAbout>>()

  constructor(ses: Session, userAgent: string) {
    this.ses = ses
    this.userAgent = userAgent
  }

  public clearAuth(): void {
    this.authGeneration += 1
    this.modhash = null
    this.aboutCache.clear()
    this.aboutInFlight.clear()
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

  private parseRateLimitResetSeconds(res: Response): number | null {
    const rawWait =
      res.headers?.get('retry-after') || res.headers?.get('x-ratelimit-reset') || ''
    const parsed = Number.parseFloat(rawWait)
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(600, Math.ceil(parsed))
    }
    return null
  }

  private formatHttpError(res: Response, action: string): string {
    if (res.status === 429) {
      const secs = this.parseRateLimitResetSeconds(res)
      if (secs !== null) {
        return `Reddit rate limit reached (HTTP 429) while ${action}. Wait about ${secs}s and click Retry.`
      }
      return `Reddit rate limit reached (HTTP 429) while ${action}. Wait a moment and click Retry.`
    }
    return `Reddit returned HTTP ${res.status} while ${action}.`
  }

  private isFatalRedditHttpError(err: unknown): boolean {
    if (!(err instanceof Error)) return false
    return (
      err.message.startsWith('Reddit returned HTTP') ||
      err.message.startsWith('Reddit rate limit reached')
    )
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
      const res = await this.ses.fetch(url, { cache: 'no-store', ...init, signal: controller.signal })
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

  private async fetchJsonResponseWithFallback(
    oldUrl: string,
    timeoutMs: number,
    externalSignal?: AbortSignal
  ): Promise<Response> {
    const wwwUrl = oldUrl.replace(/^https:\/\/old\.reddit\.com\//i, 'https://www.reddit.com/')
    const candidates = wwwUrl !== oldUrl ? [oldUrl, wwwUrl] : [oldUrl]
    let lastRes: Response | null = null
    let lastErr: unknown = null

    for (const candidate of candidates) {
      try {
        const res = await this.fetchWithTimeout(
          candidate,
          { headers: this.jsonHeaders() },
          timeoutMs,
          externalSignal
        )
        if (res.status !== 403 && res.status !== 429) {
          return res
        }
        // Do not amplify an explicit rate-limit window across hosts.
        if (res.status === 429 && this.parseRateLimitResetSeconds(res) !== null) {
          return res
        }
        lastRes = res
      } catch (err) {
        if (externalSignal?.aborted) throw err
        lastErr = err
        break
      }
    }

    if (lastRes) return lastRes
    throw lastErr ?? new Error('Network error fetching Reddit JSON.')
  }

  public async fetchAccount(): Promise<{
    account: AccountSnapshot
    modhash: string | null
    authRequired: boolean
    transientError?: boolean
  }> {
    const empty: AccountSnapshot = { loggedIn: false, username: null, unreadCount: 0, subreddits: [] }
    const reqAuthGen = this.authGeneration
    let username: string | null = null
    let inboxCountFallback = 0
    let skipUnreadFetch = false

    const meCandidates = [
      'https://old.reddit.com/api/me.json?raw_json=1',
      'https://www.reddit.com/api/me.json?raw_json=1'
    ]
    for (const url of meCandidates) {
      try {
        const meRes = await this.fetchWithTimeout(url, { headers: this.jsonHeaders() }, 8000)
        if (meRes.status === 401 || isLoggedOutRedirectUrl(meRes.url)) {
          if (reqAuthGen === this.authGeneration) this.modhash = null
          return { account: empty, modhash: null, authRequired: true }
        }
        if (meRes.status === 429 && this.parseRateLimitResetSeconds(meRes) !== null) {
          return { account: empty, modhash: null, authRequired: false, transientError: true }
        }
        if (!meRes.ok) {
          continue
        }
        let meData: {
          data?: { name?: string; modhash?: string; inbox_count?: number }
        }
        try {
          meData = (await meRes.json()) as {
            data?: { name?: string; modhash?: string; inbox_count?: number }
          }
        } catch {
          continue
        }
        const name = meData?.data?.name
        if (typeof name === 'string' && name.trim()) {
          username = name.trim()
          if (reqAuthGen === this.authGeneration && typeof meData?.data?.modhash === 'string') {
            this.modhash = meData.data.modhash
          }
          inboxCountFallback =
            typeof meData?.data?.inbox_count === 'number' && meData.data.inbox_count > 0
              ? meData.data.inbox_count
              : 0
          if (typeof meData?.data?.inbox_count === 'number' && meData.data.inbox_count === 0) {
            skipUnreadFetch = true
          }
          break
        }
        if (reqAuthGen === this.authGeneration) this.modhash = null
        return { account: empty, modhash: null, authRequired: true }
      } catch {
        continue
      }
    }

    if (!username) {
      try {
        const htmlRes = await this.fetchWithTimeout(
          'https://old.reddit.com/',
          { headers: this.htmlHeaders() },
          8000
        )
        if (htmlRes.status === 401 || isLoggedOutRedirectUrl(htmlRes.url)) {
          if (reqAuthGen === this.authGeneration) this.modhash = null
          return { account: empty, modhash: null, authRequired: true }
        }
        if (htmlRes.ok) {
          const html = await htmlRes.text()
          const userHrefMatch = html.match(
            /<span\s+class="user">\s*<a[^>]*href="[^"]*\/user\/([^"/?#]+)\/?"[^>]*>([^<]+)<\/a>/i
          )
          const userFallbackMatch = html.match(/<span\s+class="user">\s*<a[^>]*>([^<]+)<\/a>/i)
          const candidate = (userHrefMatch?.[1] || userFallbackMatch?.[1] || '').trim()
          if (
            candidate &&
            candidate.toLowerCase() !== 'login' &&
            candidate.toLowerCase() !== 'register'
          ) {
            username = candidate
            const modhashMatch = html.match(/"modhash"\s*:\s*"([^"]+)"/)
            if (reqAuthGen === this.authGeneration && modhashMatch?.[1]) {
              this.modhash = modhashMatch[1]
            }
          } else if (
            html.includes('class="login-form"') ||
            html.includes('action="https://old.reddit.com/post/login"')
          ) {
            if (reqAuthGen === this.authGeneration) this.modhash = null
            return { account: empty, modhash: null, authRequired: true }
          }
        }
      } catch {
        // Fall through to transientError below
      }
    }

    if (!username) {
      return { account: empty, modhash: null, authRequired: false, transientError: true }
    }

    try {
      const subsSet = new Set<string>()
      let customFeeds: RedditCustomFeed[] = []
      let unreadCount = inboxCountFallback
      const [subsRes, multiRes, unreadRes] = await Promise.all([
        this.fetchJsonResponseWithFallback(
          'https://old.reddit.com/subreddits/mine/subscriber.json?limit=100',
          5000
        ).catch(() => null),
        this.fetchJsonResponseWithFallback(
          'https://old.reddit.com/api/multi/mine.json?expand_srs=false',
          5000
        ).catch(() => null),
        skipUnreadFetch
          ? Promise.resolve(null)
          : this.fetchJsonResponseWithFallback(
              'https://old.reddit.com/message/unread/.json?limit=100&raw_json=1',
              5000
            ).catch(() => null)
      ])
      if (subsRes?.ok) {
        try {
          const subsData = (await subsRes.json()) as {
            data?: { children?: Array<{ data?: { display_name?: string } }> }
          }
          for (const child of subsData?.data?.children ?? []) {
            const name = child?.data?.display_name?.trim().toLowerCase()
            if (name) subsSet.add(name)
          }
        } catch {
          // Preserve customFeeds and unreadCount if subreddit list returns invalid JSON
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
      return {
        account: { loggedIn: true, username, unreadCount: inboxCountFallback, subreddits: [] },
        modhash: this.modhash,
        authRequired: false
      }
    }
  }

  private async fetchJsonFeedWithFallback(
    oldJsonUrl: string,
    sourceTitle: string,
    externalSignal?: AbortSignal
  ): Promise<FeedPageResult | null> {
    const wwwJsonUrl = oldJsonUrl.replace(/^https:\/\/old\.reddit\.com\//i, 'https://www.reddit.com/')
    const candidates = wwwJsonUrl !== oldJsonUrl ? [oldJsonUrl, wwwJsonUrl] : [oldJsonUrl]

    for (const candidate of candidates) {
      try {
        const res = await this.fetchWithTimeout(
          candidate,
          { headers: this.jsonHeaders() },
          10000,
          externalSignal
        )
        if (res.status === 401 || isLoggedOutRedirectUrl(res.url)) {
          return { items: [], after: null, sourceTitle, authRequired: true }
        }
        if (res.ok) {
          try {
            return parseFeedListing(await res.json(), sourceTitle)
          } catch {
            continue
          }
        }
        if (res.status === 429 && this.parseRateLimitResetSeconds(res) !== null) {
          throw new Error(this.formatHttpError(res, `loading ${sourceTitle}`))
        }
        if (res.status !== 403 && res.status !== 429) {
          throw new Error(this.formatHttpError(res, `loading ${sourceTitle}`))
        }
      } catch (err) {
        if (externalSignal?.aborted) throw err
        if (this.isFatalRedditHttpError(err)) {
          throw err
        }
        // Avoid doubling a 10s timeout across hosts on network failure
        break
      }
    }
    return null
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
      throw new Error(this.formatHttpError(res, `loading ${sourceTitle}`))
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
    const {
      section,
      subreddit,
      flair,
      customFeed,
      query,
      sort,
      timeRange,
      after,
      inboxFilter,
      username
    } = params

    if (query && query.trim()) {
      const q = query.trim()
      const cleanSub = subreddit
        ? subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '')
        : ''
      const tParam =
        timeRange && (sort === 'top' || timeRange === 'all')
          ? `&t=${encodeURIComponent(timeRange)}`
          : ''
      if (cleanSub) {
        const cleanFlair = flair?.trim()
        const effectiveQuery = cleanFlair ? `${q} flair:"${cleanFlair}"` : q
        const searchSort = sort === 'best' ? 'relevance' : sort
        const sourceTitle = `r/${cleanSub}`
        const jsonSearchUrl = appendAfter(
          `https://old.reddit.com/r/${encodeURIComponent(cleanSub)}/search.json?q=${encodeURIComponent(effectiveQuery)}&restrict_sr=1&sort=${encodeURIComponent(searchSort)}${tParam}&limit=25&raw_json=1`,
          after
        )
        const jsonResult = await this.fetchJsonFeedWithFallback(
          jsonSearchUrl,
          sourceTitle,
          externalSignal
        )
        if (jsonResult) return jsonResult
        const url = appendAfter(
          `https://old.reddit.com/r/${encodeURIComponent(cleanSub)}/search/?q=${encodeURIComponent(effectiveQuery)}&restrict_sr=1&sort=${encodeURIComponent(searchSort)}${tParam}`,
          after
        )
        return this.fetchHtmlFeed(url, sourceTitle, externalSignal)
      }
      const sourceTitle = `Search: ${q}`
      const jsonSearchUrl = appendAfter(
        `https://old.reddit.com/search.json?q=${encodeURIComponent(q)}${tParam}&limit=25&raw_json=1`,
        after
      )
      const jsonResult = await this.fetchJsonFeedWithFallback(
        jsonSearchUrl,
        sourceTitle,
        externalSignal
      )
      if (jsonResult) return jsonResult
      const url = appendAfter(
        `https://old.reddit.com/search/?q=${encodeURIComponent(q)}${tParam}`,
        after
      )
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
        res = await this.fetchJsonResponseWithFallback(url, 10000, externalSignal)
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
        throw new Error(this.formatHttpError(res, 'loading Inbox'))
      }
      let inboxJson: unknown
      try {
        inboxJson = await res.json()
      } catch {
        throw new Error('Reddit returned invalid JSON while loading Inbox.')
      }
      return parseInboxListing(inboxJson)
    }

    let sourceTitle = 'Home'
    let jsonUrl: string | null = null
    let htmlUrl = 'https://old.reddit.com/best/'

    if (customFeed) {
      const cleanPath = `/${customFeed.path.trim().replace(/^\/+|\/+$/g, '')}`
      sourceTitle = customFeed.displayName || customFeed.name
      const tVal = timeRange || 'week'
      if (sort === 'top') {
        jsonUrl = `https://old.reddit.com${cleanPath}/top/.json?t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/top/?t=${encodeURIComponent(tVal)}`
      } else if (sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com${cleanPath}/${sort}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/${sort}/`
      } else {
        jsonUrl = `https://old.reddit.com${cleanPath}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com${cleanPath}/`
      }
    } else if (subreddit) {
      const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '')
      sourceTitle = `r/${clean}`
      const cleanFlair = flair?.trim()
      if (cleanFlair) {
        const q = `flair:"${cleanFlair}"`
        const searchSort = sort === 'best' ? 'relevance' : sort
        const tVal = sort === 'top' ? timeRange || 'all' : 'all'
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/search.json?q=${encodeURIComponent(q)}&restrict_sr=1&sort=${encodeURIComponent(searchSort)}&t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/search/?q=${encodeURIComponent(q)}&restrict_sr=1&sort=${encodeURIComponent(searchSort)}&t=${encodeURIComponent(tVal)}`
      } else if (sort === 'top') {
        const tVal = timeRange || 'week'
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/top/.json?t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/top/?t=${encodeURIComponent(tVal)}`
      } else if (sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/${sort}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/${sort}/`
      } else {
        jsonUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/${encodeURIComponent(clean)}/`
      }
    } else if (section === 'popular') {
      sourceTitle = 'Popular'
      if (sort === 'top') {
        const tVal = timeRange || 'day'
        jsonUrl = `https://old.reddit.com/r/popular/top/.json?t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/popular/top/?t=${encodeURIComponent(tVal)}`
      } else if (sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com/r/popular/${sort}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/popular/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/r/popular/.json?limit=50&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/popular/'
      }
    } else if (section === 'all') {
      sourceTitle = 'All'
      if (sort === 'top') {
        const tVal = timeRange || 'day'
        jsonUrl = `https://old.reddit.com/r/all/top/.json?t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/all/top/?t=${encodeURIComponent(tVal)}`
      } else if (sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com/r/all/${sort}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/r/all/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/r/all/.json?limit=50&raw_json=1'
        htmlUrl = 'https://old.reddit.com/r/all/'
      }
    } else if (
      section === 'saved' ||
      section === 'upvoted' ||
      section === 'hidden' ||
      section === 'history'
    ) {
      const userSlug = username?.trim() || 'me'
      const pathSeg = section === 'history' ? 'overview' : section
      sourceTitle =
        section === 'saved'
          ? 'Saved'
          : section === 'upvoted'
            ? 'Upvoted'
            : section === 'hidden'
              ? 'Hidden'
              : 'History'
      jsonUrl = `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/${pathSeg}/.json?limit=50&raw_json=1`
      htmlUrl = `https://old.reddit.com/user/${encodeURIComponent(userSlug)}/${pathSeg}/`
    } else {
      sourceTitle = 'Home'
      if (sort === 'top') {
        const tVal = timeRange || 'day'
        jsonUrl = `https://old.reddit.com/top/.json?t=${encodeURIComponent(tVal)}&limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/top/?t=${encodeURIComponent(tVal)}`
      } else if (sort === 'hot' || sort === 'new' || sort === 'rising') {
        jsonUrl = `https://old.reddit.com/${sort}/.json?limit=50&raw_json=1`
        htmlUrl = `https://old.reddit.com/${sort}/`
      } else {
        jsonUrl = 'https://old.reddit.com/best/.json?limit=50&raw_json=1'
        htmlUrl = 'https://old.reddit.com/best/'
      }
    }

    if (jsonUrl) {
      const jsonResult = await this.fetchJsonFeedWithFallback(
        appendAfter(jsonUrl, after),
        sourceTitle,
        externalSignal
      )
      if (jsonResult) return jsonResult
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
      res = await this.fetchJsonResponseWithFallback(url, 10000, externalSignal)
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
      throw new Error(this.formatHttpError(res, 'loading thread'))
    }
    let json: unknown
    try {
      json = await res.json()
    } catch {
      throw new Error('Reddit returned invalid JSON while loading thread.')
    }
    return parseThreadResponse(json, sort)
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
    try {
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
    } catch {
      return { ok: false }
    }
  }

  public async save(fullname: string, saved: boolean): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }
    const endpoint = saved ? 'save' : 'unsave'
    const body = new URLSearchParams({ id: fullname, uh })
    try {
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
    } catch {
      return { ok: false }
    }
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
    try {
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
    } catch {
      return { ok: false, error: 'Could not submit comment.' }
    }
  }

  private normalizeMultiApiPath(rawPath: string): string {
    const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '')
    if (!/^(?:user\/[^/?#]+\/)?m\/[^/?#]+$/i.test(trimmed)) {
      throw new Error('Invalid custom feed path.')
    }
    return `/${trimmed}`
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

    try {
      const cleanPath = this.normalizeMultiApiPath(path)
      const cleanSubs = Array.from(
        new Set(subreddits.map((s) => normalizeSubredditName(s)).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b))
      const model = JSON.stringify({
        display_name: cleanName,
        subreddits: cleanSubs.map((name) => ({ name }))
      })
      const body = new URLSearchParams({ model, uh })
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
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error && err.message === 'Invalid custom feed path.'
          ? err.message
          : 'Could not update custom feed.'
      }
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

    let cleanPath: string
    try {
      cleanPath = this.normalizeMultiApiPath(path)
    } catch {
      return { ok: false, error: 'Invalid custom feed path.' }
    }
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

    let cleanPath: string
    try {
      cleanPath = this.normalizeMultiApiPath(path)
    } catch {
      return { ok: false, error: 'Invalid custom feed path.' }
    }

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
    let cleanPath: string
    try {
      cleanPath = this.normalizeMultiApiPath(path)
    } catch {
      return { ok: false, error: 'Invalid custom feed path.' }
    }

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
      this.aboutCache.delete(cleanSub)
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not update subscription.' }
    }
  }

  public async searchSubreddits(query: string): Promise<SubredditSuggestion[]> {
    const q = query.trim().replace(/^\/?r\//i, '')
    if (!q) return []
    try {
      const res = await this.fetchJsonResponseWithFallback(
        `https://old.reddit.com/api/subreddit_autocomplete_v2.json?query=${encodeURIComponent(q)}&include_over_18=true&include_profiles=false&limit=8`,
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
      if (!ok && knownFullnames && knownFullnames.length > 0) {
        const direct = await this.markMessagesRead(knownFullnames)
        return { ok: direct.ok }
      }
      return { ok }
    } catch {
      if (knownFullnames && knownFullnames.length > 0) {
        return this.markMessagesRead(knownFullnames)
      }
      return { ok: false }
    }
  }

  public async fetchMoreComments(
    linkFullname: string,
    children: string[],
    sort: CommentSort,
    parentFullname: string,
    depth: number
  ): Promise<RedditComment[]> {
    const batch = children.map((id) => id.trim()).filter(Boolean).slice(0, 50)
    if (batch.length === 0) return []
    const uh = await this.ensureModhash()
    const body = new URLSearchParams({
      api_type: 'json',
      raw_json: '1',
      link_id: linkFullname,
      children: batch.join(','),
      sort,
      ...(uh ? { uh } : {})
    })
    try {
      // Live old.reddit.com blocks GET/POST on /api/morechildren.json (403) but serves POST /api/morechildren.
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/morechildren',
        {
          method: 'POST',
          headers: {
            ...this.jsonHeaders(),
            ...(uh ? { 'X-Modhash': uh } : {}),
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        10000
      )
      if (!res.ok) return []
      const payload = (await res.json()) as { json?: { errors?: unknown[] } }
      if (Array.isArray(payload?.json?.errors) && payload.json.errors.length > 0) return []
      return parseMoreChildrenResponse(payload, parentFullname, depth)
    } catch {
      return []
    }
  }

  public async hidePost(fullname: string, hide: boolean): Promise<{ ok: boolean }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false }
    const endpoint = hide ? 'hide' : 'unhide'
    const body = new URLSearchParams({ id: fullname, uh })
    try {
      const res = await this.fetchWithTimeout(
        `https://old.reddit.com/api/${endpoint}`,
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

  public async editComment(
    fullname: string,
    text: string
  ): Promise<{ ok: boolean; error?: string }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to edit comments.' }
    const body = new URLSearchParams({
      thing_id: fullname,
      text,
      uh,
      api_type: 'json'
    })
    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/editusertext',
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
      if (!res.ok) return { ok: false, error: `HTTP ${res.status} editing comment.` }
      const json = (await res.json()) as {
        json?: { errors?: Array<[string, string, string]> }
      }
      const firstError = json?.json?.errors?.[0]
      if (firstError) return { ok: false, error: firstError[1] || firstError[0] }
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not edit comment.' }
    }
  }

  public async deleteThing(fullname: string): Promise<{ ok: boolean; error?: string }> {
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to delete.' }
    const body = new URLSearchParams({ id: fullname, uh })
    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/del',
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
      if (!res.ok) return { ok: false, error: `HTTP ${res.status} deleting item.` }
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not delete item.' }
    }
  }

  public async submitPost(params: SubmitPostParams): Promise<SubmitPostResult> {
    const cleanSub = normalizeSubredditName(params.subreddit)
    if (!cleanSub) return { ok: false, error: 'Subreddit is required.' }
    if (!params.title.trim()) return { ok: false, error: 'Title is required.' }
    const uh = await this.ensureModhash()
    if (!uh) return { ok: false, error: 'Sign in required to create posts.' }

    const body = new URLSearchParams({
      sr: cleanSub,
      kind: params.kind,
      title: params.title.trim(),
      resubmit: 'true',
      sendreplies: 'true',
      api_type: 'json',
      uh
    })
    if (params.kind === 'self') {
      body.set('text', params.text || '')
    } else {
      body.set('url', (params.url || '').trim())
    }
    if (params.flairId) body.set('flair_id', params.flairId)
    if (params.flairText) body.set('flair_text', params.flairText)
    if (params.nsfw) body.set('nsfw', 'true')
    if (params.spoiler) body.set('spoiler', 'true')

    try {
      const res = await this.fetchWithTimeout(
        'https://old.reddit.com/api/submit',
        {
          method: 'POST',
          headers: {
            ...this.jsonHeaders(),
            'X-Modhash': uh,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        },
        10000
      )
      if (!res.ok) return { ok: false, error: `Reddit returned HTTP ${res.status}.` }
      const json = (await res.json()) as {
        json?: {
          errors?: Array<[string, string, string]>
          data?: { url?: string; name?: string }
        }
      }
      const firstError = json?.json?.errors?.[0]
      if (firstError) return { ok: false, error: firstError[1] || firstError[0] }
      const createdUrl = typeof json?.json?.data?.url === 'string' ? json.json.data.url : ''
      let permalink = ''
      if (createdUrl) {
        try {
          permalink = new URL(createdUrl).pathname
        } catch {
          permalink = createdUrl
        }
      }
      return { ok: true, url: createdUrl || undefined, permalink: permalink || undefined }
    } catch {
      return { ok: false, error: 'Could not submit post.' }
    }
  }

  public async fetchSubredditAbout(subreddit: string): Promise<SubredditAbout> {
    const clean = normalizeSubredditName(subreddit)
    const now = Date.now()
    const cached = this.aboutCache.get(clean)
    const cachedTtl = cached?.ttlMs ?? SUBREDDIT_ABOUT_CACHE_TTL_MS
    if (cached && now - cached.storedAt <= cachedTtl) {
      this.aboutCache.delete(clean)
      this.aboutCache.set(clean, cached)
      return cached.data
    }
    if (cached) {
      this.aboutCache.delete(clean)
    }

    const existing = this.aboutInFlight.get(clean)
    if (existing) return existing

    const reqAuthGen = this.authGeneration
    const encoded = encodeURIComponent(clean)
    const promise = (async () => {
      const [aboutRes, rulesRes, flairsRes] = await Promise.all([
        this.fetchJsonResponseWithFallback(
          `https://old.reddit.com/r/${encoded}/about.json?raw_json=1`,
          8000
        ).catch(() => null),
        this.fetchJsonResponseWithFallback(
          `https://old.reddit.com/r/${encoded}/about/rules.json?raw_json=1`,
          6000
        ).catch(() => null),
        this.fetchJsonResponseWithFallback(
          `https://old.reddit.com/r/${encoded}/api/link_flair_v2.json?raw_json=1`,
          6000
        ).catch(() => null)
      ])

      const aboutRaw = aboutRes?.ok ? await aboutRes.json().catch(() => null) : null
      const rulesRaw = rulesRes?.ok ? await rulesRes.json().catch(() => null) : null
      const flairsRaw = flairsRes?.ok ? await flairsRes.json().catch(() => null) : null
      const data = parseSubredditAbout(aboutRaw, rulesRaw, flairsRaw, clean)
      if (reqAuthGen === this.authGeneration) {
        if (aboutRaw) {
          if (this.aboutCache.size >= SUBREDDIT_ABOUT_CACHE_MAX) {
            const oldest = this.aboutCache.keys().next().value
            if (oldest !== undefined) this.aboutCache.delete(oldest)
          }
          this.aboutCache.set(clean, { data, storedAt: Date.now() })
        } else if (aboutRes && (aboutRes.status === 429 || aboutRes.status === 403 || aboutRes.status === 404)) {
          if (this.aboutCache.size >= SUBREDDIT_ABOUT_CACHE_MAX) {
            const oldest = this.aboutCache.keys().next().value
            if (oldest !== undefined) this.aboutCache.delete(oldest)
          }
          this.aboutCache.set(clean, { data, storedAt: Date.now(), ttlMs: 30_000 })
        }
      }
      return data
    })().finally(() => {
      this.aboutInFlight.delete(clean)
    })

    this.aboutInFlight.set(clean, promise)
    return promise
  }

  public async fetchUserProfile(
    username: string,
    tab: UserProfileTab,
    after?: string | null
  ): Promise<UserProfileResult> {
    const clean = username.trim().replace(/^\/?(?:u|user)\//i, '').replace(/\/+$/g, '')
    const encoded = encodeURIComponent(clean)
    const listUrl = appendAfter(
      `https://old.reddit.com/user/${encoded}/${tab}.json?limit=25&raw_json=1`,
      after
    )
    const [aboutRes, listRes] = await Promise.all([
      after
        ? Promise.resolve(null)
        : this.fetchJsonResponseWithFallback(
            `https://old.reddit.com/user/${encoded}/about.json?raw_json=1`,
            8000
          ).catch(() => null),
      this.fetchJsonResponseWithFallback(listUrl, 10000)
    ])

    if (listRes.status === 401 || isLoggedOutRedirectUrl(listRes.url)) {
      throw new Error('Authentication required to view this profile.')
    }
    if (!listRes.ok) {
      throw new Error(this.formatHttpError(listRes, `loading u/${clean}`))
    }
    const aboutRaw = aboutRes?.ok ? await aboutRes.json().catch(() => null) : null
    let listingRaw: unknown
    try {
      listingRaw = await listRes.json()
    } catch {
      throw new Error(`Reddit returned invalid JSON while loading u/${clean}.`)
    }
    return parseUserProfileListing(listingRaw, aboutRaw, clean, tab)
  }
}
