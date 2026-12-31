import { existsSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, ipcMain, Menu, session, type MenuItemConstructorOptions } from 'electron'
import type { AccountSnapshot } from '../core/reddit-dom'
import type { CommentSort, FeedSort, InboxFilter, RedditCustomFeed } from '../core/reddit-types'
import type { MrgaSettings } from '../core/settings-store'
import type { NavSection } from '../core/url-router'
import { sanitizeUserAgent } from '../core/url-router'
import { IPC, type ShellCommand } from '../shared/ipc'
import { ViewManager } from './view-manager'

app.commandLine.appendSwitch('disk-cache-size', String(80 * 1024 * 1024))

let mainWindow: BrowserWindow | null = null
let viewManager: ViewManager | null = null
let ipcRegistered = false
let headerFilterRegistered = false

function registerIpcHandlers(getVm: () => ViewManager | null): void {
  if (ipcRegistered) return
  ipcRegistered = true

  ipcMain.handle(IPC.GET_STATE, () => getVm()?.getState())
  ipcMain.handle(IPC.NAVIGATE_SECTION, (_e, section: NavSection) => getVm()?.navigateSection(section))
  ipcMain.handle(IPC.NAVIGATE_SUBREDDIT, (_e, sub: string) => getVm()?.navigateSubreddit(sub))
  ipcMain.handle(IPC.NAVIGATE_CUSTOM_FEED, (_e, feed: RedditCustomFeed) =>
    getVm()?.navigateCustomFeed(feed)
  )
  ipcMain.handle(IPC.NAVIGATE_QUERY, (_e, query: string) => getVm()?.navigateQuery(query))
  ipcMain.handle(IPC.SET_SORT, (_e, sort: FeedSort) => getVm()?.setSort(sort))
  ipcMain.handle(IPC.OPEN_THREAD, (_e, url: string, title: string) => getVm()?.openThread(url, title))
  ipcMain.handle(IPC.CLOSE_THREAD, () => getVm()?.closeThread())
  ipcMain.handle(IPC.RETRY_THREAD, () => getVm()?.retryThread())
  ipcMain.handle(IPC.OPEN_EXTERNAL, (_e, url: string) => getVm()?.openExternal(url))
  ipcMain.handle(IPC.OPEN_MODERN, (_e, url?: string) => getVm()?.openModern(url))
  ipcMain.handle(IPC.CLOSE_MODERN, () => getVm()?.closeModern())
  ipcMain.handle(IPC.OPEN_SIGN_IN, () => getVm()?.openSignIn())
  ipcMain.handle(IPC.UPDATE_SETTINGS, (_e, partial: Partial<MrgaSettings>) => getVm()?.updateSettings(partial))
  ipcMain.handle(IPC.TOGGLE_FAVORITE, (_e, sub: string) => getVm()?.toggleFavorite(sub))
  ipcMain.handle(IPC.TOGGLE_FOCUS_MODE, () => getVm()?.toggleFocusMode())
  ipcMain.handle(IPC.SET_OVERLAY_OPEN, (_e, open: boolean) => getVm()?.setOverlayOpen(open))
  ipcMain.handle(IPC.REFRESH_FEED, () => getVm()?.refreshFeed())
  ipcMain.handle(
    IPC.FETCH_FEED,
    (_e, params?: { after?: string | null; inboxFilter?: InboxFilter }) => getVm()?.fetchFeed(params)
  )
  ipcMain.handle(IPC.FETCH_THREAD, (_e, permalink: string, sort: CommentSort) =>
    getVm()?.fetchThread(permalink, sort)
  )
  ipcMain.handle(IPC.VOTE, (_e, fullname: string, dir: 1 | 0 | -1) => getVm()?.vote(fullname, dir))
  ipcMain.handle(IPC.SAVE, (_e, fullname: string, saved: boolean) => getVm()?.save(fullname, saved))
  ipcMain.handle(IPC.SUBMIT_COMMENT, (_e, parentFullname: string, text: string) =>
    getVm()?.submitComment(parentFullname, text)
  )
  ipcMain.handle(IPC.RESOLVE_REDGIFS, (_e, slug: string) => getVm()?.resolveRedgifs(slug))
  ipcMain.handle(IPC.CREATE_CUSTOM_FEED, (_e, displayName: string, subreddits: string[]) =>
    getVm()?.createCustomFeed(displayName, subreddits)
  )
  ipcMain.handle(
    IPC.UPDATE_CUSTOM_FEED,
    (_e, path: string, displayName: string, subreddits: string[]) =>
      getVm()?.updateCustomFeed(path, displayName, subreddits)
  )
  ipcMain.handle(IPC.ADD_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    getVm()?.addSubredditToCustomFeed(path, subreddit)
  )
  ipcMain.handle(IPC.REMOVE_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    getVm()?.removeSubredditFromCustomFeed(path, subreddit)
  )
  ipcMain.handle(IPC.DELETE_CUSTOM_FEED, (_e, path: string) => getVm()?.deleteCustomFeed(path))
  ipcMain.handle(IPC.SET_SUBSCRIPTION, (_e, subreddit: string, subscribe: boolean) =>
    getVm()?.setSubscription(subreddit, subscribe)
  )
  ipcMain.handle(IPC.SEARCH_SUBREDDITS, (_e, query: string) => getVm()?.searchSubreddits(query))
  ipcMain.handle(IPC.MARK_INBOX_READ, (_e, fullnames: string[]) => getVm()?.markInboxRead(fullnames))
  ipcMain.handle(IPC.MARK_ALL_INBOX_READ, (_e, fullnames?: string[]) =>
    getVm()?.markAllInboxRead(fullnames)
  )

  ipcMain.on(IPC.REDDIT_OPEN_THREAD, (_e, payload: { url: string; title: string }) => {
    getVm()?.openThread(payload.url, payload.title)
  })
  ipcMain.on(IPC.REDDIT_OPEN_EXTERNAL, (_e, url: string) => {
    getVm()?.openExternal(url)
  })
  ipcMain.on(IPC.REDDIT_ACCOUNT_SNAPSHOT, (_e, snapshot: AccountSnapshot) => {
    getVm()?.handleAccountSnapshot(snapshot)
  })
  ipcMain.on(IPC.REDDIT_SHORTCUT, (_e, command: ShellCommand) => {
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
          click: () => getVm()?.refreshFeed()
        },
        { role: 'toggleDevTools' },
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

function resolveAppIconPath(): string | undefined {
  const candidate = join(__dirname, '../../build/icon.png')
  return existsSync(candidate) ? candidate : undefined
}

function createWindow(): void {
  const iconPath = resolveAppIconPath()
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 720,
    minHeight: 540,
    title: 'MRGA',
    backgroundColor: '#131416',
    ...(iconPath ? { icon: iconPath } : {}),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  viewManager = new ViewManager(mainWindow)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    viewManager?.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devOrigin = process.env.ELECTRON_RENDERER_URL
      ? new URL(process.env.ELECTRON_RENDERER_URL).origin
      : null
    if (url.startsWith('file://') || (devOrigin && url.startsWith(devOrigin))) {
      return
    }
    event.preventDefault()
    viewManager?.openExternal(url)
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.webContents.once('did-finish-load', () => {
    viewManager?.start()

    const smokePath = process.env.MRGA_SMOKE_SCREENSHOT
    if (smokePath && mainWindow) {
      const delayMs = Number(process.env.MRGA_SMOKE_DELAY_MS) || 3500
      setTimeout(async () => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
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

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    const iconPath = resolveAppIconPath()
    if (iconPath) {
      app.dock?.setIcon(iconPath)
    }
    app.setAboutPanelOptions({
      applicationName: 'MRGA',
      applicationVersion: app.getVersion(),
      credits: "Misha's Reddit Great Again"
    })
  }
  registerHeaderFilter()
  registerIpcHandlers(() => viewManager)
  buildAppMenu(() => viewManager)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
