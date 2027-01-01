import type { Session } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { RedditService } from '../../src/main/reddit-service'

function jsonRes(body: unknown, url: string, status = 200): Response {
  const res = new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
  Object.defineProperty(res, 'url', { value: url })
  return res
}

function htmlRes(body: string, url: string, status = 200): Response {
  const res = new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html' }
  })
  Object.defineProperty(res, 'url', { value: url })
  return res
}

describe('RedditService resilience', () => {
  it('completes fetchAccount and falls back to me.json inbox_count when unread endpoint fails or aborts', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return jsonRes({ data: { name: 'alice', modhash: 'uh1', inbox_count: 7 } }, url)
      }
      if (url.includes('/subreddits/mine/subscriber.json')) {
        return jsonRes({ data: { children: [{ data: { display_name: 'rust' } }] } }, url)
      }
      if (url.includes('/api/multi/mine.json')) {
        return jsonRes([], url)
      }
      if (url.includes('/message/unread/.json')) {
        return jsonRes({}, url, 500)
      }
      return jsonRes({}, url, 404)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res.account.loggedIn).toBe(true)
    expect(res.account.username).toBe('alice')
    expect(res.account.subreddits).toEqual(['rust'])
    expect(res.account.unreadCount).toBe(7)
  })

  it('skips /message/unread/.json on startup when /api/me.json reports inbox_count === 0', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return jsonRes({ data: { name: 'alice', modhash: 'uh1', inbox_count: 0 } }, url)
      }
      if (url.includes('/subreddits/mine/subscriber.json')) {
        return jsonRes({ data: { children: [{ data: { display_name: 'rust' } }] } }, url)
      }
      if (url.includes('/api/multi/mine.json')) {
        return jsonRes([], url)
      }
      if (url.includes('/message/unread/.json')) {
        throw new Error('Should not fetch unread endpoint when inbox_count is 0')
      }
      return jsonRes({}, url, 404)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res.account.loggedIn).toBe(true)
    expect(res.account.unreadCount).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('throws readable timeout error when both JSON and HTML feed fetches abort', async () => {
    const fetchMock = vi.fn(async () => {
      const err = new Error('The operation was aborted.')
      err.name = 'AbortError'
      throw err
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    await expect(
      svc.fetchFeed({
        section: 'home',
        subreddit: null,
        query: null,
        sort: 'best'
      })
    ).rejects.toThrow(/timed out loading home/i)
  })

  it('falls back to HTML feed when JSON returns 403 or aborts', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('.json')) {
        return jsonRes({}, url, 403)
      }
      return htmlRes(
        `<div id="siteTable"><div class="thing link" data-fullname="t3_x1" data-subreddit="rust" data-author="bob" data-domain="self.rust" data-permalink="/r/rust/comments/x1/hi/" data-url="/r/rust/comments/x1/hi/" data-score="10" data-comments-count="2" data-timestamp="1700000000000"><a class="title" href="/r/rust/comments/x1/hi/">Hello Rust</a></div></div>`,
        url
      )
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchFeed({
      section: 'home',
      subreddit: null,
      query: null,
      sort: 'best'
    })
    expect(res.items).toHaveLength(1)
    expect(res.items[0].title).toBe('Hello Rust')
  })

  it('uses /search.json first for post queries and falls back to HTML search on 403', async () => {
    const jsonFetch = vi.fn(async (url: string) => {
      expect(url).toBe('https://old.reddit.com/search.json?q=sqlite%20wal&limit=25&raw_json=1')
      return jsonRes(
        {
          data: {
            after: 't3_after',
            children: [
              {
                kind: 't3',
                data: {
                  id: 's1',
                  name: 't3_s1',
                  title: 'SQLite WAL tuning',
                  author: 'alice',
                  subreddit: 'sqlite',
                  domain: 'self.sqlite',
                  permalink: '/r/sqlite/comments/s1/wal/',
                  url: 'https://old.reddit.com/r/sqlite/comments/s1/wal/',
                  score: 88,
                  num_comments: 12,
                  created_utc: 1700000000,
                  is_self: true
                }
              }
            ]
          }
        },
        url
      )
    })

    const svc1 = new RedditService({ fetch: jsonFetch } as unknown as Session, 'Mozilla/5.0')
    const r1 = await svc1.fetchFeed({
      section: null,
      subreddit: null,
      query: 'sqlite wal',
      sort: 'best'
    })
    expect(r1.sourceTitle).toBe('Search: sqlite wal')
    expect(r1.after).toBe('t3_after')
    expect(r1.items[0]).toMatchObject({ id: 's1', title: 'SQLite WAL tuning', subreddit: 'sqlite' })

    const fallbackFetch = vi.fn(async (url: string) => {
      if (url.includes('/search.json')) return jsonRes({}, url, 403)
      return htmlRes(
        `<div class="search-result search-result-link" data-fullname="t3_h1"><a class="search-title" href="https://old.reddit.com/r/rust/comments/h1/sql/">Fallback SQL</a><a class="search-subreddit-link">r/rust</a><a class="author">bob</a><span class="search-score">5 points</span><a class="search-comments">3 comments</a></div>`,
        url
      )
    })
    const svc2 = new RedditService({ fetch: fallbackFetch } as unknown as Session, 'Mozilla/5.0')
    const r2 = await svc2.fetchFeed({
      section: null,
      subreddit: null,
      query: 'sqlite wal',
      sort: 'best'
    })
    expect(r2.items).toHaveLength(1)
    expect(r2.items[0].title).toBe('Fallback SQL')
  })

  it('scopes search to a subreddit with restrict_sr=1 and falls back to HTML search', async () => {
    const jsonFetch = vi.fn(async (url: string) => {
      expect(url).toBe(
        'https://old.reddit.com/r/rust/search.json?q=async&restrict_sr=1&sort=top&t=week&limit=25&raw_json=1'
      )
      return jsonRes({ data: { after: null, children: [] } }, url)
    })
    const svc1 = new RedditService({ fetch: jsonFetch } as unknown as Session, 'Mozilla/5.0')
    const r1 = await svc1.fetchFeed({
      section: null,
      subreddit: 'rust',
      query: 'async',
      sort: 'top',
      timeRange: 'week'
    })
    expect(r1.sourceTitle).toBe('r/rust')

    const fallbackFetch = vi.fn(async (url: string) => {
      if (url.includes('/search.json')) return jsonRes({}, url, 403)
      expect(url).toBe(
        'https://old.reddit.com/r/rust/search/?q=async&restrict_sr=1&sort=relevance&t=all'
      )
      return htmlRes(
        `<div class="search-result search-result-link" data-fullname="t3_r1"><a href="https://old.reddit.com/r/rust/comments/r1/async/" class="search-title">Scoped Async</a><a class="search-subreddit-link">r/rust</a><a class="author">alice</a><span class="search-score">7 points</span><a class="search-comments">1 comment</a></div>`,
        url
      )
    })
    const svc2 = new RedditService({ fetch: fallbackFetch } as unknown as Session, 'Mozilla/5.0')
    const r2 = await svc2.fetchFeed({
      section: null,
      subreddit: 'rust',
      query: 'async',
      sort: 'best',
      timeRange: 'all'
    })
    expect(r2.items).toHaveLength(1)
    expect(r2.items[0].title).toBe('Scoped Async')
  })

  it('searches Reddit communities via /api/subreddit_autocomplete_v2.json', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain('/api/subreddit_autocomplete_v2.json?query=homelab')
      return jsonRes(
        {
          data: {
            children: [
              {
                kind: 't5',
                data: {
                  display_name: 'homelab',
                  title: 'Welcome to your homelab',
                  subscribers: 1200000
                }
              }
            ]
          }
        },
        url
      )
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.searchSubreddits('homelab')
    expect(res).toEqual([
      { name: 'homelab', title: 'Welcome to your homelab', subscribers: 1200000 }
    ])
  })

  it('cancels in-flight fetchThread immediately when external AbortSignal aborts and cleans listener', async () => {
    const ext = new AbortController()
    const removeSpy = vi.spyOn(ext.signal, 'removeEventListener')
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const pending = svc.fetchThread('/r/rust/comments/abc/test/', 'confidence', ext.signal)
    ext.abort()
    await expect(pending).rejects.toThrow(/aborted/i)
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function))
  })

  it('fetches more comments via POST /api/morechildren with modhash and form encoding', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/me.json')) {
        return jsonRes({ data: { name: 'alice', modhash: 'uh_test' } }, url)
      }
      expect(url).toBe('https://old.reddit.com/api/morechildren')
      expect(init?.method).toBe('POST')
      const headers = init?.headers as Record<string, string>
      expect(headers['X-Modhash']).toBe('uh_test')
      expect(headers['Content-Type']).toBe('application/x-www-form-urlencoded')
      const body = String(init?.body || '')
      expect(body).toContain('api_type=json')
      expect(body).toContain('raw_json=1')
      expect(body).toContain('link_id=t3_post1')
      expect(body).toContain('children=c1%2Cc2')
      expect(body).toContain('uh=uh_test')
      return jsonRes(
        {
          json: {
            errors: [],
            data: {
              things: [
                {
                  kind: 't1',
                  data: {
                    id: 't1_c1',
                    parent: 't1_p1',
                    contentText: 'Loaded reply',
                    content: `<div class="thing id-t1_c1 comment" data-author="bob" data-permalink="/r/rust/comments/post1/t/c1/"><div class="entry unvoted"><p class="tagline"><span class="score unvoted" title="5">5 points</span><time datetime="2026-12-31T10:00:00+00:00" class="live-timestamp">now</time></p></div></div>`
                  }
                }
              ]
            }
          }
        },
        url
      )
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const comments = await svc.fetchMoreComments('t3_post1', ['c1', 'c2'], 'confidence', 't1_p1', 1)
    expect(comments).toHaveLength(1)
    expect(comments[0]).toMatchObject({ id: 'c1', author: 'bob', body: 'Loaded reply', score: 5 })
  })

  it('returns empty array when /api/morechildren reports errors or HTTP failure', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return jsonRes({ data: { name: 'alice', modhash: 'uh_test' } }, url)
      }
      return jsonRes({ json: { errors: [['RATELIMIT', 'too fast', '']], data: {} } }, url)
    })
    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const comments = await svc.fetchMoreComments('t3_post1', ['c1'], 'confidence', 't1_p1', 1)
    expect(comments).toEqual([])
  })

  it('falls back to www.reddit.com/api/me.json when old.reddit.com returns HTTP 429', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === 'https://old.reddit.com/api/me.json?raw_json=1') {
        return new Response('', { status: 429 })
      }
      if (url === 'https://www.reddit.com/api/me.json?raw_json=1') {
        return jsonRes({ data: { name: 'alice', modhash: 'uh_www', inbox_count: 2 } }, url)
      }
      return jsonRes({ data: { children: [] } }, url)
    })
    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res.account.loggedIn).toBe(true)
    expect(res.account.username).toBe('alice')
    expect(res.modhash).toBe('uh_www')
    expect(res.authRequired).toBe(false)
    expect(res.transientError).toBeUndefined()
  })

  it('falls back to old.reddit.com HTML when both me.json endpoints return HTTP 429', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return new Response('', { status: 429 })
      }
      if (url === 'https://old.reddit.com/') {
        return htmlRes(
          `<span class="user"><a href="https://old.reddit.com/user/alice">alice</a></span><script>"modhash": "uh_html"</script>`,
          url
        )
      }
      return jsonRes({ data: { children: [] } }, url)
    })
    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res.account.loggedIn).toBe(true)
    expect(res.account.username).toBe('alice')
    expect(res.modhash).toBe('uh_html')
    expect(res.authRequired).toBe(false)
  })

  it('returns transientError without authRequired when all account checks return HTTP 429', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 429 }))
    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res.account.loggedIn).toBe(false)
    expect(res.authRequired).toBe(false)
    expect(res.transientError).toBe(true)
  })

  it('falls back to HTML feed when JSON listing returns HTTP 429', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('.json')) {
        return new Response('', { status: 429 })
      }
      return htmlRes(
        `<div id="siteTable"><div class="thing link" data-fullname="t3_r1" data-subreddit="rust" data-author="bob" data-domain="self.rust" data-permalink="/r/rust/comments/r1/hi/" data-url="/r/rust/comments/r1/hi/" data-score="10" data-comments-count="2" data-timestamp="1700000000000"><a class="title" href="/r/rust/comments/r1/hi/">Rate limit fallback</a></div></div>`,
        url
      )
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchFeed({
      section: 'home',
      subreddit: null,
      query: null,
      sort: 'best'
    })
    expect(res.items).toHaveLength(1)
    expect(res.items[0].title).toBe('Rate limit fallback')
  })

  it('stops immediately without fallback amplification on HTTP 429 with Retry-After', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.cache).toBe('no-store')
      return new Response('', {
        status: 429,
        headers: { 'Retry-After': '45' }
      })
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    await expect(
      svc.fetchFeed({
        section: 'home',
        subreddit: null,
        query: null,
        sort: 'best'
      })
    ).rejects.toThrow('Reddit rate limit reached (HTTP 429) while loading Home. Wait about 45s and click Retry.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requests JSON first for subreddit new sort and falls back to HTML on 429', async () => {
    const requestedUrls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url)
      if (url.includes('/new/.json')) {
        return new Response('', { status: 429 })
      }
      return htmlRes(
        `<div id="siteTable"><div class="thing link" data-fullname="t3_n1" data-subreddit="Pikabu" data-author="alice" data-domain="v.redd.it" data-permalink="/r/Pikabu/comments/n1/v/" data-url="https://v.redd.it/abc123" data-score="5" data-comments-count="1" data-timestamp="1700000000000"><a class="title" href="https://v.redd.it/abc123">Video</a></div></div>`,
        url
      )
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchFeed({
      section: null,
      subreddit: 'Pikabu',
      query: null,
      sort: 'new'
    })
    expect(requestedUrls[0]).toBe('https://old.reddit.com/r/Pikabu/new/.json?limit=50&raw_json=1')
    expect(requestedUrls[1]).toBe('https://www.reddit.com/r/Pikabu/new/.json?limit=50&raw_json=1')
    expect(requestedUrls[2]).toBe('https://old.reddit.com/r/Pikabu/new/')
    expect(res.items[0].media.kind).toBe('video')
  })

  it('falls back to www.reddit.com JSON before HTML when old.reddit.com returns HTTP 429', async () => {
    const requestedUrls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url)
      if (url === 'https://old.reddit.com/best/.json?limit=50&raw_json=1') {
        return new Response('', { status: 429 })
      }
      if (url === 'https://www.reddit.com/best/.json?limit=50&raw_json=1') {
        return jsonRes(
          {
            data: {
              after: 't3_next',
              children: [
                {
                  kind: 't3',
                  data: {
                    id: 'hq1',
                    name: 't3_hq1',
                    title: 'Crisp video post',
                    author: 'alice',
                    subreddit: 'vibecoding',
                    domain: 'v.redd.it',
                    permalink: '/r/vibecoding/comments/hq1/crisp/',
                    url: 'https://v.redd.it/hq1vid',
                    score: 440,
                    num_comments: 10,
                    created_utc: 1700000000,
                    secure_media: {
                      reddit_video: {
                        fallback_url: 'https://v.redd.it/hq1vid/CMAF_720.mp4?source=fallback',
                        width: 1280,
                        height: 720
                      }
                    },
                    preview: {
                      images: [
                        {
                          source: { url: 'https://preview.redd.it/poster-1080.jpg', width: 1080, height: 607 },
                          resolutions: [
                            { url: 'https://preview.redd.it/poster-1080.jpg', width: 1080, height: 607 }
                          ]
                        }
                      ]
                    }
                  }
                }
              ]
            }
          },
          url
        )
      }
      throw new Error(`Unexpected fallback URL: ${url}`)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchFeed({
      section: 'home',
      subreddit: null,
      query: null,
      sort: 'best'
    })
    expect(requestedUrls).toEqual([
      'https://old.reddit.com/best/.json?limit=50&raw_json=1',
      'https://www.reddit.com/best/.json?limit=50&raw_json=1'
    ])
    expect(res.items[0].media).toMatchObject({
      kind: 'video',
      url: 'https://v.redd.it/hq1vid/CMAF_720.mp4?source=fallback',
      posterUrl: 'https://preview.redd.it/poster-1080.jpg'
    })
  })

  it('falls back to www.reddit.com on 429/403 for thread, inbox, profile, subreddit about, and search', async () => {
    const requestedUrls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url)
      if (url.startsWith('https://old.reddit.com/')) {
        return new Response('', { status: url.includes('about') ? 403 : 429 })
      }
      if (url.includes('/comments/abc123')) {
        return jsonRes(
          [
            { data: { children: [{ kind: 't3', data: { id: 'abc123', name: 't3_abc123', title: 'Fallback thread', subreddit: 'rust' } }] } },
            { data: { children: [] } }
          ],
          url
        )
      }
      if (url.includes('/message/inbox/')) {
        return jsonRes({ data: { children: [], after: null } }, url)
      }
      if (url.includes('/user/alice/')) {
        return jsonRes({ data: { children: [], after: null, name: 'alice' } }, url)
      }
      if (url.includes('/r/rust/about.json')) {
        return jsonRes({ data: { display_name: 'rust', subscribers: 123 } }, url)
      }
      if (url.includes('subreddit_autocomplete_v2.json')) {
        return jsonRes({ data: { children: [{ kind: 't5', data: { display_name: 'rust', subscribers: 123 } }] } }, url)
      }
      return jsonRes({}, url)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const thread = await svc.fetchThread('/r/rust/comments/abc123/test/', 'confidence')
    expect(thread.post.title).toBe('Fallback thread')

    const inbox = await svc.fetchFeed({
      section: 'inbox',
      subreddit: null,
      query: null,
      sort: 'best'
    })
    expect(inbox.sourceTitle).toBe('Inbox')

    const profile = await svc.fetchUserProfile('alice', 'overview')
    expect(profile.username).toBe('alice')

    const about = await svc.fetchSubredditAbout('rust')
    expect(about.subscribers).toBe(123)

    const suggestions = await svc.searchSubreddits('rust')
    expect(suggestions[0]?.name).toBe('rust')

    expect(requestedUrls.some((u) => u.startsWith('https://www.reddit.com/r/rust/comments/abc123'))).toBe(true)
    expect(requestedUrls.some((u) => u.startsWith('https://www.reddit.com/message/inbox/'))).toBe(true)
    expect(requestedUrls.some((u) => u.startsWith('https://www.reddit.com/user/alice/overview.json'))).toBe(true)
    expect(requestedUrls.some((u) => u.startsWith('https://www.reddit.com/r/rust/about.json'))).toBe(true)
    expect(requestedUrls.some((u) => u.startsWith('https://www.reddit.com/api/subreddit_autocomplete_v2.json'))).toBe(true)
  })

  it('applies flair filter to scoped subreddit search in both JSON and HTML URLs', async () => {
    const requestedUrls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url)
      if (url.includes('.json')) {
        return new Response('', { status: 403 })
      }
      return htmlRes('<div id="siteTable"></div>', url)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    await svc.fetchFeed({
      section: null,
      subreddit: 'rust',
      flair: 'Release',
      query: 'async',
      sort: 'new'
    })

    expect(requestedUrls[0]).toContain(
      `q=${encodeURIComponent('async flair:"Release"')}&restrict_sr=1&sort=new`
    )
    expect(requestedUrls[1]).toContain(
      `https://www.reddit.com/r/rust/search.json?q=${encodeURIComponent('async flair:"Release"')}&restrict_sr=1&sort=new`
    )
    expect(requestedUrls[2]).toContain(
      `/r/rust/search/?q=${encodeURIComponent('async flair:"Release"')}&restrict_sr=1&sort=new`
    )
  })

  it('caches fetchSubredditAbout, deduplicates concurrent requests, and invalidates on setSubscription', async () => {
    let aboutCalls = 0
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return jsonRes({ data: { name: 'alice', modhash: 'uh1' } }, url)
      }
      if (url.includes('/r/rust/about.json')) {
        aboutCalls += 1
        return jsonRes({ data: { display_name: 'rust', subscribers: 1000 } }, url)
      }
      if (url.includes('/api/subscribe')) {
        return jsonRes({ json: { errors: [] } }, url)
      }
      return jsonRes({}, url)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const [a, b] = await Promise.all([
      svc.fetchSubredditAbout('rust'),
      svc.fetchSubredditAbout('r/Rust')
    ])
    expect(a.subscribers).toBe(1000)
    expect(b.subscribers).toBe(1000)
    expect(aboutCalls).toBe(1)

    const c = await svc.fetchSubredditAbout('rust')
    expect(c.subscribers).toBe(1000)
    expect(aboutCalls).toBe(1)

    await svc.setSubscription('rust', true)
    await svc.fetchSubredditAbout('rust')
    expect(aboutCalls).toBe(2)
  })

  it('requests limit=50 for Saved section feeds', async () => {
    const requestedUrls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url)
      return jsonRes({ data: { children: [], after: null } }, url)
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    await svc.fetchFeed({
      section: 'saved',
      subreddit: null,
      query: null,
      sort: 'best',
      username: 'alice'
    })
    expect(requestedUrls[0]).toBe(
      'https://old.reddit.com/user/alice/saved/.json?limit=50&raw_json=1'
    )
  })

  it('stops fetchThread on HTTP 429 with x-ratelimit-reset after 1 call', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response('', {
        status: 429,
        headers: { 'x-ratelimit-reset': '120' }
      })
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    await expect(svc.fetchThread('/r/rust/comments/abc123/test/', 'confidence')).rejects.toThrow(
      'Reddit rate limit reached (HTTP 429) while loading thread. Wait about 120s and click Retry.'
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stops fetchAccount on HTTP 429 with Retry-After after 1 call', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response('', {
        status: 429,
        headers: { 'Retry-After': '60' }
      })
    })

    const svc = new RedditService({ fetch: fetchMock } as unknown as Session, 'Mozilla/5.0')
    const res = await svc.fetchAccount()
    expect(res).toEqual({
      account: { loggedIn: false, username: null, unreadCount: 0, subreddits: [] },
      modhash: null,
      authRequired: false,
      transientError: true
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
