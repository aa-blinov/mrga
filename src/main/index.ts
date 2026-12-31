import { writeFileSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, ipcMain, Menu, type MenuItemConstructorOptions } from 'electron'
import type { AccountSnapshot } from '../core/reddit-dom'
import type { CommentSort, FeedSort, InboxFilter, RedditCustomFeed } from '../core/reddit-types'
import type { MrgaSettings } from '../core/settings-store'
import type { NavSection } from '../core/url-router'
import { sanitizeUserAgent } from '../core/url-router'
import { IPC, type ShellCommand } from '../shared/ipc'
import { ViewManager } from './view-manager'

let mainWindow: BrowserWindow | null = null
let viewManager: ViewManager | null = null

function registerIpcHandlers(vm: ViewManager): void {
  ipcMain.handle(IPC.GET_STATE, () => vm.getState())
  ipcMain.handle(IPC.NAVIGATE_SECTION, (_e, section: NavSection) => vm.navigateSection(section))
  ipcMain.handle(IPC.NAVIGATE_SUBREDDIT, (_e, sub: string) => vm.navigateSubreddit(sub))
  ipcMain.handle(IPC.NAVIGATE_CUSTOM_FEED, (_e, feed: RedditCustomFeed) =>
    vm.navigateCustomFeed(feed)
  )
  ipcMain.handle(IPC.NAVIGATE_QUERY, (_e, query: string) => vm.navigateQuery(query))
  ipcMain.handle(IPC.SET_SORT, (_e, sort: FeedSort) => vm.setSort(sort))
  ipcMain.handle(IPC.OPEN_THREAD, (_e, url: string, title: string) => vm.openThread(url, title))
  ipcMain.handle(IPC.CLOSE_THREAD, () => vm.closeThread())
  ipcMain.handle(IPC.RETRY_THREAD, () => vm.retryThread())
  ipcMain.handle(IPC.OPEN_EXTERNAL, (_e, url: string) => vm.openExternal(url))
  ipcMain.handle(IPC.OPEN_MODERN, (_e, url?: string) => vm.openModern(url))
  ipcMain.handle(IPC.CLOSE_MODERN, () => vm.closeModern())
  ipcMain.handle(IPC.OPEN_SIGN_IN, () => vm.openSignIn())
  ipcMain.handle(IPC.UPDATE_SETTINGS, (_e, partial: Partial<MrgaSettings>) => vm.updateSettings(partial))
  ipcMain.handle(IPC.TOGGLE_FAVORITE, (_e, sub: string) => vm.toggleFavorite(sub))
  ipcMain.handle(IPC.TOGGLE_FOCUS_MODE, () => vm.toggleFocusMode())
  ipcMain.handle(IPC.SET_OVERLAY_OPEN, (_e, open: boolean) => vm.setOverlayOpen(open))
  ipcMain.handle(IPC.REFRESH_FEED, () => vm.refreshFeed())
  ipcMain.handle(
    IPC.FETCH_FEED,
    (_e, params?: { after?: string | null; inboxFilter?: InboxFilter }) => vm.fetchFeed(params)
  )
  ipcMain.handle(IPC.FETCH_THREAD, (_e, permalink: string, sort: CommentSort) =>
    vm.fetchThread(permalink, sort)
  )
  ipcMain.handle(IPC.VOTE, (_e, fullname: string, dir: 1 | 0 | -1) => vm.vote(fullname, dir))
  ipcMain.handle(IPC.SAVE, (_e, fullname: string, saved: boolean) => vm.save(fullname, saved))
  ipcMain.handle(IPC.SUBMIT_COMMENT, (_e, parentFullname: string, text: string) =>
    vm.submitComment(parentFullname, text)
  )
  ipcMain.handle(IPC.RESOLVE_REDGIFS, (_e, slug: string) => vm.resolveRedgifs(slug))
  ipcMain.handle(IPC.CREATE_CUSTOM_FEED, (_e, displayName: string, subreddits: string[]) =>
    vm.createCustomFeed(displayName, subreddits)
  )
  ipcMain.handle(
    IPC.UPDATE_CUSTOM_FEED,
    (_e, path: string, displayName: string, subreddits: string[]) =>
      vm.updateCustomFeed(path, displayName, subreddits)
  )
  ipcMain.handle(IPC.ADD_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    vm.addSubredditToCustomFeed(path, subreddit)
  )
  ipcMain.handle(IPC.REMOVE_CUSTOM_FEED_SUBREDDIT, (_e, path: string, subreddit: string) =>
    vm.removeSubredditFromCustomFeed(path, subreddit)
  )
  ipcMain.handle(IPC.DELETE_CUSTOM_FEED, (_e, path: string) => vm.deleteCustomFeed(path))
  ipcMain.handle(IPC.SET_SUBSCRIPTION, (_e, subreddit: string, subscribe: boolean) =>
    vm.setSubscription(subreddit, subscribe)
  )
  ipcMain.handle(IPC.SEARCH_SUBREDDITS, (_e, query: string) => vm.searchSubreddits(query))
  ipcMain.handle(IPC.MARK_INBOX_READ, (_e, fullnames: string[]) => vm.markInboxRead(fullnames))
  ipcMain.handle(IPC.MARK_ALL_INBOX_READ, (_e, fullnames?: string[]) =>
    vm.markAllInboxRead(fullnames)
  )

  ipcMain.on(IPC.REDDIT_OPEN_THREAD, (_e, payload: { url: string; title: string }) => {
    vm.openThread(payload.url, payload.title)
  })
  ipcMain.on(IPC.REDDIT_OPEN_EXTERNAL, (_e, url: string) => {
    vm.openExternal(url)
  })
  ipcMain.on(IPC.REDDIT_ACCOUNT_SNAPSHOT, (_e, snapshot: AccountSnapshot) => {
    vm.handleAccountSnapshot(snapshot)
  })
  ipcMain.on(IPC.REDDIT_SHORTCUT, (_e, command: ShellCommand) => {
    vm.sendShellCommand(command)
  })
}

function buildAppMenu(vm: ViewManager): void {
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
          click: () => vm.sendShellCommand('quick-switcher')
        },
        {
          label: 'Toggle Sidebar',
          accelerator: 'CmdOrCtrl+B',
          click: () => vm.sendShellCommand('toggle-sidebar')
        },
        {
          label: 'Expand Reading Pane',
          accelerator: 'CmdOrCtrl+\\',
          click: () => vm.sendShellCommand('toggle-focus')
        },
        { type: 'separator' },
        {
          label: 'Refresh Feed',
          accelerator: 'CmdOrCtrl+R',
          click: () => vm.refreshFeed()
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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 720,
    minHeight: 540,
    title: 'MRGA',
    backgroundColor: '#131416',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  const cleanUA = sanitizeUserAgent(mainWindow.webContents.session.getUserAgent())
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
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

  viewManager = new ViewManager(mainWindow)
  registerIpcHandlers(viewManager)
  buildAppMenu(viewManager)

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
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
