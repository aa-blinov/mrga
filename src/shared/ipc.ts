import type { ThreadStatus } from '../core/layout-bounds'
import type { AccountSnapshot } from '../core/reddit-dom'
import type {
  CommentSort,
  FeedPageResult,
  FeedSort,
  FeedTimeRange,
  InboxFilter,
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
import type { SavedIndexState } from '../core/saved-index'
import type { MrgaSettings } from '../core/settings-store'
import type { TranslationPair, TranslationTargetLang } from '../core/translation'
import type { NavSection } from '../core/url-router'

export interface FetchFeedRequest {
  section?: NavSection | null
  subreddit?: string | null
  flair?: string | null
  customFeed?: RedditCustomFeed | null
  query?: string | null
  sort?: FeedSort
  timeRange?: FeedTimeRange
  after?: string | null
  inboxFilter?: InboxFilter
}

export interface ActiveThreadState {
  url: string | null
  title: string
  status: ThreadStatus
  errorMessage: string | null
}

export interface SettingsExportResult {
  ok: boolean
  canceled?: boolean
  path?: string
  error?: string
}

export interface SettingsImportResult {
  ok: boolean
  canceled?: boolean
  path?: string
  settings?: MrgaSettings
  error?: string
}

export interface TranslateTextResult {
  ok: boolean
  translatedText?: string
  from?: 'en' | 'ru'
  to?: 'en' | 'ru'
  unchanged?: boolean
  error?: string
}

export interface TranslationProgressEvent {
  pair: TranslationPair
  phase: 'downloading' | 'loading' | 'ready'
  percent: number
  receivedBytes?: number
  totalBytes?: number
}

export interface TranslationCacheInfo {
  bundledPairs?: TranslationPair[]
  downloadedPairs: TranslationPair[]
  totalBytes: number
}

export interface ShellStateSnapshot {
  settings: MrgaSettings
  account: AccountSnapshot
  accountLoading: boolean
  activeSection: NavSection | null
  activeSubreddit: string | null
  activeFlair: string | null
  activeCustomFeed: RedditCustomFeed | null
  activeQuery: string | null
  activeUser: string | null
  activeUserTab: UserProfileTab
  feedSort: FeedSort
  feedTimeRange: FeedTimeRange
  feedUrl: string
  thread: ActiveThreadState
  focusMode: boolean
  modernOverlayUrl: string | null
  shellOverlayOpen: boolean
  authRequired: boolean
  signingIn: boolean
  isNarrow: boolean
  platform: string
  updateInfo: UpdateCheckResult | null
}

export const IPC = {
  GET_STATE: 'mrga:get-state',
  STATE_UPDATED: 'mrga:state-updated',
  NAVIGATE_SECTION: 'mrga:navigate-section',
  NAVIGATE_SUBREDDIT: 'mrga:navigate-subreddit',
  NAVIGATE_CUSTOM_FEED: 'mrga:navigate-custom-feed',
  NAVIGATE_QUERY: 'mrga:navigate-query',
  NAVIGATE_USER: 'mrga:navigate-user',
  SET_USER_TAB: 'mrga:set-user-tab',
  SET_SORT: 'mrga:set-sort',
  SET_TIME_RANGE: 'mrga:set-time-range',
  SET_FLAIR_FILTER: 'mrga:set-flair-filter',
  OPEN_THREAD: 'mrga:open-thread',
  CLOSE_THREAD: 'mrga:close-thread',
  RETRY_THREAD: 'mrga:retry-thread',
  OPEN_EXTERNAL: 'mrga:open-external',
  OPEN_MODERN: 'mrga:open-modern',
  CLOSE_MODERN: 'mrga:close-modern',
  OPEN_SIGN_IN: 'mrga:open-sign-in',
  SIGN_OUT: 'mrga:sign-out',
  UPDATE_SETTINGS: 'mrga:update-settings',
  EXPORT_SETTINGS: 'mrga:export-settings',
  IMPORT_SETTINGS: 'mrga:import-settings',
  TRANSLATE_TEXT: 'mrga:translate-text',
  TRANSLATION_PROGRESS: 'mrga:translation-progress',
  GET_TRANSLATION_CACHE: 'mrga:get-translation-cache',
  CLEAR_TRANSLATION_CACHE: 'mrga:clear-translation-cache',
  GET_SAVED_INDEX: 'mrga:get-saved-index',
  MERGE_SAVED_PAGE: 'mrga:merge-saved-page',
  UPSERT_SAVED_POST: 'mrga:upsert-saved-post',
  REMOVE_SAVED_POST: 'mrga:remove-saved-post',
  TOGGLE_FAVORITE: 'mrga:toggle-favorite',
  TOGGLE_FOCUS_MODE: 'mrga:toggle-focus-mode',
  SET_OVERLAY_OPEN: 'mrga:set-overlay-open',
  REFRESH_FEED: 'mrga:refresh-feed',
  // Structured Reddit data IPC
  FETCH_FEED: 'mrga:fetch-feed',
  FETCH_THREAD: 'mrga:fetch-thread',
  FETCH_MORE_COMMENTS: 'mrga:fetch-more-comments',
  FETCH_USER_PROFILE: 'mrga:fetch-user-profile',
  FETCH_SUBREDDIT_ABOUT: 'mrga:fetch-subreddit-about',
  VOTE: 'mrga:vote',
  SAVE: 'mrga:save',
  HIDE_POST: 'mrga:hide-post',
  SUBMIT_COMMENT: 'mrga:submit-comment',
  EDIT_COMMENT: 'mrga:edit-comment',
  DELETE_THING: 'mrga:delete-thing',
  SUBMIT_POST: 'mrga:submit-post',
  SAVE_MEDIA: 'mrga:save-media',
  COPY_IMAGE: 'mrga:copy-image',
  CHECK_UPDATES: 'mrga:check-updates',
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

export type ShellCommand =
  | 'quick-switcher'
  | 'shortcuts'
  | 'escape'
  | 'toggle-sidebar'
  | 'toggle-focus'
  | 'find-in-thread'
  | 'refresh-feed'

export interface MrgaBridge {
  getState: () => Promise<ShellStateSnapshot>
  onStateUpdated: (callback: (state: ShellStateSnapshot) => void) => () => void
  onShellCommand: (callback: (command: ShellCommand) => void) => () => void
  navigateSection: (section: NavSection) => Promise<void>
  navigateSubreddit: (subreddit: string) => Promise<void>
  navigateCustomFeed: (feed: RedditCustomFeed) => Promise<void>
  navigateQuery: (query: string, subreddit?: string | null) => Promise<void>
  navigateUser: (username: string, tab?: UserProfileTab) => Promise<void>
  setUserTab: (tab: UserProfileTab) => Promise<void>
  setSort: (sort: FeedSort) => Promise<void>
  setTimeRange: (range: FeedTimeRange) => Promise<void>
  setFlairFilter: (flair: string | null) => Promise<void>
  openThread: (url: string, title: string) => Promise<void>
  closeThread: () => Promise<void>
  retryThread: () => Promise<void>
  openExternal: (url: string) => Promise<void>
  openModern: (url?: string) => Promise<void>
  closeModern: () => Promise<void>
  openSignIn: () => Promise<void>
  signOut: () => Promise<void>
  updateSettings: (partial: Partial<MrgaSettings>) => Promise<void>
  exportSettings: () => Promise<SettingsExportResult>
  importSettings: () => Promise<SettingsImportResult>
  translateText: (text: string, target?: TranslationTargetLang) => Promise<TranslateTextResult>
  onTranslationProgress: (callback: (event: TranslationProgressEvent) => void) => () => void
  getTranslationCache: () => Promise<TranslationCacheInfo>
  clearTranslationCache: () => Promise<{ ok: boolean; error?: string }>
  getSavedIndex?: () => Promise<SavedIndexState>
  mergeSavedPage?: (
    items: RedditPost[],
    after: string | null,
    mode: 'page1' | 'append'
  ) => Promise<{ posts: RedditPost[]; resumeAfter: string | null }>
  upsertSavedPost?: (post: RedditPost) => Promise<void>
  removeSavedPost?: (postId: string) => Promise<void>
  toggleFavorite: (subreddit: string) => Promise<void>
  toggleFocusMode: () => Promise<void>
  setOverlayOpen: (open: boolean) => Promise<void>
  refreshFeed: () => Promise<void>
  fetchFeed: (params?: FetchFeedRequest) => Promise<FeedPageResult>
  fetchThread: (permalink: string, sort: CommentSort, background?: boolean) => Promise<ThreadResult>
  fetchMoreComments: (
    linkFullname: string,
    children: string[],
    sort: CommentSort,
    parentFullname: string,
    depth: number
  ) => Promise<RedditComment[]>
  fetchUserProfile: (
    username: string,
    tab: UserProfileTab,
    after?: string | null
  ) => Promise<UserProfileResult>
  fetchSubredditAbout: (subreddit: string) => Promise<SubredditAbout>
  vote: (fullname: string, dir: 1 | 0 | -1) => Promise<{ ok: boolean }>
  save: (fullname: string, saved: boolean) => Promise<{ ok: boolean }>
  hidePost: (fullname: string, hide: boolean) => Promise<{ ok: boolean }>
  submitComment: (
    parentFullname: string,
    text: string
  ) => Promise<{ ok: boolean; error?: string }>
  editComment: (fullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  deleteThing: (fullname: string) => Promise<{ ok: boolean; error?: string }>
  submitPost: (params: SubmitPostParams) => Promise<SubmitPostResult>
  saveMedia: (params: SaveMediaParams) => Promise<SaveMediaResult>
  copyImage: (url: string) => Promise<{ ok: boolean; error?: string }>
  checkUpdates: (force?: boolean) => Promise<UpdateCheckResult | null>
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
