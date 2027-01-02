import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
  const nativeThemeListeners = new Set<() => void>()
  const nativeTheme = {
    shouldUseDarkColors: true,
    themeSource: 'dark' as 'system' | 'light' | 'dark',
    on: vi.fn((event: string, listener: () => void) => {
      if (event === 'updated') nativeThemeListeners.add(listener)
    }),
    removeListener: vi.fn((event: string, listener: () => void) => {
      if (event === 'updated') nativeThemeListeners.delete(listener)
    })
  }
  const showSaveDialog = vi.fn(async () => ({ canceled: true, filePath: '' }))
  const showOpenDialog = vi.fn(async () => ({ canceled: true, filePaths: [] as string[] }))
  let persistedSettings: Record<string, unknown> | null = null
  let userDataDir = '/tmp/mrga-test-userdata'

  return {
    get persistedSettings() {
      return persistedSettings
    },
    set persistedSettings(v: Record<string, unknown> | null) {
      persistedSettings = v
    },
    get userDataDir() {
      return userDataDir
    },
    set userDataDir(v: string) {
      userDataDir = v
    },
    createdViews,
    addChildView,
    removeChildView,
    onBeforeRequest,
    cookiesOn,
    cookiesRemoveListener,
    cookiesGet,
    cookiesRemove,
    sesFetch,
    nativeTheme,
    nativeThemeListeners,
    showSaveDialog,
    showOpenDialog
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
      getVersion: () => '1.1.0',
      getPath: () => mockState.userDataDir
    },
    BrowserWindow: class {},
    dialog: {
      showSaveDialog: mockState.showSaveDialog,
      showOpenDialog: mockState.showOpenDialog
    },
    nativeTheme: mockState.nativeTheme,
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
    backupPersistedSettings: vi.fn(),
    loadPersistedSettings: () =>
      mockState.persistedSettings ? { ...mockState.persistedSettings } : { ...DEFAULT_SETTINGS },
    savePersistedSettings: vi.fn((s: Record<string, unknown>) => {
      mockState.persistedSettings = { ...s }
    }),
    savePersistedSettingsAsync: vi.fn(async (s: Record<string, unknown>) => {
      mockState.persistedSettings = { ...s }
    })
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
    mockState.persistedSettings = null
    mockState.userDataDir = mkdtempSync(join(tmpdir(), 'mrga-vm-test-'))
    vi.clearAllMocks()
  })

  afterEach(() => {
    if (mockState.userDataDir.startsWith(join(tmpdir(), 'mrga-vm-test-'))) {
      rmSync(mockState.userDataDir, { recursive: true, force: true })
    }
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
    const win = createMockWindow()
    const vm = new ViewManager(win)
    try {
      const { savePersistedSettings, savePersistedSettingsAsync } = await import(
        '../../src/main/settings-persistence'
      )

      vm.updateSettings({ splitRatio: 0.35 })
      vm.updateSettings({ splitRatio: 0.4 })
      vm.updateSettings({ splitRatio: 0.45 })
      expect(savePersistedSettingsAsync).not.toHaveBeenCalled()
      expect(savePersistedSettings).not.toHaveBeenCalled()

      vi.advanceTimersByTime(350)
      expect(savePersistedSettingsAsync).toHaveBeenCalledTimes(1)
      expect(vi.mocked(savePersistedSettingsAsync).mock.calls[0][0].splitRatio).toBe(0.45)

      vm.updateSettings({ fontScale: 1.2 })
      expect(savePersistedSettings).not.toHaveBeenCalled()
      vm.dispose()
      expect(savePersistedSettings).toHaveBeenCalledTimes(1)
      expect(vi.mocked(savePersistedSettings).mock.calls[0][0].fontScale).toBe(1.2)
    } finally {
      vm.dispose()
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

  it('scopes feedUrl and activeSubreddit for subreddit search queries', () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)

    vm.navigateQuery('async', 'r/Rust')
    const st = vm.getState()
    expect(st.activeSubreddit).toBe('rust')
    expect(st.activeQuery).toBe('async')
    expect(st.feedUrl).toBe('https://old.reddit.com/r/rust/search/?q=async&restrict_sr=1')
    vm.dispose()
  })

  it('syncs nativeTheme.themeSource and reacts to system theme changes', () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)

    mockState.nativeTheme.shouldUseDarkColors = false
    vm.updateSettings({ theme: 'system' })
    expect(mockState.nativeTheme.themeSource).toBe('system')
    expect(win.setBackgroundColor).toHaveBeenLastCalledWith('#f7f4ee')

    mockState.nativeTheme.shouldUseDarkColors = true
    for (const listener of mockState.nativeThemeListeners) listener()
    expect(win.setBackgroundColor).toHaveBeenLastCalledWith('#131416')

    vm.dispose()
    expect(mockState.nativeThemeListeners.size).toBe(0)
  })

  it('exports and imports settings backups via dialog', async () => {
    const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await import('fs')
    const { tmpdir } = await import('os')
    const { join } = await import('path')
    const dir = mkdtempSync(join(tmpdir(), 'mrga-backup-'))
    const exportPath = join(dir, 'settings.json')
    const badPath = join(dir, 'bad.json')
    try {
      const win = createMockWindow()
      const vm = new ViewManager(win)
      vm.updateSettings({ theme: 'light', favorites: ['rust'], collapseAutoModerator: false })

      mockState.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: exportPath })
      const expRes = await vm.exportSettings()
      expect(expRes).toEqual({ ok: true, path: exportPath })
      const saved = JSON.parse(readFileSync(exportPath, 'utf-8'))
      expect(saved.format).toBe('mrga-settings')
      expect(saved.settings.favorites).toEqual(['rust'])

      vm.updateSettings({ theme: 'dark', favorites: [], collapseAutoModerator: true })
      mockState.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [exportPath] })
      const impRes = await vm.importSettings()
      expect(impRes.ok).toBe(true)
      expect(vm.getState().settings.theme).toBe('light')
      expect(vm.getState().settings.favorites).toEqual(['rust'])
      expect(vm.getState().settings.collapseAutoModerator).toBe(false)

      writeFileSync(badPath, '{"not":"settings"}', 'utf-8')
      mockState.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [badPath] })
      const badRes = await vm.importSettings()
      expect(badRes.ok).toBe(false)

      // Partial import backs up current settings and preserves unspecified keys
      const persistence = await import('../../src/main/settings-persistence')
      const backupSpy = vi.mocked(persistence.backupPersistedSettings)
      backupSpy.mockClear()
      vm.updateSettings({
        theme: 'dark',
        favorites: ['rust', 'typescript'],
        savedFolders: ['AI'],
        readPostIds: ['p1']
      })
      const partialPath = join(dir, 'partial.json')
      writeFileSync(partialPath, '{"theme":"light"}', 'utf-8')
      mockState.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [partialPath] })
      const partialRes = await vm.importSettings()
      expect(partialRes.ok).toBe(true)
      expect(backupSpy).toHaveBeenCalledTimes(1)
      expect(vm.getState().settings.theme).toBe('light')
      expect(vm.getState().settings.favorites).toEqual(['rust', 'typescript'])
      expect(vm.getState().settings.savedFolders).toEqual(['AI'])
      expect(vm.getState().settings.readPostIds).toEqual(['p1'])

      // Partial import with only savedFolders merges folders and keeps existing assignments,
      // while invalid keys are omitted instead of resetting current settings.
      vm.updateSettings({
        theme: 'light',
        savedFolders: ['AI', 'Docs'],
        savedItemFolders: { p1: ['AI'], p2: ['Docs'] }
      })
      const mergePath = join(dir, 'merge.json')
      writeFileSync(
        mergePath,
        JSON.stringify({ theme: 'broken', savedFolders: ['Linux'] }),
        'utf-8'
      )
      mockState.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [mergePath] })
      const mergeRes = await vm.importSettings()
      expect(mergeRes.ok).toBe(true)
      expect(vm.getState().settings.theme).toBe('light')
      expect(vm.getState().settings.savedFolders).toEqual(['AI', 'Docs', 'Linux'])
      expect(vm.getState().settings.savedItemFolders).toEqual({ p1: ['AI'], p2: ['Docs'] })

      vm.dispose()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('starts with sidebarCollapsed true when sidebarDefaultCollapsed is enabled', async () => {
    const persistence = await import('../../src/main/settings-persistence')
    const base = persistence.loadPersistedSettings()
    const spy = vi.spyOn(persistence, 'loadPersistedSettings').mockReturnValueOnce({
      ...base,
      sidebarDefaultCollapsed: true,
      sidebarCollapsed: false
    })
    try {
      const win = createMockWindow()
      const vm = new ViewManager(win)

      expect(vm.getState().settings.sidebarDefaultCollapsed).toBe(true)
      expect(vm.getState().settings.sidebarCollapsed).toBe(true)
      vm.dispose()
    } finally {
      spy.mockRestore()
    }
  })

  it('reuses in-flight background thread prefetch on foreground open without aborting active thread', async () => {
    const threadJson = (title: string) =>
      new Response(
        JSON.stringify([
          {
            data: {
              children: [
                {
                  kind: 't3',
                  data: { id: 'p1', name: 't3_p1', title, subreddit: 'rust' }
                }
              ]
            }
          },
          { data: { children: [] } }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )

    let resolveA!: (r: Response) => void
    let resolveB!: (r: Response) => void
    let callsA = 0
    let callsB = 0
    const signalsA: AbortSignal[] = []

    mockState.sesFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes('/comments/a/')) {
        callsA += 1
        if (init?.signal) signalsA.push(init.signal)
        return new Promise<Response>((resolve) => {
          resolveA = resolve
        })
      }
      if (url.includes('/comments/b/')) {
        callsB += 1
        return new Promise<Response>((resolve) => {
          resolveB = resolve
        })
      }
      return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 401 }))
    })

    const win = createMockWindow()
    const vm = new ViewManager(win)

    const fgA = vm.fetchThread('/r/rust/comments/a/test/', 'confidence', false)
    const bgB = vm.fetchThread('/r/rust/comments/b/test/', 'confidence', true)
    // Background prefetch must NOT abort foreground A
    expect(signalsA[0]?.aborted).toBe(false)

    resolveA(threadJson('Post A'))
    expect((await fgA).post.title).toBe('Post A')
    expect(callsA).toBe(1)

    // Opening B in foreground reuses the in-flight background prefetch promise
    const fgB = vm.fetchThread('/r/rust/comments/b/test/', 'confidence', false)
    expect(callsB).toBe(1)
    resolveB(threadJson('Post B'))
    expect((await Promise.all([bgB, fgB]))[1].post.title).toBe('Post B')

    vm.dispose()
  })

  it('uses a non-Chrome MRGA User-Agent header when downloading translation models via session.fetch', async () => {
    const capturedHeaders: Headers[] = []
    mockState.sesFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      capturedHeaders.push(new Headers(init?.headers))
      return new Response('', { status: 500 })
    })

    const win = createMockWindow()
    const vm = new ViewManager(win)
    // Trigger ru-en download (not bundled)
    const res = await vm.translateText('Привет мир тест', 'en')
    expect(res.ok).toBe(false)
    expect(capturedHeaders.length).toBeGreaterThan(0)
    expect(capturedHeaders[0].get('User-Agent')).toBe('MRGA/1.1.0')
    vm.dispose()
  })

  it('persists and restores lastSession, owns saved index mutations, and clears user data on signOut', async () => {
    const win = createMockWindow()
    const vm = new ViewManager(win)
    vm.navigateSubreddit('rust')
    vm.setSort('top')
    vm.setTimeRange('month')
    expect(vm.getState().settings.lastSession).toEqual({
      section: null,
      subreddit: 'rust',
      sort: 'top',
      timeRange: 'month'
    })

    const savedPost = {
      id: 's1',
      fullname: 't3_s1',
      title: 'Saved post',
      author: 'alice',
      subreddit: 'rust',
      domain: 'self.rust',
      permalink: '/r/rust/comments/s1/saved/',
      url: 'https://old.reddit.com/r/rust/comments/s1/saved/',
      score: 10,
      likes: null,
      numComments: 0,
      createdUtc: 1700000000,
      thumbnailUrl: null,
      flairText: null,
      isSelf: true,
      selftext: '',
      saved: true,
      stickied: false,
      over18: false,
      spoiler: false,
      media: { kind: 'none' as const }
    }
    vm.upsertSavedPost(savedPost)
    expect(vm.getSavedIndex().posts.map((p) => p.id)).toEqual(['s1'])

    const merged = vm.mergeSavedPage([savedPost], 'cursor1', 'page1')
    expect(merged.resumeAfter).toBe('cursor1')

    vm.removeSavedPost('s1')
    expect(vm.getSavedIndex().posts).toEqual([])
    vm.dispose()

    // New ViewManager instance restores lastSession before startup
    const vm2 = new ViewManager(createMockWindow())
    expect(vm2.getState().activeSubreddit).toBe('rust')
    expect(vm2.getState().feedSort).toBe('top')
    expect(vm2.getState().feedTimeRange).toBe('month')

    // signOut clears saved index, recentThreads, and lastSession
    vm2.upsertSavedPost(savedPost)
    await vm2.signOut()
    expect(vm2.getSavedIndex().posts).toEqual([])
    expect(vm2.getState().settings.recentThreads).toEqual([])
    expect(vm2.getState().settings.lastSession).toBeNull()
    vm2.dispose()
  })
})
