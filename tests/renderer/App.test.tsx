import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@core/settings-store'
import { App } from '../../src/renderer/src/App'
import type { MrgaBridge, ShellStateSnapshot } from '../../src/shared/ipc'

function createTransientSnapshot(): ShellStateSnapshot {
  return {
    settings: DEFAULT_SETTINGS,
    account: { loggedIn: false, username: null, unreadCount: 0, subreddits: [] },
    accountLoading: false,
    activeSection: 'home',
    activeSubreddit: null,
    activeFlair: null,
    activeCustomFeed: null,
    activeQuery: null,
    activeUser: null,
    activeUserTab: 'overview',
    feedSort: 'best',
    feedTimeRange: 'week',
    feedUrl: 'https://old.reddit.com/best/',
    thread: { url: null, title: '', status: 'empty', errorMessage: null },
    focusMode: false,
    modernOverlayUrl: null,
    shellOverlayOpen: false,
    authRequired: false,
    signingIn: false,
    isNarrow: false,
    platform: 'darwin',
    updateInfo: null
  }
}

describe('App cold-start transient error recovery', () => {
  afterEach(() => {
    delete (window as unknown as { mrga?: MrgaBridge }).mrga
    vi.restoreAllMocks()
  })

  it('fetches feed and offers Retry instead of empty state when loggedIn is false after a transient error', async () => {
    const user = userEvent.setup()
    const fetchFeed = vi
      .fn()
      .mockRejectedValueOnce(new Error('Reddit returned HTTP 429 while loading Home.'))
      .mockResolvedValueOnce({
        items: [],
        after: null,
        sourceTitle: 'Home'
      })
    const refreshFeed = vi.fn()

    const mockBridge = {
      getState: vi.fn().mockResolvedValue(createTransientSnapshot()),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      refreshFeed,
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    render(<App />)

    await waitFor(() => {
      expect(fetchFeed).toHaveBeenCalledTimes(1)
    })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('HTTP 429')
    expect(screen.queryByText('No posts found in this feed.')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => {
      expect(refreshFeed).toHaveBeenCalledTimes(1)
      expect(fetchFeed).toHaveBeenCalledTimes(2)
    })
  })

  it('adds is-solo class to feed pane on narrow viewport and removes it on wide viewport', async () => {
    const origWidth = window.innerWidth
    try {
      const mockBridge = {
        getState: vi.fn().mockResolvedValue(createTransientSnapshot()),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed: vi.fn().mockResolvedValue({ items: [], after: null, sourceTitle: 'Home' }),
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge
      ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

      Object.defineProperty(window, 'innerWidth', { value: 840, configurable: true })
      const { container, unmount } = render(<App />)
      await waitFor(() => {
        expect(container.querySelector('.mrga-split-feed')).not.toBeNull()
      })
      expect(container.querySelector('.mrga-split-feed')).toHaveClass('is-solo')
      unmount()

      Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
      const wide = render(<App />)
      await waitFor(() => {
        expect(wide.container.querySelector('.mrga-split-feed')).not.toBeNull()
      })
      expect(wide.container.querySelector('.mrga-split-feed')).not.toHaveClass('is-solo')
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origWidth, configurable: true })
    }
  })

  it('opens thread permalink in external browser instead of re-fetching inside MRGA', async () => {
    const user = userEvent.setup()
    const samplePost = {
      id: 'p1',
      fullname: 't3_p1',
      title: 'Open in browser test post',
      author: 'alice',
      subreddit: 'rust',
      score: 42,
      numComments: 3,
      createdUtc: Math.floor(Date.now() / 1000) - 3600,
      permalink: '/r/rust/comments/p1/open_in_browser_test/',
      url: 'https://old.reddit.com/r/rust/comments/p1/open_in_browser_test/',
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Body text',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnail: null,
      linkFlairText: null,
      media: { kind: 'none' as const }
    }
    const fetchThread = vi.fn().mockResolvedValue({
      post: samplePost,
      comments: [],
      sort: 'confidence'
    })
    const openExternal = vi.fn().mockResolvedValue(undefined)

    const mockBridge = {
      getState: vi.fn().mockResolvedValue(createTransientSnapshot()),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [samplePost], after: null, sourceTitle: 'Home' }),
      fetchThread,
      openThread: vi.fn(),
      openExternal,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    render(<App />)

    const postBtn = await screen.findByRole('button', { name: 'Open in browser test post' })
    await user.click(postBtn)

    await waitFor(() => {
      expect(fetchThread).toHaveBeenCalledTimes(1)
    })

    const openInBrowserBtn = await screen.findByRole('button', { name: 'Open in browser' })
    await user.click(openInBrowserBtn)

    expect(openExternal).toHaveBeenCalledWith(
      'https://old.reddit.com/r/rust/comments/p1/open_in_browser_test/'
    )
    expect(fetchThread).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate append fetches, preserves prefix order on pagination, and avoids reload when marking read on scroll', async () => {
    const user = userEvent.setup()
    const makePost = (id: string, title: string) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: `/r/rust/comments/${id}/${id}/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/${id}/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Body',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })

    let resolvePage2!: (value: { items: ReturnType<typeof makePost>[]; after: string | null; sourceTitle: string }) => void
    const page2Promise = new Promise<{ items: ReturnType<typeof makePost>[]; after: string | null; sourceTitle: string }>(
      (resolve) => {
        resolvePage2 = resolve
      }
    )

    const fetchFeed = vi.fn().mockImplementation((req?: { after?: string | null }) => {
      if (!req?.after) {
        return Promise.resolve({
          items: [makePost('a', 'Post A'), makePost('b', 'Post B')],
          after: 't3_b',
          sourceTitle: 'Home'
        })
      }
      return page2Promise
    })
    const updateSettings = vi.fn()

    const mockBridge = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        settings: { ...DEFAULT_SETTINGS, markReadOnScroll: true, hideReadPosts: true }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      refreshFeed: vi.fn(),
      updateSettings,
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    const { container } = render(<App />)
    await screen.findByRole('button', { name: 'Post A' })
    expect(fetchFeed).toHaveBeenCalledTimes(1)

    const loadMoreBtn = screen.getByRole('button', { name: 'Load more' })
    await user.click(loadMoreBtn)
    await user.click(loadMoreBtn)
    expect(fetchFeed).toHaveBeenCalledTimes(2)
    expect(fetchFeed).toHaveBeenLastCalledWith(expect.objectContaining({ after: 't3_b' }))

    // Repeat 'b' in page 2 to verify dedupe and strict prefix order
    resolvePage2({
      items: [makePost('b', 'Post B duplicate'), makePost('c', 'Post C')],
      after: null,
      sourceTitle: 'Home'
    })

    await screen.findByRole('button', { name: 'Post C' })
    const orderedIds = Array.from(container.querySelectorAll('.mrga-post-row')).map((el) =>
      el.getAttribute('data-post-id')
    )
    expect(orderedIds).toEqual(['a', 'b', 'c'])
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()

    // Scrolling past post 'a' marks it read without reloading the feed or removing it mid-scroll
    const scroller = container.querySelector('.mrga-feed-scroll') as HTMLElement
    const rowA = container.querySelector('.mrga-post-row[data-post-id="a"]') as HTMLElement
    Object.defineProperty(scroller, 'getBoundingClientRect', {
      value: () => ({ top: 100, bottom: 500, left: 0, right: 600, width: 600, height: 400 })
    })
    Object.defineProperty(rowA, 'getBoundingClientRect', {
      value: () => ({ top: 0, bottom: 80, left: 0, right: 600, width: 600, height: 80 })
    })
    const origRaf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => {
      cb(0)
      return 1
    }
    try {
      scroller.dispatchEvent(new Event('scroll'))
    } finally {
      window.requestAnimationFrame = origRaf
    }

    await waitFor(() => {
      expect(updateSettings).toHaveBeenCalledWith({ readPostIds: ['a'] })
    })
    const idsAfterScroll = Array.from(container.querySelectorAll('.mrga-post-row')).map((el) =>
      el.getAttribute('data-post-id')
    )
    expect(idsAfterScroll).toEqual(['a', 'b', 'c'])
    expect(fetchFeed).toHaveBeenCalledTimes(2)
  })

  it('dedupes rapid refresh triggers and clears session read posts only after refresh succeeds', async () => {
    const user = userEvent.setup()
    const makePost = (id: string, title: string) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: `/r/rust/comments/${id}/${id}/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/${id}/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Body',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })

    const fetchFeed = vi
      .fn()
      .mockResolvedValueOnce({
        items: [makePost('p1', 'First post'), makePost('p2', 'Second post')],
        after: null,
        sourceTitle: 'Home'
      })
      .mockRejectedValueOnce(new Error('HTTP 429'))
      .mockResolvedValueOnce({
        items: [makePost('p1', 'First post'), makePost('p2', 'Second post')],
        after: null,
        sourceTitle: 'Home'
      })

    const mockBridge = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] },
        settings: { ...DEFAULT_SETTINGS, hideReadPosts: true }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      fetchThread: vi.fn().mockResolvedValue({
        post: makePost('p1', 'First post'),
        comments: [],
        sort: 'confidence'
      }),
      openThread: vi.fn(),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    const { container } = render(<App />)
    const firstBtn = await screen.findByRole('button', { name: 'First post' })
    await user.click(firstBtn)

    // First post is marked read and remains visible during the current session
    expect(container.querySelector('.mrga-post-row[data-post-id="p1"]')).toHaveClass('is-read')

    const refreshBtn = screen.getByRole('button', { name: 'Refresh feed' })
    await user.click(refreshBtn)
    await user.click(refreshBtn) // second click within 150ms must be deduped
    await screen.findByRole('alert')
    expect(fetchFeed).toHaveBeenCalledTimes(2)

    await new Promise((resolve) => setTimeout(resolve, 180))
    await user.click(screen.getByRole('button', { name: 'Refresh feed' }))

    await waitFor(() => {
      expect(fetchFeed).toHaveBeenCalledTimes(3)
      expect(container.querySelector('.mrga-post-row[data-post-id="p1"]')).toBeNull()
      expect(container.querySelector('.mrga-post-row[data-post-id="p2"]')).not.toBeNull()
    })
  })

  it('batches hide and unhide API calls when sweeping read posts and undoing', async () => {
    const user = userEvent.setup()
    const makePost = (id: string, title: string) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: `/r/rust/comments/${id}/${id}/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/${id}/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Body',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })
    const hidePost = vi.fn().mockResolvedValue({ ok: true })
    const mockBridge = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] },
        settings: { ...DEFAULT_SETTINGS, readPostIds: ['p1', 'p2'] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({
        items: [makePost('p1', 'Read one'), makePost('p2', 'Read two'), makePost('p3', 'Unread three')],
        after: null,
        sourceTitle: 'Home'
      }),
      hidePost,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    const { container } = render(<App />)
    await screen.findByRole('button', { name: 'Read one' })

    await user.click(screen.getByRole('button', { name: 'Hide read posts' }))
    await waitFor(() => {
      expect(hidePost).toHaveBeenCalledTimes(1)
      expect(hidePost).toHaveBeenCalledWith('t3_p1,t3_p2', true)
    })
    expect(container.querySelectorAll('.mrga-post-row')).toHaveLength(1)

    await user.click(await screen.findByRole('button', { name: /^Undo\b/i }))
    await waitFor(() => {
      expect(hidePost).toHaveBeenCalledTimes(2)
      expect(hidePost).toHaveBeenLastCalledWith('t3_p1,t3_p2', false)
    })
    expect(container.querySelectorAll('.mrga-post-row')).toHaveLength(3)
  })

  it('triggers loading the next page when pressing j near or at the bottom of the feed', async () => {
    const user = userEvent.setup()
    const makePost = (id: string, title: string) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: `/r/rust/comments/${id}/${id}/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/${id}/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Body',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })

    let resolvePage2!: (value: {
      items: ReturnType<typeof makePost>[]
      after: string | null
      sourceTitle: string
    }) => void
    const page2Promise = new Promise<{
      items: ReturnType<typeof makePost>[]
      after: string | null
      sourceTitle: string
    }>((resolve) => {
      resolvePage2 = resolve
    })

    const fetchFeed = vi.fn().mockImplementation((req?: { after?: string | null }) => {
      if (!req?.after) {
        return Promise.resolve({
          items: [
            makePost('a', 'Post A'),
            makePost('b', 'Post B'),
            makePost('c', 'Post C')
          ],
          after: 't3_c',
          sourceTitle: 'Home'
        })
      }
      return page2Promise
    })

    const mockBridge = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    const { container } = render(<App />)
    await screen.findByRole('button', { name: 'Post A' })
    expect(fetchFeed).toHaveBeenCalledTimes(1)

    await user.keyboard('j')
    await waitFor(() => {
      expect(fetchFeed).toHaveBeenCalledTimes(2)
      expect(fetchFeed).toHaveBeenLastCalledWith(expect.objectContaining({ after: 't3_c' }))
    })

    // Repeated j presses move to the end, scroll Load more into view, and do not duplicate fetches
    const origScrollIntoView = Element.prototype.scrollIntoView
    const scrolledClasses: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledClasses.push(this.className || this.tagName)
    }
    const origRaf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => {
      cb(0)
      return 1
    }
    try {
      await user.keyboard('jjj')
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView
      window.requestAnimationFrame = origRaf
    }
    expect(fetchFeed).toHaveBeenCalledTimes(2)
    expect(scrolledClasses.some((c) => c.includes('mrga-load-more'))).toBe(true)
    const loadingBtn = screen.getByRole('button', { name: 'Loading more...' })
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true')
    expect(loadingBtn.querySelector('.is-spinning')).not.toBeNull()

    resolvePage2({
      items: [makePost('d', 'Post D')],
      after: null,
      sourceTitle: 'Home'
    })
    await screen.findByRole('button', { name: 'Post D' })

    // Because j was pressed while already on the last item (c), selection auto-advances to d
    await waitFor(() => {
      expect(container.querySelector('.mrga-post-row[data-post-id="d"]')).toHaveClass('is-kb-selected')
    })
    expect(screen.getByText('End of feed')).toBeInTheDocument()

    // Pressing j at the very end with after: null must not reload page 1
    await user.keyboard('j')
    expect(fetchFeed).toHaveBeenCalledTimes(2)
  })

  it('prevents text selection on splitter drag and clears lingering selections on clicks outside readable text', async () => {
    const samplePost = {
      id: 'p1',
      fullname: 't3_p1',
      title: 'Selection test post',
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: '/r/rust/comments/p1/sel/',
      url: 'https://old.reddit.com/r/rust/comments/p1/sel/',
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Readable post body',
      over18: false,
      spoiler: false,
      stickied: false,
      locked: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const mockBridge = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({
        items: [samplePost],
        after: null,
        sourceTitle: 'Home'
      }),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge
    ;(window as unknown as { mrga: MrgaBridge }).mrga = mockBridge

    const removeAllRanges = vi.fn()
    const origGetSelection = window.getSelection
    window.getSelection = vi.fn(
      () => ({ isCollapsed: false, removeAllRanges, toString: () => 'stuck text' }) as unknown as Selection
    )

    try {
      const { container } = render(<App />)
      const row = await screen.findByRole('button', { name: 'Selection test post' })
      const appEl = container.querySelector('.mrga-app') as HTMLElement
      const splitter = container.querySelector('[role="separator"]') as HTMLElement

      // Clicking splitter prevents default, clears selection, sets is-dragging, and clears on blur
      const pdEvent = new Event('pointerdown', { bubbles: true, cancelable: true })
      Object.defineProperty(pdEvent, 'button', { value: 0 })
      splitter.dispatchEvent(pdEvent)
      expect(pdEvent.defaultPrevented).toBe(true)
      expect(removeAllRanges).toHaveBeenCalled()
      await waitFor(() => expect(appEl).toHaveClass('is-dragging'))

      window.dispatchEvent(new Event('blur'))
      await waitFor(() => expect(appEl).not.toHaveClass('is-dragging'))

      // Clicking outside readable content clears stuck selection
      const callsBeforeOutside = removeAllRanges.mock.calls.length
      const outsideEvent = new Event('pointerdown', { bubbles: true, cancelable: true })
      Object.defineProperty(outsideEvent, 'button', { value: 0 })
      row.dispatchEvent(outsideEvent)
      expect(removeAllRanges).toHaveBeenCalledTimes(callsBeforeOutside + 1)

      // Clicking inside .mrga-comment-actions preserves selection for Quote/Reply
      const actions = document.createElement('div')
      actions.className = 'mrga-comment-actions'
      const quoteBtn = document.createElement('button')
      actions.appendChild(quoteBtn)
      appEl.appendChild(actions)
      const quoteEvent = new Event('pointerdown', { bubbles: true, cancelable: true })
      Object.defineProperty(quoteEvent, 'button', { value: 0 })
      quoteBtn.dispatchEvent(quoteEvent)
      expect(removeAllRanges).toHaveBeenCalledTimes(callsBeforeOutside + 1)
      actions.remove()
    } finally {
      window.getSelection = origGetSelection
    }
  })

  it('rolls back comment vote score and likes when vote IPC fails', async () => {
    const user = userEvent.setup()
    const post = {
      id: 'p_cv',
      fullname: 't3_p_cv',
      title: 'Comment vote post',
      author: 'alice',
      subreddit: 'rust',
      score: 5,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: '/r/rust/comments/p_cv/test/',
      url: 'https://old.reddit.com/r/rust/comments/p_cv/test/',
      domain: 'self.rust',
      isSelf: true,
      selftext: '',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const comment = {
      id: 'c1',
      fullname: 't1_c1',
      author: 'bob',
      body: 'Rollback test comment',
      score: 42,
      likes: null,
      createdUtc: Math.floor(Date.now() / 1000) - 120,
      isSubmitter: false,
      distinguished: null,
      depth: 0,
      permalink: '/r/rust/comments/p_cv/test/c1/',
      replies: []
    }
    const vote = vi.fn().mockResolvedValue({ ok: false })
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [post], after: null, sourceTitle: 'Home' }),
      fetchThread: vi.fn().mockResolvedValue({ post, comments: [comment], sort: 'confidence' }),
      openThread: vi.fn(),
      vote,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    const { container } = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Comment vote post' }))
    const upvoteBtn = await screen.findByRole('button', { name: 'Upvote comment by bob' })
    await user.click(upvoteBtn)

    await waitFor(() => expect(vote).toHaveBeenCalledWith('t1_c1', 1))
    await waitFor(() => {
      const scoreEl = container.querySelector('.mrga-comment-vote-score')
      expect(scoreEl?.textContent).toBe('42')
      expect(upvoteBtn).toHaveAttribute('aria-pressed', 'false')
    })
  })

  it('ignores feed shortcuts while viewing a user profile and preserves items on load-more error', async () => {
    const user = userEvent.setup()
    const feedPost = {
      id: 'fp1',
      fullname: 't3_fp1',
      title: 'Background feed post',
      author: 'bob',
      subreddit: 'rust',
      score: 10,
      numComments: 0,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: '/r/rust/comments/fp1/bg/',
      url: 'https://old.reddit.com/r/rust/comments/fp1/bg/',
      domain: 'self.rust',
      isSelf: true,
      selftext: '',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const fetchUserProfile = vi.fn(async (_u: string, _t: string, after?: string | null) => {
      if (after) throw new Error('Reddit returned HTTP 500')
      return {
        username: 'bob',
        tab: 'overview' as const,
        linkKarma: 100,
        commentKarma: 200,
        createdUtc: 1600000000,
        after: 't3_more',
        items: [{ kind: 'post' as const, post: { ...feedPost, id: 'up1', title: 'Profile post 1' } }]
      }
    })
    const hidePost = vi.fn().mockResolvedValue({ ok: true })
    const vote = vi.fn().mockResolvedValue({ ok: true })
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        activeSection: null,
        activeUser: 'bob',
        activeUserTab: 'overview',
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [feedPost], after: null, sourceTitle: 'Home' }),
      fetchUserProfile,
      hidePost,
      vote,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    render(<App />)
    expect(await screen.findByText('Profile post 1')).toBeInTheDocument()

    // Feed shortcuts must not trigger against stale feed items while viewing a user profile
    await user.keyboard('juh')
    expect(hidePost).not.toHaveBeenCalled()
    expect(vote).not.toHaveBeenCalled()

    // Failed Load more keeps already-loaded profile items visible and renders inline Retry
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('Reddit returned HTTP 500')).toBeInTheDocument()
    expect(screen.getByText('Profile post 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('resets toastPaused after hovering and clicking Undo so the next toast auto-dismisses', async () => {
    vi.useFakeTimers()
    try {
      const makePost = (id: string, title: string) => ({
        id,
        fullname: `t3_${id}`,
        title,
        author: 'alice',
        subreddit: 'rust',
        score: 10,
        numComments: 0,
        createdUtc: Math.floor(Date.now() / 1000) - 300,
        permalink: `/r/rust/comments/${id}/t/`,
        url: `https://old.reddit.com/r/rust/comments/${id}/t/`,
        domain: 'self.rust',
        isSelf: true,
        selftext: '',
        over18: false,
        spoiler: false,
        stickied: false,
        saved: false,
        likes: null,
        thumbnailUrl: null,
        flairText: null,
        media: { kind: 'none' as const }
      })
      ;(window as unknown as { mrga: MrgaBridge }).mrga = {
        getState: vi.fn().mockResolvedValue({
          ...createTransientSnapshot(),
          account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
        }),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed: vi.fn().mockResolvedValue({
          items: [makePost('t1', 'Toast post 1'), makePost('t2', 'Toast post 2')],
          after: null,
          sourceTitle: 'Home'
        }),
        hidePost: vi.fn().mockResolvedValue({ ok: true }),
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge

      const { container } = render(<App />)
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: 'Toast post 1' })).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: 'Hide Toast post 1' }))
      await vi.waitFor(() => {
        expect(container.querySelector('.mrga-toast')).not.toBeNull()
      })
      const toast = container.querySelector('.mrga-toast') as HTMLElement
      fireEvent.mouseEnter(toast)
      fireEvent.click(container.querySelector('.mrga-toast-action') as HTMLElement)
      await vi.waitFor(() => {
        expect(container.querySelector('.mrga-toast')).toBeNull()
      })

      // Hide again without hovering; auto-dismiss must still fire after 6s
      fireEvent.click(screen.getByRole('button', { name: 'Hide Toast post 2' }))
      await vi.waitFor(() => {
        expect(container.querySelector('.mrga-toast')).not.toBeNull()
      })
      act(() => {
        vi.advanceTimersByTime(6100)
      })
      expect(container.querySelector('.mrga-toast')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes only Lightbox on first Escape and closes the post on second Escape', async () => {
    const user = userEvent.setup()
    const imgPost = {
      id: 'img1',
      fullname: 't3_img1',
      title: 'Image Escape post',
      author: 'alice',
      subreddit: 'pics',
      score: 50,
      numComments: 0,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: '/r/pics/comments/img1/test/',
      url: 'https://i.redd.it/test123.jpg',
      domain: 'i.redd.it',
      isSelf: false,
      selftext: '',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: false,
      likes: null,
      thumbnailUrl: 'https://i.redd.it/test123.jpg',
      flairText: null,
      media: { kind: 'image' as const, url: 'https://i.redd.it/test123.jpg', fullUrl: 'https://i.redd.it/test123.jpg' }
    }
    const closeThread = vi.fn()
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [imgPost], after: null, sourceTitle: 'Home' }),
      fetchThread: vi.fn().mockResolvedValue({ post: imgPost, comments: [], sort: 'confidence' }),
      openThread: vi.fn(),
      closeThread,
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    const { container } = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Image Escape post' }))
    expect(await screen.findByRole('heading', { name: 'Image Escape post' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open image fullscreen' }))
    expect(container.querySelector('.mrga-lightbox')).not.toBeNull()

    // First Escape closes only the Lightbox, keeping the thread open
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(container.querySelector('.mrga-lightbox')).toBeNull()
    })
    expect(closeThread).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Image Escape post' })).toBeInTheDocument()

    // Second Escape closes the post
    await user.keyboard('{Escape}')
    expect(closeThread).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('heading', { name: 'Image Escape post' })).not.toBeInTheDocument()
  })

  it('exits fullscreen video on first Escape (even right after fullscreenchange) and closes post on second Escape', async () => {
    vi.useFakeTimers()
    try {
      const vidPost = {
        id: 'vid1',
        fullname: 't3_vid1',
        title: 'Video Escape post',
        author: 'alice',
        subreddit: 'videos',
        score: 25,
        numComments: 0,
        createdUtc: Math.floor(Date.now() / 1000) - 300,
        permalink: '/r/videos/comments/vid1/test/',
        url: 'https://v.redd.it/vid1',
        domain: 'v.redd.it',
        isSelf: false,
        selftext: '',
        over18: false,
        spoiler: false,
        stickied: false,
        saved: false,
        likes: null,
        thumbnailUrl: null,
        flairText: null,
        media: { kind: 'video' as const, url: 'https://v.redd.it/vid1/CMAF_360.mp4', hasAudio: false }
      }
      const closeThread = vi.fn()
      ;(window as unknown as { mrga: MrgaBridge }).mrga = {
        getState: vi.fn().mockResolvedValue({
          ...createTransientSnapshot(),
          account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
        }),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed: vi.fn().mockResolvedValue({ items: [vidPost], after: null, sourceTitle: 'Home' }),
        fetchThread: vi.fn().mockResolvedValue({ post: vidPost, comments: [], sort: 'confidence' }),
        openThread: vi.fn(),
        closeThread,
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge

      const origFsDesc = Object.getOwnPropertyDescriptor(document, 'fullscreenElement')
      const origExit = document.exitFullscreen
      let currentFs: Element | null = null
      const exitFullscreen = vi.fn(async () => {
        currentFs = null
        document.dispatchEvent(new Event('fullscreenchange'))
      })
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => currentFs
      })
      document.exitFullscreen = exitFullscreen

      try {
        const { container } = render(<App />)
        await vi.waitFor(() => {
          expect(screen.getByRole('button', { name: 'Video Escape post' })).toBeInTheDocument()
        })
        fireEvent.click(screen.getByRole('button', { name: 'Video Escape post' }))
        await vi.waitFor(() => {
          expect(screen.getByRole('heading', { name: 'Video Escape post' })).toBeInTheDocument()
        })

        const playerEl = container.querySelector('.mrga-player') as HTMLElement
        expect(playerEl).not.toBeNull()

        // Case A: Escape fires while document.fullscreenElement is still active
        act(() => {
          currentFs = playerEl
          document.dispatchEvent(new Event('fullscreenchange'))
        })
        fireEvent.keyDown(window, { key: 'Escape' })
        expect(exitFullscreen).toHaveBeenCalledTimes(1)
        expect(closeThread).not.toHaveBeenCalled()
        expect(screen.getByRole('heading', { name: 'Video Escape post' })).toBeInTheDocument()

        // Case B: Escape arrives within 180ms right after browser already fired fullscreenchange
        act(() => {
          vi.advanceTimersByTime(50)
        })
        fireEvent.keyDown(window, { key: 'Escape' })
        expect(closeThread).not.toHaveBeenCalled()
        expect(screen.getByRole('heading', { name: 'Video Escape post' })).toBeInTheDocument()

        // After exiting fullscreen, the next Escape closes the post
        act(() => {
          vi.advanceTimersByTime(250)
        })
        fireEvent.keyDown(window, { key: 'Escape' })
        expect(closeThread).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('heading', { name: 'Video Escape post' })).not.toBeInTheDocument()
      } finally {
        if (origFsDesc) Object.defineProperty(document, 'fullscreenElement', origFsDesc)
        else delete (document as { fullscreenElement?: Element | null }).fullscreenElement
        document.exitFullscreen = origExit
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('preserves QuickSwitcher input across background state updates and closes on Escape', async () => {
    const user = userEvent.setup()
    let emitState!: (snapshot: ShellStateSnapshot) => void
    const baseSnap: ShellStateSnapshot = {
      ...createTransientSnapshot(),
      account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: ['rust'] }
    }
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue(baseSnap),
      onStateUpdated: vi.fn((cb: (snapshot: ShellStateSnapshot) => void) => {
        emitState = cb
        return () => undefined
      }),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [], after: null, sourceTitle: 'Home' }),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    render(<App />)
    await screen.findByRole('button', { name: 'Home' })
    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', ctrlKey: true })
    const input = await screen.findByLabelText(/jump to subreddit, u\/user/i)
    await user.type(input, 'ollama')
    expect(input).toHaveValue('ollama')

    // Background snapshot update (e.g. unread count change) must NOT wipe typed input
    act(() => {
      emitState({
        ...baseSnap,
        account: { ...baseSnap.account, unreadCount: 3 }
      })
    })
    expect(input).toHaveValue('ollama')

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByLabelText(/jump to subreddit, u\/user/i)).not.toBeInTheDocument()
    })
  })

  it('swaps split layout class and reverses splitter keyboard and drag math when paneOrder is feed-right', async () => {
    const updateSettings = vi.fn()
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        settings: { ...DEFAULT_SETTINGS, paneOrder: 'feed-right', splitRatio: 0.4 },
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn().mockResolvedValue({ items: [], after: null, sourceTitle: 'Home' }),
      refreshFeed: vi.fn(),
      updateSettings,
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    const { container } = render(<App />)
    await screen.findByRole('button', { name: 'Home' })

    const splitLayout = container.querySelector('.mrga-split-layout') as HTMLElement
    expect(splitLayout).toHaveClass('is-swapped')

    const splitter = container.querySelector('[role="separator"]') as HTMLElement
    fireEvent.keyDown(splitter, { key: 'ArrowLeft' })
    expect(updateSettings).toHaveBeenLastCalledWith({ splitRatio: 0.42 })

    fireEvent.keyDown(splitter, { key: 'ArrowRight' })
    expect(updateSettings).toHaveBeenLastCalledWith({ splitRatio: 0.4 })

    const mainEl = container.querySelector('.mrga-main') as HTMLElement
    mainEl.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 1006,
        top: 0,
        bottom: 800,
        width: 1006,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => ({})
      }) as DOMRect

    fireEvent.pointerDown(splitter, { button: 0, clientX: 606 })
    const moveEv = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveEv, 'clientX', { value: 706 })
    window.dispatchEvent(moveEv)
    fireEvent.pointerUp(window)
    expect(updateSettings).toHaveBeenLastCalledWith({ splitRatio: 0.3 })
  })

  it('opens posts lazily on ArrowDown/ArrowUp with zero comment requests until scroll, click, or Enter', async () => {
    vi.useFakeTimers()
    try {
      const makePost = (id: string, title: string, numComments = 4) => ({
        id,
        fullname: `t3_${id}`,
        title,
        author: 'alice',
        subreddit: 'rust',
        score: 10,
        numComments,
        createdUtc: Math.floor(Date.now() / 1000) - 300,
        permalink: `/r/rust/comments/${id}/t/`,
        url: `https://old.reddit.com/r/rust/comments/${id}/t/`,
        domain: 'self.rust',
        isSelf: true,
        selftext: '',
        over18: false,
        spoiler: false,
        stickied: false,
        saved: false,
        likes: null,
        thumbnailUrl: null,
        flairText: null,
        media: { kind: 'none' as const }
      })
      const p1 = makePost('a1', 'Arrow post 1', 0)
      const p2 = makePost('a2', 'Arrow post 2', 7)
      const p3 = makePost('a3', 'Arrow post 3', 12)
      const p4 = makePost('a4', 'Arrow post 4', 3)
      const allPosts = new Map([
        [p1.permalink, p1],
        [p2.permalink, p2],
        [p3.permalink, p3],
        [p4.permalink, p4]
      ])

      const fetchFeed = vi.fn(async (req?: { after?: string | null }) => {
        if (req?.after === 'page2') {
          return { items: [p4], after: null, sourceTitle: 'Home' }
        }
        return { items: [p1, p2, p3], after: 'page2', sourceTitle: 'Home' }
      })
      const fetchThread = vi.fn(async (permalink: string) => ({
        post: allPosts.get(permalink) ?? p1,
        comments: [],
        sort: 'confidence' as const
      }))

      ;(window as unknown as { mrga: MrgaBridge }).mrga = {
        getState: vi.fn().mockResolvedValue({
          ...createTransientSnapshot(),
          account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
        }),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed,
        fetchThread,
        openThread: vi.fn(),
        closeThread: vi.fn(),
        hidePost: vi.fn(async () => ({ ok: true })),
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge

      render(<App />)
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: 'Arrow post 1' })).toBeInTheDocument()
      })

      // Shift+ArrowDown must NOT hijack selection or open post
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown', shiftKey: true })
      expect(fetchThread).not.toHaveBeenCalled()

      // ArrowDown onto a 0-comment post shows "No comments yet." with 0 requests even after time passes
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      expect(screen.getByRole('heading', { name: 'Arrow post 1' })).toBeInTheDocument()
      expect(screen.getByText('No comments yet.')).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(fetchThread).toHaveBeenCalledTimes(0)

      // ArrowDown across posts 2 and 3 previews immediately with Load comments button and 0 requests
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      expect(screen.getByRole('heading', { name: 'Arrow post 2' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Load comments (7)' })).toBeInTheDocument()
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      expect(screen.getByRole('heading', { name: 'Arrow post 3' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Load comments (12)' })).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(fetchThread).toHaveBeenCalledTimes(0)

      // Scrolling down in Reader triggers on-demand comment load for post 3
      const scrollEl = document.querySelector('.mrga-thread-scroll') as HTMLDivElement
      fireEvent.wheel(scrollEl, { deltaY: 80 })
      await vi.waitFor(() => {
        expect(fetchThread).toHaveBeenCalledTimes(1)
        expect(fetchThread).toHaveBeenLastCalledWith('/r/rust/comments/a3/t/', 'confidence')
      })

      // Pagination already fetched page 2 when nearing bottom (exactly 2 total calls, no duplicate cursor fetch)
      await vi.waitFor(() => {
        expect(fetchFeed).toHaveBeenCalledTimes(2)
        expect(screen.getByRole('button', { name: 'Arrow post 4' })).toBeInTheDocument()
      })

      // ArrowDown onto appended post 4 opens it lazily with 0 extra comment requests
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      await vi.waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Arrow post 4' })).toBeInTheDocument()
      })
      expect(screen.getByRole('button', { name: 'Load comments (3)' })).toBeInTheDocument()
      expect(fetchThread).toHaveBeenCalledTimes(1)

      // ArrowDown after interacting with thread pane must NOT hijack selection or open posts
      const threadPane = document.querySelector('.mrga-thread-pane') as HTMLElement
      fireEvent.pointerDown(threadPane)
      fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' })
      expect(screen.getByRole('heading', { name: 'Arrow post 4' })).toBeInTheDocument()

      // Clicking back in feed pane re-enables arrow navigation; returning to cached post 3 makes 0 requests
      const feedPane = document.querySelector('.mrga-feed-pane') as HTMLElement
      fireEvent.pointerDown(feedPane)
      fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' })
      expect(screen.getByRole('heading', { name: 'Arrow post 3' })).toBeInTheDocument()
      expect(fetchThread).toHaveBeenCalledTimes(1)

      // Going up to post 2 and pressing Enter loads its comments on demand
      fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' })
      expect(screen.getByRole('button', { name: 'Load comments (7)' })).toBeInTheDocument()
      expect(fetchThread).toHaveBeenCalledTimes(1)
      fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' })
      await vi.waitFor(() => {
        expect(fetchThread).toHaveBeenCalledTimes(2)
        expect(fetchThread).toHaveBeenLastCalledWith('/r/rust/comments/a2/t/', 'confidence')
      })

      // Hiding the selected post selects its neighbor instead of jumping to index 0
      fireEvent.keyDown(window, { key: 'h', code: 'KeyH' })
      await vi.waitFor(() => {
        const selected = document.querySelector('.mrga-post-row.is-selected')
        expect(selected?.getAttribute('data-post-id')).not.toBe('a1')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('pauses Reader scroll comment loading and auto-pagination during HTTP 429 cooldown', async () => {
    vi.useFakeTimers()
    try {
      const makePost = (id: string, title: string) => ({
        id,
        fullname: `t3_${id}`,
        title,
        author: 'alice',
        subreddit: 'rust',
        score: 10,
        numComments: 5,
        createdUtc: Math.floor(Date.now() / 1000) - 300,
        permalink: `/r/rust/comments/${id}/t/`,
        url: `https://old.reddit.com/r/rust/comments/${id}/t/`,
        domain: 'self.rust',
        isSelf: true,
        selftext: 'Body preview',
        over18: false,
        spoiler: false,
        stickied: false,
        saved: false,
        likes: null,
        thumbnailUrl: null,
        flairText: null,
        media: { kind: 'none' as const }
      })
      const p1 = makePost('r1', 'Rate limit post 1')
      const p2 = makePost('r2', 'Rate limit post 2')
      const p3 = makePost('r3', 'Rate limit post 3')

      const fetchFeed = vi.fn(async () => ({ items: [p1, p2, p3], after: 'page2', sourceTitle: 'Home' }))
      const fetchThread = vi.fn(async () => {
        throw new Error(
          'Reddit rate limit reached (HTTP 429) while loading thread. Wait about 120s and click Retry.'
        )
      })

      ;(window as unknown as { mrga: MrgaBridge }).mrga = {
        getState: vi.fn().mockResolvedValue({
          ...createTransientSnapshot(),
          account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
        }),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed,
        fetchThread,
        openThread: vi.fn(),
        closeThread: vi.fn(),
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge

      render(<App />)
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: 'Rate limit post 1' })).toBeInTheDocument()
      })

      // Open post 1 explicitly to trigger a 429 with 120s reset window
      fireEvent.click(screen.getByRole('button', { name: 'Rate limit post 1' }))
      await vi.waitFor(() => {
        expect(fetchThread).toHaveBeenCalledTimes(1)
        expect(screen.getByText(/Wait about 120s/i)).toBeInTheDocument()
      })

      // ArrowDown previews post 2 immediately with 0 extra fetchThread calls
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      expect(screen.getByRole('heading', { name: 'Rate limit post 2' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Load comments (5)' })).toBeInTheDocument()
      expect(fetchThread).toHaveBeenCalledTimes(1)

      // Scrolling down in Reader during cooldown shows rate limit notice instead of fetching
      const scrollEl = document.querySelector('.mrga-thread-scroll') as HTMLDivElement
      fireEvent.wheel(scrollEl, { deltaY: 80 })
      expect(screen.getByText(/Reddit rate limit active.*to load comments/i)).toBeInTheDocument()
      expect(fetchThread).toHaveBeenCalledTimes(1)

      // ArrowDown near bottom does NOT auto-trigger fetchFeed during cooldown
      const feedCallsBefore = fetchFeed.mock.calls.length
      fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
      expect(fetchThread).toHaveBeenCalledTimes(1)
      expect(fetchFeed).toHaveBeenCalledTimes(feedCallsBefore)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ticks the HTTP 429 countdown live and replaces it with the server reset on Retry', async () => {
    vi.useFakeTimers()
    try {
      const fetchFeed = vi
        .fn()
        .mockRejectedValueOnce(
          new Error('Reddit rate limit reached (HTTP 429) while loading Home. Wait about 76s and click Retry.')
        )
        .mockRejectedValueOnce(
          new Error('Reddit rate limit reached (HTTP 429) while loading Home. Wait about 10s and click Retry.')
        )

      ;(window as unknown as { mrga: MrgaBridge }).mrga = {
        getState: vi.fn().mockResolvedValue({
          ...createTransientSnapshot(),
          account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] }
        }),
        onStateUpdated: vi.fn(() => () => undefined),
        onShellCommand: vi.fn(() => () => undefined),
        fetchFeed,
        refreshFeed: vi.fn(),
        updateSettings: vi.fn(),
        setOverlayOpen: vi.fn(),
        setFocusMode: vi.fn()
      } as unknown as MrgaBridge

      render(<App />)
      await vi.waitFor(() => {
        expect(screen.getByText(/Wait about 76s and click Retry/i)).toBeInTheDocument()
      })

      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(screen.getByText(/Wait about 74s and click Retry/i)).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      await vi.waitFor(() => {
        expect(fetchFeed).toHaveBeenCalledTimes(2)
        expect(screen.getByText(/Wait about 10s and click Retry/i)).toBeInTheDocument()
      })

      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(screen.getByText(/Wait about 8s and click Retry/i)).toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(8000)
      })
      expect(screen.getByText(/Cooldown finished\. Click Retry\./i)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves system theme via matchMedia and runs scoped subreddit search', async () => {
    const user = userEvent.setup()
    const origMatchMedia = window.matchMedia
    let mqListener: ((ev: MediaQueryListEvent) => void) | null = null
    const mockMq = {
      matches: false,
      media: '(prefers-color-scheme: dark)',
      addEventListener: vi.fn((ev: string, cb: (e: MediaQueryListEvent) => void) => {
        if (ev === 'change') mqListener = cb
      }),
      removeEventListener: vi.fn(),
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false)
    }
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(() => mockMq)
    })

    const samplePost = {
      id: 's1',
      fullname: 't3_s1',
      title: 'Scoped thread',
      author: 'poster',
      subreddit: 'rust',
      score: 15,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: '/r/rust/comments/s1/scoped/',
      url: 'https://old.reddit.com/r/rust/comments/s1/scoped/',
      domain: 'self.rust',
      isSelf: true,
      selftext: 'body',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const opComment = {
      id: 'op_c1',
      fullname: 't1_op_c1',
      author: 'poster',
      body: 'OP reply body',
      score: 4,
      likes: null,
      createdUtc: Math.floor(Date.now() / 1000) - 100,
      isSubmitter: true,
      distinguished: null,
      depth: 0,
      permalink: '/r/rust/comments/s1/scoped/op_c1/',
      replies: []
    }

    const navigateQuery = vi.fn()
    const fetchFeed = vi.fn().mockResolvedValue({
      items: [samplePost],
      after: null,
      sourceTitle: 'r/rust'
    })
    const fetchThread = vi.fn().mockResolvedValue({
      post: samplePost,
      comments: [opComment],
      sort: 'confidence' as const
    })

    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        activeSection: null,
        activeSubreddit: 'rust',
        settings: { ...DEFAULT_SETTINGS, theme: 'system' },
        account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: ['rust'] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      fetchThread,
      navigateQuery,
      navigateSubreddit: vi.fn(),
      openThread: vi.fn(),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    try {
      render(<App />)
      await screen.findByRole('button', { name: 'Scoped thread' })
      expect(document.documentElement.getAttribute('data-theme')).toBe('light')

      act(() => {
        mqListener?.({ matches: true } as MediaQueryListEvent)
      })
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

      // Scoped search in subreddit
      await user.click(screen.getByRole('button', { name: 'Search in r/rust' }))
      await user.type(screen.getByPlaceholderText('Search in r/rust...'), 'tokio{Enter}')
      expect(navigateQuery).toHaveBeenCalledWith('tokio', 'rust')
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: origMatchMedia
      })
    }
  })

  it('starts Home feed in parallel with accountLoading, renders post body immediately on open, and restores cached feed on Back', async () => {
    const user = userEvent.setup()
    const homePost = {
      id: 'h1',
      fullname: 't3_h1',
      title: 'Instant open home post',
      author: 'alice',
      subreddit: 'rust',
      score: 42,
      numComments: 1,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      permalink: '/r/rust/comments/h1/instant/',
      url: 'https://old.reddit.com/r/rust/comments/h1/instant/',
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Immediate post body',
      stickied: false,
      over18: false,
      spoiler: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const subPost = {
      ...homePost,
      id: 'r1',
      fullname: 't3_r1',
      title: 'Rust sub post',
      permalink: '/r/rust/comments/r1/sub/',
      url: 'https://old.reddit.com/r/rust/comments/r1/sub/'
    }

    let resolveThread!: (value: {
      post: typeof homePost
      comments: Array<{
        id: string
        fullname: string
        author: string
        body: string
        score: number
        likes: null
        createdUtc: number
        depth: number
        isOp: boolean
        stickied: boolean
        replies: []
      }>
      sort: 'confidence'
    }) => void

    const fetchFeed = vi.fn(async (req?: { section?: string | null; subreddit?: string | null }) => {
      if (req?.subreddit === 'rust') {
        return { items: [subPost], after: null, sourceTitle: 'r/rust' }
      }
      return { items: [homePost], after: null, sourceTitle: 'Home' }
    })
    const fetchThread = vi.fn(
      () =>
        new Promise<{
          post: typeof homePost
          comments: Array<{
            id: string
            fullname: string
            author: string
            body: string
            score: number
            likes: null
            createdUtc: number
            depth: number
            isOp: boolean
            stickied: boolean
            replies: []
          }>
          sort: 'confidence'
        }>((resolve) => {
          resolveThread = resolve
        })
    )

    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn().mockResolvedValue({
        ...createTransientSnapshot(),
        accountLoading: true,
        account: { loggedIn: false, username: null, unreadCount: 0, subreddits: ['rust'] }
      }),
      onStateUpdated: vi.fn(() => () => undefined),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      fetchThread,
      openThread: vi.fn(),
      navigateSubreddit: vi.fn().mockResolvedValue(undefined),
      navigateSection: vi.fn().mockResolvedValue(undefined),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    render(<App />)

    // Home feed starts even while accountLoading is still true
    expect(await screen.findByRole('button', { name: 'Instant open home post' })).toBeInTheDocument()
    expect(fetchFeed).toHaveBeenCalledTimes(1)

    // Clicking post shows title & body immediately while comments are still loading
    await user.click(screen.getByRole('button', { name: 'Instant open home post' }))
    expect(screen.getByRole('heading', { name: 'Instant open home post' })).toBeInTheDocument()
    expect(screen.getByText('Immediate post body')).toBeInTheDocument()
    expect(screen.getByText('Loading comments...')).toBeInTheDocument()

    resolveThread({
      post: homePost,
      comments: [
        {
          id: 'c1',
          fullname: 't1_c1',
          author: 'bob',
          body: 'Loaded comment text',
          score: 5,
          likes: null,
          createdUtc: Math.floor(Date.now() / 1000) - 60,
          depth: 0,
          isOp: false,
          stickied: false,
          replies: []
        }
      ],
      sort: 'confidence'
    })
    expect(await screen.findByText('Loaded comment text')).toBeInTheDocument()

    // Navigate to r/rust, then Back to Home -> Home is restored from FeedCache without re-fetching
    await user.click(screen.getAllByRole('button', { name: 'r/rust' })[0])
    expect(await screen.findByRole('button', { name: 'Rust sub post' })).toBeInTheDocument()
    expect(fetchFeed).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: /Back to Home/i }))
    expect(await screen.findByRole('button', { name: 'Instant open home post' })).toBeInTheDocument()
    expect(fetchFeed).toHaveBeenCalledTimes(2)

    // Refreshing Home invalidates only Home, keeping r/rust cached
    await user.click(screen.getByRole('button', { name: 'Refresh feed' }))
    await vi.waitFor(() => {
      expect(fetchFeed).toHaveBeenCalledTimes(3)
    })
    await user.click(screen.getAllByRole('button', { name: 'r/rust' })[0])
    expect(await screen.findByRole('button', { name: 'Rust sub post' })).toBeInTheDocument()
    expect(fetchFeed).toHaveBeenCalledTimes(3)
  })

  it('switches focus between feed and reader with ArrowLeft/ArrowRight respecting paneOrder', async () => {
    const makePost = (id: string, title: string, numComments = 4) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: `/r/rust/comments/${id}/t/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/t/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Post body',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: false,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })
    const p1 = makePost('lr1', 'Focus post 1', 6)
    const p2 = makePost('lr2', 'Focus post 2', 2)
    const allPosts = new Map([
      [p1.permalink, p1],
      [p2.permalink, p2]
    ])
    const fetchThread = vi.fn(async (permalink: string) => ({
      post: allPosts.get(permalink) ?? p1,
      comments: [],
      sort: 'confidence' as const
    }))

    let currentSnap: ShellStateSnapshot = {
      ...createTransientSnapshot(),
      account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: [] },
      settings: { ...createTransientSnapshot().settings, paneOrder: 'feed-left' }
    }
    let stateListener: ((s: ShellStateSnapshot) => void) | null = null

    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn(async () => currentSnap),
      onStateUpdated: vi.fn((cb: (s: ShellStateSnapshot) => void) => {
        stateListener = cb
        return () => undefined
      }),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed: vi.fn(async () => ({ items: [p1, p2], after: null, sourceTitle: 'Home' })),
      fetchThread,
      openThread: vi.fn(),
      closeThread: vi.fn(),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn((partial) => {
        currentSnap = { ...currentSnap, settings: { ...currentSnap.settings, ...partial } }
        stateListener?.(currentSnap)
      }),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    render(<App />)
    await screen.findByRole('button', { name: 'Focus post 1' })

    // Default feed-left: ArrowDown opens post 1 while focus stays in feed
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
    expect(screen.getByRole('heading', { name: 'Focus post 1' })).toBeInTheDocument()
    expect(document.querySelector('.mrga-split-thread')).not.toHaveClass('is-pane-focused')

    // ArrowRight moves focus into Reader (.mrga-thread-scroll)
    fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' })
    const threadScroll = document.querySelector('.mrga-thread-scroll') as HTMLElement
    expect(document.querySelector('.mrga-split-thread')).toHaveClass('is-pane-focused')
    expect(document.activeElement).toBe(threadScroll)

    // ArrowDown while in Reader keeps post 1 open and loads deferred comments
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
    expect(screen.getByRole('heading', { name: 'Focus post 1' })).toBeInTheDocument()
    await vi.waitFor(() => {
      expect(fetchThread).toHaveBeenCalledTimes(1)
      expect(fetchThread).toHaveBeenLastCalledWith('/r/rust/comments/lr1/t/', 'confidence')
    })

    // ArrowLeft returns focus to feed (.mrga-feed-scroll), and ArrowDown advances to post 2
    fireEvent.keyDown(window, { key: 'ArrowLeft', code: 'ArrowLeft' })
    const feedScroll = document.querySelector('.mrga-feed-scroll') as HTMLElement
    expect(document.querySelector('.mrga-split-thread')).not.toHaveClass('is-pane-focused')
    expect(document.activeElement).toBe(feedScroll)
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
    expect(screen.getByRole('heading', { name: 'Focus post 2' })).toBeInTheDocument()

    // Splitter ArrowLeft/ArrowRight must NOT switch pane focus
    const splitter = screen.getByRole('separator')
    fireEvent.keyDown(splitter, { key: 'ArrowRight', code: 'ArrowRight' })
    expect(document.querySelector('.mrga-split-thread')).not.toHaveClass('is-pane-focused')

    // Swapped feed-right: ArrowLeft enters Reader, ArrowRight returns to feed
    act(() => {
      currentSnap = {
        ...currentSnap,
        settings: { ...currentSnap.settings, paneOrder: 'feed-right' }
      }
      stateListener?.(currentSnap)
    })
    fireEvent.keyDown(window, { key: 'ArrowLeft', code: 'ArrowLeft' })
    expect(document.querySelector('.mrga-split-thread')).toHaveClass('is-pane-focused')
    expect(document.activeElement).toBe(threadScroll)

    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
    expect(screen.getByRole('heading', { name: 'Focus post 2' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' })
    expect(document.querySelector('.mrga-split-thread')).not.toHaveClass('is-pane-focused')
    expect(document.activeElement).toBe(feedScroll)
    fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' })
    expect(screen.getByRole('heading', { name: 'Focus post 1' })).toBeInTheDocument()
  })

  it('supports Cmd/Ctrl+1..9 Favorites jump, M silent toggle, recent thread recording, and Saved index merge', async () => {
    const p1 = {
      id: 'sv1',
      fullname: 't3_sv1',
      title: 'Live saved post',
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 0,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: '/r/rust/comments/sv1/live/',
      url: 'https://old.reddit.com/r/rust/comments/sv1/live/',
      domain: 'self.rust',
      isSelf: true,
      selftext: 'Hello',
      over18: false,
      spoiler: false,
      stickied: false,
      saved: true,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    }
    const oldSaved = { ...p1, id: 'sv0', fullname: 't3_sv0', title: 'Indexed older saved post', permalink: '/r/rust/comments/sv0/old/' }
    const updateSettings = vi.fn((partial) => {
      snap = { ...snap, settings: { ...snap.settings, ...partial } }
      listener?.(snap)
    })
    const mergeSavedPage = vi.fn(async (items: typeof p1[]) => ({
      posts: [...items, oldSaved],
      resumeAfter: 'tail-cursor'
    }))
    const upsertSavedPost = vi.fn(async () => undefined)
    const removeSavedPost = vi.fn(async () => undefined)
    let snap: ShellStateSnapshot = {
      ...createTransientSnapshot(),
      account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: ['rust', 'linux'] },
      settings: {
        ...createTransientSnapshot().settings,
        favorites: ['rust', 'linux'],
        videoMuted: false
      }
    }
    let listener: ((s: ShellStateSnapshot) => void) | null = null
    const fetchFeed = vi.fn(async (req?: { section?: string | null; subreddit?: string | null }) => {
      if (req?.section === 'saved') {
        return { items: [p1], after: 'page2', sourceTitle: 'Saved' }
      }
      if (req?.subreddit === 'linux') {
        return { items: [{ ...p1, id: 'lx1', title: 'Linux post', subreddit: 'linux' }], after: null, sourceTitle: 'r/linux' }
      }
      return { items: [p1], after: null, sourceTitle: 'Home' }
    })
    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn(async () => snap),
      onStateUpdated: vi.fn((cb: (s: ShellStateSnapshot) => void) => {
        listener = cb
        return () => undefined
      }),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      fetchThread: vi.fn(async () => ({ post: p1, comments: [], sort: 'confidence' as const })),
      getSavedIndex: vi.fn(async () => ({
        version: 1 as const,
        username: 'alice',
        posts: [oldSaved],
        tailCursor: 'tail-cursor',
        complete: false
      })),
      mergeSavedPage,
      upsertSavedPost,
      removeSavedPost,
      save: vi.fn(async () => ({ ok: true })),
      openThread: vi.fn(),
      navigateSubreddit: vi.fn(async (sub: string) => {
        snap = { ...snap, activeSection: null, activeSubreddit: sub }
        listener?.(snap)
      }),
      navigateSection: vi.fn(async (section) => {
        snap = { ...snap, activeSection: section, activeSubreddit: null }
        listener?.(snap)
      }),
      refreshFeed: vi.fn(),
      updateSettings,
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('button', { name: 'Live saved post' })

    // M toggles global silent mode, ignoring repeat and Shift+M
    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', repeat: true })
    fireEvent.keyDown(window, { key: 'M', code: 'KeyM', shiftKey: true })
    expect(updateSettings).not.toHaveBeenCalledWith(expect.objectContaining({ videoMuted: true }))
    fireEvent.keyDown(window, { key: 'm', code: 'KeyM' })
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ videoMuted: true }))

    // Opening post records recent thread once
    await user.click(screen.getByRole('button', { name: 'Live saved post' }))
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        recentThreads: [
          expect.objectContaining({
            id: 'sv1',
            title: 'Live saved post',
            subreddit: 'rust'
          })
        ]
      })
    )

    // Cmd+2 jumps to 2nd favorite (r/linux); repeated Cmd+2 on active favorite makes 0 extra fetches
    const callsBeforeFav = fetchFeed.mock.calls.length
    fireEvent.keyDown(window, { key: '2', code: 'Digit2', metaKey: true })
    expect(await screen.findByRole('button', { name: 'Linux post' })).toBeInTheDocument()
    expect(fetchFeed).toHaveBeenCalledTimes(callsBeforeFav + 1)

    fireEvent.keyDown(window, { key: '2', code: 'Digit2', metaKey: true, repeat: true })
    fireEvent.keyDown(window, { key: '2', code: 'Digit2', metaKey: true })
    expect(fetchFeed).toHaveBeenCalledTimes(callsBeforeFav + 1)

    // Opening Saved merges via main-owned IPC and displays local saved index + live page
    const savedNavBtn = screen
      .getAllByRole('button', { name: 'Saved' })
      .find((el) => el.classList.contains('mrga-nav-item'))!
    await user.click(savedNavBtn)
    expect(await screen.findByRole('button', { name: 'Indexed older saved post' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Live saved post' })).toBeInTheDocument()
    expect(mergeSavedPage).toHaveBeenCalledWith([p1], 'page2', 'page1')
  })

  it('guards slow getSavedIndex navigation race and reverts only the failed save on overlap', async () => {
    const mkPost = (id: string, title: string, saved = false) => ({
      id,
      fullname: `t3_${id}`,
      title,
      author: 'alice',
      subreddit: 'rust',
      score: 10,
      numComments: 0,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      permalink: `/r/rust/comments/${id}/post/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/post/`,
      domain: 'self.rust',
      isSelf: true,
      selftext: '',
      over18: false,
      spoiler: false,
      stickied: false,
      saved,
      likes: null,
      thumbnailUrl: null,
      flairText: null,
      media: { kind: 'none' as const }
    })
    const pA = mkPost('ovA', 'Overlap A', false)
    const pB = mkPost('ovB', 'Overlap B', false)
    const savedOld = mkPost('svOld', 'Stale saved post', true)

    let resolveSlowIndex!: (v: {
      version: 1
      username: string
      posts: (typeof pA)[]
      tailCursor: null
      complete: boolean
    }) => void
    const upsertSavedPost = vi.fn(async () => undefined)
    const removeSavedPost = vi.fn(async () => undefined)
    const save = vi.fn(async (fullname: string) => ({ ok: fullname !== 't3_ovA' }))

    let snap: ShellStateSnapshot = {
      ...createTransientSnapshot(),
      account: { loggedIn: true, username: 'alice', unreadCount: 0, subreddits: ['linux'] }
    }
    let listener: ((s: ShellStateSnapshot) => void) | null = null

    const fetchFeed = vi.fn(async (req?: { section?: string | null; subreddit?: string | null }) => {
      if (req?.subreddit === 'linux') {
        return { items: [mkPost('lx9', 'Linux arrived', false)], after: null, sourceTitle: 'r/linux' }
      }
      return { items: [pA, pB], after: null, sourceTitle: 'Home' }
    })

    ;(window as unknown as { mrga: MrgaBridge }).mrga = {
      getState: vi.fn(async () => snap),
      onStateUpdated: vi.fn((cb: (s: ShellStateSnapshot) => void) => {
        listener = cb
        return () => undefined
      }),
      onShellCommand: vi.fn(() => () => undefined),
      fetchFeed,
      getSavedIndex: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSlowIndex = resolve
          })
      ),
      upsertSavedPost,
      removeSavedPost,
      save,
      openThread: vi.fn(),
      navigateSubreddit: vi.fn(async (sub: string) => {
        snap = { ...snap, activeSection: null, activeSubreddit: sub }
        listener?.(snap)
      }),
      navigateSection: vi.fn(async (section) => {
        snap = { ...snap, activeSection: section, activeSubreddit: null }
        listener?.(snap)
      }),
      refreshFeed: vi.fn(),
      updateSettings: vi.fn(),
      setOverlayOpen: vi.fn(),
      setFocusMode: vi.fn()
    } as unknown as MrgaBridge

    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('button', { name: 'Overlap A' })

    // Overlapping saves: A fails, B succeeds -> only A is removed from disk index
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown' })
    fireEvent.keyDown(window, { key: 's', code: 'KeyS' })
    fireEvent.keyDown(window, { key: 'j', code: 'KeyJ' })
    fireEvent.keyDown(window, { key: 's', code: 'KeyS' })
    await vi.waitFor(() => {
      expect(upsertSavedPost).toHaveBeenCalledTimes(2)
      expect(removeSavedPost).toHaveBeenCalledTimes(1)
      expect(removeSavedPost).toHaveBeenCalledWith('ovA')
    })

    // Navigate to Saved (slow index read), then immediately switch to r/linux
    const savedNav = screen
      .getAllByRole('button', { name: 'Saved' })
      .find((el) => el.classList.contains('mrga-nav-item'))!
    await user.click(savedNav)
    await user.click(screen.getByRole('button', { name: 'r/linux' }))
    expect(await screen.findByRole('button', { name: 'Linux arrived' })).toBeInTheDocument()

    resolveSlowIndex({
      version: 1,
      username: 'alice',
      posts: [savedOld],
      tailCursor: null,
      complete: true
    })
    await Promise.resolve()
    expect(screen.queryByRole('button', { name: 'Stale saved post' })).not.toBeInTheDocument()
  })
})
