import { join } from 'path'
import { BrowserWindow, WebContentsView, session, shell } from 'electron'
import { computeLayoutBounds, DEFAULT_SIDEBAR_WIDTH } from '../core/layout-bounds'
import { shouldBlockRequest } from '../core/network-filter'
import type { AccountSnapshot } from '../core/reddit-dom'
import {
  recordRecentSubreddit,
  sanitizeSettings,
  toggleFavorite,
  type MrgaSettings
} from '../core/settings-store'
import {
  buildSectionUrl,
  buildSubredditUrl,
  classifyUrl,
  isLoggedOutRedirectUrl,
  isOAuthPopupUrl,
  isSignInCompleteUrl,
  sanitizeUserAgent,
  toModernRedditUrl,
  toOldRedditUrl,
  type FeedSort,
  type NavSection
} from '../core/url-router'
import { IPC, type ActiveThreadState, type ShellCommand, type ShellStateSnapshot } from '../shared/ipc'
import { loadPersistedSettings, savePersistedSettings } from './settings-persistence'

type SignInStage = 'idle' | 'bootstrapping' | 'login'

export class ViewManager {
  private readonly win: BrowserWindow
  private readonly feedView: WebContentsView
  private readonly threadView: WebContentsView
  private readonly modernView: WebContentsView
  private readonly partitionSession = session.fromPartition('persist:mrga')

  private settings: MrgaSettings
  private account: AccountSnapshot = {
    loggedIn: false,
    username: null,
    unreadCount: 0,
    subreddits: []
  }
  private accountLoading = true
  private activeSection: NavSection | null = 'home'
  private activeSubreddit: string | null = null
  private feedSort: FeedSort = 'hot'
  private feedUrl = 'https://old.reddit.com/best/'
  private thread: ActiveThreadState = {
    url: null,
    title: '',
    status: 'empty',
    errorMessage: null
  }
  private focusMode = false
  private modernOverlayUrl: string | null = null
  private shellOverlayOpen = false
  private authRequired = false
  private signInStage: SignInStage = 'idle'
  private isNarrow = false
  private isDestroyed = false
  private animatedSidebarWidth: number | null = null
  private sidebarAnimTimer: ReturnType<typeof setInterval> | null = null
  private signInCheckTimer: ReturnType<typeof setTimeout> | null = null
  private cookieListener: ((event: Electron.Event, cookie: Electron.Cookie, cause: string, removed: boolean) => void) | null = null

  private readonly cleanUA: string
  private accountSynced = false

  constructor(win: BrowserWindow) {
    this.win = win
    this.settings = loadPersistedSettings()

    this.cleanUA = sanitizeUserAgent(this.partitionSession.getUserAgent())
    this.partitionSession.setUserAgent(this.cleanUA)

    const redditPreload = join(__dirname, '../preload/reddit-preload.js')
    const basePrefs = {
      session: this.partitionSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: redditPreload
    }

    this.feedView = new WebContentsView({
      webPreferences: {
        ...basePrefs,
        additionalArguments: [
          '--mrga-pane=feed',
          `--mrga-theme=${this.settings.theme}`,
          `--mrga-density=${this.settings.density}`,
          `--mrga-font-scale=${this.settings.fontScale}`
        ]
      }
    })

    this.threadView = new WebContentsView({
      webPreferences: {
        ...basePrefs,
        additionalArguments: [
          '--mrga-pane=thread',
          `--mrga-theme=${this.settings.theme}`,
          `--mrga-density=${this.settings.density}`,
          `--mrga-font-scale=${this.settings.fontScale}`
        ]
      }
    })

    this.modernView = new WebContentsView({
      webPreferences: {
        session: this.partitionSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })

    this.feedView.setBackgroundColor(this.themeBg())
    this.threadView.setBackgroundColor(this.themeBg())
    this.modernView.setBackgroundColor(this.themeBg())

    this.win.contentView.addChildView(this.feedView)
    this.win.contentView.addChildView(this.threadView)
    this.win.contentView.addChildView(this.modernView)

    this.installNetworkFilter()
    this.bindViewEvents()

    this.win.on('resize', () => this.updateBounds())
    this.updateBounds()
  }

  private themeBg(): string {
    return this.settings.theme === 'light' ? '#f7f4ee' : '#131416'
  }

  private installNetworkFilter(): void {
    this.partitionSession.webRequest.onBeforeRequest((details, callback) => {
      const modernId = this.modernView.webContents.id
      if (this.signInStage !== 'idle' && details.webContentsId === modernId) {
        callback({ cancel: false })
        return
      }

      if (shouldBlockRequest(details.url, this.settings.adBlockEnabled)) {
        callback({ cancel: true })
        return
      }

      if (details.resourceType === 'mainFrame') {
        if (details.webContentsId !== modernId) {
          const rewritten = toOldRedditUrl(details.url)
          if (rewritten) {
            callback({ redirectURL: rewritten })
            return
          }
        }
      }

      callback({ cancel: false })
    })
  }

  private activateAuthGate(): void {
    this.authRequired = true
    this.accountLoading = false
    this.account = { loggedIn: false, username: null, unreadCount: 0, subreddits: [] }
    this.thread = { url: null, title: '', status: 'empty', errorMessage: null }
    this.feedView.webContents.stop()
    this.updateBounds()
    this.emitState()
  }

  private bindViewEvents(): void {
    const wireExternalPopups = (view: WebContentsView) => {
      view.webContents.setWindowOpenHandler(({ url }) => {
        if (isOAuthPopupUrl(url)) {
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              parent: this.win,
              width: 520,
              height: 660,
              autoHideMenuBar: true,
              backgroundColor: this.themeBg(),
              webPreferences: {
                session: this.partitionSession,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true
              }
            }
          }
        }
        const kind = classifyUrl(url)
        if (kind === 'external') {
          shell.openExternal(url)
          return { action: 'deny' }
        }
        if (kind === 'thread') {
          this.openThread(toOldRedditUrl(url) ?? url, 'Reddit Thread')
          return { action: 'deny' }
        }
        return { action: 'allow' }
      })
    }

    wireExternalPopups(this.feedView)
    wireExternalPopups(this.threadView)
    wireExternalPopups(this.modernView)

    this.feedView.webContents.on('will-redirect', (event, url) => {
      if (isLoggedOutRedirectUrl(url)) {
        event.preventDefault()
        this.activateAuthGate()
      }
    })

    this.feedView.webContents.on('did-navigate', (_event, url) => {
      if (isLoggedOutRedirectUrl(url)) {
        this.activateAuthGate()
        return
      }
      if (url.startsWith('https://old.reddit.com/') && classifyUrl(url) === 'feed') {
        this.authRequired = false
        this.updateBounds()
        this.emitState()
      }
    })

    this.feedView.webContents.on('did-fail-load', (_event, errorCode) => {
      if (errorCode === -3) return
      this.accountLoading = false
      this.emitState()
    })

    this.feedView.webContents.on('did-finish-load', () => {
      this.accountLoading = false
      this.emitState()
      if (!this.authRequired && !this.accountSynced) {
        void this.syncAccountFromApi()
      }
    })

    this.modernView.webContents.on('did-finish-load', () => {
      this.scheduleSignInCheck(300)
    })

    this.modernView.webContents.on('did-navigate-in-page', () => {
      this.scheduleSignInCheck(300)
    })

    this.cookieListener = (_event, cookie, _cause, removed) => {
      if (removed || this.signInStage !== 'login') return
      if (cookie.name === 'reddit_session' || cookie.name === 'token_v2') {
        this.scheduleSignInCheck(500)
      }
    }
    this.partitionSession.cookies.on('changed', this.cookieListener)

    this.threadView.webContents.on('did-start-loading', () => {
      if (!this.thread.url) return
      this.thread = { ...this.thread, status: 'loading', errorMessage: null }
      this.updateBounds()
      this.emitState()
    })

    this.threadView.webContents.on('dom-ready', () => {
      if (!this.thread.url) return
      const currentUrl = this.threadView.webContents.getURL()
      if (isLoggedOutRedirectUrl(currentUrl)) {
        this.activateAuthGate()
        return
      }
      const pageTitle = this.threadView.webContents.getTitle()
      this.thread = {
        ...this.thread,
        title:
          pageTitle && pageTitle !== 'Reddit'
            ? pageTitle.replace(/ : r\/\w+$/, '')
            : this.thread.title,
        status: 'ready',
        errorMessage: null
      }
      this.updateBounds()
      this.emitState()
    })

    this.threadView.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
      if (errorCode === -3 || !this.thread.url) return
      this.thread = {
        ...this.thread,
        status: 'error',
        errorMessage: errorDescription || `Failed to load page (code ${errorCode}).`
      }
      this.updateBounds()
      this.emitState()
    })
  }

  private safeLoadUrl(view: WebContentsView, url: string): void {
    if (this.isDestroyed || this.win.isDestroyed() || view.webContents.isDestroyed()) return
    view.webContents.loadURL(url).catch(() => undefined)
  }

  public start(): void {
    if (this.isDestroyed || this.win.isDestroyed()) return
    this.feedView.webContents.loadURL(this.feedUrl).catch(() => {
      this.accountLoading = false
      this.emitState()
    })
  }

  public getState(): ShellStateSnapshot {
    return {
      settings: this.settings,
      account: this.account,
      accountLoading: this.accountLoading,
      activeSection: this.activeSection,
      activeSubreddit: this.activeSubreddit,
      feedSort: this.feedSort,
      feedUrl: this.feedUrl,
      thread: this.thread,
      focusMode: this.focusMode,
      modernOverlayUrl: this.modernOverlayUrl,
      shellOverlayOpen: this.shellOverlayOpen,
      authRequired: this.authRequired,
      signingIn: this.signInStage !== 'idle',
      isNarrow: this.isNarrow,
      platform: process.platform
    }
  }

  public emitState(): void {
    if (this.isDestroyed || this.win.isDestroyed()) return
    this.win.webContents.send(IPC.STATE_UPDATED, this.getState())
  }

  public sendShellCommand(command: ShellCommand): void {
    if (this.isDestroyed || this.win.isDestroyed()) return
    this.win.webContents.send(IPC.SHELL_COMMAND, command)
  }

  private stopSidebarAnimation(): void {
    if (this.sidebarAnimTimer) {
      clearInterval(this.sidebarAnimTimer)
      this.sidebarAnimTimer = null
    }
    this.animatedSidebarWidth = null
  }

  private animateSidebarWidth(fromCollapsed: boolean, toCollapsed: boolean): void {
    this.stopSidebarAnimation()
    if (fromCollapsed === toCollapsed || this.authRequired || this.shellOverlayOpen) {
      this.updateBounds()
      return
    }
    const startWidth = fromCollapsed ? 0 : DEFAULT_SIDEBAR_WIDTH
    const endWidth = toCollapsed ? 0 : DEFAULT_SIDEBAR_WIDTH
    const durationMs = 180
    const startedAt = Date.now()

    this.animatedSidebarWidth = startWidth
    this.updateBounds()

    this.sidebarAnimTimer = setInterval(() => {
      if (this.isDestroyed || this.win.isDestroyed()) {
        this.stopSidebarAnimation()
        return
      }
      const elapsed = Date.now() - startedAt
      const progress = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      this.animatedSidebarWidth = Math.round(startWidth + (endWidth - startWidth) * eased)
      this.updateBounds()
      if (progress >= 1) {
        this.stopSidebarAnimation()
        this.updateBounds()
      }
    }, 16)
  }

  public updateBounds(): void {
    if (this.isDestroyed || this.win.isDestroyed()) return
    const [windowWidth, windowHeight] = this.win.getContentSize()
    const isAnimatingSidebar = this.animatedSidebarWidth !== null
    const bounds = computeLayoutBounds({
      windowWidth,
      windowHeight,
      sidebarCollapsed: isAnimatingSidebar ? false : this.settings.sidebarCollapsed,
      sidebarWidth: isAnimatingSidebar ? this.animatedSidebarWidth! : undefined,
      splitRatio: this.settings.splitRatio,
      hasActiveThread: Boolean(this.thread.url),
      threadStatus: this.thread.status,
      focusMode: this.focusMode,
      modernOverlayUrl: this.modernOverlayUrl,
      shellOverlayOpen: this.shellOverlayOpen,
      authRequired: this.authRequired
    })

    this.isNarrow = bounds.isNarrow

    this.feedView.setVisible(bounds.feed.visible)
    if (bounds.feed.visible) {
      this.feedView.setBounds({
        x: bounds.feed.x,
        y: bounds.feed.y,
        width: bounds.feed.width,
        height: bounds.feed.height
      })
    }

    this.threadView.setVisible(bounds.thread.visible)
    if (bounds.thread.visible) {
      this.threadView.setBounds({
        x: bounds.thread.x,
        y: bounds.thread.y,
        width: bounds.thread.width,
        height: bounds.thread.height
      })
    }

    this.modernView.setVisible(bounds.modern.visible)
    if (bounds.modern.visible) {
      this.modernView.setBounds({
        x: bounds.modern.x,
        y: bounds.modern.y,
        width: bounds.modern.width,
        height: bounds.modern.height
      })
    }
  }

  public navigateSection(section: NavSection): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.activeSection = section
    this.activeSubreddit = null
    this.feedUrl = buildSectionUrl(section, this.account.username, 'old.reddit.com')
    this.authRequired = false
    this.updateBounds()
    this.emitState()
    this.feedView.webContents.loadURL(this.feedUrl).catch(() => undefined)
  }

  public navigateSubreddit(subreddit: string): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.activeSection = null
    const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
    this.activeSubreddit = clean || null
    this.settings = recordRecentSubreddit(this.settings, clean)
    savePersistedSettings(this.settings)
    this.feedUrl = buildSubredditUrl(
      clean,
      this.feedSort === 'hot' ? undefined : this.feedSort,
      'old.reddit.com'
    )
    this.authRequired = false
    this.updateBounds()
    this.emitState()
    this.feedView.webContents.loadURL(this.feedUrl).catch(() => undefined)
  }

  public navigateQuery(query: string): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.activeSection = null
    this.activeSubreddit = null
    this.feedUrl = buildSubredditUrl(query, undefined, 'old.reddit.com')
    this.authRequired = false
    this.updateBounds()
    this.emitState()
    this.feedView.webContents.loadURL(this.feedUrl).catch(() => undefined)
  }

  public setSort(sort: FeedSort): void {
    this.feedSort = sort
    if (this.activeSubreddit) {
      this.feedUrl = buildSubredditUrl(this.activeSubreddit, sort, 'old.reddit.com')
      this.feedView.webContents.loadURL(this.feedUrl).catch(() => undefined)
    }
    this.emitState()
  }

  public openThread(url: string, title: string): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    const targetUrl = toOldRedditUrl(url) ?? url
    this.thread = {
      url: targetUrl,
      title: title || 'Reddit Thread',
      status: 'loading',
      errorMessage: null
    }
    this.updateBounds()
    this.emitState()
    this.threadView.webContents.loadURL(targetUrl).catch(() => undefined)
  }

  public closeThread(): void {
    this.focusMode = false
    this.thread = { url: null, title: '', status: 'empty', errorMessage: null }
    this.updateBounds()
    this.emitState()
  }

  public retryThread(): void {
    if (!this.thread.url) return
    this.openThread(this.thread.url, this.thread.title)
  }

  public openExternal(url: string): void {
    shell.openExternal(url).catch(() => undefined)
  }

  public openModern(url?: string): void {
    this.signInStage = 'idle'
    const raw = url || this.thread.url || this.feedUrl
    const modernUrl = toModernRedditUrl(raw)
    this.modernOverlayUrl = modernUrl
    this.updateBounds()
    this.emitState()
    this.modernView.webContents.loadURL(modernUrl).catch(() => undefined)
  }

  public closeModern(): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.updateBounds()
    this.emitState()
  }

  public openSignIn(): void {
    if (this.signInStage !== 'idle') return
    void this.openSignInFlow()
  }

  private scheduleSignInCheck(delayMs: number): void {
    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
    if (this.signInCheckTimer) clearTimeout(this.signInCheckTimer)
    this.signInCheckTimer = setTimeout(() => {
      this.signInCheckTimer = null
      void this.checkSignInCompleted()
    }, delayMs)
  }

  private async syncAccountFromApi(): Promise<void> {
    if (this.isDestroyed || this.win.isDestroyed()) return
    try {
      const meRes = await this.partitionSession.fetch('https://old.reddit.com/api/me.json', {
        headers: { 'User-Agent': this.cleanUA, Accept: 'application/json' }
      })
      if (!meRes.ok) return
      const meData = (await meRes.json()) as { data?: { name?: string; inbox_count?: number } }
      const username = meData?.data?.name
      if (typeof username !== 'string' || !username) return

      const subsRes = await this.partitionSession.fetch(
        'https://old.reddit.com/subreddits/mine/subscriber.json?limit=100',
        { headers: { 'User-Agent': this.cleanUA, Accept: 'application/json' } }
      )
      const subsSet = new Set<string>(this.account.subreddits)
      if (subsRes.ok) {
        const subsData = (await subsRes.json()) as {
          data?: { children?: Array<{ data?: { display_name?: string } }> }
        }
        for (const child of subsData?.data?.children ?? []) {
          const name = child?.data?.display_name?.trim().toLowerCase()
          if (name) subsSet.add(name)
        }
      }

      if (this.isDestroyed || this.win.isDestroyed()) return
      this.accountSynced = true
      this.account = {
        loggedIn: true,
        username,
        unreadCount:
          typeof meData?.data?.inbox_count === 'number' && meData.data.inbox_count > 0
            ? meData.data.inbox_count
            : this.account.unreadCount,
        subreddits: Array.from(subsSet).sort((a, b) => a.localeCompare(b))
      }
      this.accountLoading = false
      this.emitState()
    } catch {
      // Keep DOM-scraped snapshot on transient network errors
    }
  }

  private async checkSignInCompleted(): Promise<void> {
    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
    if (this.modernView.webContents.isDestroyed()) return

    const currentUrl = this.modernView.webContents.getURL()
    if (!isSignInCompleteUrl(currentUrl)) return

    try {
      const username = await this.modernView.webContents.executeJavaScript(
        `fetch('/api/me.json', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => (d && d.data && typeof d.data.name === 'string' && d.data.name) ? d.data.name : null).catch(() => null)`
      )
      if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
      if (typeof username === 'string' && username.length > 0) {
        this.signInStage = 'idle'
        this.authRequired = false
        this.accountSynced = false
        this.account = { ...this.account, loggedIn: true, username }
        this.accountLoading = true
        this.modernOverlayUrl = null
        this.feedUrl = 'https://old.reddit.com/best/'
        this.updateBounds()
        this.emitState()
        this.safeLoadUrl(this.feedView, this.feedUrl)
      }
    } catch {
      // Page may be navigating; ignore and wait for next check
    }
  }

  private async clearStaleRedditCookies(): Promise<void> {
    try {
      const sessionCookies = await this.partitionSession.cookies.get({
        domain: 'reddit.com',
        name: 'reddit_session'
      })
      if (sessionCookies.length > 0) return

      const redditCookies = await this.partitionSession.cookies.get({ domain: 'reddit.com' })
      for (const cookie of redditCookies) {
        const domain = cookie.domain?.startsWith('.') ? cookie.domain.slice(1) : cookie.domain
        if (!domain) continue
        const protocol = cookie.secure ? 'https:' : 'http:'
        const url = `${protocol}//${domain}${cookie.path || '/'}`
        await this.partitionSession.cookies.remove(url, cookie.name).catch(() => undefined)
      }
    } catch {
      // Proceed even if selective cookie cleanup fails partially
    }
  }

  private async openSignInFlow(): Promise<void> {
    this.signInStage = 'bootstrapping'
    this.modernOverlayUrl = null
    this.updateBounds()
    this.emitState()

    await this.clearStaleRedditCookies()

    if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return

    try {
      await this.modernView.webContents.loadURL('https://www.reddit.com/')
    } catch {
      // Continue polling or fallback to login URL below
    }

    for (let i = 0; i < 32; i++) {
      if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) {
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) {
        return
      }
      try {
        const ready = await this.modernView.webContents.executeJavaScript(
          `Boolean(document.querySelector("shreddit-post, a[href*='/login'], #login-button"))`
        )
        if (ready) break
      } catch {
        // Page may be mid-redirect during JS challenge
      }
    }

    if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return

    this.signInStage = 'login'
    try {
      await this.modernView.webContents.loadURL('https://www.reddit.com/login/')
    } catch {
      // Reveal view even if loadURL threw on a partial redirect
    }

    // Keep the login view hidden until the form hydrates so neither the feed nor a blank frame flashes.
    for (let i = 0; i < 17; i++) {
      if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
      try {
        const hasInput = await this.modernView.webContents.executeJavaScript(`(() => {
          const walk = (root) => {
            for (const el of root.querySelectorAll('*')) {
              if (el.tagName === 'INPUT') return true;
              if (el.shadowRoot && walk(el.shadowRoot)) return true;
            }
            return false;
          };
          return walk(document);
        })()`)
        if (hasInput) break
      } catch {
        // Login page may still be initializing
      }
      await new Promise((resolve) => setTimeout(resolve, 150))
    }

    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return

    this.modernOverlayUrl = 'https://www.reddit.com/login/'
    this.updateBounds()
    this.emitState()
  }

  public refreshFeed(): void {
    if (this.modernOverlayUrl) {
      this.modernView.webContents.reload()
      return
    }
    this.authRequired = false
    this.accountLoading = true
    this.updateBounds()
    this.emitState()
    this.feedView.webContents.loadURL(this.feedUrl).catch(() => undefined)
  }

  public updateSettings(partial: Partial<MrgaSettings>): void {
    const prevCollapsed = this.settings.sidebarCollapsed
    this.settings = sanitizeSettings({ ...this.settings, ...partial })
    savePersistedSettings(this.settings)

    const bg = this.themeBg()
    this.win.setBackgroundColor(bg)
    this.feedView.setBackgroundColor(bg)
    this.threadView.setBackgroundColor(bg)
    this.modernView.setBackgroundColor(bg)

    this.feedView.webContents.send(IPC.APPLY_SETTINGS, this.settings)
    this.threadView.webContents.send(IPC.APPLY_SETTINGS, this.settings)

    if (typeof partial.sidebarCollapsed === 'boolean' && prevCollapsed !== this.settings.sidebarCollapsed) {
      this.animateSidebarWidth(prevCollapsed, this.settings.sidebarCollapsed)
    } else {
      this.updateBounds()
    }
    this.emitState()
  }

  public toggleFavorite(subreddit: string): void {
    this.settings = toggleFavorite(this.settings, subreddit)
    savePersistedSettings(this.settings)
    this.emitState()
  }

  public toggleFocusMode(): void {
    if (!this.thread.url) return
    this.focusMode = !this.focusMode
    this.updateBounds()
    this.emitState()
  }

  public setOverlayOpen(open: boolean): void {
    this.shellOverlayOpen = open
    this.updateBounds()
  }

  public handleAccountSnapshot(snapshot: AccountSnapshot): void {
    this.account = snapshot
    this.accountLoading = false
    this.emitState()
  }

  public dispose(): void {
    this.stopSidebarAnimation()
    if (this.signInCheckTimer) {
      clearTimeout(this.signInCheckTimer)
      this.signInCheckTimer = null
    }
    if (this.cookieListener) {
      this.partitionSession.cookies.removeListener('changed', this.cookieListener)
      this.cookieListener = null
    }
    this.isDestroyed = true
  }
}
