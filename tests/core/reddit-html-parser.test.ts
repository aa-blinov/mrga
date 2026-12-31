import { describe, expect, it } from 'vitest'
import { parseOldRedditHtmlFeed } from '@core/reddit-html-parser'

describe('reddit-html-parser', () => {
  it('parses old.reddit.com siteTable posts, skips promoted ads, and extracts next cursor', () => {
    const html = `
      <div id="siteTable">
        <div class="thing id-t3_ad1 link promoted" data-fullname="t3_ad1">
          <p class="title"><a class="title" href="https://ads.example">Sponsored</a></p>
        </div>
        <div
          class="thing id-t3_abc123 link self"
          data-fullname="t3_abc123"
          data-subreddit="programming"
          data-author="alice"
          data-domain="self.programming"
          data-permalink="/r/programming/comments/abc123/rust_ipc/"
          data-url="/r/programming/comments/abc123/rust_ipc/"
          data-score="412"
          data-comments-count="58"
          data-timestamp="1700000000000"
        >
          <p class="title"><a class="title" href="/r/programming/comments/abc123/rust_ipc/">Zero-copy &amp; fast IPC</a></p>
        </div>
        <div
          class="thing id-t3_img99 link"
          data-fullname="t3_img99"
          data-subreddit="design"
          data-author="bob"
          data-domain="i.redd.it"
          data-permalink="/r/design/comments/img99/grid/"
          data-url="https://i.redd.it/grid.png"
          data-score="1205"
          data-comments-count="91"
          data-timestamp="1700003600000"
        >
          <a class="thumbnail"><img src="https://b.thumbs.redditmedia.com/grid.jpg" /></a>
          <p class="title"><a class="title" href="https://i.redd.it/grid.png">Swiss grid poster</a></p>
        </div>
      </div>
      <span class="nextprev">
        <a rel="nofollow next" href="https://old.reddit.com/hot/?count=25&amp;after=t3_img99">next &rsaquo;</a>
      </span>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.sourceTitle).toBe('Home')
    expect(result.after).toBe('t3_img99')
    expect(result.items).toHaveLength(2)

    expect(result.items[0]).toMatchObject({
      id: 'abc123',
      fullname: 't3_abc123',
      title: 'Zero-copy & fast IPC',
      subreddit: 'programming',
      author: 'alice',
      score: 412,
      numComments: 58,
      createdUtc: 1700000000,
      isSelf: true,
      thumbnailUrl: null
    })

    expect(result.items[1]).toMatchObject({
      id: 'img99',
      subreddit: 'design',
      score: 1205,
      numComments: 91,
      thumbnailUrl: 'https://b.thumbs.redditmedia.com/grid.jpg',
      media: { kind: 'image', url: 'https://i.redd.it/grid.png' }
    })
  })

  it('parses old.reddit.com search result items', () => {
    const html = `
      <div class="search-result-group">
        <div class="search-result search-result-link" data-fullname="t3_srch1">
          <a class="search-title may-blank" href="https://old.reddit.com/r/sqlite/comments/srch1/wal_mode/">SQLite WAL Mode</a>
          <a class="search-subreddit-link" href="/r/sqlite/">r/sqlite</a>
          <a class="author" href="/user/dbdev">dbdev</a>
          <span class="search-score">73 points</span>
          <a class="search-comments" href="https://old.reddit.com/r/sqlite/comments/srch1/wal_mode/">19 comments</a>
        </div>
      </div>
    `

    const res = parseOldRedditHtmlFeed(html, 'Search: sqlite')
    expect(res.items).toHaveLength(1)
    expect(res.items[0]).toMatchObject({
      id: 'srch1',
      title: 'SQLite WAL Mode',
      subreddit: 'sqlite',
      author: 'dbdev',
      score: 73,
      numComments: 19,
      permalink: '/r/sqlite/comments/srch1/wal_mode/'
    })
  })
})
