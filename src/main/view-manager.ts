import { readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, dialog, nativeTheme, WebContentsView, session, shell } from 'electron'
import {
  computeLayoutBounds,
  computeResponsiveSidebarWidth
} from '../core/layout-bounds'
import { shouldBlockRequest } from '../core/network-filter'
import type { AccountSnapshot } from '../core/reddit-dom'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  FeedTimeRange,
  RedditComment,
  RedditCustomFeed,
  RedditPost,
  RedgifsResolveResult,
  SaveMediaParams,
  SaveMediaResult,
  SubmitPostParams,
  SubmitPostResult,
  SubredditAbout,
  SubredditSuggestion,
  ThreadResult,
  UpdateCheckResult,
  UserProfileResult,
  UserProfileTab
} from '../core/reddit-types'
import {
  mergeSavedIndexPage,
  removeSavedIndexState,
  upsertSavedIndexState,
  type SavedIndexState
} from '../core/saved-index'
import { sanitizeSavedFolders } from '../core/saved-organizer'
import {
  normalizeSubredditName,
  parseSettingsBackup,
  recordRecentSubreddit,
  resolveEffectiveTheme,
  sanitizeSettings,
  serializeSettingsBackup,
  toggleFavorite,
  type MrgaSettings
} from '../core/settings-store'
import {
  buildSectionUrl,
  buildSubredditUrl,
  classifyUrl,
  isOAuthPopupUrl,
  isSignInCompleteUrl,
  sanitizeUserAgent,
  toModernRedditUrl,
  toOldRedditUrl,
  type NavSection
} from '../core/url-router'
import type { TranslationTargetLang } from '../core/translation'
import {
  IPC,
  type ActiveThreadState,
  type FetchFeedRequest,
  type SettingsExportResult,
  type SettingsImportResult,
  type ShellCommand,
  type ShellStateSnapshot,
  type TranslateTextResult,
  type TranslationCacheInfo,
  type TranslationProgressEvent
} from '../shared/ipc'
import { copyImageToClipboard, saveMediaToDisk } from './media-actions'
import { RedditService } from './reddit-service'
import {
  clearSavedIndexFile,
  loadSavedIndexState,
  saveSavedIndexStateAsync,
  saveSavedIndexStateSync
} from './saved-index-persistence'
import { RedgifsResolver } from './redgifs-resolver'
import {
  backupPersistedSettings,
  loadPersistedSettings,
  savePersistedSettings,
  savePersistedSettingsAsync
} from './settings-persistence'
import { TranslationService } from './translation-service'
import { checkLatestRelease } from './update-checker'

type SignInStage = 'idle' | 'bootstrapping' | 'login'

export class ViewManager {
  private readonly win: BrowserWindow
  private modernView: WebContentsView | null = null
  private readonly partitionSession = session.fromPartition('persist:mrga')
  private readonly cleanUA: string
  private readonly redditService: RedditService
  private readonly redgifsResolver: RedgifsResolver
  private readonly translationService: TranslationService
  private readonly onWindowResize = () => this.updateBounds()
  private readonly onNativeThemeUpdated = () => this.applyThemeToNativeViews()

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
  private activeFlair: string | null = null
  private activeCustomFeed: RedditCustomFeed | null = null
  private activeQuery: string | null = null
  private activeUser: string | null = null
  private activeUserTab: UserProfileTab = 'overview'
  private feedSort: FeedSort = 'best'
  private feedTimeRange: FeedTimeRange = 'week'
  private feedUrl = 'https://old.reddit.com/best/'
  private updateInfo: UpdateCheckResult | null = null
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
  private settingsSaveTimer: ReturnType<typeof setTimeout> | null = null
  private settingsDirty = false
  private savedIndex: SavedIndexState | null = null
  private savedIndexSaveTimer: ReturnType<typeof setTimeout> | null = null
  private savedIndexDirty = false
  private activeFeedAbort: AbortController | null = null
  private authGeneration = 0
  private activeThreadAbort: AbortController | null = null
  private prefetchThreadAbort: AbortController | null = null
  private prefetchThreadKey: string | null = null
  private readonly inFlightThreads = new Map<
    string,
    { promise: Promise<ThreadResult>; controller: AbortController }
  >()
  private cookieListener:
    | ((event: Electron.Event, cookie: Electron.Cookie, cause: string, removed: boolean) => void)
    | null = null

  constructor(win: BrowserWindow) {
    this.win = win
    this.settings = loadPersistedSettings()
    if (this.settings.sidebarDefaultCollapsed) {
      this.settings = { ...this.settings, sidebarCollapsed: true }
    }
    const lastSession = this.settings.lastSession ?? null
    if (lastSession) {
      this.feedSort = lastSession.sort
      this.feedTimeRange = lastSession.timeRange
      if (lastSession.subreddit) {
        this.activeSection = null
        this.activeSubreddit = lastSession.subreddit
        this.feedUrl = buildSubredditUrl(
          lastSession.subreddit,
          lastSession.sort === 'best' ? undefined : lastSession.sort,
          'old.reddit.com'
        )
      } else if (lastSession.section) {
        this.activeSection = lastSession.section
        this.activeSubreddit = null
        this.feedUrl = buildSectionUrl(lastSession.section, null, 'old.reddit.com')
      }
    }

    this.cleanUA = sanitizeUserAgent(this.partitionSession.getUserAgent())
    this.partitionSession.setUserAgent(this.cleanUA)
    this.redditService = new RedditService(this.partitionSession, this.cleanUA)
    this.redgifsResolver = new RedgifsResolver(this.cleanUA)
    const userDataDir = typeof app.getPath === 'function' ? app.getPath('userData') : process.cwd()
    const bundledModelsDir = app.isPackaged
      ? join(process.resourcesPath, 'translation-models')
      : join(__dirname, '../../build/translation-models')
    this.translationService = new TranslationService({
      modelsDir: join(userDataDir, 'translation-models'),
      bundledModelsDir,
      workerPath: join(__dirname, 'translation-worker.js'),
      fetchFn: (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url
        const headers = new Headers(init?.headers)
        // Mozilla attachments CDN returns HTTP 406 for Chrome/Electron User-Agent strings.
        headers.set('User-Agent', `MRGA/${app.getVersion()}`)
        return this.partitionSession.fetch(url, { ...init, headers })
      },
      onProgress: (event: TranslationProgressEvent) => {
        if (!this.isDestroyed && !this.win.isDestroyed()) {
          this.win.webContents.send(IPC.TRANSLATION_PROGRESS, event)
        }
      }
    })

    this.installNetworkFilter()
    this.bindCookieListener()

    this.win.on('resize', this.onWindowResize)
    nativeTheme?.on?.('updated', this.onNativeThemeUpdated)
    this.applyThemeToNativeViews()
    this.updateBounds()
  }

  private themeBg(): string {
    const prefersDark = Boolean(nativeTheme?.shouldUseDarkColors)
    return resolveEffectiveTheme(this.settings.theme, prefersDark) === 'light'
      ? '#f7f4ee'
      : '#131416'
  }

  private applyThemeToNativeViews(): void {
    if (nativeTheme) {
      nativeTheme.themeSource = this.settings.theme
    }
    const bg = this.themeBg()
    if (!this.isDestroyed && !this.win.isDestroyed()) {
      this.win.setBackgroundColor(bg)
    }
    if (this.modernView && !this.modernView.webContents.isDestroyed()) {
      this.modernView.setBackgroundColor(bg)
    }
  }

  private installNetworkFilter(): void {
    this.partitionSession.webRequest.onBeforeRequest((details, callback) => {
      const modernId =
        this.modernView && !this.modernView.webContents.isDestroyed()
          ? this.modernView.webContents.id
          : null
      if (this.signInStage !== 'idle' && modernId !== null && details.webContentsId === modernId) {
        callback({ cancel: false })
        return
      }
      if (shouldBlockRequest(details.url, this.settings.adBlockEnabled)) {
        callback({ cancel: true })
        return
      }
      callback({ cancel: false })
    })
  }

  private bindCookieListener(): void {
    this.cookieListener = (_event, cookie, _cause, removed) => {
      if (removed || this.signInStage !== 'login') return
      if (cookie.name === 'reddit_session' || cookie.name === 'token_v2') {
        this.scheduleSignInCheck(500)
      }
    }
    this.partitionSession.cookies.on('changed', this.cookieListener)
  }

  private ensureModernView(): WebContentsView {
    if (this.modernView && !this.modernView.webContents.isDestroyed()) {
      return this.modernView
    }
    const view = new WebContentsView({
      webPreferences: {
        session: this.partitionSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: Boolean(process.env.ELECTRON_RENDERER_URL)
      }
    })
    view.setBackgroundColor(this.themeBg())
    this.win.contentView.addChildView(view)
    this.bindModernViewEvents(view)
    this.modernView = view
    return view
  }

  private destroyModernView(): void {
    const view = this.modernView
    if (!view) return
    this.modernView = null
    try {
      if (!this.win.isDestroyed()) {
        this.win.contentView.removeChildView(view)
      }
    } catch {
      // Ignore if already detached during teardown
    }
    try {
      if (!view.webContents.isDestroyed()) {
        view.webContents.close()
      }
    } catch {
      // Ignore if already closed
    }
  }

  private bindModernViewEvents(view: WebContentsView): void {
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
      if (classifyUrl(url) === 'external') {
        shell.openExternal(url)
        return { action: 'deny' }
      }
      return { action: 'allow' }
    })

    view.webContents.on('did-finish-load', () => {
      this.scheduleSignInCheck(300)
    })

    view.webContents.on('did-navigate-in-page', () => {
      this.scheduleSignInCheck(300)
    })

    view.webContents.on('will-navigate', (event, url) => {
      if (this.signInStage !== 'idle') return
      if (classifyUrl(url) === 'external') {
        event.preventDefault()
        shell.openExternal(url)
      }
    })
  }

  public start(): void {
    void this.syncAccount()
    if (!process.env.MRGA_SMOKE_SCREENSHOT) {
      void this.checkUpdates(false)
    }
  }

  public async checkUpdates(force = false): Promise<UpdateCheckResult | null> {
    const info = await checkLatestRelease(app.getVersion(), force)
    if (info && !this.isDestroyed && !this.win.isDestroyed()) {
      this.updateInfo = info
      this.emitState()
    }
    return info
  }

  private async syncAccount(): Promise<void> {
    if (this.isDestroyed || this.win.isDestroyed()) return
    const gen = this.authGeneration
    if (!this.account.loggedIn) {
      this.accountLoading = true
      this.emitState()
    }

    try {
      const result = await this.redditService.fetchAccount()
      if (this.isDestroyed || this.win.isDestroyed() || gen !== this.authGeneration) return

      if (result.transientError) {
        // Keep existing session state on transient 429/network errors instead of bouncing to sign-in.
        if (this.account.loggedIn) {
          this.authRequired = false
        } else {
          const sessionCookies = await this.partitionSession.cookies
            .get({ domain: 'reddit.com', name: 'reddit_session' })
            .catch(() => [])
          if (gen !== this.authGeneration) return
          this.authRequired = sessionCookies.length === 0
        }
      } else {
        this.account = result.account
        this.authRequired = result.authRequired || !result.account.loggedIn
      }
    } catch (err) {
      if (process.env.MRGA_DEBUG_FETCH === '1') {
        console.error('[mrga-syncAccount] error:', err)
      }
    } finally {
      if (!this.isDestroyed && !this.win.isDestroyed() && gen === this.authGeneration) {
        this.accountLoading = false
        this.updateBounds()
        this.emitState()
      }
    }
  }

  public getState(): ShellStateSnapshot {
    return {
      settings: this.settings,
      account: this.account,
      accountLoading: this.accountLoading,
      activeSection: this.activeSection,
      activeSubreddit: this.activeSubreddit,
      activeFlair: this.activeFlair,
      activeCustomFeed: this.activeCustomFeed,
      activeQuery: this.activeQuery,
      activeUser: this.activeUser,
      activeUserTab: this.activeUserTab,
      feedSort: this.feedSort,
      feedTimeRange: this.feedTimeRange,
      feedUrl: this.feedUrl,
      thread: this.thread,
      focusMode: this.focusMode,
      modernOverlayUrl: this.modernOverlayUrl,
      shellOverlayOpen: this.shellOverlayOpen,
      authRequired: this.authRequired,
      signingIn: this.signInStage !== 'idle',
      isNarrow: this.isNarrow,
      platform: process.platform,
      updateInfo: this.updateInfo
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
    if (!this.modernOverlayUrl || fromCollapsed === toCollapsed || this.shellOverlayOpen) {
      this.updateBounds()
      return
    }
    const [windowWidth, windowHeight] = this.win.getContentSize()
    const targetSidebarWidth = computeResponsiveSidebarWidth(windowWidth, windowHeight)
    const startWidth = fromCollapsed ? 0 : targetSidebarWidth
    const endWidth = toCollapsed ? 0 : targetSidebarWidth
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
    const responsiveSidebarWidth = computeResponsiveSidebarWidth(windowWidth, windowHeight)
    const bounds = computeLayoutBounds({
      windowWidth,
      windowHeight,
      sidebarCollapsed: isAnimatingSidebar ? false : this.settings.sidebarCollapsed,
      sidebarWidth: isAnimatingSidebar ? this.animatedSidebarWidth! : responsiveSidebarWidth,
      splitRatio: this.settings.splitRatio,
      hasActiveThread: Boolean(this.thread.url),
      threadStatus: this.thread.status,
      focusMode: this.focusMode,
      modernOverlayUrl: this.modernOverlayUrl,
      shellOverlayOpen: this.shellOverlayOpen,
      authRequired: this.authRequired
    })

    this.isNarrow = bounds.isNarrow

    if (this.modernView && !this.modernView.webContents.isDestroyed()) {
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
  }

  private scheduleSettingsSave(delayMs = 350): void {
    this.settingsDirty = true
    if (this.settingsSaveTimer) clearTimeout(this.settingsSaveTimer)
    this.settingsSaveTimer = setTimeout(() => {
      this.settingsSaveTimer = null
      if (!this.settingsDirty) return
      this.settingsDirty = false
      void savePersistedSettingsAsync(this.settings)
    }, delayMs)
  }

  public flushSettingsSave(): void {
    if (this.settingsSaveTimer) {
      clearTimeout(this.settingsSaveTimer)
      this.settingsSaveTimer = null
    }
    if (!this.settingsDirty) return
    this.settingsDirty = false
    savePersistedSettings(this.settings)
  }

  public async fetchFeed(params?: FetchFeedRequest): Promise<FeedPageResult> {
    const gen = this.authGeneration
    let controller: AbortController | null = null
    if (!params?.after) {
      this.activeFeedAbort?.abort()
      controller = new AbortController()
      this.activeFeedAbort = controller
    }
    const hasExplicitTarget = Boolean(
      params &&
        ('section' in params ||
          'subreddit' in params ||
          'customFeed' in params ||
          'query' in params)
    )
    const resolvedSection = hasExplicitTarget ? (params?.section ?? null) : this.activeSection
    const resolvedSubreddit = hasExplicitTarget
      ? (params?.subreddit ?? null)
      : this.activeSubreddit
    const resolvedFlair = hasExplicitTarget ? (params?.flair ?? null) : this.activeFlair
    const resolvedCustomFeed = hasExplicitTarget
      ? (params?.customFeed ?? null)
      : this.activeCustomFeed
    const resolvedQuery = hasExplicitTarget ? (params?.query ?? null) : this.activeQuery
    const resolvedSort = params?.sort ?? this.feedSort
    const resolvedTimeRange = params?.timeRange ?? this.feedTimeRange
    let result: FeedPageResult
    try {
      result = await this.redditService.fetchFeed(
        {
          section: resolvedSection,
          subreddit: resolvedSubreddit,
          flair: resolvedFlair,
          customFeed: resolvedCustomFeed,
          query: resolvedQuery,
          sort: resolvedSort,
          timeRange: resolvedTimeRange,
          after: params?.after ?? null,
          inboxFilter: params?.inboxFilter,
          username: this.account.username
        },
        controller?.signal
      )
    } finally {
      if (controller && this.activeFeedAbort === controller) {
        this.activeFeedAbort = null
      }
    }
    if (result.authRequired && gen === this.authGeneration) {
      this.authRequired = true
      this.updateBounds()
      this.emitState()
    } else {
      if (resolvedSection === 'inbox' && !params?.after && params?.inboxFilter === 'unread') {
        const nextUnread = result.inboxItems?.length ?? 0
        if (this.account.unreadCount !== nextUnread) {
          this.account = { ...this.account, unreadCount: nextUnread }
          this.emitState()
        }
      }
      for (const item of result.items) {
        if (item.media.kind === 'video' && item.media.redgifsSlug) {
          this.redgifsResolver.prefetch(item.media.redgifsSlug)
        }
      }
    }
    return result
  }

  public async resolveRedgifs(slug: string): Promise<RedgifsResolveResult> {
    return this.redgifsResolver.resolve(slug)
  }

  public async translateText(
    text: string,
    target?: TranslationTargetLang
  ): Promise<TranslateTextResult> {
    return this.translationService.translate(text, target ?? this.settings.translationTarget)
  }

  public getTranslationCache(): TranslationCacheInfo {
    return this.translationService.getCacheInfo()
  }

  public async clearTranslationCache(): Promise<{ ok: boolean; error?: string }> {
    return this.translationService.clearCache()
  }

  public async createCustomFeed(
    displayName: string,
    subreddits: string[]
  ): Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }> {
    const username = this.account.username
    if (!username) return { ok: false, error: 'Sign in required to create custom feeds.' }
    const res = await this.redditService.createCustomFeed(username, displayName, subreddits)
    if (res.ok && res.feed) {
      const nextFeeds = [...(this.account.customFeeds ?? []), res.feed].sort((a, b) =>
        a.displayName.localeCompare(b.displayName)
      )
      this.account = { ...this.account, customFeeds: nextFeeds }
      this.emitState()
    }
    return res
  }

  public async updateCustomFeed(
    path: string,
    displayName: string,
    subreddits: string[]
  ): Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }> {
    const res = await this.redditService.updateCustomFeed(path, displayName, subreddits)
    if (res.ok && res.feed) {
      const targetKey = path.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
      const nextFeeds = (this.account.customFeeds ?? [])
        .map((f) =>
          f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey ? res.feed! : f
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
      this.account = { ...this.account, customFeeds: nextFeeds }
      if (
        this.activeCustomFeed &&
        this.activeCustomFeed.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
      ) {
        this.activeCustomFeed = res.feed
      }
      this.emitState()
    }
    return res
  }

  public async addSubredditToCustomFeed(
    path: string,
    subreddit: string
  ): Promise<{ ok: boolean; error?: string }> {
    const targetKey = path.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
    const existing = (this.account.customFeeds ?? []).find(
      (f) => f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
    )
    const res = await this.redditService.addSubredditToCustomFeed(path, subreddit, existing)
    if (res.ok) {
      const cleanSub = normalizeSubredditName(subreddit)
      const nextFeeds = (this.account.customFeeds ?? []).map((f) => {
        if (f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() !== targetKey) return f
        const subs = Array.from(new Set([...f.subreddits, cleanSub])).sort((a, b) =>
          a.localeCompare(b)
        )
        const updated = { ...f, subreddits: subs }
        if (
          this.activeCustomFeed &&
          this.activeCustomFeed.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
        ) {
          this.activeCustomFeed = updated
        }
        return updated
      })
      this.account = { ...this.account, customFeeds: nextFeeds }
      this.emitState()
    }
    return res
  }

  public async removeSubredditFromCustomFeed(
    path: string,
    subreddit: string
  ): Promise<{ ok: boolean; error?: string }> {
    const targetKey = path.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
    const existing = (this.account.customFeeds ?? []).find(
      (f) => f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
    )
    const res = await this.redditService.removeSubredditFromCustomFeed(path, subreddit, existing)
    if (res.ok) {
      const cleanSub = normalizeSubredditName(subreddit)
      const nextFeeds = (this.account.customFeeds ?? []).map((f) => {
        if (f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() !== targetKey) return f
        const updated = { ...f, subreddits: f.subreddits.filter((s) => s !== cleanSub) }
        if (
          this.activeCustomFeed &&
          this.activeCustomFeed.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
        ) {
          this.activeCustomFeed = updated
        }
        return updated
      })
      this.account = { ...this.account, customFeeds: nextFeeds }
      this.emitState()
    }
    return res
  }

  public async deleteCustomFeed(path: string): Promise<{ ok: boolean; error?: string }> {
    const res = await this.redditService.deleteCustomFeed(path)
    if (res.ok) {
      const targetKey = path.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
      const nextFeeds = (this.account.customFeeds ?? []).filter(
        (f) => f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() !== targetKey
      )
      this.account = { ...this.account, customFeeds: nextFeeds }
      if (
        this.activeCustomFeed &&
        this.activeCustomFeed.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === targetKey
      ) {
        this.navigateSection('home')
        return res
      }
      this.emitState()
    }
    return res
  }

  public async setSubscription(
    subreddit: string,
    subscribe: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanSub = normalizeSubredditName(subreddit)
    const res = await this.redditService.setSubscription(cleanSub, subscribe)
    if (res.ok && cleanSub) {
      const subs = subscribe
        ? Array.from(new Set([...this.account.subreddits, cleanSub])).sort((a, b) =>
            a.localeCompare(b)
          )
        : this.account.subreddits.filter((s) => s !== cleanSub)
      this.account = { ...this.account, subreddits: subs }
      this.emitState()
    }
    return res
  }

  public async searchSubreddits(query: string): Promise<SubredditSuggestion[]> {
    return this.redditService.searchSubreddits(query)
  }

  public async markInboxRead(fullnames: string[]): Promise<{ ok: boolean }> {
    const uniqueFullnames = Array.from(
      new Set(fullnames.map((f) => f.trim()).filter(Boolean))
    )
    const res = await this.redditService.markMessagesRead(uniqueFullnames)
    if (res.ok && uniqueFullnames.length > 0) {
      const nextCount = Math.max(0, this.account.unreadCount - uniqueFullnames.length)
      if (nextCount !== this.account.unreadCount) {
        this.account = { ...this.account, unreadCount: nextCount }
        this.emitState()
      }
    }
    return res
  }

  public async markAllInboxRead(fullnames?: string[]): Promise<{ ok: boolean }> {
    const res = await this.redditService.markAllMessagesRead(fullnames)
    if (res.ok && this.account.unreadCount !== 0) {
      this.account = { ...this.account, unreadCount: 0 }
      this.emitState()
    }
    return res
  }

  public async fetchThread(
    permalink: string,
    sort: CommentSort,
    background = false
  ): Promise<ThreadResult> {
    const key = `${permalink}::${sort}`
    const existing = this.inFlightThreads.get(key)
    if (existing && !existing.controller.signal.aborted) {
      if (!background && this.prefetchThreadKey === key) {
        // Promote the in-flight prefetch to foreground without aborting it.
        this.activeThreadAbort?.abort()
        this.activeThreadAbort = this.prefetchThreadAbort
        this.prefetchThreadAbort = null
        this.prefetchThreadKey = null
      }
      return existing.promise
    }

    const controller = new AbortController()
    if (background) {
      this.prefetchThreadAbort?.abort()
      this.prefetchThreadAbort = controller
      this.prefetchThreadKey = key
    } else {
      this.activeThreadAbort?.abort()
      this.prefetchThreadAbort?.abort()
      this.prefetchThreadAbort = null
      this.prefetchThreadKey = null
      this.activeThreadAbort = controller
    }

    const promise = this.redditService
      .fetchThread(permalink, sort, controller.signal)
      .finally(() => {
        if (this.inFlightThreads.get(key)?.promise === promise) {
          this.inFlightThreads.delete(key)
        }
        if (this.activeThreadAbort === controller) {
          this.activeThreadAbort = null
        }
        if (this.prefetchThreadAbort === controller) {
          this.prefetchThreadAbort = null
          this.prefetchThreadKey = null
        }
      })

    this.inFlightThreads.set(key, { promise, controller })
    return promise
  }

  public async vote(fullname: string, dir: 1 | 0 | -1): Promise<{ ok: boolean }> {
    return this.redditService.vote(fullname, dir)
  }

  public async save(fullname: string, saved: boolean): Promise<{ ok: boolean }> {
    return this.redditService.save(fullname, saved)
  }

  public async submitComment(
    parentFullname: string,
    text: string
  ): Promise<{ ok: boolean; error?: string }> {
    return this.redditService.submitComment(parentFullname, text)
  }

  public async fetchMoreComments(
    linkFullname: string,
    children: string[],
    sort: CommentSort,
    parentFullname: string,
    depth: number
  ): Promise<RedditComment[]> {
    return this.redditService.fetchMoreComments(linkFullname, children, sort, parentFullname, depth)
  }

  public async fetchUserProfile(
    username: string,
    tab: UserProfileTab,
    after?: string | null
  ): Promise<UserProfileResult> {
    return this.redditService.fetchUserProfile(username, tab, after)
  }

  public async fetchSubredditAbout(subreddit: string): Promise<SubredditAbout> {
    return this.redditService.fetchSubredditAbout(subreddit)
  }

  public async hidePost(fullname: string, hide: boolean): Promise<{ ok: boolean }> {
    return this.redditService.hidePost(fullname, hide)
  }

  public async editComment(
    fullname: string,
    text: string
  ): Promise<{ ok: boolean; error?: string }> {
    return this.redditService.editComment(fullname, text)
  }

  public async deleteThing(fullname: string): Promise<{ ok: boolean; error?: string }> {
    return this.redditService.deleteThing(fullname)
  }

  public async submitPost(params: SubmitPostParams): Promise<SubmitPostResult> {
    return this.redditService.submitPost(params)
  }

  public async saveMedia(params: SaveMediaParams): Promise<SaveMediaResult> {
    return saveMediaToDisk(this.win, this.partitionSession, this.cleanUA, params)
  }

  public async copyImage(url: string): Promise<{ ok: boolean; error?: string }> {
    return copyImageToClipboard(this.partitionSession, this.cleanUA, url)
  }

  public async signOut(): Promise<void> {
    this.authGeneration += 1
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.redditService.clearAuth()
    this.activeFeedAbort?.abort()
    this.activeThreadAbort?.abort()
    this.prefetchThreadAbort?.abort()
    this.prefetchThreadAbort = null
    this.prefetchThreadKey = null
    this.inFlightThreads.clear()
    if (this.signInCheckTimer) {
      clearTimeout(this.signInCheckTimer)
      this.signInCheckTimer = null
    }
    this.activeSection = 'home'
    this.activeSubreddit = null
    this.activeCustomFeed = null
    this.activeQuery = null
    this.feedUrl = ''
    try {
      await this.partitionSession.clearStorageData({ storages: ['cookies', 'localstorage'] })
    } catch {
      // Fallback cleanup below
    }
    try {
      const redditCookies = await this.partitionSession.cookies.get({ domain: 'reddit.com' })
      for (const cookie of redditCookies) {
        const domain = cookie.domain?.startsWith('.') ? cookie.domain.slice(1) : cookie.domain
        if (!domain) continue
        const protocol = cookie.secure ? 'https:' : 'http:'
        await this.partitionSession.cookies
          .remove(`${protocol}//${domain}${cookie.path || '/'}`, cookie.name)
          .catch(() => undefined)
      }
    } catch {
      // Ignore partial cookie cleanup failure
    }
    this.account = { loggedIn: false, username: null, unreadCount: 0, subreddits: [], customFeeds: [] }
    this.authRequired = true
    this.activeUser = null
    this.activeFlair = null
    this.thread = { url: null, title: '', status: 'empty', errorMessage: null }
    this.focusMode = false
    if (this.savedIndexSaveTimer) {
      clearTimeout(this.savedIndexSaveTimer)
      this.savedIndexSaveTimer = null
    }
    this.savedIndex = null
    this.savedIndexDirty = false
    clearSavedIndexFile()
    this.settings = { ...this.settings, recentThreads: [], lastSession: null }
    this.flushSettingsSave()
    savePersistedSettings(this.settings)
    this.updateBounds()
    this.emitState()
  }

  private ensureSavedIndex(): SavedIndexState {
    const user = this.account.username?.trim().toLowerCase() ?? null
    if (!this.savedIndex || this.savedIndex.username !== user) {
      this.savedIndex = loadSavedIndexState(user)
    }
    return this.savedIndex
  }

  private scheduleSavedIndexSave(): void {
    this.savedIndexDirty = true
    if (this.savedIndexSaveTimer) clearTimeout(this.savedIndexSaveTimer)
    this.savedIndexSaveTimer = setTimeout(() => {
      this.savedIndexSaveTimer = null
      if (!this.savedIndexDirty || !this.savedIndex) return
      this.savedIndexDirty = false
      void saveSavedIndexStateAsync(this.savedIndex)
    }, 300)
  }

  public flushSavedIndexSave(): void {
    if (this.savedIndexSaveTimer) {
      clearTimeout(this.savedIndexSaveTimer)
      this.savedIndexSaveTimer = null
    }
    if (!this.savedIndexDirty || !this.savedIndex) return
    this.savedIndexDirty = false
    saveSavedIndexStateSync(this.savedIndex)
  }

  public getSavedIndex(): SavedIndexState {
    return this.ensureSavedIndex()
  }

  public mergeSavedPage(
    items: RedditPost[],
    after: string | null,
    mode: 'page1' | 'append'
  ): { posts: RedditPost[]; resumeAfter: string | null } {
    const current = this.ensureSavedIndex()
    const safeItems = Array.isArray(items) ? items : []
    const safeMode = mode === 'append' ? 'append' : 'page1'
    const result = mergeSavedIndexPage(current, safeItems, after ?? null, safeMode)
    this.savedIndex = result.state
    this.scheduleSavedIndexSave()
    return { posts: result.state.posts, resumeAfter: result.resumeAfter }
  }

  public upsertSavedPost(post: RedditPost): void {
    const current = this.ensureSavedIndex()
    const next = upsertSavedIndexState(current, post)
    if (next === current) return
    this.savedIndex = next
    this.scheduleSavedIndexSave()
  }

  public removeSavedPost(postId: string): void {
    if (typeof postId !== 'string' || !postId.trim()) return
    const current = this.ensureSavedIndex()
    const next = removeSavedIndexState(current, postId)
    if (next === current) return
    this.savedIndex = next
    this.scheduleSavedIndexSave()
  }

  private persistCurrentFeedSession(): void {
    if (this.activeQuery || this.activeCustomFeed || this.activeUser) return
    if (!this.activeSubreddit && !this.activeSection) return
    this.settings = {
      ...this.settings,
      lastSession: {
        section: this.activeSubreddit ? null : this.activeSection,
        subreddit: this.activeSubreddit,
        sort: this.feedSort,
        timeRange: this.feedTimeRange
      }
    }
    this.scheduleSettingsSave()
  }

  public navigateSection(section: NavSection): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.activeSection = section
    this.activeSubreddit = null
    this.activeFlair = null
    this.activeCustomFeed = null
    this.activeQuery = null
    this.activeUser = null
    this.persistCurrentFeedSession()
    this.feedUrl = buildSectionUrl(section, this.account.username, 'old.reddit.com')
    this.updateBounds()
    this.emitState()
  }

  public navigateSubreddit(subreddit: string): void {
    const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
    if (!clean) {
      this.navigateSection('home')
      return
    }
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.activeSection = null
    this.activeCustomFeed = null
    this.activeQuery = null
    this.activeUser = null
    this.activeFlair = null
    this.activeSubreddit = clean
    this.settings = recordRecentSubreddit(this.settings, clean)
    this.persistCurrentFeedSession()
    this.scheduleSettingsSave()
    this.feedUrl = buildSubredditUrl(
      clean,
      this.feedSort === 'best' ? undefined : this.feedSort,
      'old.reddit.com'
    )
    this.updateBounds()
    this.emitState()
  }

  public navigateCustomFeed(feed: RedditCustomFeed): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.activeSection = null
    this.activeSubreddit = null
    this.activeFlair = null
    this.activeQuery = null
    this.activeUser = null
    const cleanPath = `/${feed.path.trim().replace(/^\/+|\/+$/g, '')}/`
    this.activeCustomFeed = { ...feed, path: cleanPath }
    this.feedUrl = `https://old.reddit.com${cleanPath}`
    this.updateBounds()
    this.emitState()
  }

  public navigateQuery(query: string, subreddit?: string | null): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    const cleanQuery = query.trim() || null
    const cleanSub = subreddit ? normalizeSubredditName(subreddit) || null : null
    this.activeSection = null
    this.activeSubreddit = cleanQuery ? cleanSub : null
    this.activeFlair = null
    this.activeCustomFeed = null
    this.activeUser = null
    this.activeQuery = cleanQuery
    this.feedUrl =
      cleanQuery && cleanSub
        ? `https://old.reddit.com/r/${encodeURIComponent(cleanSub)}/search/?q=${encodeURIComponent(cleanQuery)}&restrict_sr=1`
        : cleanQuery
          ? `https://old.reddit.com/search/?q=${encodeURIComponent(cleanQuery)}`
          : 'https://old.reddit.com/best/'
    this.updateBounds()
    this.emitState()
  }

  public navigateUser(username: string, tab: UserProfileTab = 'overview'): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.activeSection = null
    this.activeSubreddit = null
    this.activeFlair = null
    this.activeCustomFeed = null
    this.activeQuery = null
    const clean = username.trim().replace(/^\/?(?:u|user)\//i, '').replace(/\/+$/g, '')
    this.activeUser = clean || null
    this.activeUserTab = tab
    this.feedUrl = clean
      ? `https://old.reddit.com/user/${encodeURIComponent(clean)}/${tab}/`
      : 'https://old.reddit.com/best/'
    this.updateBounds()
    this.emitState()
  }

  public setUserTab(tab: UserProfileTab): void {
    this.activeUserTab = tab
    this.emitState()
  }

  public setSort(sort: FeedSort): void {
    this.feedSort = sort
    this.persistCurrentFeedSession()
    this.emitState()
  }

  public setTimeRange(range: FeedTimeRange): void {
    this.feedTimeRange = range
    this.persistCurrentFeedSession()
    this.emitState()
  }

  public setFlairFilter(flair: string | null): void {
    this.activeFlair = flair?.trim() || null
    this.emitState()
  }

  public openThread(url: string, title: string): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    const targetUrl = toOldRedditUrl(url) ?? url
    this.thread = {
      url: targetUrl,
      title: title || 'Reddit Thread',
      status: 'ready',
      errorMessage: null
    }
    this.updateBounds()
    this.emitState()
  }

  public closeThread(): void {
    this.focusMode = false
    this.thread = { url: null, title: '', status: 'empty', errorMessage: null }
    this.updateBounds()
    this.emitState()
  }

  public retryThread(): void {
    if (!this.thread.url) return
    this.emitState()
  }

  public openExternal(url: string): void {
    const cleaned = url.trim().replace(/&amp;/g, '&')
    if (!cleaned) return
    const expanded =
      cleaned.startsWith('/') && !cleaned.startsWith('//')
        ? `https://old.reddit.com${cleaned}`
        : cleaned.startsWith('//')
          ? `https:${cleaned}`
          : cleaned
    let parsed: URL
    try {
      parsed = new URL(expanded)
    } catch {
      return
    }
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'mailto:'
    ) {
      return
    }
    shell.openExternal(parsed.toString()).catch(() => undefined)
  }

  public openModern(url?: string): void {
    this.signInStage = 'idle'
    const raw = url || this.thread.url || this.feedUrl
    const modernUrl = toModernRedditUrl(raw)
    this.modernOverlayUrl = modernUrl
    if (!this.isDestroyed && !this.win.isDestroyed()) {
      const view = this.ensureModernView()
      this.updateBounds()
      this.emitState()
      view.webContents.loadURL(modernUrl).catch(() => undefined)
      return
    }
    this.updateBounds()
    this.emitState()
  }

  public closeModern(): void {
    this.signInStage = 'idle'
    this.modernOverlayUrl = null
    this.destroyModernView()
    this.updateBounds()
    this.emitState()
  }

  private scheduleSignInCheck(delayMs: number): void {
    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
    if (this.signInCheckTimer) clearTimeout(this.signInCheckTimer)
    this.signInCheckTimer = setTimeout(() => {
      this.signInCheckTimer = null
      void this.checkSignInCompleted()
    }, delayMs)
  }

  private async checkSignInCompleted(): Promise<void> {
    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
    const gen = this.authGeneration
    const view = this.modernView
    if (!view || view.webContents.isDestroyed()) return

    const currentUrl = view.webContents.getURL()
    if (!isSignInCompleteUrl(currentUrl)) return

    try {
      const username = await view.webContents.executeJavaScript(
        `fetch('/api/me.json', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => (d && d.data && typeof d.data.name === 'string' && d.data.name) ? d.data.name : null).catch(() => null)`
      )
      if (
        this.signInStage !== 'login' ||
        this.isDestroyed ||
        this.win.isDestroyed() ||
        gen !== this.authGeneration
      ) {
        return
      }
      if (typeof username === 'string' && username.length > 0) {
        this.signInStage = 'idle'
        this.modernOverlayUrl = null
        this.authRequired = false
        this.account = { ...this.account, loggedIn: true, username }
        this.destroyModernView()
        this.updateBounds()
        this.emitState()
        void this.syncAccount()
      }
    } catch {
      // Wait for next navigation or cookie event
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
        await this.partitionSession.cookies
          .remove(`${protocol}//${domain}${cookie.path || '/'}`, cookie.name)
          .catch(() => undefined)
      }
    } catch {
      // Proceed even if selective cookie cleanup fails partially
    }
  }

  public openSignIn(): void {
    if (this.signInStage !== 'idle') return
    void this.openSignInFlow()
  }

  private async openSignInFlow(): Promise<void> {
    this.signInStage = 'bootstrapping'
    this.modernOverlayUrl = null
    this.updateBounds()
    this.emitState()

    const existing = await this.redditService.fetchAccount()
    if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return
    if (existing.account.loggedIn) {
      this.signInStage = 'idle'
      this.account = existing.account
      this.authRequired = false
      this.destroyModernView()
      this.updateBounds()
      this.emitState()
      return
    }

    await this.clearStaleRedditCookies()

    if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return

    const view = this.ensureModernView()
    try {
      await view.webContents.loadURL('https://www.reddit.com/')
    } catch {
      // Continue polling below
    }

    for (let i = 0; i < 32; i++) {
      if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return
      if (view.webContents.isDestroyed()) return
      try {
        const ready = await view.webContents.executeJavaScript(
          `Boolean(document.querySelector("shreddit-post, a[href*='/login'], #login-button"))`
        )
        if (ready) break
      } catch {
        // Mid-challenge redirect
      }
    }

    if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return

    try {
      const existingUsername = await view.webContents.executeJavaScript(
        `fetch('/api/me.json?raw_json=1', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => (d && d.data && typeof d.data.name === 'string' && d.data.name) ? d.data.name : null).catch(() => null)`
      )
      if (this.signInStage !== 'bootstrapping' || this.isDestroyed || this.win.isDestroyed()) return
      if (typeof existingUsername === 'string' && existingUsername.length > 0) {
        this.signInStage = 'idle'
        this.modernOverlayUrl = null
        this.authRequired = false
        this.account = { ...this.account, loggedIn: true, username: existingUsername }
        this.destroyModernView()
        this.updateBounds()
        this.emitState()
        void this.syncAccount()
        return
      }
    } catch {
      // Proceed to login page if bootstrap check fails
    }

    this.signInStage = 'login'
    try {
      await view.webContents.loadURL('https://www.reddit.com/login/')
    } catch {
      // Reveal view even if partial redirect throws
    }

    for (let i = 0; i < 17; i++) {
      if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return
      if (view.webContents.isDestroyed()) return
      try {
        const hasInput = await view.webContents.executeJavaScript(`(() => {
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
        // Still hydrating
      }
      await new Promise((resolve) => setTimeout(resolve, 150))
    }

    if (this.signInStage !== 'login' || this.isDestroyed || this.win.isDestroyed()) return

    this.modernOverlayUrl = 'https://www.reddit.com/login/'
    this.updateBounds()
    this.emitState()
  }

  public refreshFeed(): void {
    if (this.modernOverlayUrl && this.modernView && !this.modernView.webContents.isDestroyed()) {
      this.modernView.webContents.reload()
      return
    }
    void this.syncAccount()
  }

  public updateSettings(partial: Partial<MrgaSettings>): void {
    if (!partial || typeof partial !== 'object') return
    const prevCollapsed = this.settings.sidebarCollapsed
    this.settings = sanitizeSettings({ ...this.settings, ...partial })
    this.scheduleSettingsSave()

    this.applyThemeToNativeViews()

    if (
      typeof partial.sidebarCollapsed === 'boolean' &&
      prevCollapsed !== this.settings.sidebarCollapsed
    ) {
      this.animateSidebarWidth(prevCollapsed, this.settings.sidebarCollapsed)
    } else {
      this.updateBounds()
    }
    this.emitState()
  }

  public async exportSettings(): Promise<SettingsExportResult> {
    if (this.isDestroyed || this.win.isDestroyed()) {
      return { ok: false, error: 'Window unavailable.' }
    }
    try {
      const pick = await dialog.showSaveDialog(this.win, {
        title: 'Export MRGA settings',
        defaultPath: 'mrga-settings.json',
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })
      if (pick.canceled || !pick.filePath) {
        return { ok: false, canceled: true }
      }
      writeFileSync(pick.filePath, serializeSettingsBackup(this.settings), 'utf-8')
      return { ok: true, path: pick.filePath }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not export settings.'
      }
    }
  }

  public async importSettings(): Promise<SettingsImportResult> {
    if (this.isDestroyed || this.win.isDestroyed()) {
      return { ok: false, error: 'Window unavailable.' }
    }
    try {
      const pick = await dialog.showOpenDialog(this.win, {
        title: 'Import MRGA settings',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })
      const filePath = pick.filePaths?.[0]
      if (pick.canceled || !filePath) {
        return { ok: false, canceled: true }
      }
      if (statSync(filePath).size > 2 * 1024 * 1024) {
        return { ok: false, error: 'Settings file is too large.' }
      }
      const raw = readFileSync(filePath, 'utf-8')
      const parsed = parseSettingsBackup(raw)
      if (!parsed.ok) {
        return { ok: false, error: parsed.error }
      }
      backupPersistedSettings()
      const nextPartial: Partial<MrgaSettings> = { ...parsed.partial }
      if (nextPartial.savedFolders && !nextPartial.savedItemFolders) {
        nextPartial.savedFolders = sanitizeSavedFolders([
          ...this.settings.savedFolders,
          ...nextPartial.savedFolders
        ])
      }
      this.updateSettings(nextPartial)
      this.flushSettingsSave()
      return { ok: true, path: filePath, settings: this.settings }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not import settings.'
      }
    }
  }

  public toggleFavorite(subreddit: string): void {
    this.settings = toggleFavorite(this.settings, subreddit)
    this.scheduleSettingsSave()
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
    this.isDestroyed = true
    this.flushSettingsSave()
    this.flushSavedIndexSave()
    this.activeFeedAbort?.abort()
    this.activeFeedAbort = null
    this.activeThreadAbort?.abort()
    this.activeThreadAbort = null
    this.prefetchThreadAbort?.abort()
    this.prefetchThreadAbort = null
    this.prefetchThreadKey = null
    this.inFlightThreads.clear()
    this.stopSidebarAnimation()
    if (this.signInCheckTimer) {
      clearTimeout(this.signInCheckTimer)
      this.signInCheckTimer = null
    }
    this.win.removeListener('resize', this.onWindowResize)
    nativeTheme?.removeListener?.('updated', this.onNativeThemeUpdated)
    if (this.cookieListener) {
      this.partitionSession.cookies.removeListener('changed', this.cookieListener)
      this.cookieListener = null
    }
    this.partitionSession.webRequest.onBeforeRequest(null)
    this.redgifsResolver.dispose()
    this.translationService.dispose()
    this.destroyModernView()
  }
}
