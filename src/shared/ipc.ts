import type { ThreadStatus } from '../core/layout-bounds'
import type { AccountSnapshot } from '../core/reddit-dom'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  InboxFilter,
  RedditCustomFeed,
  RedgifsResolveResult,
  SubredditSuggestion,
  ThreadResult
} from '../core/reddit-types'
import type { MrgaSettings } from '../core/settings-store'
import type { NavSection } from '../core/url-router'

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
  activeCustomFeed: RedditCustomFeed | null
  activeQuery: string | null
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
  NAVIGATE_CUSTOM_FEED: 'mrga:navigate-custom-feed',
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
  // Structured Reddit data IPC
  FETCH_FEED: 'mrga:fetch-feed',
  FETCH_THREAD: 'mrga:fetch-thread',
  VOTE: 'mrga:vote',
  SAVE: 'mrga:save',
  SUBMIT_COMMENT: 'mrga:submit-comment',
  RESOLVE_REDGIFS: 'mrga:resolve-redgifs',
  CREATE_CUSTOM_FEED: 'mrga:create-custom-feed',
  UPDATE_CUSTOM_FEED: 'mrga:update-custom-feed',
  ADD_CUSTOM_FEED_SUBREDDIT: 'mrga:add-custom-feed-subreddit',
  REMOVE_CUSTOM_FEED_SUBREDDIT: 'mrga:remove-custom-feed-subreddit',
  DELETE_CUSTOM_FEED: 'mrga:delete-custom-feed',
  SET_SUBSCRIPTION: 'mrga:set-subscription',
  SEARCH_SUBREDDITS: 'mrga:search-subreddits',
  MARK_INBOX_READ: 'mrga:mark-inbox-read',
  MARK_ALL_INBOX_READ: 'mrga:mark-all-inbox-read',
  // Preload -> Main internal events from modern WebContentsView
  REDDIT_OPEN_THREAD: 'mrga:reddit-open-thread',
  REDDIT_OPEN_EXTERNAL: 'mrga:reddit-open-external',
  REDDIT_ACCOUNT_SNAPSHOT: 'mrga:reddit-account-snapshot',
  REDDIT_SHORTCUT: 'mrga:reddit-shortcut',
  APPLY_SETTINGS: 'mrga:apply-settings',
  SHELL_COMMAND: 'mrga:shell-command'
} as const

export type ShellCommand = 'quick-switcher' | 'shortcuts' | 'escape' | 'toggle-sidebar' | 'toggle-focus'

export interface MrgaBridge {
  getState: () => Promise<ShellStateSnapshot>
  onStateUpdated: (callback: (state: ShellStateSnapshot) => void) => () => void
  onShellCommand: (callback: (command: ShellCommand) => void) => () => void
  navigateSection: (section: NavSection) => Promise<void>
  navigateSubreddit: (subreddit: string) => Promise<void>
  navigateCustomFeed: (feed: RedditCustomFeed) => Promise<void>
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
  fetchFeed: (params?: { after?: string | null; inboxFilter?: InboxFilter }) => Promise<FeedPageResult>
  fetchThread: (permalink: string, sort: CommentSort) => Promise<ThreadResult>
  vote: (fullname: string, dir: 1 | 0 | -1) => Promise<{ ok: boolean }>
  save: (fullname: string, saved: boolean) => Promise<{ ok: boolean }>
  submitComment: (
    parentFullname: string,
    text: string
  ) => Promise<{ ok: boolean; error?: string }>
  resolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
  createCustomFeed: (
    displayName: string,
    subreddits: string[]
  ) => Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }>
  updateCustomFeed: (
    path: string,
    displayName: string,
    subreddits: string[]
  ) => Promise<{ ok: boolean; feed?: RedditCustomFeed; error?: string }>
  addSubredditToCustomFeed: (
    path: string,
    subreddit: string
  ) => Promise<{ ok: boolean; error?: string }>
  removeSubredditFromCustomFeed: (
    path: string,
    subreddit: string
  ) => Promise<{ ok: boolean; error?: string }>
  deleteCustomFeed: (path: string) => Promise<{ ok: boolean; error?: string }>
  setSubscription: (
    subreddit: string,
    subscribe: boolean
  ) => Promise<{ ok: boolean; error?: string }>
  searchSubreddits: (query: string) => Promise<SubredditSuggestion[]>
  markInboxRead: (fullnames: string[]) => Promise<{ ok: boolean }>
  markAllInboxRead: (fullnames?: string[]) => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    mrga?: MrgaBridge
  }
}
