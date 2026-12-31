import type { ThreadStatus } from '../core/layout-bounds'
import type { AccountSnapshot } from '../core/reddit-dom'
import type { MrgaSettings } from '../core/settings-store'
import type { FeedSort, NavSection } from '../core/url-router'

export interface ActiveThreadState {
  url: string | null
  title: string
  status: ThreadStatus
  errorMessage: string | null
}

export interface ShellStateSnapshot {
  settings: MrgaSettings
  account: AccountSnapshot
  accountLoading: boolean
  activeSection: NavSection | null
  activeSubreddit: string | null
  feedSort: FeedSort
  feedUrl: string
  thread: ActiveThreadState
  focusMode: boolean
  modernOverlayUrl: string | null
  shellOverlayOpen: boolean
  authRequired: boolean
  signingIn: boolean
  isNarrow: boolean
  platform: string
}

export const IPC = {
  GET_STATE: 'mrga:get-state',
  STATE_UPDATED: 'mrga:state-updated',
  NAVIGATE_SECTION: 'mrga:navigate-section',
  NAVIGATE_SUBREDDIT: 'mrga:navigate-subreddit',
  NAVIGATE_QUERY: 'mrga:navigate-query',
  SET_SORT: 'mrga:set-sort',
  OPEN_THREAD: 'mrga:open-thread',
  CLOSE_THREAD: 'mrga:close-thread',
  RETRY_THREAD: 'mrga:retry-thread',
  OPEN_EXTERNAL: 'mrga:open-external',
  OPEN_MODERN: 'mrga:open-modern',
  CLOSE_MODERN: 'mrga:close-modern',
  OPEN_SIGN_IN: 'mrga:open-sign-in',
  UPDATE_SETTINGS: 'mrga:update-settings',
  TOGGLE_FAVORITE: 'mrga:toggle-favorite',
  TOGGLE_FOCUS_MODE: 'mrga:toggle-focus-mode',
  SET_OVERLAY_OPEN: 'mrga:set-overlay-open',
  REFRESH_FEED: 'mrga:refresh-feed',
  // Preload -> Main internal events from reddit WebContentsViews
  REDDIT_OPEN_THREAD: 'mrga:reddit-open-thread',
  REDDIT_OPEN_EXTERNAL: 'mrga:reddit-open-external',
  REDDIT_ACCOUNT_SNAPSHOT: 'mrga:reddit-account-snapshot',
  REDDIT_SHORTCUT: 'mrga:reddit-shortcut',
  // Main -> Preload live updates
  APPLY_SETTINGS: 'mrga:apply-settings',
  // Main -> Shell shortcut commands
  SHELL_COMMAND: 'mrga:shell-command'
} as const

export type ShellCommand = 'quick-switcher' | 'shortcuts' | 'escape' | 'toggle-sidebar' | 'toggle-focus'

export interface MrgaBridge {
  getState: () => Promise<ShellStateSnapshot>
  onStateUpdated: (callback: (state: ShellStateSnapshot) => void) => () => void
  onShellCommand: (callback: (command: ShellCommand) => void) => () => void
  navigateSection: (section: NavSection) => Promise<void>
  navigateSubreddit: (subreddit: string) => Promise<void>
  navigateQuery: (query: string) => Promise<void>
  setSort: (sort: FeedSort) => Promise<void>
  openThread: (url: string, title: string) => Promise<void>
  closeThread: () => Promise<void>
  retryThread: () => Promise<void>
  openExternal: (url: string) => Promise<void>
  openModern: (url?: string) => Promise<void>
  closeModern: () => Promise<void>
  openSignIn: () => Promise<void>
  updateSettings: (partial: Partial<MrgaSettings>) => Promise<void>
  toggleFavorite: (subreddit: string) => Promise<void>
  toggleFocusMode: () => Promise<void>
  setOverlayOpen: (open: boolean) => Promise<void>
  refreshFeed: () => Promise<void>
}

declare global {
  interface Window {
    mrga?: MrgaBridge
  }
}
