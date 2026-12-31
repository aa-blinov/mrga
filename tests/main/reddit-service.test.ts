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
})
