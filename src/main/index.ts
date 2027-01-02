import { existsSync, writeFileSync } from 'fs'
import { join } from 'path'
import { pathToFileURL } from 'url'
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  screen,
  session,
  type MenuItemConstructorOptions
} from 'electron'
import { isAllowedPermission, isSafeAppNavigation } from '../core/app-security'
import { computeInitialWindowSize } from '../core/layout-bounds'
import type { AccountSnapshot } from '../core/reddit-dom'
import type {
  CommentSort,
  FeedSort,
  FeedTimeRange,
  RedditCustomFeed,
  SaveMediaParams,
  SubmitPostParams,
  UserProfileTab
} from '../core/reddit-types'
import type { MrgaSettings } from '../core/settings-store'
import type { TranslationTargetLang } from '../core/translation'
import type { NavSection } from '../core/url-router'
import { sanitizeUserAgent } from '../core/url-router'
import { IPC, type FetchFeedRequest, type ShellCommand } from '../shared/ipc'
import { ViewManager } from './view-manager'

app.commandLine.appendSwitch('disk-cache-size', String(80 * 1024 * 1024))

let mainWindow: BrowserWindow | null = null
let viewManager: ViewManager | null = null
let ipcRegistered = false
let headerFilterRegistered = false
let rendererCrashTimestamps: number[] = []

process.on('uncaughtException', (err) => {
  console.error('[mrga:main] uncaughtException:', err)
})

process.on('unhandledRejection', (reason) => {
  console.error('[mrga:main] unhandledRejection:', reason)
})

const isSmokeRun = Boolean(process.env.MRGA_SMOKE_SCREENSHOT)
const gotSingleInstanceLock = isSmokeRun ? true : app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
}

function resolveAppIconPath(): string | undefined {
  const candidate = join(__dirname, '../../build/icon.png')
  return existsSync(candidate) ? candidate : undefined
}

function installPermissionGuards(targetSession: Electron.Session): void {
  targetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(isAllowedPermission(permission))
  })
  targetSession.setPermissionCheckHandler((_webContents, permission) => {
    return isAllowedPermission(permission)
  })
}

function registerIpcHandlers(getVm: () => ViewManager | null): void {
  if (ipcRegistered) return
  ipcRegistered = true

  const isMainSender = (event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): boolean =>
    Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents)

  const handle = <A extends unknown[], R>(
    channel: string,
    listener: (event: Electron.IpcMainInvokeEvent, ...args: A) => R
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isMainSender(event)) return undefined
      return listener(event, ...(args as A))
    })
  }

  handle(IPC.GET_STATE, () => getVm()?.getState())
  handle(IPC.NAVIGATE_SECTION, (_e, section: NavSection) => getVm()?.navigateSection(section))
  handle(IPC.NAVIGATE_SUBREDDIT, (_e, sub: string) => getVm()?.navigateSubreddit(sub))
  handle(IPC.NAVIGATE_CUSTOM_FEED, (_e, feed: RedditCustomFeed) =>
    getVm()?.navigateCustomFeed(feed)
  )
  handle(IPC.NAVIGATE_QUERY, (_e, query: string, subreddit?: string | null) =>
    getVm()?.navigateQuery(query, subreddit)
  )
  handle(IPC.NAVIGATE_USER, (_e, username: string, tab?: UserProfileTab) =>
    getVm()?.navigateUser(username, tab)
  )
  handle(IPC.SET_USER_TAB, (_e, tab: UserProfileTab) => getVm()?.setUserTab(tab))
  handle(IPC.SET_SORT, (_e, sort: FeedSort) => getVm()?.setSort(sort))
  handle(IPC.SET_TIME_RANGE, (_e, range: FeedTimeRange) => getVm()?.setTimeRange(range))
  handle(IPC.SET_FLAIR_FILTER, (_e, flair: string | null) => getVm()?.setFlairFilter(flair))
  handle(IPC.OPEN_THREAD, (_e, url: string, title: string) => getVm()?.openThread(url, title))
  handle(IPC.CLOSE_THREAD, () => getVm()?.closeThread())
  handle(IPC.RETRY_THREAD, () => getVm()?.retryThread())
  handle(IPC.OPEN_EXTERNAL, (_e, url: string) => getVm()?.openExternal(url))
  handle(IPC.OPEN_MODERN, (_e, url?: string) => getVm()?.openModern(url))
  handle(IPC.CLOSE_MODERN, () => getVm()?.closeModern())
  handle(IPC.OPEN_SIGN_IN, () => getVm()?.openSignIn())
  handle(IPC.SIGN_OUT, () => getVm()?.signOut())
  handle(IPC.UPDATE_SETTINGS, (_e, partial: Partial<MrgaSettings>) => getVm()?.updateSettings(partial))
  handle(IPC.EXPORT_SETTINGS, () => getVm()?.exportSettings())
  handle(IPC.IMPORT_SETTINGS, () => getVm()?.importSettings())
  handle(IPC.TRANSLATE_TEXT, (_e, text: string, target?: TranslationTargetLang) =>
    getVm()?.translateText(text, target)
  )
  handle(IPC.GET_TRANSLATION_CACHE, () => getVm()?.getTranslationCache())
  handle(IPC.CLEAR_TRANSLATION_CACHE, () => getVm()?.clearTranslationCache())
  handle(IPC.GET_SAVED_INDEX, () => getVm()?.getSavedIndex())
  handle(
    IPC.MERGE_SAVED_PAGE,
    (_e, items: Parameters<ViewManager['mergeSavedPage']>[0], after: string | null, mode: 'page1' | 'append') =>
      getVm()?.mergeSavedPage(items, after, mode)
  )
  handle(IPC.UPSERT_SAVED_POST, (_e, post: Parameters<ViewManager['upsertSavedPost']>[0]) =>
    getVm()?.upsertSavedPost(post)
  )
  handle(IPC.REMOVE_SAVED_POST, (_e, postId: string) => getVm()?.removeSavedPost(postId))
  handle(IPC.TOGGLE_FAVORITE, (_e, sub: string) => getVm()?.toggleFavorite(sub))
  handle(IPC.TOGGLE_FOCUS_MODE, () => getVm()?.toggleFocusMode())
  handle(IPC.SET_OVERLAY_OPEN, (_e, open: boolean) => getVm()?.setOverlayOpen(open))
  handle(IPC.REFRESH_FEED, () => getVm()?.refreshFeed())
  handle(
    IPC.FETCH_FEED,
    (_e, params?: FetchFeedRequest) => getVm()?.fetchFeed(params)
  )
  handle(IPC.FETCH_THREAD, (_e, permalink: string, sort: CommentSort, background?: boolean) =>
    getVm()?.fetchThread(permalink, sort, background)
  )
  handle(
    IPC.FETCH_MORE_COMMENTS,
    (
      _e,
      linkFullname: string,
      children: string[],
      sort: CommentSort,
      parentFullname: string,
      depth: number
    ) => getVm()?.fetchMoreComments(linkFullname, children, sort, parentFullname, depth)
  )
  handle(
    IPC.FETCH_USER_PROFILE,
    (_e, username: string, tab: UserProfileTab, after?: string | null) =>
      getVm()?.fetchUserProfile(username, tab, after)
  )
  handle(IPC.FETCH_SUBREDDIT_ABOUT, (_e, subreddit: string) =>
    getVm()?.fetchSubredditAbout(subreddit)
  )
  handle(IPC.VOTE, (_e, fullname: string, dir: 1 | 0 | -1) => getVm()?.vote(fullname, dir))
  handle(IPC.SAVE, (_e, fullname: string, saved: boolean) => getVm()?.save(fullname, saved))
  handle(IPC.HIDE_POST, (_e, fullname: string, hide: boolean) =>
    getVm()?.hidePost(fullname, hide)
  )
  handle(IPC.SUBMIT_COMMENT, (_e, parentFullname: string, text: string) =>
    getVm()?.submitComment(parentFullname, text)
  )
  handle(IPC.EDIT_COMMENT, (_e, fullname: string, text: string) =>
    getVm()?.editComment(fullname, text)
  )
  handle(IPC.DELETE_THING, (_e, fullname: string) => getVm()?.deleteThing(fullname))
  handle(IPC.SUBMIT_POST, (_e, params: SubmitPostParams) => getVm()?.submitPost(params))
  handle(IPC.SAVE_MEDIA, (_e, params: SaveMediaParams) => getVm()?.saveMedia(params))
  handle(IPC.COPY_IMAGE, (_e, url: string) => getVm()?.copyImage(url))
  handle(IPC.CHECK_UPDATES, (_e, force?: boolean) => getVm()?.checkUpdates(force))
  handle(IPC.RESOLVE_REDGIFS, (_e, slug: string) => getVm()?.resolveRedgifs(slug))
  handle(IPC.CREATE_CUSTOM_FEED, (_e, displayName: string, subreddits: string[]) =>
    getVm()?.createCustomFeed(displayName, subreddits)
  )
  handle(
    IPC.UPDATE_CUSTOM_FEED,
    (_e, path: string, displayName: string, subreddits: string[]) =>
      getVm()?.updateCustomFeed(path, displayName, subreddits)
  )
  handle(IPC.ADD_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    getVm()?.addSubredditToCustomFeed(path, subreddit)
  )
  handle(IPC.REMOVE_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    getVm()?.removeSubredditFromCustomFeed(path, subreddit)
  )
  handle(IPC.DELETE_CUSTOM_FEED, (_e, path: string) => getVm()?.deleteCustomFeed(path))
  handle(IPC.SET_SUBSCRIPTION, (_e, subreddit: string, subscribe: boolean) =>
    getVm()?.setSubscription(subreddit, subscribe)
  )
  handle(IPC.SEARCH_SUBREDDITS, (_e, query: string) => getVm()?.searchSubreddits(query))
  handle(IPC.MARK_INBOX_READ, (_e, fullnames: string[]) => getVm()?.markInboxRead(fullnames))
  handle(IPC.MARK_ALL_INBOX_READ, (_e, fullnames?: string[]) =>
    getVm()?.markAllInboxRead(fullnames)
  )

  ipcMain.on(IPC.REDDIT_OPEN_THREAD, (e, payload: { url: string; title: string }) => {
    if (!isMainSender(e)) return
    if (!payload || typeof payload !== 'object' || typeof payload.url !== 'string') return
    getVm()?.openThread(payload.url, typeof payload.title === 'string' ? payload.title : '')
  })
  ipcMain.on(IPC.REDDIT_OPEN_EXTERNAL, (e, url: string) => {
    if (!isMainSender(e)) return
    getVm()?.openExternal(url)
  })
  ipcMain.on(IPC.REDDIT_ACCOUNT_SNAPSHOT, (e, snapshot: AccountSnapshot) => {
    if (!isMainSender(e)) return
    getVm()?.handleAccountSnapshot(snapshot)
  })
  ipcMain.on(IPC.REDDIT_SHORTCUT, (e, command: ShellCommand) => {
    if (!isMainSender(e)) return
    getVm()?.sendShellCommand(command)
  })
}

function registerHeaderFilter(): void {
  if (headerFilterRegistered) return
  headerFilterRegistered = true

  const defaultSes = session.defaultSession
  const cleanUA = sanitizeUserAgent(defaultSes.getUserAgent())
  defaultSes.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.redgifs.com/*'] },
    (details, callback) => {
      const requestHeaders = {
        ...details.requestHeaders,
        Referer: 'https://www.redgifs.com/',
        Origin: 'https://www.redgifs.com',
        'User-Agent': cleanUA
      }
      callback({ requestHeaders })
    }
  )
}

function buildAppMenu(getVm: () => ViewManager | null): void {
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Find in Thread',
          accelerator: 'CmdOrCtrl+F',
          click: () => getVm()?.sendShellCommand('find-in-thread')
        },
        {
          label: 'Quick Switcher',
          accelerator: 'CmdOrCtrl+K',
          click: () => getVm()?.sendShellCommand('quick-switcher')
        },
        {
          label: 'Toggle Sidebar',
          accelerator: 'CmdOrCtrl+B',
          click: () => getVm()?.sendShellCommand('toggle-sidebar')
        },
        {
          label: 'Expand Reading Pane',
          accelerator: 'CmdOrCtrl+\\',
          click: () => getVm()?.sendShellCommand('toggle-focus')
        },
        { type: 'separator' },
        {
          label: 'Refresh Feed',
          accelerator: 'CmdOrCtrl+R',
          click: () => getVm()?.sendShellCommand('refresh-feed')
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        ...(!app.isPackaged ? [{ type: 'separator' as const }, { role: 'toggleDevTools' as const }] : []),
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  const iconPath = resolveAppIconPath()
  const workArea = screen.getPrimaryDisplay().workAreaSize
  const initialSize = computeInitialWindowSize(workArea.width, workArea.height)
  const smokeW = Number(process.env.MRGA_SMOKE_WIDTH) || 0
  const smokeH = Number(process.env.MRGA_SMOKE_HEIGHT) || 0
  const useSmokeSize = smokeW > 0 && smokeH > 0
  const winWidth = useSmokeSize ? smokeW : initialSize.width
  const winHeight = useSmokeSize ? smokeH : initialSize.height

  mainWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    minWidth: 720,
    minHeight: 540,
    center: true,
    show: false,
    ...(useSmokeSize ? { enableLargerThanScreen: true } : {}),
    title: 'MRGA',
    backgroundColor: '#131416',
    ...(iconPath ? { icon: iconPath } : {}),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged
    }
  })

  if (useSmokeSize) {
    mainWindow.setContentSize(smokeW, smokeH)
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show()
    }
  })

  viewManager = new ViewManager(mainWindow)

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return
    console.error(`[mrga:renderer] gone: reason=${details.reason} exitCode=${details.exitCode}`)
    const now = Date.now()
    rendererCrashTimestamps = rendererCrashTimestamps.filter((ts) => now - ts < 60_000)
    if (rendererCrashTimestamps.length >= 3) {
      console.error('[mrga:renderer] crash loop detected; skipping auto-reload')
      return
    }
    rendererCrashTimestamps.push(now)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reload()
    }
  })

  mainWindow.on('unresponsive', () => {
    console.error('[mrga:renderer] window became unresponsive')
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    viewManager?.openExternal(url)
    return { action: 'deny' }
  })

  const rendererHtmlPath = join(__dirname, '../renderer/index.html')
  const rendererFileUrl = pathToFileURL(rendererHtmlPath).href
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isSafeAppNavigation(url, process.env.ELECTRON_RENDERER_URL ?? null, rendererFileUrl)) {
      return
    }
    event.preventDefault()
    viewManager?.openExternal(url)
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(rendererHtmlPath)
  }

  mainWindow.webContents.once('did-finish-load', () => {
    viewManager?.start()

    const smokePath = process.env.MRGA_SMOKE_SCREENSHOT
    if (smokePath && mainWindow) {
      const delayMs = Number(process.env.MRGA_SMOKE_DELAY_MS) || 3500
      setTimeout(async () => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (process.env.MRGA_SMOKE_METRICS === '1') {
              const metrics = await mainWindow.webContents.executeJavaScript(`(() => {
                const sb = document.querySelector('.mrga-sidebar');
                const fp = document.querySelector('.mrga-split-feed');
                const tp = document.querySelector('.mrga-split-thread');
                const tb = document.querySelector('.mrga-topbar');
                const body = document.body;
                return {
                  innerWidth: window.innerWidth,
                  innerHeight: window.innerHeight,
                  dpr: window.devicePixelRatio,
                  docScrollW: document.documentElement.scrollWidth,
                  bodyFontSize: getComputedStyle(body).fontSize,
                  topbarH: tb ? Math.round(tb.getBoundingClientRect().height) : 0,
                  sidebarW: sb ? Math.round(sb.getBoundingClientRect().width) : 0,
                  feedW: fp ? Math.round(fp.getBoundingClientRect().width) : 0,
                  threadW: tp ? Math.round(tp.getBoundingClientRect().width) : 0
                };
              })()`)
              console.log('MRGA_METRICS:', JSON.stringify(metrics))
            }
            const img = await mainWindow.capturePage()
            writeFileSync(smokePath, img.toPNG())
          }
        } finally {
          app.quit()
        }
      }, delayMs)
    }
  })

  mainWindow.on('closed', () => {
    viewManager?.dispose()
    viewManager = null
    mainWindow = null
  })
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })
  })

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('app.mrga.desktop')
    }
    const iconPath = resolveAppIconPath()
    if (process.platform === 'darwin') {
      if (iconPath) {
        app.dock?.setIcon(iconPath)
      }
      app.setAboutPanelOptions({
        applicationName: 'MRGA',
        applicationVersion: app.getVersion(),
        copyright: 'Copyright © 2026 Alexander Blinov',
        website: 'https://aa-blinov.github.io/mrga/',
        credits: "Misha's Reddit Great Again",
        ...(iconPath ? { iconPath } : {})
      })
    }

    installPermissionGuards(session.defaultSession)
    installPermissionGuards(session.fromPartition('persist:mrga'))
    registerHeaderFilter()
    registerIpcHandlers(() => viewManager)
    buildAppMenu(() => viewManager)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('child-process-gone', (_event, details) => {
    console.error(
      `[mrga:child] gone: type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`
    )
  })

  app.on('before-quit', () => {
    viewManager?.flushSettingsSave()
    viewManager?.flushSavedIndexSave()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
