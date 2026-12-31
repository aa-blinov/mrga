import { describe, expect, it, vi } from 'vitest'
import {
  cleanupRedditDom,
  enhanceCommentTree,
  extractAccountState,
  handleRedditKeydown,
  shouldEnhanceUrl,
  wireFeedInteractions
} from '@core/reddit-dom'

function parseDoc(html: string): Document {
  document.body.innerHTML = html
  return document
}

describe('reddit-dom', () => {
  describe('extractAccountState', () => {
    it('extracts logged-in username, unread count, and sorted unique subreddits', () => {
      const doc = parseDoc(`
        <div id="header-bottom-right">
          <span class="user"><a href="https://old.reddit.com/user/alice/">alice</a></span>
          <a id="mail" class="havemail" href="/message/inbox/"></a>
          <a class="message-count">4</a>
        </div>
        <ul class="sr-bar">
          <li><a class="choice" href="https://old.reddit.com/r/technology/">technology</a></li>
          <li><a class="choice" href="https://old.reddit.com/r/Design/">Design</a></li>
          <li><a class="choice" href="https://old.reddit.com/r/popular/">popular</a></li>
          <li><a class="choice" href="https://old.reddit.com/r/all/">all</a></li>
          <li><a class="choice" href="https://old.reddit.com/r/design/">design</a></li>
        </ul>
      `)

      expect(extractAccountState(doc)).toEqual({
        loggedIn: true,
        username: 'alice',
        unreadCount: 4,
        subreddits: ['design', 'technology']
      })
    })

    it('detects logged-out state cleanly', () => {
      const doc = parseDoc(`
        <div id="header-bottom-right">
          <span class="user">Want to join? <a class="login-required" href="/login">Log in</a></span>
        </div>
      `)

      expect(extractAccountState(doc)).toEqual({
        loggedIn: false,
        username: null,
        unreadCount: 0,
        subreddits: []
      })
    })
  })

  describe('cleanupRedditDom', () => {
    it('removes promoted posts, banners, footer, debuginfo, and redesign optin', () => {
      const doc = parseDoc(`
        <div id="header"></div>
        <div class="side"></div>
        <div class="redesign-beta-optin"></div>
        <div class="infobar newsletterbar"></div>
        <div class="premium-banner"></div>
        <div id="siteTable">
          <div class="thing link promoted">Ad 1</div>
          <div class="thing link promotedlink">Ad 2</div>
          <div class="thing link real-post">Real Post</div>
        </div>
        <div class="footer-parent"></div>
        <div class="debuginfo"></div>
      `)

      cleanupRedditDom(doc, 'feed')

      expect(doc.querySelector('.promoted')).toBeNull()
      expect(doc.querySelector('.promotedlink')).toBeNull()
      expect(doc.querySelector('.premium-banner')).toBeNull()
      expect(doc.querySelector('.newsletterbar')).toBeNull()
      expect(doc.querySelector('.footer-parent')).toBeNull()
      expect(doc.querySelector('.debuginfo')).toBeNull()
      expect(doc.querySelector('.redesign-beta-optin')).toBeNull()
      expect(doc.querySelector('.real-post')).not.toBeNull()
      expect(doc.querySelector('#header')).toHaveAttribute('data-mrga-hidden', 'true')
      expect(doc.querySelector('.side')).toHaveAttribute('data-mrga-hidden', 'true')
    })
  })

  describe('wireFeedInteractions', () => {
    it('opens thread on title or comments click and marks active row', () => {
      const doc = parseDoc(`
        <div id="siteTable">
          <div class="thing link" data-fullname="t3_1" data-permalink="/r/design/comments/1/grid/">
            <p class="title">
              <a class="title" href="https://example.com/article">Swiss grids</a>
            </p>
            <ul class="flat-list buttons">
              <li><a class="comments" href="https://old.reddit.com/r/design/comments/1/grid/">42 comments</a></li>
            </ul>
          </div>
          <div class="thing link" data-fullname="t3_2" data-permalink="/r/rust/comments/2/ipc/">
            <p class="title">
              <a class="title" href="https://old.reddit.com/r/rust/comments/2/ipc/">Zero-copy IPC</a>
            </p>
          </div>
        </div>
      `)
      const onOpenThread = vi.fn()
      const onOpenExternal = vi.fn()
      const detach = wireFeedInteractions(doc, { onOpenThread, onOpenExternal })

      const firstTitle = doc.querySelector('.thing[data-fullname="t3_1"] a.title') as HTMLAnchorElement
      firstTitle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

      expect(onOpenThread).toHaveBeenCalledWith(
        'https://old.reddit.com/r/design/comments/1/grid/',
        'Swiss grids'
      )
      expect(doc.querySelector('.thing[data-fullname="t3_1"]')).toHaveClass('mrga-active-post')

      const secondTitle = doc.querySelector('.thing[data-fullname="t3_2"] a.title') as HTMLAnchorElement
      secondTitle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(doc.querySelector('.thing[data-fullname="t3_1"]')).not.toHaveClass('mrga-active-post')
      expect(doc.querySelector('.thing[data-fullname="t3_2"]')).toHaveClass('mrga-active-post')

      detach()
    })

    it('opens external link on Cmd/Ctrl+Click', () => {
      const doc = parseDoc(`
        <div id="siteTable">
          <div class="thing link" data-permalink="/r/design/comments/1/grid/">
            <p class="title">
              <a class="title" href="https://example.com/article">Swiss grids</a>
            </p>
          </div>
        </div>
      `)
      const onOpenThread = vi.fn()
      const onOpenExternal = vi.fn()
      const detach = wireFeedInteractions(doc, { onOpenThread, onOpenExternal })

      const link = doc.querySelector('a.title') as HTMLAnchorElement
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }))

      expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/article')
      expect(onOpenThread).not.toHaveBeenCalled()
      detach()
    })
  })

  describe('enhanceCommentTree', () => {
    it('adds idempotent accessible collapse rail buttons and toggles collapsed state', () => {
      const doc = parseDoc(`
        <div class="commentarea">
          <div class="thing comment noncollapsed">
            <div class="entry">
              <p class="tagline"><a class="author submitter">op_user</a></p>
            </div>
          </div>
        </div>
      `)

      enhanceCommentTree(doc)
      enhanceCommentTree(doc)

      const rails = doc.querySelectorAll('button.mrga-thread-rail')
      expect(rails).toHaveLength(1)

      const rail = rails[0] as HTMLButtonElement
      const comment = doc.querySelector('.comment') as HTMLElement
      expect(rail).toHaveAttribute('aria-expanded', 'true')
      expect(rail).toHaveAttribute('aria-label', 'Collapse thread')
      expect(doc.querySelector('.submitter')).toHaveAttribute('data-mrga-op', 'true')

      rail.click()
      expect(comment).toHaveClass('collapsed')
      expect(comment).not.toHaveClass('noncollapsed')
      expect(rail).toHaveAttribute('aria-expanded', 'false')
      expect(rail).toHaveAttribute('aria-label', 'Expand thread')

      rail.click()
      expect(comment).toHaveClass('noncollapsed')
      expect(comment).not.toHaveClass('collapsed')
      expect(rail).toHaveAttribute('aria-expanded', 'true')
    })
  })

  describe('handleRedditKeydown', () => {
    function makeFeedDoc(): Document {
      return parseDoc(`
        <div id="siteTable">
          <div class="thing link" data-fullname="t3_1" data-permalink="/r/design/comments/1/one/">
            <div class="arrow up" role="button"></div>
            <div class="arrow down" role="button"></div>
            <div class="expando-button"></div>
            <a class="title" href="/r/design/comments/1/one/">Post One</a>
            <li class="link-save-button"><a href="#">save</a></li>
          </div>
          <div class="thing link" data-fullname="t3_2" data-permalink="/r/rust/comments/2/two/">
            <div class="arrow up" role="button"></div>
            <div class="arrow down" role="button"></div>
            <a class="title" href="/r/rust/comments/2/two/">Post Two</a>
          </div>
        </div>
        <input id="search" type="text" />
      `)
    }

    it('navigates posts with j/k and opens selected post with Enter or o', () => {
      const doc = makeFeedDoc()
      const callbacks = {
        onOpenThread: vi.fn(),
        onOpenQuickSwitcher: vi.fn(),
        onOpenShortcuts: vi.fn(),
        onCloseOrBack: vi.fn()
      }

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'j' }), doc, 'feed', callbacks)
      expect(doc.querySelector('[data-fullname="t3_1"]')).toHaveClass('mrga-kb-selected')

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'j' }), doc, 'feed', callbacks)
      expect(doc.querySelector('[data-fullname="t3_2"]')).toHaveClass('mrga-kb-selected')

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'k' }), doc, 'feed', callbacks)
      expect(doc.querySelector('[data-fullname="t3_1"]')).toHaveClass('mrga-kb-selected')

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'o' }), doc, 'feed', callbacks)
      expect(callbacks.onOpenThread).toHaveBeenCalledWith(
        'https://old.reddit.com/r/design/comments/1/one/',
        'Post One'
      )
    })

    it('clicks upvote, downvote, save, and expando via u/d/s/x', () => {
      const doc = makeFeedDoc()
      const up = vi.fn()
      const down = vi.fn()
      const save = vi.fn()
      const expando = vi.fn()
      doc.querySelector('.arrow.up')!.addEventListener('click', up)
      doc.querySelector('.arrow.down')!.addEventListener('click', down)
      doc.querySelector('.link-save-button a')!.addEventListener('click', save)
      doc.querySelector('.expando-button')!.addEventListener('click', expando)

      const callbacks = {
        onOpenThread: vi.fn(),
        onOpenQuickSwitcher: vi.fn(),
        onOpenShortcuts: vi.fn(),
        onCloseOrBack: vi.fn()
      }

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'j' }), doc, 'feed', callbacks)
      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'u' }), doc, 'feed', callbacks)
      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'd' }), doc, 'feed', callbacks)
      handleRedditKeydown(new KeyboardEvent('keydown', { key: 's' }), doc, 'feed', callbacks)
      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'x' }), doc, 'feed', callbacks)

      expect(up).toHaveBeenCalledTimes(1)
      expect(down).toHaveBeenCalledTimes(1)
      expect(save).toHaveBeenCalledTimes(1)
      expect(expando).toHaveBeenCalledTimes(1)
    })

    it('triggers quick switcher, shortcuts, and escape callbacks', () => {
      const doc = makeFeedDoc()
      const callbacks = {
        onOpenThread: vi.fn(),
        onOpenQuickSwitcher: vi.fn(),
        onOpenShortcuts: vi.fn(),
        onCloseOrBack: vi.fn()
      }

      handleRedditKeydown(new KeyboardEvent('keydown', { key: '/' }), doc, 'feed', callbacks)
      handleRedditKeydown(
        new KeyboardEvent('keydown', { key: 'k', metaKey: true }),
        doc,
        'feed',
        callbacks
      )
      handleRedditKeydown(new KeyboardEvent('keydown', { key: '?' }), doc, 'feed', callbacks)
      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'Escape' }), doc, 'feed', callbacks)

      expect(callbacks.onOpenQuickSwitcher).toHaveBeenCalledTimes(2)
      expect(callbacks.onOpenShortcuts).toHaveBeenCalledTimes(1)
      expect(callbacks.onCloseOrBack).toHaveBeenCalledTimes(1)
    })

    it('ignores single-letter shortcuts while typing inside an input', () => {
      const doc = makeFeedDoc()
      const input = doc.querySelector('#search') as HTMLInputElement
      const callbacks = {
        onOpenThread: vi.fn(),
        onOpenQuickSwitcher: vi.fn(),
        onOpenShortcuts: vi.fn(),
        onCloseOrBack: vi.fn()
      }
      const event = new KeyboardEvent('keydown', { key: 'j', bubbles: true })
      Object.defineProperty(event, 'target', { value: input })

      const handled = handleRedditKeydown(event, doc, 'feed', callbacks)
      expect(handled).toBe(false)
      expect(doc.querySelector('.mrga-kb-selected')).toBeNull()
    })
  })

  describe('shouldEnhanceUrl', () => {
    it('returns true only for feed and thread pages and false for auth or modern-only routes', () => {
      expect(shouldEnhanceUrl('https://old.reddit.com/')).toBe(true)
      expect(shouldEnhanceUrl('https://www.reddit.com/r/programming/')).toBe(true)
      expect(shouldEnhanceUrl('https://www.reddit.com/r/rust/comments/abc/title/')).toBe(true)
      expect(shouldEnhanceUrl('https://old.reddit.com/login/?reason=lor2')).toBe(false)
      expect(shouldEnhanceUrl('https://www.reddit.com/login/')).toBe(false)
      expect(shouldEnhanceUrl('https://www.reddit.com/register/')).toBe(false)
      expect(shouldEnhanceUrl('https://www.reddit.com/chat')).toBe(false)
      expect(shouldEnhanceUrl('https://www.reddit.com/settings/privacy')).toBe(false)
      expect(shouldEnhanceUrl('https://i.redd.it/photo.jpg')).toBe(false)
    })
  })

  describe('Shreddit logged-out fallback support', () => {
    it('removes Shreddit ads and hides duplicate chrome', () => {
      const doc = parseDoc(`
        <reddit-header-large></reddit-header-large>
        <div id="left-sidebar-container"></div>
        <div id="right-sidebar-container"></div>
        <aside aria-label="Related communities"></aside>
        <shreddit-ad-post>Ad</shreddit-ad-post>
        <shreddit-comments-page-ad>Ad</shreddit-comments-page-ad>
        <shreddit-feed-ad>Ad</shreddit-feed-ad>
        <shreddit-post promoted="true" permalink="/r/ads/comments/1/ad/"></shreddit-post>
        <shreddit-post id="real" permalink="/r/rust/comments/2/real/" post-title="Real Rust post"></shreddit-post>
      `)

      cleanupRedditDom(doc, 'feed')

      expect(doc.querySelector('shreddit-ad-post')).toBeNull()
      expect(doc.querySelector('shreddit-comments-page-ad')).toBeNull()
      expect(doc.querySelector('shreddit-feed-ad')).toBeNull()
      expect(doc.querySelector('shreddit-post[promoted]')).toBeNull()
      expect(doc.querySelector('#real')).not.toBeNull()
      expect(doc.querySelector('reddit-header-large')).toHaveAttribute('data-mrga-hidden', 'true')
      expect(doc.querySelector('#left-sidebar-container')).toHaveAttribute('data-mrga-hidden', 'true')
      expect(doc.querySelector('#right-sidebar-container')).toHaveAttribute('data-mrga-hidden', 'true')
      expect(doc.querySelector('aside[aria-label="Related communities"]')).toHaveAttribute(
        'data-mrga-hidden',
        'true'
      )
    })

    it('opens Shreddit post thread on title click without hijacking buttons or credit-bar links', () => {
      const doc = parseDoc(`
        <shreddit-post permalink="/r/rust/comments/abc/hello/" post-title="Hello Rust">
          <div slot="credit-bar">
            <a href="/r/rust/">r/rust</a>
            <button type="button" id="join-btn">Join</button>
          </div>
          <a slot="title" href="/r/rust/comments/abc/hello/">Hello Rust</a>
        </shreddit-post>
      `)
      const onOpenThread = vi.fn()
      const onOpenExternal = vi.fn()
      const detach = wireFeedInteractions(doc, { onOpenThread, onOpenExternal })

      const subLink = doc.querySelector('[slot="credit-bar"] a') as HTMLAnchorElement
      subLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(onOpenThread).not.toHaveBeenCalled()

      const joinBtn = doc.querySelector('#join-btn') as HTMLButtonElement
      joinBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(onOpenThread).not.toHaveBeenCalled()

      const title = doc.querySelector('a[slot="title"]') as HTMLAnchorElement
      title.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(onOpenThread).toHaveBeenCalledWith(
        'https://www.reddit.com/r/rust/comments/abc/hello/',
        'Hello Rust'
      )
      expect(doc.querySelector('shreddit-post')).toHaveClass('mrga-active-post')

      detach()
    })

    it('supports j/k/o keyboard navigation across shreddit-post items', () => {
      const doc = parseDoc(`
        <shreddit-post id="p1" permalink="/r/rust/comments/1/one/" post-title="Post One"></shreddit-post>
        <shreddit-post id="p2" permalink="/r/design/comments/2/two/" post-title="Post Two"></shreddit-post>
      `)
      const callbacks = {
        onOpenThread: vi.fn(),
        onOpenQuickSwitcher: vi.fn(),
        onOpenShortcuts: vi.fn(),
        onCloseOrBack: vi.fn()
      }

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'j' }), doc, 'feed', callbacks)
      expect(doc.querySelector('#p1')).toHaveClass('mrga-kb-selected')

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'j' }), doc, 'feed', callbacks)
      expect(doc.querySelector('#p2')).toHaveClass('mrga-kb-selected')

      handleRedditKeydown(new KeyboardEvent('keydown', { key: 'o' }), doc, 'feed', callbacks)
      expect(callbacks.onOpenThread).toHaveBeenCalledWith(
        'https://www.reddit.com/r/design/comments/2/two/',
        'Post Two'
      )
    })
  })
})
