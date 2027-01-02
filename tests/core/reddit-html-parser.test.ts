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

  it('parses real old.reddit.com search markup where href precedes class, plus timestamp and thumbnail', () => {
    const html = `
      <div class="contents">
        <div class=" search-result search-result-link has-thumbnail no-linkflair " data-fullname="t3_1y7f1x9">
          <a href="/r/sqlite/comments/1y7f1x9/how_wal_mode_works_in_sqlite/" class="may-blank thumbnail "><img src="//external-preview.redd.it/thumb.png?width=140&amp;auto=webp" width='70' height='33' alt=""></a>
          <div>
            <header class="search-result-header"><a href="https://old.reddit.com/r/sqlite/comments/1y7f1x9/how_wal_mode_works_in_sqlite/" class="search-title may-blank" >How WAL mode works in SQLite</a></header>
            <div class="search-result-meta">
              <span class="search-score">7 points</span>
              <a href="https://old.reddit.com/r/sqlite/comments/1y7f1x9/how_wal_mode_works_in_sqlite/" class="search-comments may-blank" >0 comments</a>
              <span class="search-time">submitted <time datetime="2026-11-28T06:20:24+00:00">1 month ago</time></span>
              <span class="search-author">by <a href="https://old.reddit.com/user/swe129" class="author may-blank" >swe129</a></span>
              <span>to <a href="https://old.reddit.com/r/sqlite/" class="search-subreddit-link may-blank" >r/sqlite</a></span>
            </div>
          </div>
        </div>
      </div>
    `

    const res = parseOldRedditHtmlFeed(html, 'Search: sqlite wal mode')
    expect(res.items).toHaveLength(1)
    expect(res.items[0]).toMatchObject({
      id: '1y7f1x9',
      fullname: 't3_1y7f1x9',
      title: 'How WAL mode works in SQLite',
      subreddit: 'sqlite',
      author: 'swe129',
      score: 7,
      numComments: 0,
      permalink: '/r/sqlite/comments/1y7f1x9/how_wal_mode_works_in_sqlite/',
      thumbnailUrl: 'https://external-preview.redd.it/thumb.png?width=140&auto=webp',
      createdUtc: Math.floor(Date.parse('2026-11-28T06:20:24+00:00') / 1000)
    })
  })

  it('extracts next cursor when href precedes rel on old.reddit.com pagination links', () => {
    const html = `
      <div id="siteTable">
        <div
          class="thing id-t3_hot1 link"
          data-fullname="t3_hot1"
          data-subreddit="news"
          data-author="alice"
          data-domain="example.com"
          data-permalink="/r/news/comments/hot1/item/"
          data-url="https://example.com/item"
          data-score="10"
          data-comments-count="2"
          data-timestamp="1700000000000"
        >
          <p class="title"><a class="title" href="https://example.com/item">Hot item</a></p>
        </div>
      </div>
      <span class="nextprev">
        <a href="https://old.reddit.com/hot/?count=25&amp;after=t3_next42" rel="nofollow next">next &rsaquo;</a>
      </span>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.after).toBe('t3_next42')
  })

  it('resolves v.redd.it and redgifs video links during HTML fallback parsing', () => {
    const html = `
      <div id="siteTable">
        <div
          class="thing id-t3_vid1 link"
          data-fullname="t3_vid1"
          data-subreddit="Pikabu"
          data-author="alice"
          data-domain="v.redd.it"
          data-permalink="/r/Pikabu/comments/vid1/clip/"
          data-url="https://v.redd.it/7nd4cynzayai1"
          data-score="35"
          data-comments-count="7"
          data-timestamp="1700000000000"
        >
          <a class="thumbnail"><img src="https://external-preview.redd.it/poster.png" /></a>
          <div data-seek="https://v.redd.it/7nd4cynzayai1/CMAF_96.mp4" data-fallback="https://v.redd.it/7nd4cynzayai1/CMAF_720.mp4?source=fallback"></div>
          <p class="title"><a class="title" href="https://v.redd.it/7nd4cynzayai1">Clip</a></p>
        </div>
        <div
          class="thing id-t3_rg1 link"
          data-fullname="t3_rg1"
          data-subreddit="gifs"
          data-author="bob"
          data-domain="redgifs.com"
          data-permalink="/r/gifs/comments/rg1/loop/"
          data-url="https://www.redgifs.com/watch/coolcatloop"
          data-score="12"
          data-comments-count="1"
          data-timestamp="1700000000000"
        >
          <a class="thumbnail"><img src="https://external-preview.redd.it/rg.jpg" /></a>
          <p class="title"><a class="title" href="https://www.redgifs.com/watch/coolcatloop">Loop</a></p>
        </div>
      </div>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.items[0].media).toMatchObject({
      kind: 'video',
      url: 'https://v.redd.it/7nd4cynzayai1/CMAF_720.mp4?source=fallback',
      hasAudio: true,
      posterUrl: 'https://external-preview.redd.it/poster.png'
    })
    if (result.items[0].media.kind === 'video') {
      expect(result.items[0].media.audioUrls).toContain(
        'https://v.redd.it/7nd4cynzayai1/CMAF_AUDIO_128.mp4'
      )
    }
    expect(result.items[1].media).toMatchObject({
      kind: 'video',
      redgifsSlug: 'coolcatloop',
      posterUrl: 'https://external-preview.redd.it/rg.jpg'
    })
  })

  it('ignores 96p seek previews and falls back to CMAF_360.mp4 for v.redd.it HTML posts', () => {
    const html = `
      <div id="siteTable">
        <div
          class="thing id-t3_vid96 link"
          data-fullname="t3_vid96"
          data-subreddit="vibecoding"
          data-author="alice"
          data-domain="v.redd.it"
          data-permalink="/r/vibecoding/comments/vid96/clip/"
          data-url="https://v.redd.it/abc96xyz"
          data-score="440"
          data-comments-count="107"
          data-timestamp="1700000000000"
        >
          <a class="thumbnail"><img src="https://b.thumbs.redditmedia.com/tiny.jpg" /></a>
          <div data-seek="https://v.redd.it/abc96xyz/CMAF_96.mp4"></div>
          <p class="title"><a class="title" href="https://v.redd.it/abc96xyz">Low seek only</a></p>
        </div>
      </div>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.items[0].media).toMatchObject({
      kind: 'video',
      url: 'https://v.redd.it/abc96xyz/CMAF_360.mp4',
      hasAudio: true,
      posterUrl: 'https://b.thumbs.redditmedia.com/tiny.jpg'
    })
  })

  it('does not double-decode &amp;lt;, handles invalid after percent-encoding, and scopes thumbnail regex', () => {
    const html = `
      <div id="siteTable">
        <div
          class="thing id-t3_ent1 link"
          data-fullname="t3_ent1"
          data-subreddit="programming"
          data-author="bob"
          data-domain="self.programming"
          data-permalink="/r/programming/comments/ent1/test/"
          data-url="https://old.reddit.com/r/programming/comments/ent1/test/"
          data-score="5"
          data-comments-count="1"
          data-timestamp="1700000000000"
        >
          <a class="thumbnail self" href="/r/programming/comments/ent1/test/"></a>
          <p class="title"><a class="title" href="/r/programming/comments/ent1/test/">&amp;lt;tag&amp;gt; &#x1F600;</a></p>
          <div class="award"><img src="https://example.com/not-a-thumb.png" /></div>
        </div>
      </div>
      <span class="nextprev">
        <a href="https://old.reddit.com/hot/?after=bad%E0%A4%A" rel="nofollow next">next &rsaquo;</a>
      </span>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.items[0].title).toBe('&lt;tag&gt; \u{1F600}')
    expect(result.items[0].thumbnailUrl).toBeNull()
    expect(result.after).toBe('bad%E0%A4%A')
  })

  it('does not match data-href or data-rel when extracting pagination cursor', () => {
    const html = `
      <div id="siteTable">
        <div
          class="thing id-t3_ok1 link"
          data-class="ignored"
          data-fullname="t3_ok1"
          data-subreddit="news"
          data-author="alice"
          data-domain="example.com"
          data-permalink="/r/news/comments/ok1/item/"
          data-url="https://example.com/item"
          data-score="1"
          data-comments-count="0"
          data-timestamp="1700000000000"
        >
          <p class="title"><a class="title" href="https://example.com/item">Ok</a></p>
        </div>
      </div>
      <span class="nextprev">
        <a data-href="https://old.reddit.com/hot/?after=t3_wrong" rel="next" href="https://old.reddit.com/hot/?after=t3_right">next &rsaquo;</a>
      </span>
    `

    const result = parseOldRedditHtmlFeed(html, 'Home')
    expect(result.items).toHaveLength(1)
    expect(result.after).toBe('t3_right')
  })
})
