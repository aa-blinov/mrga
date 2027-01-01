import { render, screen, waitFor } from '@testing-library/react'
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
})
