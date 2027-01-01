import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockState = vi.hoisted(() => {
  const createdViews: Array<{
    setBackgroundColor: ReturnType<typeof vi.fn>
    setVisible: ReturnType<typeof vi.fn>
    setBounds: ReturnType<typeof vi.fn>
    webContents: {
      id: number
      loadURL: ReturnType<typeof vi.fn>
      reload: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
      isDestroyed: ReturnType<typeof vi.fn>
      getURL: ReturnType<typeof vi.fn>
      setWindowOpenHandler: ReturnType<typeof vi.fn>
      on: ReturnType<typeof vi.fn>
      executeJavaScript: ReturnType<typeof vi.fn>
    }
  }> = []

  const addChildView = vi.fn()
  const removeChildView = vi.fn()
  const onBeforeRequest = vi.fn()
  const cookiesOn = vi.fn()
  const cookiesRemoveListener = vi.fn()
  const cookiesGet = vi.fn(async () => [])
  const cookiesRemove = vi.fn(async () => undefined)
  const sesFetch = vi.fn(async (_url: string) => new Response(JSON.stringify({ data: {} }), { status: 401 }))

  return {
    createdViews,
    addChildView,
    removeChildView,
    onBeforeRequest,
    cookiesOn,
    cookiesRemoveListener,
    cookiesGet,
    cookiesRemove,
    sesFetch
  }
})

vi.mock('electron', () => {
  class MockWebContentsView {
    public setBackgroundColor = vi.fn()
    public setVisible = vi.fn()
    public setBounds = vi.fn()
    public webContents = {
      id: mockState.createdViews.length + 100,
      loadURL: vi.fn(async () => undefined),
      reload: vi.fn(),
      close: vi.fn(),
      isDestroyed: vi.fn(() => false),
      getURL: vi.fn(() => 'about:blank'),
      setWindowOpenHandler: vi.fn(),
      on: vi.fn(),
      executeJavaScript: vi.fn(async () => null)
    }

    constructor() {
      mockState.createdViews.push(this)
    }
  }

  return {
    app: {
      getVersion: () => '1.1.0'
    },
    BrowserWindow: class {},
    WebContentsView: MockWebContentsView,
    session: {
      fromPartition: () => ({
        getUserAgent: () => 'Mozilla/5.0 Electron/35.0.0',
        setUserAgent: vi.fn(),
        fetch: mockState.sesFetch,
        webRequest: {
          onBeforeRequest: mockState.onBeforeRequest
        },
        cookies: {
          on: mockState.cookiesOn,
          removeListener: mockState.cookiesRemoveListener,
          get: mockState.cookiesGet,
          remove: mockState.cookiesRemove
        }
      })
    },
    shell: {
      openExternal: vi.fn(async () => undefined)
    }
  }
})

vi.mock('../../src/main/update-checker', () => ({
  checkLatestRelease: vi.fn(async () => null)
}))

vi.mock('../../src/main/settings-persistence', async () => {
  const { DEFAULT_SETTINGS } = await import('../../src/core/settings-store')
  return {
    loadPersistedSettings: () => ({ ...DEFAULT_SETTINGS }),
    savePersistedSettings: vi.fn()
  }
})

import { ViewManager } from '../../src/main/view-manager'

function createMockWindow() {
  return {
    on: vi.fn(),
    removeListener: vi.fn(),
    isDestroyed: vi.fn(() => false),
    getContentSize: vi.fn(() => [1280, 800]),
    setBackgroundColor: vi.fn(),
    contentView: {
      addChildView: mockState.addChildView,
      removeChildView: mockState.removeChildView
    },
    webContents: {
      send: vi.fn()
    }
  } as unknown as Electron.BrowserWindow
}

describe('ViewManager lazy modernView and leak cleanup', () => {
  beforeEach(() => {
    mockState.createdViews.length = 0
    vi.clearAllMocks()
  })

  it('does not create WebContentsView at startup and creates/destroys it on demand', () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)

    expect(mockState.createdViews).toHaveLength(0)
    expect(mockState.addChildView).not.toHaveBeenCalled()

    vm.openModern('https://old.reddit.com/r/rust/')
    expect(mockState.createdViews).toHaveLength(1)
    expect(mockState.addChildView).toHaveBeenCalledTimes(1)
    expect(mockState.createdViews[0].webContents.loadURL).toHaveBeenCalledWith(
      'https://www.reddit.com/r/rust/'
    )

    vm.closeModern()
    expect(mockState.removeChildView).toHaveBeenCalledTimes(1)
    expect(mockState.createdViews[0].webContents.close).toHaveBeenCalledTimes(1)

    vm.dispose()
  })

  it('cleans up resize/cookie listeners, network filter, and modernView on dispose', () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)

    const onCalls = (win.on as unknown as ReturnType<typeof vi.fn>).mock.calls
    expect(win.on).toHaveBeenCalledWith('resize', expect.any(Function))
    const resizeHandler = onCalls.find((c) => c[0] === 'resize')?.[1]
    expect(mockState.cookiesOn).toHaveBeenCalledWith('changed', expect.any(Function))

    vm.openModern('https://www.reddit.com/notifications')
    expect(mockState.createdViews).toHaveLength(1)

    vm.dispose()
    expect(win.removeListener).toHaveBeenCalledWith('resize', resizeHandler)
    expect(mockState.cookiesRemoveListener).toHaveBeenCalledWith('changed', expect.any(Function))
    expect(mockState.onBeforeRequest).toHaveBeenCalledWith(null)
    expect(mockState.removeChildView).toHaveBeenCalledTimes(1)
    expect(mockState.createdViews[0].webContents.close).toHaveBeenCalledTimes(1)
  })

  it('normalizes relative and protocol-relative URLs in openExternal and blocks unsafe schemes', async () => {
    const { shell } = await import('electron')
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.openExternal('/r/rust/')
    expect(shell.openExternal).toHaveBeenCalledWith('https://old.reddit.com/r/rust/')

    vm.openExternal('//example.com/path?a=1&amp;b=2')
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com/path?a=1&b=2')

    vm.openExternal('https://github.com/rust-lang/rust')
    expect(shell.openExternal).toHaveBeenCalledWith('https://github.com/rust-lang/rust')

    vm.openExternal('mailto:test@example.com')
    expect(shell.openExternal).toHaveBeenCalledWith('mailto:test@example.com')

    vi.mocked(shell.openExternal).mockClear()
    vm.openExternal('javascript:alert(1)')
    vm.openExternal('file:///etc/passwd')
    expect(shell.openExternal).not.toHaveBeenCalled()

    vm.dispose()
  })

  it('debounces rapid updateSettings disk writes and flushes pending changes on dispose', async () => {
    vi.useFakeTimers()
    try {
      const { savePersistedSettings } = await import('../../src/main/settings-persistence')
      const win = createMockWindow()
      const vm = new ViewManager(win)

      vm.updateSettings({ splitRatio: 0.35 })
      vm.updateSettings({ splitRatio: 0.4 })
      vm.updateSettings({ splitRatio: 0.45 })
      expect(savePersistedSettings).not.toHaveBeenCalled()

      vi.advanceTimersByTime(350)
      expect(savePersistedSettings).toHaveBeenCalledTimes(1)
      expect(vi.mocked(savePersistedSettings).mock.calls[0][0].splitRatio).toBe(0.45)

      vm.updateSettings({ fontScale: 1.2 })
      expect(savePersistedSettings).toHaveBeenCalledTimes(1)
      vm.dispose()
      expect(savePersistedSettings).toHaveBeenCalledTimes(2)
      expect(vi.mocked(savePersistedSettings).mock.calls[1][0].fontScale).toBe(1.2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps authRequired false on transient 429 errors when a reddit_session cookie exists', async () => {
    mockState.cookiesGet.mockResolvedValue([{ name: 'reddit_session' }] as never)
    mockState.sesFetch.mockImplementation(async () => new Response('', { status: 429 }))
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.start()
    await vi.waitFor(() => {
      expect(vm.getState().accountLoading).toBe(false)
    })
    expect(vm.getState().authRequired).toBe(false)
    vm.dispose()
  })

  it('completes openSignIn immediately without opening /login/ when already logged in', async () => {
    mockState.sesFetch.mockImplementation(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return new Response(JSON.stringify({ data: { name: 'alice', modhash: 'uh1' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      }
      return new Response(JSON.stringify({ data: { children: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.openSignIn()
    await vi.waitFor(() => {
      expect(vm.getState().account.loggedIn).toBe(true)
    })
    expect(vm.getState().authRequired).toBe(false)
    expect(vm.getState().signingIn).toBe(false)
    expect(mockState.createdViews).toHaveLength(0)
    vm.dispose()
  })

  it('does not set accountLoading or clear subreddits when refreshFeed runs while logged in', async () => {
    mockState.sesFetch.mockImplementation(async (url: string) => {
      if (url.includes('/api/me.json')) {
        return new Response(JSON.stringify({ data: { name: 'alice', modhash: 'uh1' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      }
      if (url.includes('/subreddits/mine/subscriber.json')) {
        return new Response(
          JSON.stringify({
            data: { children: [{ data: { display_name: 'rust' } }] }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ data: { children: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.start()
    await vi.waitFor(() => {
      expect(vm.getState().account.loggedIn).toBe(true)
      expect(vm.getState().account.subreddits).toEqual(['rust'])
      expect(vm.getState().accountLoading).toBe(false)
    })

    const sendMock = vi.mocked(win.webContents.send)
    sendMock.mockClear()
    vm.refreshFeed()

    expect(vm.getState().accountLoading).toBe(false)
    expect(vm.getState().account.subreddits).toEqual(['rust'])
    for (const call of sendMock.mock.calls) {
      const snapshot = call[1] as { accountLoading?: boolean; account?: { subreddits?: string[] } }
      expect(snapshot.accountLoading).toBe(false)
      expect(snapshot.account?.subreddits).toEqual(['rust'])
    }

    await vi.waitFor(() => {
      expect(sendMock).toHaveBeenCalled()
    })
    vm.dispose()
  })

  it('uses explicit FetchFeedRequest target instead of stale mutable subreddit state', async () => {
    const requestedUrls: string[] = []
    mockState.sesFetch.mockImplementation(async (url: string) => {
      requestedUrls.push(url)
      return new Response(JSON.stringify({ data: { children: [], after: null } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.navigateSubreddit('rust')
    await vm.fetchFeed({
      section: 'home',
      subreddit: null,
      customFeed: null,
      query: null,
      sort: 'best'
    })

    expect(requestedUrls.some((u) => u.includes('old.reddit.com/best/.json'))).toBe(true)
    expect(requestedUrls.some((u) => u.includes('/r/rust/'))).toBe(false)
    vm.dispose()
  })

  it('sets feedUrl to old.reddit.com search URL for single-word queries', () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.navigateQuery('ollama')
    expect(vm.getState().feedUrl).toBe('https://old.reddit.com/search/?q=ollama')
    vm.dispose()
  })
})
