import { ipcRenderer } from 'electron'
import {
  cleanupRedditDom,
  enhanceCommentTree,
  extractAccountState,
  handleRedditKeydown,
  shouldEnhanceUrl,
  wireFeedInteractions
} from '../core/reddit-dom'
import type { MrgaSettings } from '../core/settings-store'
import redditCss from '../styles/reddit-injected.css?raw'

// Kept local to avoid Rollup creating a shared preload chunk (incompatible with sandbox: true).
const REDDIT_IPC = {
  REDDIT_OPEN_THREAD: 'mrga:reddit-open-thread',
  REDDIT_OPEN_EXTERNAL: 'mrga:reddit-open-external',
  REDDIT_ACCOUNT_SNAPSHOT: 'mrga:reddit-account-snapshot',
  REDDIT_SHORTCUT: 'mrga:reddit-shortcut',
  APPLY_SETTINGS: 'mrga:apply-settings'
} as const

function getArgValue(prefix: string): string | null {
  const arg = process.argv.find((entry) => entry.startsWith(prefix))
  return arg ? arg.slice(prefix.length) : null
}

const pane: 'feed' | 'thread' = getArgValue('--mrga-pane=') === 'thread' ? 'thread' : 'feed'

let currentTheme: 'dark' | 'light' = getArgValue('--mrga-theme=') === 'light' ? 'light' : 'dark'
let currentDensity: 'compact' | 'cozy' =
  getArgValue('--mrga-density=') === 'cozy' ? 'cozy' : 'compact'
let currentFontScale = Number(getArgValue('--mrga-font-scale=') || '1') || 1

function applyThemeAttributes(): void {
  const root = document.documentElement
  if (!root) return
  root.setAttribute('data-mrga-theme', currentTheme)
  root.setAttribute('data-mrga-density', currentDensity)
  root.setAttribute('data-mrga-pane', pane)
  root.style.setProperty('--mrga-font-scale', String(currentFontScale))
}

function injectStyles(): void {
  if (!document.head) return
  let styleEl = document.getElementById('mrga-theme-css') as HTMLStyleElement | null
  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = 'mrga-theme-css'
    styleEl.textContent = redditCss
    document.head.appendChild(styleEl)
  }
  applyThemeAttributes()
}

function isRedditHost(): boolean {
  const host = window.location.hostname.toLowerCase()
  return host === 'old.reddit.com' || host.endsWith('.reddit.com') || host === 'reddit.com'
}

function initRedditEnhancements(): void {
  if (!isRedditHost()) return
  if (!shouldEnhanceUrl(window.location.href)) return

  injectStyles()

  const host = window.location.hostname.toLowerCase()
  const isOldReddit = host === 'old.reddit.com'

  cleanupRedditDom(document, pane)

  if (pane === 'feed') {
    wireFeedInteractions(document, {
      onOpenThread: (url, title) => {
        ipcRenderer.send(REDDIT_IPC.REDDIT_OPEN_THREAD, { url, title })
      },
      onOpenExternal: (url) => {
        ipcRenderer.send(REDDIT_IPC.REDDIT_OPEN_EXTERNAL, url)
      }
    })

    if (isOldReddit) {
      const snapshot = extractAccountState(document)
      ipcRenderer.send(REDDIT_IPC.REDDIT_ACCOUNT_SNAPSHOT, snapshot)
    } else {
      ipcRenderer.send(REDDIT_IPC.REDDIT_ACCOUNT_SNAPSHOT, {
        loggedIn: false,
        username: null,
        unreadCount: 0,
        subreddits: []
      })
      if (document.body) {
        const adObserver = new MutationObserver(() => {
          cleanupRedditDom(document, pane)
        })
        adObserver.observe(document.body, { childList: true, subtree: true })
      }
    }
  } else if (isOldReddit) {
    enhanceCommentTree(document)
    const commentArea = document.querySelector('.commentarea')
    if (commentArea) {
      const observer = new MutationObserver(() => {
        enhanceCommentTree(document)
      })
      observer.observe(commentArea, { childList: true, subtree: true })
    }
  } else if (document.body) {
    const adObserver = new MutationObserver(() => {
      cleanupRedditDom(document, pane)
    })
    adObserver.observe(document.body, { childList: true, subtree: true })
  }

  window.addEventListener(
    'keydown',
    (event) => {
      handleRedditKeydown(event, document, pane, {
        onOpenThread: (url, title) => {
          ipcRenderer.send(REDDIT_IPC.REDDIT_OPEN_THREAD, { url, title })
        },
        onOpenQuickSwitcher: () => {
          ipcRenderer.send(REDDIT_IPC.REDDIT_SHORTCUT, 'quick-switcher')
        },
        onOpenShortcuts: () => {
          ipcRenderer.send(REDDIT_IPC.REDDIT_SHORTCUT, 'shortcuts')
        },
        onCloseOrBack: () => {
          ipcRenderer.send(REDDIT_IPC.REDDIT_SHORTCUT, 'escape')
        }
      })
    },
    true
  )
}

ipcRenderer.on(REDDIT_IPC.APPLY_SETTINGS, (_event, settings: Partial<MrgaSettings>) => {
  if (settings.theme === 'dark' || settings.theme === 'light') currentTheme = settings.theme
  if (settings.density === 'compact' || settings.density === 'cozy') currentDensity = settings.density
  if (typeof settings.fontScale === 'number' && Number.isFinite(settings.fontScale)) {
    currentFontScale = settings.fontScale
  }
  applyThemeAttributes()
})

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initRedditEnhancements, { once: true })
} else {
  initRedditEnhancements()
}
