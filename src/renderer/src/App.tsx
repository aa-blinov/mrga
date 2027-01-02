import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SPLITTER_WIDTH,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  NARROW_BREAKPOINT
} from '@core/layout-bounds'
import { filterFeedPosts } from '@core/feed-filters'
import { resolveShortcutKey } from '@core/keyboard-layout'
import {
  getCurrentFeedLocation,
  pushFeedHistory,
  resolveBackTarget,
  type FeedLocation
} from '@core/feed-history'
import { buildFeedCacheKey, FeedCache } from '@core/feed-cache'
import { ThreadCache } from '@core/thread-cache'
import {
  formatBridgeError,
  mergeFeedPosts,
  mergeLoadedMoreComments
} from '@core/reddit-parser'
import type {
  CommentSort,
  FeedSort,
  FeedTimeRange,
  InboxFilter,
  RedditComment,
  RedditCustomFeed,
  RedditInboxItem,
  RedditMoreComments,
  RedditPost,
  SaveMediaParams,
  SubmitPostParams,
  ThreadResult,
  UserProfileResult,
  UserProfileTab
} from '@core/reddit-types'
import {
  DEFAULT_SETTINGS,
  recordHiddenPostId,
  recordHiddenPostIds,
  recordReadPostId,
  recordReadPostIds,
  recordRecentThread,
  removeHiddenPostId,
  removeHiddenPostIds,
  resolveEffectiveTheme,
  type MrgaSettings
} from '@core/settings-store'
import { parseInternalRedditTarget, type NavSection } from '@core/url-router'
import {
  addSavedFolder,
  countSavedFolders,
  deleteSavedFolder,
  filterSavedPosts,
  toggleSavedItemFolder
} from '@core/saved-organizer'
import type { ShellStateSnapshot, TranslationProgressEvent } from '@shared/ipc'
import { AddSubredditModal } from './components/AddSubredditModal'
import { AuthGate } from './components/AuthGate'
import { CustomFeedModal } from './components/CustomFeedModal'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FeedPane } from './components/FeedPane'
import { QuickSwitcher } from './components/QuickSwitcher'
import { SettingsDrawer } from './components/SettingsDrawer'
import { ShortcutsModal } from './components/ShortcutsModal'
import { Sidebar } from './components/Sidebar'
import { SubmitPostModal } from './components/SubmitPostModal'
import { SubredditInfoModal } from './components/SubredditInfoModal'
import { ThreadPane } from './components/ThreadPane'
import { TopBar } from './components/TopBar'
import { UndoToast } from './components/UndoToast'
import { UserProfilePane } from './components/UserProfilePane'

const INITIAL_STATE: ShellStateSnapshot = {
  settings: DEFAULT_SETTINGS,
  account: { loggedIn: false, username: null, unreadCount: 0, subreddits: [] },
  accountLoading: true,
  activeSection: 'home',
  activeSubreddit: null,
  activeFlair: null,
  activeCustomFeed: null,
  activeQuery: null,
  activeUser: null,
  activeUserTab: 'overview',
  feedSort: 'best',
  feedTimeRange: 'week',
  feedUrl: 'https://old.reddit.com/best/',
  thread: { url: null, title: '', status: 'empty', errorMessage: null },
  focusMode: false,
  modernOverlayUrl: null,
  shellOverlayOpen: false,
  authRequired: false,
  signingIn: false,
  isNarrow: false,
  platform: 'darwin',
  updateInfo: null
}

type ActiveModal =
  | 'none'
  | 'switcher'
  | 'settings'
  | 'shortcuts'
  | 'custom-feed'
  | 'add-subreddit'
  | 'subreddit-info'
  | 'submit-post'

function updateCommentInTree(
  comments: RedditComment[],
  id: string,
  updater: (c: RedditComment) => RedditComment
): RedditComment[] {
  return comments.map((c) => {
    if (c.id === id) return updater(c)
    if (c.replies.length > 0) return { ...c, replies: updateCommentInTree(c.replies, id, updater) }
    return c
  })
}

function updateCommentByFullname(
  comments: RedditComment[],
  fullname: string,
  updater: (c: RedditComment) => RedditComment
): RedditComment[] {
  return comments.map((c) => {
    if (c.fullname === fullname) return updater(c)
    if (c.replies.length > 0) {
      return { ...c, replies: updateCommentByFullname(c.replies, fullname, updater) }
    }
    return c
  })
}

function deleteCommentByFullname(comments: RedditComment[], fullname: string): RedditComment[] {
  return comments.reduce<RedditComment[]>((acc, c) => {
    if (c.fullname === fullname) {
      if (c.replies.length > 0) {
        acc.push({ ...c, author: '[deleted]', body: '[deleted]' })
      }
      return acc
    }
    if (c.replies.length > 0) {
      acc.push({ ...c, replies: deleteCommentByFullname(c.replies, fullname) })
    } else {
      acc.push(c)
    }
    return acc
  }, [])
}

function jumpThreadRootBranch(direction: 1 | -1): void {
  const container = document.querySelector<HTMLElement>('.mrga-thread-scroll')
  if (!container) return
  const roots = Array.from(container.querySelectorAll<HTMLElement>('[data-root-comment="true"]'))
  if (roots.length === 0) return
  const cRect = container.getBoundingClientRect()
  const scrollTop = container.scrollTop
  const tops = roots.map((el) => el.getBoundingClientRect().top - cRect.top + scrollTop)
  let targetTop: number | null = null
  if (direction === 1) {
    targetTop = tops.find((t) => t > scrollTop + 16) ?? null
  } else {
    for (let i = tops.length - 1; i >= 0; i -= 1) {
      if (tops[i] < scrollTop - 16) {
        targetTop = tops[i]
        break
      }
    }
  }
  if (targetTop !== null) {
    container.scrollTo({ top: Math.max(0, targetTop - 8), behavior: 'smooth' })
  }
}

function getExpectedFeedTitle(loc: FeedLocation): string {
  if (loc.kind === 'section') {
    if (loc.section === 'home') return 'Home'
    if (loc.section === 'popular') return 'Popular'
    if (loc.section === 'all') return 'All'
    if (loc.section === 'saved') return 'Saved'
    if (loc.section === 'history') return 'History'
    if (loc.section === 'upvoted') return 'Upvoted'
    if (loc.section === 'hidden') return 'Hidden'
    return 'Inbox'
  }
  if (loc.kind === 'subreddit') return `r/${loc.subreddit}`
  if (loc.kind === 'custom-feed') return loc.feed.displayName || loc.feed.name
  if (loc.kind === 'search') {
    return loc.subreddit ? `r/${loc.subreddit}` : `Search: ${loc.query}`
  }
  return `u/${loc.username}`
}

const HIDE_BATCH_SIZE = 25

function parseRateLimitWaitMs(message: string): number {
  const match = message.match(/wait about (\d+)s/i)
  if (match) {
    const secs = Number.parseInt(match[1], 10)
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(600_000, Math.max(1_000, secs * 1000))
    }
  }
  return 60_000
}

function getRateLimitRemainingSeconds(untilMs: number): number {
  return Math.max(1, Math.ceil((untilMs - Date.now()) / 1000))
}

function applyLiveRateLimitCountdown(
  message: string | null,
  remainingSec: number
): string | null {
  if (!message || !/rate limit/i.test(message)) return message
  if (remainingSec > 0) {
    if (/wait about \d+s/i.test(message)) {
      return message.replace(/wait about \d+s/i, `Wait about ${remainingSec}s`)
    }
    if (/wait a moment/i.test(message)) {
      return message.replace(/wait a moment/i, `Wait about ${remainingSec}s`)
    }
    return message
  }
  return message.replace(
    /wait (?:about \d+s|a moment) and click retry( to load comments)?\.?/i,
    'Cooldown finished. Click Retry$1.'
  )
}

async function hidePostsBatched(fullnames: string[], hide: boolean): Promise<void> {
  const clean = fullnames.filter(Boolean)
  for (let i = 0; i < clean.length; i += HIDE_BATCH_SIZE) {
    const chunk = clean.slice(i, i + HIDE_BATCH_SIZE)
    await window.mrga?.hidePost(chunk.join(','), hide)
  }
}

export function App() {
  const [state, setState] = useState<ShellStateSnapshot>(INITIAL_STATE)
  const [stateHydrated, setStateHydrated] = useState(false)
  const [modal, setModal] = useState<ActiveModal>('none')
  const [editingCustomFeedPath, setEditingCustomFeedPath] = useState<string | null>(null)
  const [subBusy, setSubBusy] = useState(false)
  const [isNarrow, setIsNarrow] = useState(() => window.innerWidth < NARROW_BREAKPOINT)
  const [dragging, setDragging] = useState(false)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [findRequestNonce, setFindRequestNonce] = useState(0)
  const [translatePostNonce, setTranslatePostNonce] = useState(0)
  const [lightboxRequestNonce, setLightboxRequestNonce] = useState(0)
  const [galleryStepRequest, setGalleryStepRequest] = useState<{
    nonce: number
    delta: -1 | 1
  } | null>(null)
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  const [inlineFeedVideoActive, setInlineFeedVideoActive] = useState(false)
  const [hiddenUndoStack, setHiddenUndoStack] = useState<
    Array<{ items: Array<{ id: string; fullname: string; title: string }> }>
  >([])
  const [sessionReadIds, setSessionReadIds] = useState<Set<string>>(() => new Set())
  const [toastPaused, setToastPaused] = useState(false)
  const [savedSearchQuery, setSavedSearchQuery] = useState('')
  const [activeSavedFolder, setActiveSavedFolder] = useState<string | null>(null)
  const [translationProgress, setTranslationProgress] = useState<TranslationProgressEvent | null>(
    null
  )

  // Structured Feed state
  const [feedTitle, setFeedTitle] = useState('Home')
  const [posts, setPosts] = useState<RedditPost[]>([])
  const [inboxItems, setInboxItems] = useState<RedditInboxItem[]>([])
  const [after, setAfter] = useState<string | null>(null)
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all')
  const inboxFilterRef = useRef<InboxFilter>('all')
  inboxFilterRef.current = inboxFilter
  const [feedLoading, setFeedLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [feedError, setFeedError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null)
  const [activePostId, setActivePostId] = useState<string | null>(null)
  const [activeFocusPane, setActiveFocusPane] = useState<'feed' | 'thread'>('feed')
  const [feedHistory, setFeedHistory] = useState<FeedLocation[]>([])
  const [feedNonce, setFeedNonce] = useState(0)

  // User Profile state
  const [userProfile, setUserProfile] = useState<UserProfileResult | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileLoadingMore, setProfileLoadingMore] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileLoadMoreError, setProfileLoadMoreError] = useState<string | null>(null)
  const [profileNonce, setProfileNonce] = useState(0)

  // Structured Thread state
  const [activePermalink, setActivePermalink] = useState<string | null>(null)
  const [activeThread, setActiveThread] = useState<ThreadResult | null>(null)
  const [activeInboxItem, setActiveInboxItem] = useState<RedditInboxItem | null>(null)
  const [threadStatus, setThreadStatus] = useState<'empty' | 'loading' | 'ready' | 'error'>('empty')
  const [threadError, setThreadError] = useState<string | null>(null)
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [commentsDeferred, setCommentsDeferred] = useState(false)
  const [commentSort, setCommentSort] = useState<CommentSort>('confidence')

  const mainRef = useRef<HTMLElement>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const modalRef = useRef(modal)
  modalRef.current = modal
  const selectedIdRef = useRef(selectedPostId)
  selectedIdRef.current = selectedPostId
  const activePostIdRef = useRef(activePostId)
  activePostIdRef.current = activePostId
  const activePermalinkRef = useRef(activePermalink)
  activePermalinkRef.current = activePermalink
  const activeThreadRef = useRef(activeThread)
  activeThreadRef.current = activeThread
  const activeInboxItemRef = useRef(activeInboxItem)
  activeInboxItemRef.current = activeInboxItem
  const postsRef = useRef(posts)
  postsRef.current = posts
  const inboxItemsRef = useRef(inboxItems)
  inboxItemsRef.current = inboxItems
  const feedTitleRef = useRef(feedTitle)
  feedTitleRef.current = feedTitle
  const afterRef = useRef(after)
  afterRef.current = after
  const feedHistoryRef = useRef(feedHistory)
  feedHistoryRef.current = feedHistory
  const dragSplitRatioRef = useRef<number | null>(null)
  const feedReqIdRef = useRef(0)
  const feedCacheRef = useRef(new FeedCache())
  const forceFeedRefreshRef = useRef(false)
  const savedIndexLoadedRef = useRef(false)
  const savedIndexOwnerRef = useRef<string | null>(null)
  const savedIndexPostsRef = useRef<RedditPost[]>([])
  const voteSeqRef = useRef(new Map<string, number>())
  const saveSeqRef = useRef(new Map<string, number>())
  const commentVoteSeqRef = useRef(new Map<string, number>())
  const markingInboxInFlightRef = useRef(new Set<string>())
  const [rateLimitedUntil, setRateLimitedUntil] = useState(0)
  const [rateLimitNow, setRateLimitNow] = useState(() => Date.now())
  const rateLimitedUntilRef = useRef(0)
  const setRateLimitDeadline = useCallback((untilMs: number) => {
    rateLimitedUntilRef.current = untilMs
    setRateLimitedUntil(untilMs)
    setRateLimitNow(Date.now())
  }, [])
  const loadMoreErrorRef = useRef<string | null>(null)
  loadMoreErrorRef.current = loadMoreError
  const feedLoadingRef = useRef(false)
  const loadingMoreRef = useRef(false)
  const emptyAppendPagesRef = useRef(0)
  const advanceSelectionAfterAppendRef = useRef(false)
  const advanceOpenAfterAppendRef = useRef(false)
  const commentsDeferredRef = useRef(false)
  commentsDeferredRef.current = commentsDeferred
  const lastRefreshAtRef = useRef(0)
  const clearSessionReadOnLoadRef = useRef(false)
  const profileReqIdRef = useRef(0)
  const profileLoadingRef = useRef(false)
  const profileLoadingMoreRef = useRef(false)
  const userProfileRef = useRef(userProfile)
  userProfileRef.current = userProfile
  const threadReqIdRef = useRef(0)
  const threadCacheRef = useRef(new ThreadCache())
  const pendingNavCountRef = useRef(0)
  const wasFullscreenRef = useRef(false)
  const lastFullscreenExitAtRef = useRef(0)
  const isNarrowRef = useRef(isNarrow)
  isNarrowRef.current = isNarrow
  const lastInteractionInThreadRef = useRef(false)
  const hiddenUndoStackRef = useRef(hiddenUndoStack)
  hiddenUndoStackRef.current = hiddenUndoStack

  const trackNavIpc = useCallback((promise?: Promise<unknown>) => {
    if (!promise) return
    pendingNavCountRef.current += 1
    void promise.finally(() => {
      pendingNavCountRef.current = Math.max(0, pendingNavCountRef.current - 1)
    })
  }, [])

  const readPostIdsSet = useMemo(
    () => new Set(state.settings.readPostIds),
    [state.settings.readPostIds]
  )

  const isSavedSection =
    state.activeSection === 'saved' &&
    !state.activeSubreddit &&
    !state.activeCustomFeed &&
    !state.activeQuery &&
    !state.activeUser

  const savedFolderCounts = useMemo(
    () =>
      isSavedSection
        ? countSavedFolders(posts, state.settings.savedFolders, state.settings.savedItemFolders)
        : undefined,
    [isSavedSection, posts, state.settings.savedFolders, state.settings.savedItemFolders]
  )

  const visiblePosts = useMemo(() => {
    const base = filterFeedPosts(posts, state.settings, {
      activeSection: state.activeSection,
      activeSubreddit: state.activeSubreddit,
      keepVisibleReadIds: sessionReadIds
    })
    if (!isSavedSection) return base
    return filterSavedPosts(base, {
      query: savedSearchQuery,
      folder: activeSavedFolder,
      assignments: state.settings.savedItemFolders
    })
  }, [
    posts,
    state.settings,
    state.activeSection,
    state.activeSubreddit,
    sessionReadIds,
    isSavedSection,
    savedSearchQuery,
    activeSavedFolder
  ])

  useEffect(() => {
    if (!isSavedSection) {
      setSavedSearchQuery('')
      setActiveSavedFolder(null)
    }
  }, [isSavedSection])

  const visiblePostsRef = useRef(visiblePosts)
  visiblePostsRef.current = visiblePosts

  const updateSettings = useCallback((partial: Partial<MrgaSettings>) => {
    if (partial.readPostIds && partial.readPostIds.length === 0) {
      setSessionReadIds(new Set())
    }
    if (partial.hiddenPostIds && partial.hiddenPostIds.length === 0) {
      setHiddenUndoStack([])
    }
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }))
    window.mrga?.updateSettings(partial)
  }, [])

  const markPostRead = useCallback((postId: string) => {
    if (!postId) return
    setSessionReadIds((prev) => {
      if (prev.has(postId)) return prev
      const next = new Set(prev)
      next.add(postId)
      return next
    })
    setState((prev) => {
      if (prev.settings.readPostIds.includes(postId)) return prev
      const readPostIds = recordReadPostId(prev.settings.readPostIds, postId)
      window.mrga?.updateSettings({ readPostIds })
      return { ...prev, settings: { ...prev.settings, readPostIds } }
    })
  }, [])

  const markPostsRead = useCallback((postIds: string[]) => {
    const clean = postIds.filter(Boolean)
    if (clean.length === 0) return
    setSessionReadIds((prev) => {
      let changed = false
      const next = new Set(prev)
      for (const id of clean) {
        if (!next.has(id)) {
          next.add(id)
          changed = true
        }
      }
      return changed ? next : prev
    })
    setState((prev) => {
      const existing = new Set(prev.settings.readPostIds)
      const fresh = clean.filter((id) => !existing.has(id))
      if (fresh.length === 0) return prev
      const readPostIds = recordReadPostIds(prev.settings.readPostIds, fresh)
      window.mrga?.updateSettings({ readPostIds })
      return { ...prev, settings: { ...prev.settings, readPostIds } }
    })
  }, [])

  const loadFeed = useCallback(
    async (opts?: { after?: string | null; inboxFilter?: InboxFilter; forceRefresh?: boolean }) => {
      const bridge = window.mrga
      if (!bridge) return
      const cur = stateRef.current
      const effectiveInboxFilter = opts?.inboxFilter ?? inboxFilter
      const feedKey = buildFeedCacheKey({
        section: cur.activeSection,
        subreddit: cur.activeSubreddit,
        flair: cur.activeFlair,
        customFeedPath: cur.activeCustomFeed?.path ?? null,
        query: cur.activeQuery,
        sort: cur.feedSort,
        timeRange: cur.feedTimeRange,
        inboxFilter: effectiveInboxFilter
      })
      const isAppend = Boolean(opts?.after)
      const forceRefresh = Boolean(opts?.forceRefresh || forceFeedRefreshRef.current)
      if (!isAppend) {
        forceFeedRefreshRef.current = false
        if (!forceRefresh) {
          const cached = feedCacheRef.current.get(feedKey)
          if (cached) {
            feedReqIdRef.current += 1
            feedLoadingRef.current = false
            loadingMoreRef.current = false
            emptyAppendPagesRef.current = 0
            advanceSelectionAfterAppendRef.current = false
            setFeedTitle(cached.sourceTitle)
            setPosts(cached.items)
            setInboxItems(cached.inboxItems)
            setAfter(cached.after)
            setFeedError(null)
            setLoadMoreError(null)
            setFeedLoading(false)
            setLoadingMore(false)
            const targetScroll = cached.scrollTop
            window.requestAnimationFrame(() => {
              const scrollEl = document.querySelector('.mrga-feed-scroll')
              if (scrollEl) scrollEl.scrollTop = targetScroll
            })
            return
          }
        }
      }

      const reqId = ++feedReqIdRef.current
      if (!isAppend && cur.activeSection === 'saved' && !savedIndexLoadedRef.current && bridge.getSavedIndex) {
        savedIndexLoadedRef.current = true
        try {
          const loaded = await bridge.getSavedIndex()
          if (reqId !== feedReqIdRef.current) {
            savedIndexLoadedRef.current = false
            return
          }
          if (loaded && Array.isArray(loaded.posts)) {
            savedIndexPostsRef.current = loaded.posts
          }
        } catch {
          savedIndexLoadedRef.current = false
        }
      }

      setLoadMoreError(null)
      if (isAppend) {
        loadingMoreRef.current = true
        setLoadingMore(true)
      } else {
        if (
          cur.activeSection === 'saved' &&
          !forceRefresh &&
          savedIndexPostsRef.current.length > 0 &&
          postsRef.current.length === 0
        ) {
          setPosts(savedIndexPostsRef.current)
        }
        emptyAppendPagesRef.current = 0
        advanceSelectionAfterAppendRef.current = false
        feedLoadingRef.current = true
        loadingMoreRef.current = false
        setFeedLoading(true)
        setLoadingMore(false)
        setFeedError(null)
      }

      try {
        const res = await bridge.fetchFeed({
          section: cur.activeSection,
          subreddit: cur.activeSubreddit,
          flair: cur.activeFlair,
          customFeed: cur.activeCustomFeed,
          query: cur.activeQuery,
          sort: cur.feedSort,
          timeRange: cur.feedTimeRange,
          after: opts?.after ?? null,
          inboxFilter: effectiveInboxFilter
        })
        if (reqId !== feedReqIdRef.current) return
        if (res.authRequired) {
          feedLoadingRef.current = false
          loadingMoreRef.current = false
          setFeedLoading(false)
          setLoadingMore(false)
          return
        }
        setFeedTitle(res.sourceTitle)
        if (res.inboxItems) {
          const nextInbox = isAppend
            ? (() => {
                const prev = inboxItemsRef.current
                const seen = new Set(prev.map((m) => m.id))
                return [...prev, ...res.inboxItems!.filter((m) => !seen.has(m.id))]
              })()
            : res.inboxItems
          const nextAfter = res.inboxItems.length > 0 ? res.after : null
          setInboxItems(nextInbox)
          setPosts([])
          afterRef.current = nextAfter
          setAfter(nextAfter)
          const scrollEl = document.querySelector('.mrga-feed-scroll')
          feedCacheRef.current.set(feedKey, {
            items: [],
            inboxItems: nextInbox,
            after: nextAfter,
            sourceTitle: res.sourceTitle,
            scrollTop: isAppend ? (scrollEl?.scrollTop ?? 0) : 0
          })
        } else {
          setInboxItems([])
          if (!isAppend) {
            if (clearSessionReadOnLoadRef.current) {
              clearSessionReadOnLoadRef.current = false
              setSessionReadIds(new Set())
            }
            const isSaved = cur.activeSection === 'saved'
            let nextItems = res.items
            let nextAfter = res.after
            if (isSaved && bridge.mergeSavedPage) {
              const ownerAtStart = savedIndexOwnerRef.current
              const merged = await bridge.mergeSavedPage(res.items, res.after, 'page1')
              if (reqId !== feedReqIdRef.current) return
              nextItems = merged.posts
              nextAfter = merged.resumeAfter
              if (savedIndexOwnerRef.current === ownerAtStart) {
                savedIndexPostsRef.current = merged.posts
              }
            }
            setPosts(nextItems)
            afterRef.current = nextAfter
            setAfter(nextAfter)
            feedCacheRef.current.set(feedKey, {
              items: nextItems,
              inboxItems: [],
              after: nextAfter,
              sourceTitle: res.sourceTitle,
              scrollTop: 0
            })
            if (selectedIdRef.current && !nextItems.some((p) => p.id === selectedIdRef.current)) {
              setSelectedPostId(null)
            }
            const scrollEl = document.querySelector('.mrga-feed-scroll')
            if (scrollEl) {
              scrollEl.scrollTop = 0
            }
          } else {
            const prev = postsRef.current
            const isSaved = cur.activeSection === 'saved'
            const next = mergeFeedPosts(prev, res.items)
            if (isSaved && bridge.mergeSavedPage) {
              const ownerAtStart = savedIndexOwnerRef.current
              void bridge
                .mergeSavedPage(res.items, res.after, 'append')
                .then((merged) => {
                  if (savedIndexOwnerRef.current === ownerAtStart) {
                    savedIndexPostsRef.current = merged.posts
                  }
                })
                .catch(() => undefined)
            }
            const prevIds = new Set(prev.map((p) => p.id))
            const gainedNew = res.items.some((item) => !prevIds.has(item.id))
            if (gainedNew) emptyAppendPagesRef.current = 0
            else emptyAppendPagesRef.current += 1
            const cursorAdvanced = Boolean(res.after) && res.after !== opts?.after
            const nextAfter =
              !cursorAdvanced || (!gainedNew && emptyAppendPagesRef.current >= 2)
                ? null
                : res.after
            setPosts(next)
            afterRef.current = nextAfter
            setAfter(nextAfter)
            const scrollEl = document.querySelector('.mrga-feed-scroll')
            feedCacheRef.current.set(feedKey, {
              items: next,
              inboxItems: [],
              after: nextAfter,
              sourceTitle: res.sourceTitle,
              scrollTop: scrollEl?.scrollTop ?? 0
            })
          }
        }
        setRateLimitDeadline(0)
        setFeedError(null)
        setLoadMoreError(null)
      } catch (err) {
        if (reqId !== feedReqIdRef.current) return
        const msg = formatBridgeError(err, isAppend ? 'Failed to load more posts.' : 'Failed to load feed.')
        if (msg.includes('429')) {
          setRateLimitDeadline(Date.now() + parseRateLimitWaitMs(msg))
        }
        if (isAppend) {
          setLoadMoreError(msg)
        } else {
          setFeedError(msg)
        }
      } finally {
        if (reqId === feedReqIdRef.current) {
          feedLoadingRef.current = false
          loadingMoreRef.current = false
          setFeedLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [inboxFilter, setRateLimitDeadline]
  )

  const handleLoadMore = useCallback(
    (manual = false) => {
      const cursor = afterRef.current
      if (!cursor || loadingMoreRef.current || feedLoadingRef.current) return
      if (!manual) {
        if (loadMoreErrorRef.current) return
        if (Date.now() < rateLimitedUntilRef.current) {
          const secs = getRateLimitRemainingSeconds(rateLimitedUntilRef.current)
          setLoadMoreError(`Reddit rate limit active. Wait about ${secs}s and click Retry.`)
          return
        }
      }
      void loadFeed({ after: cursor })
    },
    [loadFeed]
  )

  const loadUserProfile = useCallback(
    async (username: string, tab: UserProfileTab, opts?: { after?: string | null }) => {
      const bridge = window.mrga
      if (!bridge) return
      const reqId = ++profileReqIdRef.current
      const isAppend = Boolean(opts?.after)
      setProfileLoadMoreError(null)
      if (isAppend) {
        profileLoadingMoreRef.current = true
        setProfileLoadingMore(true)
      } else {
        profileLoadingRef.current = true
        profileLoadingMoreRef.current = false
        setProfileLoading(true)
        setProfileLoadingMore(false)
        setProfileError(null)
      }
      try {
        const res = await bridge.fetchUserProfile(username, tab, opts?.after)
        if (reqId !== profileReqIdRef.current) return
        setUserProfile((prev) => {
          if (!isAppend || !prev || prev.username !== res.username || prev.tab !== res.tab) {
            return res
          }
          const getKey = (entry: (typeof res.items)[number]) =>
            entry.kind === 'post' ? entry.post.fullname : entry.comment.fullname
          const seen = new Set(prev.items.map(getKey))
          const fresh = res.items.filter((entry) => !seen.has(getKey(entry)))
          return {
            ...res,
            linkKarma: prev.linkKarma || res.linkKarma,
            commentKarma: prev.commentKarma || res.commentKarma,
            createdUtc: prev.createdUtc || res.createdUtc,
            items: [...prev.items, ...fresh]
          }
        })
        if (!isAppend) {
          const scrollEl = document.querySelector('.mrga-feed-scroll')
          if (scrollEl) scrollEl.scrollTop = 0
        }
        setRateLimitDeadline(0)
        setProfileError(null)
        setProfileLoadMoreError(null)
      } catch (err) {
        if (reqId !== profileReqIdRef.current) return
        const msg = formatBridgeError(err, 'Failed to load profile.')
        if (msg.includes('429')) {
          setRateLimitDeadline(Date.now() + parseRateLimitWaitMs(msg))
        }
        if (isAppend) {
          setProfileLoadMoreError(msg)
        } else {
          setProfileError(msg)
        }
      } finally {
        if (reqId === profileReqIdRef.current) {
          profileLoadingRef.current = false
          profileLoadingMoreRef.current = false
          setProfileLoading(false)
          setProfileLoadingMore(false)
        }
      }
    },
    [setRateLimitDeadline]
  )

  const recordOpenedThread = useCallback(
    (post: Pick<RedditPost, 'id' | 'title' | 'subreddit' | 'permalink'>) => {
      if (!post.permalink || !post.title) return
      const nextSettings = recordRecentThread(stateRef.current.settings, {
        id: post.id,
        title: post.title,
        subreddit: post.subreddit,
        permalink: post.permalink
      })
      if (nextSettings === stateRef.current.settings) return
      setState((prev) => ({
        ...prev,
        settings: recordRecentThread(prev.settings, {
          id: post.id,
          title: post.title,
          subreddit: post.subreddit,
          permalink: post.permalink
        })
      }))
      window.mrga?.updateSettings({ recentThreads: nextSettings.recentThreads })
    },
    []
  )

  const loadThread = useCallback(
    async (
      permalink: string,
      sort: CommentSort,
      opts?: {
        commentsOnly?: boolean
        forceRefresh?: boolean
        seedPost?: RedditPost
        lazyComments?: boolean
      }
    ) => {
      const bridge = window.mrga
      if (!bridge) return
      const reqId = ++threadReqIdRef.current
      const commentsOnly = Boolean(opts?.commentsOnly)
      const seedPost = opts?.seedPost
      const lazyComments = Boolean(opts?.lazyComments)
      setActivePermalink(permalink)

      if (!opts?.forceRefresh) {
        const cached = threadCacheRef.current.get(permalink, sort)
        if (cached) {
          commentsDeferredRef.current = false
          setCommentsDeferred(false)
          setActivePostId(cached.post.id)
          markPostRead(cached.post.id)
          recordOpenedThread(cached.post)
          setActiveThread(cached)
          setThreadStatus('ready')
          setThreadError(null)
          setCommentsLoading(false)
          setCommentsError(null)
          return
        }
      }

      if (lazyComments && seedPost) {
        // Preview post body and media with 0 comment requests until the user scrolls or opts in.
        const shouldDefer = seedPost.numComments > 0
        commentsDeferredRef.current = shouldDefer
        setCommentsDeferred(shouldDefer)
        setActiveThread({ post: seedPost, comments: [], sort })
        setThreadStatus('ready')
        setThreadError(null)
        setCommentsLoading(false)
        setCommentsError(null)
        return
      }

      commentsDeferredRef.current = false
      setCommentsDeferred(false)

      if (commentsOnly) {
        setCommentsLoading(true)
        setCommentsError(null)
        setActiveThread((prev) => (prev ? { ...prev, sort } : prev))
      } else if (seedPost) {
        // Render the post body and media immediately while comments load in parallel.
        setActiveThread({ post: seedPost, comments: [], sort })
        setThreadStatus('ready')
        setThreadError(null)
        setCommentsLoading(true)
        setCommentsError(null)
      } else {
        setThreadStatus('loading')
        setThreadError(null)
        setCommentsLoading(false)
        setCommentsError(null)
      }

      try {
        const res = await bridge.fetchThread(permalink, sort)
        if (reqId !== threadReqIdRef.current) return
        setRateLimitDeadline(0)
        if (!commentsOnly) {
          threadCacheRef.current.set(permalink, res.sort, res)
        }
        if (commentsOnly) {
          const merged = activeThreadRef.current
            ? {
                ...activeThreadRef.current,
                comments: res.comments,
                moreComments: res.moreComments,
                sort: res.sort
              }
            : res
          threadCacheRef.current.set(permalink, res.sort, merged)
          setActiveThread((prev) =>
            prev
              ? { ...prev, comments: res.comments, moreComments: res.moreComments, sort: res.sort }
              : res
          )
          setCommentsLoading(false)
        } else {
          setActivePostId(res.post.id)
          markPostRead(res.post.id)
          recordOpenedThread(res.post)
          setActiveThread(res)
          setThreadStatus('ready')
          setCommentsLoading(false)
          setCommentsError(null)
        }
      } catch (err) {
        if (reqId !== threadReqIdRef.current) return
        const msg = formatBridgeError(err, 'Failed to load comments.')
        if (msg.includes('429')) {
          setRateLimitDeadline(Date.now() + parseRateLimitWaitMs(msg))
        }
        if (commentsOnly || seedPost) {
          setCommentsError(msg)
          setCommentsLoading(false)
        } else {
          setThreadError(formatBridgeError(err, 'Failed to load thread.'))
          setThreadStatus('error')
        }
      }
    },
    [markPostRead, recordOpenedThread, setRateLimitDeadline]
  )

  const handleLoadDeferredComments = useCallback(
    (manual = false) => {
      if (!commentsDeferredRef.current || !activePermalinkRef.current) return
      commentsDeferredRef.current = false
      setCommentsDeferred(false)
      if (!manual && Date.now() < rateLimitedUntilRef.current) {
        const secs = getRateLimitRemainingSeconds(rateLimitedUntilRef.current)
        setCommentsError(`Reddit rate limit active. Wait about ${secs}s and click Retry to load comments.`)
        return
      }
      void loadThread(activePermalinkRef.current, commentSort, { commentsOnly: true })
    },
    [commentSort, loadThread]
  )

  const openPost = useCallback(
    (post: RedditPost, opts?: { lazyComments?: boolean }) => {
      advanceSelectionAfterAppendRef.current = false
      advanceOpenAfterAppendRef.current = false
      setActivePostId(post.id)
      setSelectedPostId(post.id)
      setActiveInboxItem(null)
      markPostRead(post.id)
      recordOpenedThread(post)
      window.mrga?.openThread(post.permalink, post.title)
      void loadThread(post.permalink, commentSort, {
        seedPost: post,
        lazyComments: opts?.lazyComments
      })
    },
    [commentSort, loadThread, markPostRead, recordOpenedThread]
  )

  const openThreadByPermalink = useCallback(
    (permalink: string, title: string) => {
      setModal('none')
      setActiveInboxItem(null)
      window.mrga?.openThread(permalink, title)
      void loadThread(permalink, commentSort)
    },
    [commentSort, loadThread]
  )

  const closeThread = useCallback(() => {
    advanceSelectionAfterAppendRef.current = false
    advanceOpenAfterAppendRef.current = false
    lastInteractionInThreadRef.current = false
    setActiveFocusPane('feed')
    commentsDeferredRef.current = false
    setCommentsDeferred(false)
    threadReqIdRef.current += 1
    setActivePostId(null)
    setActivePermalink(null)
    setActiveThread(null)
    setActiveInboxItem(null)
    setThreadStatus('empty')
    setThreadError(null)
    setCommentsLoading(false)
    setCommentsError(null)
    window.mrga?.closeThread()
  }, [])

  const recordHistoryBeforeNavigate = useCallback((next: FeedLocation) => {
    const current = getCurrentFeedLocation(stateRef.current)
    setFeedHistory((prev) => pushFeedHistory(prev, current, next))
  }, [])

  const applyFeedLocation = useCallback(
    (loc: FeedLocation) => {
      advanceOpenAfterAppendRef.current = false
      lastInteractionInThreadRef.current = false
      setActiveFocusPane('feed')
      const cur = stateRef.current
      const isSameLocation =
        (loc.kind === 'section' &&
          cur.activeSection === loc.section &&
          !cur.activeSubreddit &&
          !cur.activeCustomFeed &&
          !cur.activeQuery &&
          !cur.activeUser) ||
        (loc.kind === 'subreddit' &&
          cur.activeSubreddit?.toLowerCase() === loc.subreddit.toLowerCase() &&
          (cur.activeFlair ?? null) === (loc.flair ?? null) &&
          !cur.activeUser) ||
        (loc.kind === 'custom-feed' &&
          cur.activeCustomFeed?.path === loc.feed.path &&
          !cur.activeUser) ||
        (loc.kind === 'search' &&
          cur.activeQuery === loc.query &&
          (cur.activeSubreddit ?? null) === (loc.subreddit?.toLowerCase() ?? null) &&
          !cur.activeUser)

      if (loc.kind !== 'user') {
        const prevKey = buildFeedCacheKey({
          section: cur.activeSection,
          subreddit: cur.activeSubreddit,
          flair: cur.activeFlair,
          customFeedPath: cur.activeCustomFeed?.path ?? null,
          query: cur.activeQuery,
          sort: cur.feedSort,
          timeRange: cur.feedTimeRange,
          inboxFilter: inboxFilterRef.current
        })
        if (isSameLocation) {
          const now = Date.now()
          if (now - lastRefreshAtRef.current < 150) return
          lastRefreshAtRef.current = now
          const scrollEl = document.querySelector('.mrga-feed-scroll')
          if (scrollEl) scrollEl.scrollTop = 0
          feedCacheRef.current.delete(prevKey)
          forceFeedRefreshRef.current = true
          clearSessionReadOnLoadRef.current = true
          setFeedNonce((n) => n + 1)
        } else {
          if (!cur.activeUser && (postsRef.current.length > 0 || inboxItemsRef.current.length > 0)) {
            const scrollEl = document.querySelector('.mrga-feed-scroll')
            feedCacheRef.current.set(prevKey, {
              items: postsRef.current,
              inboxItems: inboxItemsRef.current,
              after: afterRef.current,
              sourceTitle: feedTitleRef.current,
              scrollTop: scrollEl?.scrollTop ?? 0
            })
          }
          clearSessionReadOnLoadRef.current = false
          setSessionReadIds(new Set())
          // Invalidate any stale in-flight feed fetch so previous subreddit data cannot overwrite the new target.
          feedReqIdRef.current += 1
          advanceSelectionAfterAppendRef.current = false
          const nextKey = buildFeedCacheKey({
            section: loc.kind === 'section' ? loc.section : null,
            subreddit:
              loc.kind === 'subreddit' || loc.kind === 'search' ? (loc.subreddit ?? null) : null,
            flair: loc.kind === 'subreddit' ? (loc.flair ?? null) : null,
            customFeedPath: loc.kind === 'custom-feed' ? loc.feed.path : null,
            query: loc.kind === 'search' ? loc.query : null,
            sort: cur.feedSort,
            timeRange: cur.feedTimeRange,
            inboxFilter: inboxFilterRef.current
          })
          const nextCached = feedCacheRef.current.get(nextKey)
          if (nextCached) {
            feedLoadingRef.current = false
            loadingMoreRef.current = false
            setPosts(nextCached.items)
            setInboxItems(nextCached.inboxItems)
            setAfter(nextCached.after)
            setFeedError(null)
            setLoadMoreError(null)
            setFeedLoading(false)
            setLoadingMore(false)
            setFeedTitle(nextCached.sourceTitle)
          } else {
            feedLoadingRef.current = true
            loadingMoreRef.current = false
            setPosts([])
            setInboxItems([])
            setAfter(null)
            setFeedError(null)
            setFeedLoading(true)
            setLoadingMore(false)
            setFeedTitle(getExpectedFeedTitle(loc))
          }
        }
      }

      if (loc.kind === 'section') {
        if (loc.section !== 'inbox') setActiveInboxItem(null)
        setState((prev) => ({
          ...prev,
          activeSection: loc.section,
          activeSubreddit: null,
          activeFlair: null,
          activeCustomFeed: null,
          activeQuery: null,
          activeUser: null,
          modernOverlayUrl: null
        }))
        trackNavIpc(window.mrga?.navigateSection(loc.section))
      } else if (loc.kind === 'subreddit') {
        setActiveInboxItem(null)
        setState((prev) => ({
          ...prev,
          activeSection: null,
          activeSubreddit: loc.subreddit.toLowerCase(),
          activeFlair: loc.flair ?? null,
          activeCustomFeed: null,
          activeQuery: null,
          activeUser: null,
          modernOverlayUrl: null
        }))
        trackNavIpc(window.mrga?.navigateSubreddit(loc.subreddit))
        if (loc.flair) {
          trackNavIpc(window.mrga?.setFlairFilter(loc.flair))
        }
      } else if (loc.kind === 'custom-feed') {
        setActiveInboxItem(null)
        setState((prev) => ({
          ...prev,
          activeSection: null,
          activeSubreddit: null,
          activeFlair: null,
          activeCustomFeed: loc.feed,
          activeQuery: null,
          activeUser: null,
          modernOverlayUrl: null
        }))
        trackNavIpc(window.mrga?.navigateCustomFeed(loc.feed))
      } else if (loc.kind === 'user') {
        setActiveInboxItem(null)
        setUserProfile(null)
        setState((prev) => ({
          ...prev,
          activeSection: null,
          activeSubreddit: null,
          activeFlair: null,
          activeCustomFeed: null,
          activeQuery: null,
          activeUser: loc.username,
          activeUserTab: 'overview',
          modernOverlayUrl: null
        }))
        trackNavIpc(window.mrga?.navigateUser(loc.username, 'overview'))
      } else {
        setActiveInboxItem(null)
        const scopedSub = loc.subreddit
          ? loc.subreddit.trim().replace(/^\/?r\//i, '').toLowerCase() || null
          : null
        setState((prev) => ({
          ...prev,
          activeSection: null,
          activeSubreddit: scopedSub,
          activeFlair: null,
          activeCustomFeed: null,
          activeQuery: loc.query,
          activeUser: null,
          modernOverlayUrl: null
        }))
        trackNavIpc(window.mrga?.navigateQuery(loc.query, scopedSub))
      }
    },
    [trackNavIpc]
  )

  const handleGoBack = useCallback(() => {
    const { target, rest } = resolveBackTarget(
      feedHistoryRef.current,
      getCurrentFeedLocation(stateRef.current)
    )
    if (!target) return
    setFeedHistory(rest)
    applyFeedLocation(target)
  }, [applyFeedLocation])

  const handleSelectSection = useCallback(
    (section: NavSection, options?: { asRoot?: boolean }) => {
      const next: FeedLocation = { kind: 'section', section, label: section }
      if (options?.asRoot) setFeedHistory([])
      else recordHistoryBeforeNavigate(next)
      applyFeedLocation(next)
    },
    [applyFeedLocation, recordHistoryBeforeNavigate]
  )

  const handleSelectSubreddit = useCallback(
    (subreddit: string, options?: { asRoot?: boolean }) => {
      setModal('none')
      const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
      if (!clean) return
      const next: FeedLocation = { kind: 'subreddit', subreddit: clean, label: `r/${clean}` }
      if (options?.asRoot) setFeedHistory([])
      else recordHistoryBeforeNavigate(next)
      applyFeedLocation(next)
    },
    [applyFeedLocation, recordHistoryBeforeNavigate]
  )

  const handleSelectCustomFeed = useCallback(
    (feed: RedditCustomFeed, options?: { asRoot?: boolean }) => {
      setModal('none')
      const next: FeedLocation = {
        kind: 'custom-feed',
        feed,
        label: feed.displayName || feed.name
      }
      if (options?.asRoot) setFeedHistory([])
      else recordHistoryBeforeNavigate(next)
      applyFeedLocation(next)
    },
    [applyFeedLocation, recordHistoryBeforeNavigate]
  )

  const handleSelectUser = useCallback(
    (username: string) => {
      const clean = username.trim().replace(/^\/?(?:u|user)\//i, '')
      if (!clean || clean === '[deleted]') return
      setModal('none')
      const next: FeedLocation = { kind: 'user', username: clean, label: `u/${clean}` }
      recordHistoryBeforeNavigate(next)
      applyFeedLocation(next)
    },
    [applyFeedLocation, recordHistoryBeforeNavigate]
  )

  const handleSearch = useCallback(
    (query: string, subreddit?: string | null) => {
      const cleanQuery = query.trim()
      if (!cleanQuery) return
      const cleanSub = subreddit
        ? subreddit.trim().replace(/^\/?r\//i, '').toLowerCase() || null
        : null
      setModal('none')
      const next: FeedLocation = {
        kind: 'search',
        query: cleanQuery,
        ...(cleanSub ? { subreddit: cleanSub } : {}),
        label: cleanSub ? `r/${cleanSub}: ${cleanQuery}` : `Search: ${cleanQuery}`
      }
      recordHistoryBeforeNavigate(next)
      applyFeedLocation(next)
    },
    [applyFeedLocation, recordHistoryBeforeNavigate]
  )

  const handleClearSubredditSearch = useCallback(() => {
    const sub = stateRef.current.activeSubreddit
    if (!sub) return
    applyFeedLocation({ kind: 'subreddit', subreddit: sub, label: `r/${sub}` })
  }, [applyFeedLocation])

  const handleOpenLink = useCallback(
    (url: string) => {
      const internal = parseInternalRedditTarget(url)
      if (internal) {
        if (internal.kind === 'thread') {
          openThreadByPermalink(internal.permalink, 'Reddit Thread')
          return
        }
        if (internal.kind === 'subreddit') {
          handleSelectSubreddit(internal.subreddit)
          return
        }
        if (internal.kind === 'user') {
          handleSelectUser(internal.username)
          return
        }
      }
      window.mrga?.openExternal(url)
    },
    [handleSelectSubreddit, handleSelectUser, openThreadByPermalink]
  )

  const handleHidePost = useCallback(
    async (post: RedditPost) => {
      const list = visiblePostsRef.current
      const idx = list.findIndex((p) => p.id === post.id)
      const neighbor =
        idx >= 0 ? (list[idx + 1] ?? list[idx - 1] ?? null) : null
      if (
        selectedIdRef.current === post.id ||
        activePostIdRef.current === post.id
      ) {
        setSelectedPostId(neighbor?.id ?? null)
      }
      setState((prev) => {
        const hiddenPostIds = recordHiddenPostId(prev.settings.hiddenPostIds, post.id)
        window.mrga?.updateSettings({ hiddenPostIds })
        return { ...prev, settings: { ...prev.settings, hiddenPostIds } }
      })
      feedCacheRef.current.invalidateSection('hidden')
      setHiddenUndoStack((prev) =>
        [
          ...prev.filter((entry) => !(entry.items.length === 1 && entry.items[0].id === post.id)),
          { items: [{ id: post.id, fullname: post.fullname, title: post.title }] }
        ].slice(-10)
      )
      if (activeThreadRef.current?.post.id === post.id) {
        closeThread()
      }
      try {
        await window.mrga?.hidePost(post.fullname, true)
      } catch {
        // Local optimistic hide already applied; ignore transient network error
      }
    },
    [closeThread]
  )

  const handleHideReadPosts = useCallback(
    async (readPosts: RedditPost[]) => {
      if (readPosts.length === 0) return
      const ids = readPosts.map((p) => p.id)
      const idSet = new Set(ids)
      const curSelected = selectedIdRef.current
      if (curSelected && idSet.has(curSelected)) {
        const list = visiblePostsRef.current
        const idx = list.findIndex((p) => p.id === curSelected)
        let neighbor: RedditPost | null = null
        if (idx >= 0) {
          for (let i = idx + 1; i < list.length; i += 1) {
            if (!idSet.has(list[i].id)) {
              neighbor = list[i]
              break
            }
          }
          if (!neighbor) {
            for (let i = idx - 1; i >= 0; i -= 1) {
              if (!idSet.has(list[i].id)) {
                neighbor = list[i]
                break
              }
            }
          }
        }
        setSelectedPostId(neighbor?.id ?? null)
      }
      setState((prev) => {
        const hiddenPostIds = recordHiddenPostIds(prev.settings.hiddenPostIds, ids)
        window.mrga?.updateSettings({ hiddenPostIds })
        return { ...prev, settings: { ...prev.settings, hiddenPostIds } }
      })
      feedCacheRef.current.invalidateSection('hidden')
      setHiddenUndoStack((prev) =>
        [
          ...prev,
          { items: readPosts.map((p) => ({ id: p.id, fullname: p.fullname, title: p.title })) }
        ].slice(-10)
      )
      if (activeThreadRef.current && idSet.has(activeThreadRef.current.post.id)) {
        closeThread()
      }
      try {
        await hidePostsBatched(
          readPosts.map((p) => p.fullname),
          true
        )
      } catch {
        // Local optimistic hide already applied; ignore transient network error
      }
    },
    [closeThread]
  )

  const handleUnhidePost = useCallback(async (post: RedditPost) => {
    setState((prev) => {
      const hiddenPostIds = removeHiddenPostId(prev.settings.hiddenPostIds, post.id)
      window.mrga?.updateSettings({ hiddenPostIds })
      return { ...prev, settings: { ...prev.settings, hiddenPostIds } }
    })
    feedCacheRef.current.invalidateSection('hidden')
    setHiddenUndoStack((prev) =>
      prev
        .map((entry) => ({ items: entry.items.filter((i) => i.id !== post.id) }))
        .filter((entry) => entry.items.length > 0)
    )
    if (stateRef.current.activeSection === 'hidden') {
      setPosts((prev) => prev.filter((p) => p.id !== post.id))
      if (activeThreadRef.current?.post.id === post.id) {
        closeThread()
      }
    }
    try {
      await window.mrga?.hidePost(post.fullname, false)
    } catch {
      // Local optimistic unhide already applied; ignore transient network error
    }
  }, [closeThread])

  const handleUndoHide = useCallback(async () => {
    const stack = hiddenUndoStackRef.current
    if (stack.length === 0) return
    const entry = stack[stack.length - 1]
    setHiddenUndoStack(stack.slice(0, -1))
    setToastPaused(false)
    const ids = entry.items.map((i) => i.id)
    setState((prev) => {
      const hiddenPostIds = removeHiddenPostIds(prev.settings.hiddenPostIds, ids)
      window.mrga?.updateSettings({ hiddenPostIds })
      return { ...prev, settings: { ...prev.settings, hiddenPostIds } }
    })
    feedCacheRef.current.invalidateSection('hidden')
    try {
      await hidePostsBatched(
        entry.items.map((i) => i.fullname),
        false
      )
    } catch {
      // Local optimistic undo already applied; ignore transient network error
    }
  }, [])

  useEffect(() => {
    if (hiddenUndoStack.length === 0) {
      setToastPaused(false)
      return
    }
    if (toastPaused) return
    const timer = window.setTimeout(() => {
      setHiddenUndoStack([])
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [hiddenUndoStack, toastPaused])

  const handleVotePost = useCallback(async (post: RedditPost, dir: 1 | 0 | -1) => {
    const seq = (voteSeqRef.current.get(post.id) ?? 0) + 1
    voteSeqRef.current.set(post.id, seq)
    const prevLikes = post.likes
    const prevScore = post.score
    const prevVal = prevLikes === true ? 1 : prevLikes === false ? -1 : 0
    const delta = dir - prevVal
    const nextLikes = dir === 1 ? true : dir === -1 ? false : null

    const revert = () => {
      if (voteSeqRef.current.get(post.id) !== seq) return
      feedCacheRef.current.updatePost(post.id, (p) => ({
        ...p,
        likes: prevLikes,
        score: prevScore
      }))
      threadCacheRef.current.updatePost(post.id, (p) => ({
        ...p,
        likes: prevLikes,
        score: prevScore
      }))
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likes: prevLikes, score: prevScore } : p))
      )
      setActiveThread((prev) =>
        prev && prev.post.id === post.id
          ? { ...prev, post: { ...prev.post, likes: prevLikes, score: prevScore } }
          : prev
      )
    }

    feedCacheRef.current.updatePost(post.id, (p) => ({
      ...p,
      likes: nextLikes,
      score: p.score + delta
    }))
    feedCacheRef.current.invalidateSection('upvoted')
    threadCacheRef.current.updatePost(post.id, (p) => ({
      ...p,
      likes: nextLikes,
      score: p.score + delta
    }))
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, likes: nextLikes, score: p.score + delta } : p))
    )
    setActiveThread((prev) =>
      prev && prev.post.id === post.id
        ? { ...prev, post: { ...prev.post, likes: nextLikes, score: prev.post.score + delta } }
        : prev
    )

    try {
      const res = await window.mrga?.vote(post.fullname, dir)
      if (res && !res.ok) revert()
    } catch {
      revert()
    }
  }, [])

  const handleSavePost = useCallback(async (post: RedditPost, saved: boolean) => {
    const seq = (saveSeqRef.current.get(post.id) ?? 0) + 1
    saveSeqRef.current.set(post.id, seq)
    const prevSaved = post.saved
    if (saved) {
      void window.mrga?.upsertSavedPost?.(post)
    } else {
      void window.mrga?.removeSavedPost?.(post.id)
    }
    const revert = () => {
      if (saveSeqRef.current.get(post.id) !== seq) return
      if (prevSaved) {
        void window.mrga?.upsertSavedPost?.(post)
      } else {
        void window.mrga?.removeSavedPost?.(post.id)
      }
      feedCacheRef.current.updatePost(post.id, (p) => ({ ...p, saved: prevSaved }))
      threadCacheRef.current.updatePost(post.id, (p) => ({ ...p, saved: prevSaved }))
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, saved: prevSaved } : p)))
      setActiveThread((prev) =>
        prev && prev.post.id === post.id ? { ...prev, post: { ...prev.post, saved: prevSaved } } : prev
      )
    }
    feedCacheRef.current.updatePost(post.id, (p) => ({ ...p, saved }))
    feedCacheRef.current.invalidateSection('saved')
    threadCacheRef.current.updatePost(post.id, (p) => ({ ...p, saved }))
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, saved } : p)))
    setActiveThread((prev) =>
      prev && prev.post.id === post.id ? { ...prev, post: { ...prev.post, saved } } : prev
    )
    try {
      const res = await window.mrga?.save(post.fullname, saved)
      if (res && !res.ok) revert()
    } catch {
      revert()
    }
  }, [])

  const handleVoteComment = useCallback(async (comment: RedditComment, dir: 1 | 0 | -1) => {
    const seq = (commentVoteSeqRef.current.get(comment.id) ?? 0) + 1
    commentVoteSeqRef.current.set(comment.id, seq)
    const prevLikes = comment.likes
    const prevScore = comment.score
    const prevVal = prevLikes === true ? 1 : prevLikes === false ? -1 : 0
    const delta = dir - prevVal
    const nextLikes = dir === 1 ? true : dir === -1 ? false : null
    const cachedPermalink = activePermalinkRef.current
    const cachedSort = activeThreadRef.current?.sort

    const revert = () => {
      if (commentVoteSeqRef.current.get(comment.id) !== seq) return
      if (cachedPermalink && cachedSort) {
        threadCacheRef.current.updateThread(cachedPermalink, cachedSort, (th) => ({
          ...th,
          comments: updateCommentInTree(th.comments, comment.id, (c) => ({
            ...c,
            likes: prevLikes,
            score: prevScore
          }))
        }))
      }
      setActiveThread((prev) =>
        prev
          ? {
              ...prev,
              comments: updateCommentInTree(prev.comments, comment.id, (c) => ({
                ...c,
                likes: prevLikes,
                score: prevScore
              }))
            }
          : prev
      )
    }

    if (cachedPermalink && cachedSort) {
      threadCacheRef.current.updateThread(cachedPermalink, cachedSort, (th) => ({
        ...th,
        comments: updateCommentInTree(th.comments, comment.id, (c) => ({
          ...c,
          likes: nextLikes,
          score: c.score + delta
        }))
      }))
    }
    setActiveThread((prev) =>
      prev
        ? {
            ...prev,
            comments: updateCommentInTree(prev.comments, comment.id, (c) => ({
              ...c,
              likes: nextLikes,
              score: c.score + delta
            }))
          }
        : prev
    )
    try {
      const res = await window.mrga?.vote(comment.fullname, dir)
      if (res && !res.ok) revert()
    } catch {
      revert()
    }
  }, [])

  const handleSubmitComment = useCallback(
    async (parentFullname: string, text: string) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const targetPermalink = activePermalinkRef.current
      const targetSort = activeThreadRef.current?.sort ?? commentSort
      const res = await bridge.submitComment(parentFullname, text)
      if (res.ok && targetPermalink) {
        threadCacheRef.current.invalidatePermalink(targetPermalink)
        if (activePermalinkRef.current === targetPermalink) {
          void loadThread(targetPermalink, targetSort, {
            commentsOnly: true,
            forceRefresh: true
          })
        }
      }
      return res
    },
    [commentSort, loadThread]
  )

  const handleEditComment = useCallback(async (fullname: string, text: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    const cachedPermalink = activePermalinkRef.current
    const cachedSort = activeThreadRef.current?.sort
    const res = await bridge.editComment(fullname, text)
    if (res.ok) {
      if (cachedPermalink && cachedSort) {
        threadCacheRef.current.updateThread(cachedPermalink, cachedSort, (th) => ({
          ...th,
          comments: updateCommentByFullname(th.comments, fullname, (c) => ({
            ...c,
            body: text
          }))
        }))
      }
      setActiveThread((prev) =>
        prev && prev.post.permalink === cachedPermalink && prev.sort === cachedSort
          ? {
              ...prev,
              comments: updateCommentByFullname(prev.comments, fullname, (c) => ({
                ...c,
                body: text
              }))
            }
          : prev
      )
    }
    return res
  }, [])

  const handleDeleteComment = useCallback(async (fullname: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    const cachedPermalink = activePermalinkRef.current
    const cachedSort = activeThreadRef.current?.sort
    const res = await bridge.deleteThing(fullname)
    if (res.ok) {
      if (cachedPermalink && cachedSort) {
        threadCacheRef.current.updateThread(cachedPermalink, cachedSort, (th) => ({
          ...th,
          comments: deleteCommentByFullname(th.comments, fullname)
        }))
      }
      setActiveThread((prev) =>
        prev && prev.post.permalink === cachedPermalink && prev.sort === cachedSort
          ? {
              ...prev,
              comments: deleteCommentByFullname(prev.comments, fullname)
            }
          : prev
      )
    }
    return res
  }, [])

  const handleLoadMoreComments = useCallback(
    async (
      more: RedditMoreComments,
      isRoot: boolean
    ): Promise<{ ok: boolean; error?: string }> => {
      const bridge = window.mrga
      const current = activeThreadRef.current
      if (!bridge || !current) return { ok: false, error: 'Bridge unavailable.' }
      const batch = more.children.slice(0, 50)
      const remaining = more.children.slice(50)
      let loaded: RedditComment[]
      try {
        loaded = await bridge.fetchMoreComments(
          current.post.fullname,
          batch,
          current.sort,
          more.parentFullname || current.post.fullname,
          more.depth
        )
      } catch (err) {
        return { ok: false, error: formatBridgeError(err, 'Could not load more comments.') }
      }
      // Preserve the stub if the request failed or returned nothing so users can retry.
      if (loaded.length === 0) {
        return { ok: false, error: 'Could not load more comments. Please retry.' }
      }
      setActiveThread((prev) => {
        if (!prev || prev.post.id !== current.post.id || prev.sort !== current.sort) return prev
        let nextThread: ThreadResult
        if (isRoot) {
          const existingIds = new Set(prev.comments.map((c) => c.id))
          const appended = loaded.filter((c) => !existingIds.has(c.id))
          nextThread = {
            ...prev,
            comments: [...prev.comments, ...appended],
            moreComments:
              remaining.length > 0
                ? { ...more, children: remaining, count: remaining.length }
                : undefined
          }
        } else {
          nextThread = {
            ...prev,
            comments: mergeLoadedMoreComments(prev.comments, more.parentFullname, loaded, remaining)
          }
        }
        threadCacheRef.current.set(nextThread.post.permalink, nextThread.sort, nextThread)
        return nextThread
      })
      return { ok: true }
    },
    []
  )

  const triggerRefresh = useCallback(() => {
    const now = Date.now()
    if (now - lastRefreshAtRef.current < 150) return
    lastRefreshAtRef.current = now
    forceFeedRefreshRef.current = true
    const cur = stateRef.current
    if (!cur.activeUser) {
      const currentKey = buildFeedCacheKey({
        section: cur.activeSection,
        subreddit: cur.activeSubreddit,
        flair: cur.activeFlair,
        customFeedPath: cur.activeCustomFeed?.path,
        query: cur.activeQuery,
        sort: cur.feedSort,
        timeRange: cur.feedTimeRange,
        inboxFilter: inboxFilterRef.current
      })
      feedCacheRef.current.delete(currentKey)
    }
    if (activePermalinkRef.current) {
      threadCacheRef.current.invalidatePermalink(activePermalinkRef.current)
    }
    if (cur.authRequired || cur.modernOverlayUrl) {
      window.mrga?.refreshFeed()
      return
    }
    const scrollEl = document.querySelector('.mrga-feed-scroll')
    if (scrollEl) {
      scrollEl.scrollTop = 0
    }
    if (!cur.account.loggedIn) {
      window.mrga?.refreshFeed()
    }
    if (cur.activeUser) {
      setProfileNonce((n) => n + 1)
    } else {
      clearSessionReadOnLoadRef.current = true
      setFeedNonce((n) => n + 1)
    }
  }, [])

  useEffect(() => {
    const bridge = window.mrga
    if (!bridge) {
      setState((prev) => ({ ...prev, accountLoading: false }))
      setStateHydrated(true)
      return
    }
    let mounted = true
    let receivedPush = false
    bridge
      .getState()
      .then((snapshot) => {
        if (!mounted || receivedPush) return
        setState(snapshot)
        setStateHydrated(true)
      })
      .catch(() => {
        if (!mounted || receivedPush) return
        setState((prev) => ({ ...prev, accountLoading: false }))
        setStateHydrated(true)
      })
    const offState = bridge.onStateUpdated((snapshot) => {
      if (!mounted) return
      receivedPush = true
      setStateHydrated(true)
      if (pendingNavCountRef.current > 0) {
        setState((prev) => ({
          ...snapshot,
          activeSection: prev.activeSection,
          activeSubreddit: prev.activeSubreddit,
          activeFlair: prev.activeFlair,
          activeCustomFeed: prev.activeCustomFeed,
          activeQuery: prev.activeQuery,
          activeUser: prev.activeUser,
          activeUserTab: prev.activeUserTab,
          feedSort: prev.feedSort,
          feedTimeRange: prev.feedTimeRange
        }))
        return
      }
      setState(snapshot)
    })
    const offCmd = bridge.onShellCommand((cmd) => {
      if (cmd === 'quick-switcher') setModal((m) => (m === 'switcher' ? 'none' : 'switcher'))
      else if (cmd === 'shortcuts') setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts'))
      else if (cmd === 'refresh-feed') triggerRefresh()
      else if (cmd === 'find-in-thread') {
        if (activePermalinkRef.current) {
          if (commentsDeferredRef.current) {
            handleLoadDeferredComments(true)
          }
          setFindRequestNonce((n) => n + 1)
        }
      } else if (cmd === 'toggle-sidebar') {
        bridge.updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
      } else if (cmd === 'toggle-focus') {
        bridge.toggleFocusMode()
      } else if (cmd === 'escape') {
        if (document.fullscreenElement || Date.now() - lastFullscreenExitAtRef.current < 180) return
        if (modalRef.current !== 'none') setModal('none')
        else if (stateRef.current.modernOverlayUrl) bridge.closeModern()
        else if (activePermalinkRef.current || activeInboxItemRef.current) closeThread()
      }
    })
    const offProgress = bridge.onTranslationProgress?.((ev) => {
      if (mounted) setTranslationProgress(ev)
    })
    return () => {
      mounted = false
      offState()
      offCmd()
      offProgress?.()
    }
  }, [closeThread, handleLoadDeferredComments, triggerRefresh])

  const closeModal = useCallback(() => setModal('none'), [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemPrefersDark(mq.matches)
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  const effectiveTheme = resolveEffectiveTheme(state.settings.theme, systemPrefersDark)

  useEffect(() => {
    const root = document.documentElement
    const prevTheme = root.getAttribute('data-theme')
    if (prevTheme && prevTheme !== effectiveTheme) {
      root.classList.add('is-theme-switching')
      root.setAttribute('data-theme', effectiveTheme)
      void root.offsetHeight
      const rafId = window.requestAnimationFrame(() => {
        root.classList.remove('is-theme-switching')
      })
      return () => {
        window.cancelAnimationFrame(rafId)
        root.classList.remove('is-theme-switching')
      }
    }
    root.setAttribute('data-theme', effectiveTheme)
    return undefined
  }, [effectiveTheme])

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement)
      if (wasFullscreenRef.current && !active) {
        lastFullscreenExitAtRef.current = Date.now()
      }
      wasFullscreenRef.current = active
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        root.dataset.focusModality = 'keyboard'
      }
    }
    const clearModality = () => {
      delete root.dataset.focusModality
    }
    const onPointerDown = (event: PointerEvent) => {
      clearModality()
      if (event.button !== 0) return
      const sel = window.getSelection?.()
      if (!sel || sel.isCollapsed) return
      const target = event.target as HTMLElement | null
      if (
        target?.closest?.(
          'input, textarea, [contenteditable="true"], .mrga-markdown, .mrga-article-title, .mrga-article-body, .mrga-comment-body, .mrga-comment-actions, .mrga-inbox-body, .mrga-profile-comment-body'
        )
      ) {
        return
      }
      sel.removeAllRanges()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('blur', clearModality)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('blur', clearModality)
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(state.settings.fontScale))
  }, [state.settings.fontScale])

  useEffect(() => {
    const bridge = window.mrga
    if (!bridge) return
    if (modal !== 'none') {
      bridge.setOverlayOpen(true)
      return
    }
    const timer = window.setTimeout(() => {
      bridge.setOverlayOpen(false)
    }, 165)
    return () => window.clearTimeout(timer)
  }, [modal])

  useEffect(() => {
    if (!advanceSelectionAfterAppendRef.current) return
    const curIdx = visiblePosts.findIndex((p) => p.id === selectedIdRef.current)
    if (curIdx >= 0 && curIdx + 1 < visiblePosts.length) {
      const shouldOpen = advanceOpenAfterAppendRef.current
      advanceSelectionAfterAppendRef.current = false
      advanceOpenAfterAppendRef.current = false
      const next = visiblePosts[curIdx + 1]
      if (shouldOpen) {
        openPost(next, { lazyComments: true })
      } else {
        setSelectedPostId(next.id)
      }
      window.requestAnimationFrame(() => {
        document
          .querySelector(`[data-post-id="${next.id}"]`)
          ?.scrollIntoView?.({ block: 'nearest' })
      })
      return
    }
    if (!loadingMore && (!after || loadMoreError)) {
      advanceSelectionAfterAppendRef.current = false
      advanceOpenAfterAppendRef.current = false
    }
  }, [visiblePosts, loadingMore, after, loadMoreError, openPost])

  useEffect(() => {
    const onResize = () => {
      const nextNarrow = window.innerWidth < NARROW_BREAKPOINT
      setIsNarrow((prev) => (prev === nextNarrow ? prev : nextNarrow))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const normalizedCustomFeedPath =
    state.activeCustomFeed?.path?.trim().replace(/^\/+|\/+$/g, '').toLowerCase() ?? ''
  const needsAccountForFeed =
    state.activeSection === 'saved' ||
    state.activeSection === 'upvoted' ||
    state.activeSection === 'hidden' ||
    state.activeSection === 'history' ||
    state.activeSection === 'inbox'
  const feedWaitForAccount = needsAccountForFeed ? state.accountLoading : false
  const feedAccountKey = needsAccountForFeed ? (state.account.username ?? '') : ''

  // Trigger structured feed fetch (public/Home feeds start in parallel with account loading)
  useEffect(() => {
    if (!window.mrga || !stateHydrated) return
    if (state.authRequired || feedWaitForAccount) return
    if (state.modernOverlayUrl || state.activeUser) return
    void loadFeed({ inboxFilter })
  }, [
    stateHydrated,
    state.authRequired,
    feedWaitForAccount,
    feedAccountKey,
    state.activeSection,
    state.activeSubreddit,
    state.activeFlair,
    normalizedCustomFeedPath,
    state.activeQuery,
    state.activeUser,
    state.feedSort,
    state.feedTimeRange,
    state.modernOverlayUrl,
    inboxFilter,
    feedNonce,
    loadFeed
  ])

  // Trigger user profile fetch
  useEffect(() => {
    if (!window.mrga) return
    if (state.authRequired || state.accountLoading) return
    if (state.modernOverlayUrl || !state.activeUser) return
    void loadUserProfile(state.activeUser, state.activeUserTab)
  }, [
    state.authRequired,
    state.accountLoading,
    state.account.loggedIn,
    state.modernOverlayUrl,
    state.activeUser,
    state.activeUserTab,
    profileNonce,
    loadUserProfile
  ])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      const key = resolveShortcutKey(event)

      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault()
        setModal((m) => (m === 'switcher' ? 'none' : 'switcher'))
        return
      }
      if ((event.metaKey || event.ctrlKey) && key === 'f') {
        if (
          modalRef.current === 'none' &&
          activePermalinkRef.current &&
          !stateRef.current.modernOverlayUrl
        ) {
          event.preventDefault()
          if (commentsDeferredRef.current) {
            handleLoadDeferredComments(true)
          }
          setFindRequestNonce((n) => n + 1)
        }
        return
      }
      if ((event.metaKey || event.ctrlKey) && key === 'b') {
        event.preventDefault()
        updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
        return
      }
      if ((event.metaKey || event.ctrlKey) && key === '\\') {
        event.preventDefault()
        window.mrga?.toggleFocusMode()
        return
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && key === 'r') {
        event.preventDefault()
        triggerRefresh()
        return
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        modalRef.current === 'none' &&
        !stateRef.current.authRequired &&
        !stateRef.current.modernOverlayUrl
      ) {
        const digitMatch = event.code.match(/^Digit([1-9])$/)
        const digit = digitMatch
          ? Number.parseInt(digitMatch[1], 10)
          : /^[1-9]$/.test(event.key)
            ? Number.parseInt(event.key, 10)
            : 0
        if (digit >= 1 && digit <= 9) {
          const fav = stateRef.current.settings.favorites[digit - 1]
          if (fav) {
            event.preventDefault()
            if (event.repeat) return
            const cur = stateRef.current
            if (
              cur.activeSubreddit?.toLowerCase() === fav.toLowerCase() &&
              !cur.activeSection &&
              !cur.activeQuery &&
              !cur.activeCustomFeed &&
              !cur.activeUser &&
              !cur.activeFlair
            ) {
              return
            }
            handleSelectSubreddit(fav)
            return
          }
        }
      }
      if (
        !editable &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        key === 'z' &&
        modalRef.current === 'none' &&
        hiddenUndoStackRef.current.length > 0
      ) {
        event.preventDefault()
        void handleUndoHide()
        return
      }
      if (
        !editable &&
        ((event.metaKey && key === '[') || (event.altKey && key === 'ArrowLeft'))
      ) {
        if (
          resolveBackTarget(feedHistoryRef.current, getCurrentFeedLocation(stateRef.current)).target
        ) {
          event.preventDefault()
          handleGoBack()
        }
        return
      }
      if (editable || event.metaKey || event.ctrlKey || event.altKey) return

      if (key === '/') {
        event.preventDefault()
        setModal('switcher')
        return
      }
      if (key === '?') {
        event.preventDefault()
        setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts'))
        return
      }
      if (key === 'Escape') {
        if (document.fullscreenElement || Date.now() - lastFullscreenExitAtRef.current < 180) return
        if (modalRef.current !== 'none') setModal('none')
        else if (stateRef.current.modernOverlayUrl) window.mrga?.closeModern()
        else if (activePermalinkRef.current || activeInboxItemRef.current) closeThread()
        return
      }

      if (
        modalRef.current !== 'none' ||
        stateRef.current.authRequired ||
        stateRef.current.modernOverlayUrl
      ) {
        return
      }

      if (key === 'n' && activePermalinkRef.current) {
        event.preventDefault()
        if (commentsDeferredRef.current) {
          handleLoadDeferredComments(true)
          return
        }
        jumpThreadRootBranch(1)
        return
      }
      if (key === 'p' && activePermalinkRef.current) {
        event.preventDefault()
        if (commentsDeferredRef.current) {
          handleLoadDeferredComments(true)
          return
        }
        jumpThreadRootBranch(-1)
        return
      }
      if (
        key === 'm' &&
        !event.defaultPrevented &&
        !event.repeat &&
        !event.shiftKey &&
        !target?.closest?.('.mrga-video-player') &&
        !(document.activeElement as HTMLElement | null)?.closest?.('.mrga-video-player')
      ) {
        event.preventDefault()
        updateSettings({ videoMuted: !stateRef.current.settings.videoMuted })
        return
      }
      if (
        key === 't' &&
        activePermalinkRef.current &&
        !event.defaultPrevented &&
        !event.repeat &&
        !event.shiftKey &&
        !document.fullscreenElement
      ) {
        event.preventDefault()
        setTranslatePostNonce((n) => n + 1)
        return
      }
      if (
        key === 'l' &&
        activePermalinkRef.current &&
        !event.defaultPrevented &&
        !event.repeat &&
        !event.shiftKey &&
        !document.fullscreenElement
      ) {
        event.preventDefault()
        setLightboxRequestNonce((n) => n + 1)
        return
      }
      if (
        (key === '[' || key === ']') &&
        activePermalinkRef.current &&
        !event.defaultPrevented &&
        !event.repeat &&
        !event.shiftKey &&
        !document.fullscreenElement
      ) {
        event.preventDefault()
        const delta: -1 | 1 = key === '[' ? -1 : 1
        setGalleryStepRequest((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, delta }))
        return
      }

      const detailOpen = Boolean(activePermalinkRef.current || activeInboxItemRef.current)
      const activeEl = document.activeElement as HTMLElement | null
      const inThread = Boolean(
        target?.closest?.('.mrga-thread-pane') ||
          activeEl?.closest?.('.mrga-thread-pane') ||
          lastInteractionInThreadRef.current
      )
      const readerFocused =
        inThread || (detailOpen && (isNarrowRef.current || stateRef.current.focusMode))
      const role = target?.getAttribute?.('role')

      if (
        (event.key === ' ' || event.code === 'Space') &&
        readerFocused &&
        detailOpen &&
        !event.defaultPrevented &&
        !document.fullscreenElement &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A' &&
        !target?.closest?.('.mrga-video-player') &&
        !activeEl?.closest?.('.mrga-video-player')
      ) {
        const scrollEl = document.querySelector<HTMLElement>('.mrga-thread-scroll')
        if (scrollEl) {
          event.preventDefault()
          if (!event.shiftKey && commentsDeferredRef.current) {
            handleLoadDeferredComments(false)
          }
          const page = Math.max(120, Math.round((scrollEl.clientHeight || 600) * 0.85))
          scrollEl.scrollBy?.({ top: event.shiftKey ? -page : page, behavior: 'smooth' })
          return
        }
      }
      if (
        (key === 'Home' || key === 'End') &&
        readerFocused &&
        detailOpen &&
        !event.defaultPrevented &&
        !document.fullscreenElement &&
        role !== 'separator' &&
        role !== 'slider' &&
        !target?.closest?.('.mrga-video-player') &&
        !activeEl?.closest?.('.mrga-video-player')
      ) {
        const scrollEl = document.querySelector<HTMLElement>('.mrga-thread-scroll')
        if (scrollEl) {
          event.preventDefault()
          scrollEl.scrollTo?.({
            top: key === 'Home' ? 0 : scrollEl.scrollHeight,
            behavior: 'smooth'
          })
          return
        }
      }

      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (
          event.defaultPrevented ||
          event.shiftKey ||
          document.fullscreenElement ||
          isNarrowRef.current ||
          stateRef.current.focusMode ||
          role === 'separator' ||
          role === 'slider' ||
          target?.closest?.('.mrga-video-player') ||
          activeEl?.closest?.('.mrga-video-player')
        ) {
          return
        }
        const isSwapped = stateRef.current.settings.paneOrder === 'feed-right'
        const focusThreadKey = isSwapped ? 'ArrowLeft' : 'ArrowRight'
        const focusFeedKey = isSwapped ? 'ArrowRight' : 'ArrowLeft'
        if (key === focusThreadKey) {
          if (!detailOpen) return
          event.preventDefault()
          lastInteractionInThreadRef.current = true
          setActiveFocusPane('thread')
          document.querySelector<HTMLElement>('.mrga-thread-scroll')?.focus({ preventScroll: true })
          return
        }
        if (key === focusFeedKey) {
          if (!inThread) return
          event.preventDefault()
          lastInteractionInThreadRef.current = false
          setActiveFocusPane('feed')
          const feedScroll = document.querySelector<HTMLElement>('.mrga-feed-scroll')
          if (feedScroll) {
            feedScroll.focus({ preventScroll: true })
          } else if (activeEl && activeEl.closest?.('.mrga-thread-pane')) {
            activeEl.blur()
          }
          const focusPostId = selectedIdRef.current ?? activePostIdRef.current
          if (focusPostId) {
            document
              .querySelector(`[data-post-id="${focusPostId}"]`)
              ?.scrollIntoView?.({ block: 'nearest' })
          }
          return
        }
      }

      if ((key === 'ArrowDown' || key === 'ArrowUp') && inThread && detailOpen) {
        if (
          event.shiftKey ||
          document.fullscreenElement ||
          role === 'separator' ||
          role === 'slider'
        ) {
          return
        }
        if (key === 'ArrowDown' && commentsDeferredRef.current) {
          handleLoadDeferredComments(false)
        }
        const scrollEl = document.querySelector<HTMLElement>('.mrga-thread-scroll')
        if (scrollEl && activeEl !== scrollEl && !scrollEl.contains(activeEl)) {
          scrollEl.focus({ preventScroll: true })
          event.preventDefault()
          scrollEl.scrollBy?.({ top: key === 'ArrowDown' ? 72 : -72 })
        }
        return
      }

      if (stateRef.current.activeUser || stateRef.current.activeSection === 'inbox') return

      const list = visiblePostsRef.current
      if (list.length === 0) return

      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (event.shiftKey || document.fullscreenElement) return
        if (role === 'separator' || role === 'slider') return
        if (detailOpen && (stateRef.current.focusMode || isNarrowRef.current)) return
        if (inThread) {
          return
        }
        event.preventDefault()
        const currentId = selectedIdRef.current ?? activePostIdRef.current
        const idx = list.findIndex((p) => p.id === currentId)
        const nextIdx =
          key === 'ArrowDown'
            ? idx < 0
              ? 0
              : Math.min(list.length - 1, idx + 1)
            : idx < 0
              ? 0
              : Math.max(0, idx - 1)
        const nextPost = list[nextIdx]
        setSelectedPostId(nextPost.id)
        document
          .querySelector(`[data-post-id="${nextPost.id}"]`)
          ?.scrollIntoView?.({ block: 'nearest' })

        if (key === 'ArrowUp') {
          advanceSelectionAfterAppendRef.current = false
          advanceOpenAfterAppendRef.current = false
        } else {
          const wasAtEnd = idx === list.length - 1
          if (nextIdx >= list.length - 3) {
            handleLoadMore()
          }
          if (nextIdx === list.length - 1) {
            if (wasAtEnd && (afterRef.current || loadingMoreRef.current)) {
              advanceSelectionAfterAppendRef.current = true
              advanceOpenAfterAppendRef.current = true
            }
            window.requestAnimationFrame(() => {
              document
                .querySelector('.mrga-load-more')
                ?.scrollIntoView?.({ block: 'nearest' })
            })
          }
        }

        if (nextPost.id === activePostIdRef.current) {
          return
        }
        openPost(nextPost, { lazyComments: true })
        return
      }

      if (key === 'j' || key === 'k') {
        event.preventDefault()
        advanceOpenAfterAppendRef.current = false
        const idx = list.findIndex((p) => p.id === selectedIdRef.current)
        const nextIdx =
          key === 'j'
            ? Math.min(list.length - 1, idx < 0 ? 0 : idx + 1)
            : Math.max(0, idx < 0 ? list.length - 1 : idx - 1)
        const nextPost = list[nextIdx]
        setSelectedPostId(nextPost.id)
        document
          .querySelector(`[data-post-id="${nextPost.id}"]`)
          ?.scrollIntoView?.({ block: 'nearest' })
        if (key === 'k') {
          advanceSelectionAfterAppendRef.current = false
        } else {
          const wasAtEnd = idx === list.length - 1
          if (nextIdx >= list.length - 3) {
            handleLoadMore()
          }
          if (nextIdx === list.length - 1) {
            if (wasAtEnd && (afterRef.current || loadingMoreRef.current)) {
              advanceSelectionAfterAppendRef.current = true
            }
            window.requestAnimationFrame(() => {
              document
                .querySelector('.mrga-load-more')
                ?.scrollIntoView?.({ block: 'nearest' })
            })
          }
        }
        return
      }

      const currentPost = list.find((p) => p.id === selectedIdRef.current)
      if (!currentPost) return

      if (key === 'Enter' || key === 'o') {
        event.preventDefault()
        openPost(currentPost)
      } else if (key === 'u') {
        void handleVotePost(currentPost, currentPost.likes === true ? 0 : 1)
      } else if (key === 'd') {
        void handleVotePost(currentPost, currentPost.likes === false ? 0 : -1)
      } else if (key === 's') {
        void handleSavePost(currentPost, !currentPost.saved)
      } else if (key === 'h') {
        if (stateRef.current.activeSection === 'hidden') {
          void handleUnhidePost(currentPost)
        } else {
          void handleHidePost(currentPost)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    const onMouseUp = (event: MouseEvent) => {
      if (
        event.button === 3 &&
        modalRef.current === 'none' &&
        resolveBackTarget(feedHistoryRef.current, getCurrentFeedLocation(stateRef.current)).target
      ) {
        event.preventDefault()
        handleGoBack()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const el = event.target as HTMLElement | null
      if (el?.closest?.('.mrga-thread-pane')) {
        if (activePermalinkRef.current || activeInboxItemRef.current) {
          lastInteractionInThreadRef.current = true
          setActiveFocusPane('thread')
        }
      } else if (el?.closest?.('.mrga-feed-pane')) {
        lastInteractionInThreadRef.current = false
        setActiveFocusPane('feed')
        const activeEl = document.activeElement as HTMLElement | null
        if (activeEl?.closest?.('.mrga-thread-pane')) {
          activeEl.blur()
        }
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [closeThread, handleGoBack, handleHidePost, handleLoadDeferredComments, handleLoadMore, handleSavePost, handleSelectSubreddit, handleUndoHide, handleUnhidePost, handleVotePost, openPost, triggerRefresh, updateSettings])

  useEffect(() => {
    if (!dragging) return
    const onMove = (event: PointerEvent) => {
      const rect = mainRef.current?.getBoundingClientRect()
      if (!rect) return
      const usable = rect.width - DEFAULT_SPLITTER_WIDTH
      if (usable <= 0) return
      const swapped = stateRef.current.settings.paneOrder === 'feed-right'
      const ratio = swapped
        ? (rect.right - event.clientX) / usable
        : (event.clientX - rect.left) / usable
      const clamped = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Number(ratio.toFixed(3))))
      dragSplitRatioRef.current = clamped
      setState((prev) => ({ ...prev, settings: { ...prev.settings, splitRatio: clamped } }))
    }
    const onUp = () => {
      setDragging(false)
      if (dragSplitRatioRef.current !== null) {
        const finalRatio = dragSplitRatioRef.current
        dragSplitRatioRef.current = null
        updateSettings({ splitRatio: finalRatio })
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('blur', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
    }
  }, [dragging, updateSettings])

  const isInbox =
    state.activeSection === 'inbox' &&
    !state.activeSubreddit &&
    !state.activeQuery &&
    !state.activeUser
  const showSortBar =
    !isInbox &&
    (!state.activeQuery || Boolean(state.activeSubreddit)) &&
    !state.activeUser &&
    state.activeSection !== 'saved' &&
    state.activeSection !== 'upvoted' &&
    state.activeSection !== 'hidden' &&
    state.activeSection !== 'history'

  const editingCustomFeed = useMemo<RedditCustomFeed | null>(() => {
    if (!editingCustomFeedPath) return null
    const target = editingCustomFeedPath.trim().replace(/^\/+|\/+$/g, '').toLowerCase()
    return (
      (state.account.customFeeds ?? []).find(
        (f) => f.path.trim().replace(/^\/+|\/+$/g, '').toLowerCase() === target
      ) ?? null
    )
  }, [editingCustomFeedPath, state.account.customFeeds])

  const activeSubscriptionState = useMemo(() => {
    if (!state.activeSubreddit || !state.account.loggedIn) return null
    const sub = state.activeSubreddit.toLowerCase()
    return {
      subreddit: sub,
      subscribed: state.account.subreddits.some((s) => s.toLowerCase() === sub),
      busy: subBusy
    }
  }, [state.activeSubreddit, state.account.loggedIn, state.account.subreddits, subBusy])

  const handleToggleSubscription = useCallback(async (subreddit: string, subscribe: boolean) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    setSubBusy(true)
    try {
      return await bridge.setSubscription(subreddit, subscribe)
    } catch (err) {
      return { ok: false, error: formatBridgeError(err, 'Could not update subscription.') }
    } finally {
      setSubBusy(false)
    }
  }, [])

  const handleCreateCustomFeed = useCallback(
    async (displayName: string, subreddits: string[]) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.createCustomFeed(displayName, subreddits)
      if (res.ok && res.feed) handleSelectCustomFeed(res.feed)
      return res
    },
    [handleSelectCustomFeed]
  )

  const handleUpdateCustomFeed = useCallback(
    async (path: string, displayName: string, subreddits: string[]) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.updateCustomFeed(path, displayName, subreddits)
      if (res.ok && stateRef.current.activeCustomFeed?.path === path) {
        forceFeedRefreshRef.current = true
        setFeedNonce((n) => n + 1)
      }
      return res
    },
    []
  )

  const handleAddSubToCustomFeed = useCallback(async (path: string, subreddit: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    const res = await bridge.addSubredditToCustomFeed(path, subreddit)
    if (res.ok && stateRef.current.activeCustomFeed?.path === path) {
      forceFeedRefreshRef.current = true
      setFeedNonce((n) => n + 1)
    }
    return res
  }, [])

  const handleRemoveSubFromCustomFeed = useCallback(async (path: string, subreddit: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    const res = await bridge.removeSubredditFromCustomFeed(path, subreddit)
    if (res.ok && stateRef.current.activeCustomFeed?.path === path) {
      forceFeedRefreshRef.current = true
      setFeedNonce((n) => n + 1)
    }
    return res
  }, [])

  const handleDeleteCustomFeed = useCallback(async (path: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    return bridge.deleteCustomFeed(path)
  }, [])

  const handleSearchSubreddits = useCallback(async (query: string) => {
    const bridge = window.mrga
    if (!bridge) return []
    return bridge.searchSubreddits(query)
  }, [])

  const handleFetchSubredditAbout = useCallback(async (subreddit: string) => {
    const bridge = window.mrga
    if (!bridge) throw new Error('Bridge unavailable.')
    return bridge.fetchSubredditAbout(subreddit)
  }, [])

  const handleSubmitPost = useCallback(
    async (params: SubmitPostParams) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.submitPost(params)
      if (res.ok && res.permalink) {
        openThreadByPermalink(res.permalink, params.title)
        forceFeedRefreshRef.current = true
        setFeedNonce((n) => n + 1)
      }
      return res
    },
    [openThreadByPermalink]
  )

  const handleCopyImage = useCallback(async (url: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    return bridge.copyImage(url)
  }, [])

  const handleSaveMedia = useCallback(async (params: SaveMediaParams) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    return bridge.saveMedia(params)
  }, [])

  const handleSignOut = useCallback(() => {
    feedReqIdRef.current += 1
    threadReqIdRef.current += 1
    profileReqIdRef.current += 1
    afterRef.current = null
    commentsDeferredRef.current = false
    feedLoadingRef.current = false
    loadingMoreRef.current = false
    threadCacheRef.current.clear()
    feedCacheRef.current.clear()
    savedIndexLoadedRef.current = false
    savedIndexPostsRef.current = []
    savedIndexOwnerRef.current = null
    setModal('none')
    setPosts([])
    setInboxItems([])
    setUserProfile(null)
    setSelectedPostId(null)
    setAfter(null)
    setFeedError(null)
    setLoadMoreError(null)
    setFeedLoading(false)
    setLoadingMore(false)
    setThreadError(null)
    setCommentsError(null)
    setCommentsLoading(false)
    setCommentsDeferred(false)
    setActivePermalink(null)
    setActiveThread(null)
    setActiveInboxItem(null)
    setActivePostId(null)
    setThreadStatus('empty')
    setFeedHistory([])
    setHiddenUndoStack([])
    setSessionReadIds(new Set())
    void window.mrga?.signOut()
  }, [])

  const handleMarkInboxItemRead = useCallback(
    async (item: RedditInboxItem) => {
      if (!item.isNew) return
      if (markingInboxInFlightRef.current.has(item.fullname)) return
      markingInboxInFlightRef.current.add(item.fullname)
      const ownerAtStart = stateRef.current.account.username
      const prevIdx = inboxItemsRef.current.findIndex((m) => m.id === item.id)
      const activeFilter = inboxFilterRef.current
      const revert = () => {
        if (stateRef.current.account.username !== ownerAtStart) return
        feedCacheRef.current.invalidateSection('inbox')
        if (stateRef.current.activeSection === 'inbox') {
          setInboxItems((prev) => {
            if (prev.some((m) => m.id === item.id)) {
              return prev.map((m) => (m.id === item.id ? { ...m, isNew: true } : m))
            }
            if (inboxFilterRef.current !== 'unread') return prev
            const copy = [...prev]
            const insertAt = prevIdx >= 0 && prevIdx <= copy.length ? prevIdx : 0
            copy.splice(insertAt, 0, { ...item, isNew: true })
            return copy
          })
        }
        setActiveInboxItem((prev) => (prev && prev.id === item.id ? { ...prev, isNew: true } : prev))
        setState((prev) => ({
          ...prev,
          account: { ...prev.account, unreadCount: prev.account.unreadCount + 1 }
        }))
      }
      feedCacheRef.current.invalidateSection('inbox')
      setInboxItems((prev) =>
        activeFilter === 'unread'
          ? prev.filter((m) => m.id !== item.id)
          : prev.map((m) => (m.id === item.id ? { ...m, isNew: false } : m))
      )
      setActiveInboxItem((prev) => (prev && prev.id === item.id ? { ...prev, isNew: false } : prev))
      setState((prev) => ({
        ...prev,
        account: { ...prev.account, unreadCount: Math.max(0, prev.account.unreadCount - 1) }
      }))
      try {
        const res = await window.mrga?.markInboxRead([item.fullname])
        if (res && !res.ok) revert()
      } catch {
        revert()
      } finally {
        markingInboxInFlightRef.current.delete(item.fullname)
      }
    },
    []
  )

  const handleMarkInboxItemReadVoid = useCallback(
    (item: RedditInboxItem) => {
      void handleMarkInboxItemRead(item)
    },
    [handleMarkInboxItemRead]
  )

  const handleMarkAllInboxRead = useCallback(async () => {
    const ownerAtStart = stateRef.current.account.username
    const activeFilter = inboxFilterRef.current
    const prevUnreadItems = inboxItemsRef.current.filter((m) => m.isNew)
    const unreadIds = new Set(prevUnreadItems.map((m) => m.id))
    const unreadFullnames = prevUnreadItems.map((m) => m.fullname)
    const prevUnreadCount = stateRef.current.account.unreadCount
    const remainingUnread = afterRef.current
      ? Math.max(0, prevUnreadCount - unreadFullnames.length)
      : 0
    const deltaUnread = prevUnreadCount - remainingUnread
    const revert = () => {
      if (stateRef.current.account.username !== ownerAtStart) return
      feedCacheRef.current.invalidateSection('inbox')
      if (stateRef.current.activeSection === 'inbox') {
        setInboxItems((prev) => {
          if (inboxFilterRef.current === 'unread') {
            const existingIds = new Set(prev.map((m) => m.id))
            return [...prevUnreadItems.filter((m) => !existingIds.has(m.id)), ...prev]
          }
          return prev.map((m) => (unreadIds.has(m.id) ? { ...m, isNew: true } : m))
        })
      }
      setActiveInboxItem((prev) => (prev && unreadIds.has(prev.id) ? { ...prev, isNew: true } : prev))
      setState((prev) => ({
        ...prev,
        account: { ...prev.account, unreadCount: prev.account.unreadCount + deltaUnread }
      }))
    }
    feedCacheRef.current.invalidateSection('inbox')
    setInboxItems((prev) =>
      activeFilter === 'unread' ? [] : prev.map((m) => (m.isNew ? { ...m, isNew: false } : m))
    )
    setActiveInboxItem((prev) => (prev ? { ...prev, isNew: false } : prev))
    setState((prev) => ({
      ...prev,
      account: { ...prev.account, unreadCount: remainingUnread }
    }))
    try {
      const res = await window.mrga?.markAllInboxRead(unreadFullnames)
      if (res && !res.ok) revert()
    } catch {
      revert()
    }
  }, [])

  const handleMarkAllInboxReadVoid = useCallback(() => {
    void handleMarkAllInboxRead()
  }, [handleMarkAllInboxRead])

  const handleResolveRedgifs = useCallback(
    (slug: string) => window.mrga?.resolveRedgifs(slug) ?? Promise.resolve({ ok: false }),
    []
  )

  const handleOpenExternal = useCallback((url: string) => {
    window.mrga?.openExternal(url)
  }, [])

  const handleOpenModern = useCallback((url: string) => {
    window.mrga?.openModern(url)
  }, [])

  const handleOpenNotifications = useCallback(() => {
    window.mrga?.openModern('https://www.reddit.com/notifications')
  }, [])

  const handleToggleFocusMode = useCallback(() => {
    window.mrga?.toggleFocusMode()
  }, [])

  const handleChangeSort = useCallback(
    (sort: FeedSort) => {
      setState((prev) => ({ ...prev, feedSort: sort }))
      trackNavIpc(window.mrga?.setSort(sort))
    },
    [trackNavIpc]
  )

  const handleChangeTimeRange = useCallback(
    (range: FeedTimeRange) => {
      setState((prev) => ({ ...prev, feedTimeRange: range }))
      trackNavIpc(window.mrga?.setTimeRange(range))
    },
    [trackNavIpc]
  )

  const handleSelectFlair = useCallback(
    (flair: string | null) => {
      if (!stateRef.current.activeSubreddit && flair) return
      setState((prev) => ({ ...prev, activeFlair: flair }))
      trackNavIpc(window.mrga?.setFlairFilter(flair))
    },
    [trackNavIpc]
  )

  useEffect(() => {
    if (rateLimitedUntil <= Date.now()) return
    const id = window.setInterval(() => {
      const now = Date.now()
      setRateLimitNow(now)
      if (now >= rateLimitedUntil) {
        window.clearInterval(id)
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [rateLimitedUntil])

  useEffect(() => {
    const owner = state.account.username?.trim().toLowerCase() ?? null
    if (savedIndexOwnerRef.current === owner) return
    if (savedIndexOwnerRef.current !== null) {
      feedCacheRef.current.clear()
      threadCacheRef.current.clear()
    }
    savedIndexOwnerRef.current = owner
    savedIndexLoadedRef.current = false
    savedIndexPostsRef.current = []
  }, [state.account.username])

  const rateLimitRemainingSec =
    rateLimitedUntil > rateLimitNow
      ? Math.ceil((rateLimitedUntil - rateLimitNow) / 1000)
      : 0

  const handleRetryFeed = useCallback(() => {
    forceFeedRefreshRef.current = true
    if (!stateRef.current.account.loggedIn) {
      window.mrga?.refreshFeed()
    }
    setFeedNonce((n) => n + 1)
  }, [])

  const handleChangeUserTab = useCallback(
    (tab: UserProfileTab) => {
      setState((prev) => ({ ...prev, activeUserTab: tab }))
      trackNavIpc(window.mrga?.setUserTab(tab))
    },
    [trackNavIpc]
  )

  const handleLoadMoreProfile = useCallback(() => {
    const cursor = userProfileRef.current?.after
    if (
      !stateRef.current.activeUser ||
      !cursor ||
      profileLoadingMoreRef.current ||
      profileLoadingRef.current
    ) {
      return
    }
    void loadUserProfile(stateRef.current.activeUser, stateRef.current.activeUserTab, {
      after: cursor
    })
  }, [loadUserProfile])

  const handleOpenInboxContext = useCallback(
    (item: RedditInboxItem) => {
      if (item.isNew) void handleMarkInboxItemRead(item)
      if (item.contextUrl) {
        setActiveInboxItem(null)
        window.mrga?.openThread(item.contextUrl, item.subject)
        void loadThread(item.contextUrl, commentSort)
      } else {
        threadReqIdRef.current += 1
        setActivePostId(null)
        setActivePermalink(null)
        setActiveThread(null)
        setThreadStatus('empty')
        setThreadError(null)
        setCommentsLoading(false)
        setCommentsError(null)
        setActiveInboxItem(item)
      }
    },
    [commentSort, handleMarkInboxItemRead, loadThread]
  )

  const handleManageActiveCustomFeed = useMemo(() => {
    if (!state.activeCustomFeed) return undefined
    const path = state.activeCustomFeed.path
    return () => {
      setEditingCustomFeedPath(path)
      setModal('custom-feed')
    }
  }, [state.activeCustomFeed])

  const handleToggleSubscriptionVoid = useCallback(
    (sub: string, subscribe: boolean) => {
      void handleToggleSubscription(sub, subscribe)
    },
    [handleToggleSubscription]
  )

  const handleExportSettings = useCallback(async () => {
    const bridge = window.mrga
    if (!bridge?.exportSettings) return { ok: false, error: 'Bridge unavailable.' }
    return bridge.exportSettings()
  }, [])

  const handleImportSettings = useCallback(async () => {
    const bridge = window.mrga
    if (!bridge?.importSettings) return { ok: false, error: 'Bridge unavailable.' }
    const res = await bridge.importSettings()
    if (res.ok && res.settings) {
      setState((prev) => ({ ...prev, settings: res.settings! }))
    }
    return res
  }, [])

  const handleCreateSavedFolder = useCallback(
    (name: string) => {
      const savedFolders = addSavedFolder(stateRef.current.settings.savedFolders, name)
      updateSettings({ savedFolders })
    },
    [updateSettings]
  )

  const handleDeleteSavedFolder = useCallback(
    (name: string) => {
      const next = deleteSavedFolder(
        stateRef.current.settings.savedFolders,
        stateRef.current.settings.savedItemFolders,
        name
      )
      setActiveSavedFolder((prev) =>
        prev && prev.toLowerCase() === name.trim().toLowerCase() ? null : prev
      )
      updateSettings(next)
    },
    [updateSettings]
  )

  const handleTogglePostFolder = useCallback(
    (postId: string, folder: string) => {
      const next = toggleSavedItemFolder(
        stateRef.current.settings.savedFolders,
        stateRef.current.settings.savedItemFolders,
        postId,
        folder
      )
      updateSettings(next)
    },
    [updateSettings]
  )

  const handleTranslateText = useCallback(async (text: string) => {
    const bridge = window.mrga
    if (!bridge?.translateText) return { ok: false, error: 'Translation unavailable.' }
    return bridge.translateText(text, stateRef.current.settings.translationTarget)
  }, [])

  const handleGetTranslationCache = useCallback(async () => {
    const bridge = window.mrga
    if (!bridge?.getTranslationCache) return { downloadedPairs: [], totalBytes: 0 }
    return bridge.getTranslationCache()
  }, [])

  const handleClearTranslationCache = useCallback(async () => {
    const bridge = window.mrga
    if (!bridge?.clearTranslationCache) return { ok: false, error: 'Bridge unavailable.' }
    return bridge.clearTranslationCache()
  }, [])

  const handleRetryComments = useCallback(() => {
    if (activePermalinkRef.current) {
      void loadThread(activePermalinkRef.current, commentSort, {
        commentsOnly: true,
        forceRefresh: true
      })
    }
  }, [commentSort, loadThread])

  const handleRetryThread = useCallback(() => {
    if (activePermalinkRef.current) {
      void loadThread(activePermalinkRef.current, commentSort, { forceRefresh: true })
    }
  }, [commentSort, loadThread])

  const handleChangeCommentSort = useCallback(
    (sort: CommentSort) => {
      setCommentSort(sort)
      if (activePermalinkRef.current) {
        void loadThread(activePermalinkRef.current, sort, { commentsOnly: true })
      }
    },
    [loadThread]
  )

  const handleVoteActivePost = useCallback(
    (dir: 1 | 0 | -1) => {
      if (activeThreadRef.current) void handleVotePost(activeThreadRef.current.post, dir)
    },
    [handleVotePost]
  )

  const handleSaveActivePost = useCallback(
    (saved: boolean) => {
      if (activeThreadRef.current) void handleSavePost(activeThreadRef.current.post, saved)
    },
    [handleSavePost]
  )

  const handleHideActivePost = useCallback(() => {
    if (activeThreadRef.current) void handleHidePost(activeThreadRef.current.post)
  }, [handleHidePost])

  const handleUnhideActivePost = useCallback(() => {
    if (activeThreadRef.current) void handleUnhidePost(activeThreadRef.current.post)
  }, [handleUnhidePost])

  const feedPercent = useMemo(() => {
    const clamped = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, state.settings.splitRatio))
    return `${(clamped * 100).toFixed(2)}%`
  }, [state.settings.splitRatio])

  const hasDetailOpen = Boolean(activePermalink || activeInboxItem)
  const mediaPaused = modal !== 'none' || Boolean(state.modernOverlayUrl)
  const showNativeSplit = !state.authRequired && !state.modernOverlayUrl
  const showFeedPane =
    showNativeSplit &&
    !(isNarrow && hasDetailOpen) &&
    !(state.focusMode && Boolean(activePermalink))
  const showThreadPane = showNativeSplit && (!isNarrow || hasDetailOpen)
  const showSplitter = showFeedPane && showThreadPane && !isNarrow
  const isSwapped = state.settings.paneOrder === 'feed-right'

  const handleToggleVideoMuted = useCallback(
    () => updateSettings({ videoMuted: !stateRef.current.settings.videoMuted }),
    [updateSettings]
  )
  const handleToggleSidebar = useCallback(
    () => updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed }),
    [updateSettings]
  )
  const handleOpenQuickSwitcher = useCallback(() => setModal('switcher'), [])
  const handleToggleModern = useCallback(() => {
    if (stateRef.current.modernOverlayUrl) {
      window.mrga?.closeModern()
    } else {
      window.mrga?.openModern(
        activePermalinkRef.current
          ? `https://old.reddit.com${activePermalinkRef.current}`
          : stateRef.current.feedUrl
      )
    }
  }, [])
  const handleToggleShortcuts = useCallback(
    () => setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts')),
    []
  )
  const handleToggleSettings = useCallback(
    () => setModal((m) => (m === 'settings' ? 'none' : 'settings')),
    []
  )
  const handleDismissUpdate = useCallback(() => setUpdateDismissed(true), [])
  const handleSelectSectionRoot = useCallback(
    (section: NavSection) => handleSelectSection(section, { asRoot: true }),
    [handleSelectSection]
  )
  const handleSelectSubredditRoot = useCallback(
    (sub: string) => handleSelectSubreddit(sub, { asRoot: true }),
    [handleSelectSubreddit]
  )
  const handleSelectCustomFeedRoot = useCallback(
    (feed: RedditCustomFeed) => handleSelectCustomFeed(feed, { asRoot: true }),
    [handleSelectCustomFeed]
  )
  const handleOpenCreateCustomFeed = useCallback(() => {
    setEditingCustomFeedPath(null)
    setModal('custom-feed')
  }, [])
  const handleOpenManageCustomFeed = useCallback((feed: RedditCustomFeed) => {
    setEditingCustomFeedPath(feed.path)
    setModal('custom-feed')
  }, [])
  const handleOpenAddSubreddit = useCallback(() => setModal('add-subreddit'), [])
  const handleToggleFavoriteSub = useCallback((sub: string) => {
    window.mrga?.toggleFavorite(sub)
  }, [])
  const handleOpenSignIn = useCallback(() => {
    window.mrga?.openSignIn()
  }, [])
  const handleRetryProfile = useCallback(() => setProfileNonce((n) => n + 1), [])
  const handleOpenSubredditInfoModal = useCallback(() => setModal('subreddit-info'), [])
  const handleSearchInActiveSubreddit = useCallback(
    (q: string) => handleSearch(q, stateRef.current.activeSubreddit),
    [handleSearch]
  )
  const handleSelectFlairBound = useCallback(
    (flair: string | null) => handleSelectFlair(flair),
    [handleSelectFlair]
  )

  const backTarget = useMemo(
    () => resolveBackTarget(feedHistory, getCurrentFeedLocation(state)).target,
    [feedHistory, state]
  )

  return (
    <div
      className={`mrga-app platform-${state.platform}${dragging ? ' is-dragging' : ''}`}
      data-theme={effectiveTheme}
    >
      <TopBar
        sidebarCollapsed={state.settings.sidebarCollapsed}
        modernOpen={Boolean(state.modernOverlayUrl)}
        settingsOpen={modal === 'settings'}
        shortcutsOpen={modal === 'shortcuts'}
        videoMuted={state.settings.videoMuted}
        platform={state.platform}
        updateInfo={updateDismissed ? null : state.updateInfo}
        onDismissUpdate={handleDismissUpdate}
        onOpenUpdate={handleOpenExternal}
        onToggleVideoMuted={handleToggleVideoMuted}
        onToggleSidebar={handleToggleSidebar}
        onOpenQuickSwitcher={handleOpenQuickSwitcher}
        onToggleModern={handleToggleModern}
        onOpenShortcuts={handleToggleShortcuts}
        onOpenSettings={handleToggleSettings}
      />

      <div className="mrga-workspace">
        <Sidebar
          collapsed={state.settings.sidebarCollapsed}
          activeSection={state.activeSection}
          activeSubreddit={state.activeSubreddit}
          activeCustomFeedPath={state.activeCustomFeed?.path ?? null}
          favorites={state.settings.favorites}
          account={state.account}
          accountLoading={state.accountLoading}
          onSelectSection={handleSelectSectionRoot}
          onSelectSubreddit={handleSelectSubredditRoot}
          onSelectCustomFeed={handleSelectCustomFeedRoot}
          onCreateCustomFeed={handleOpenCreateCustomFeed}
          onManageCustomFeed={handleOpenManageCustomFeed}
          onAddSubreddit={handleOpenAddSubreddit}
          onToggleFavorite={handleToggleFavoriteSub}
          onSignIn={handleOpenSignIn}
        />

        <main className="mrga-main" ref={mainRef} aria-label="Reddit workspace">
          {state.authRequired && !state.modernOverlayUrl && (
            <AuthGate
              signingIn={state.signingIn}
              onSignIn={() => window.mrga?.openSignIn()}
              onRetry={() => window.mrga?.refreshFeed()}
            />
          )}

          {showNativeSplit && (
            <div className={`mrga-split-layout${isSwapped ? ' is-swapped' : ''}`}>
              {showFeedPane && (
                <div
                  className={`mrga-split-feed${showSplitter ? '' : ' is-solo'}`}
                  style={showSplitter ? { flex: `0 0 ${feedPercent}` } : { flex: '1 1 auto' }}
                >
                  {state.activeUser ? (
                    <UserProfilePane
                      username={state.activeUser}
                      tab={state.activeUserTab}
                      profile={userProfile}
                      density={state.settings.density}
                      fontScale={state.settings.fontScale}
                      loading={profileLoading}
                      loadingMore={profileLoadingMore}
                      error={applyLiveRateLimitCountdown(profileError, rateLimitRemainingSec)}
                      loadMoreError={applyLiveRateLimitCountdown(profileLoadMoreError, rateLimitRemainingSec)}
                      activePostId={activePostId}
                      backLabel={backTarget?.label ?? null}
                      onGoBack={backTarget ? handleGoBack : undefined}
                      onChangeTab={handleChangeUserTab}
                      onSelectPost={openPost}
                      onSelectSubreddit={handleSelectSubreddit}
                      onOpenThreadByPermalink={openThreadByPermalink}
                      onOpenLink={handleOpenLink}
                      onLoadMore={handleLoadMoreProfile}
                      onRetry={handleRetryProfile}
                      onRefresh={triggerRefresh}
                    />
                  ) : (
                    <FeedPane
                      sourceTitle={feedTitle}
                      items={visiblePosts}
                      inboxItems={inboxItems}
                      isInbox={isInbox}
                      isSavedSection={isSavedSection}
                      isHiddenSection={state.activeSection === 'hidden'}
                      isPersonalSection={
                        state.activeSection === 'saved' ||
                        state.activeSection === 'upvoted' ||
                        state.activeSection === 'hidden' ||
                        state.activeSection === 'history'
                      }
                      isSearch={Boolean(state.activeQuery)}
                      savedFolders={state.settings.savedFolders}
                      savedItemFolders={state.settings.savedItemFolders}
                      savedSearchQuery={savedSearchQuery}
                      activeSavedFolder={activeSavedFolder}
                      savedTotalCount={posts.length}
                      savedFolderCounts={savedFolderCounts}
                      onChangeSavedSearch={setSavedSearchQuery}
                      onSelectSavedFolder={setActiveSavedFolder}
                      onCreateSavedFolder={handleCreateSavedFolder}
                      onDeleteSavedFolder={handleDeleteSavedFolder}
                      onTogglePostFolder={handleTogglePostFolder}
                      sort={state.feedSort}
                      timeRange={state.feedTimeRange}
                      activeFlair={state.activeFlair}
                      showSortBar={showSortBar}
                      density={state.settings.density}
                      fontScale={state.settings.fontScale}
                      feedPreview={state.settings.feedPreview}
                      blurNsfw={state.settings.blurNsfw}
                      blurSpoilers={state.settings.blurSpoilers}
                      videoAutoplay={state.settings.videoAutoplay}
                      videoMuted={state.settings.videoMuted}
                      mediaPaused={mediaPaused}
                      onResolveRedgifs={handleResolveRedgifs}
                      onInlinePlayingChange={setInlineFeedVideoActive}
                      readPostIds={readPostIdsSet}
                      loading={
                        feedLoading ||
                        (needsAccountForFeed &&
                          state.accountLoading &&
                          posts.length === 0 &&
                          inboxItems.length === 0)
                      }
                      loadingMore={loadingMore}
                      error={applyLiveRateLimitCountdown(feedError, rateLimitRemainingSec)}
                      loadMoreError={applyLiveRateLimitCountdown(loadMoreError, rateLimitRemainingSec)}
                      hasHiddenPosts={!isInbox && posts.length > 0 && visiblePosts.length === 0}
                      activePostId={activePostId}
                      activeInboxId={activeInboxItem?.id ?? null}
                      selectedPostId={selectedPostId}
                      hasMore={Boolean(after)}
                      onChangeSort={handleChangeSort}
                      onChangeTimeRange={handleChangeTimeRange}
                      onSelectFlair={state.activeSubreddit ? handleSelectFlair : undefined}
                      onSelectPost={openPost}
                      onSelectSubreddit={handleSelectSubreddit}
                      onSelectUser={handleSelectUser}
                      onVote={handleVotePost}
                      onHidePost={handleHidePost}
                      onUnhidePost={handleUnhidePost}
                      markReadOnScroll={state.settings.markReadOnScroll}
                      onHideReadPosts={handleHideReadPosts}
                      onMarkPostsRead={markPostsRead}
                      onLoadMore={handleLoadMore}
                      onRetry={handleRetryFeed}
                      onOpenInboxContext={handleOpenInboxContext}
                      onOpenNotifications={handleOpenNotifications}
                      onOpenExternal={handleOpenLink}
                      inboxFilter={inboxFilter}
                      inboxUnreadCount={state.account.unreadCount}
                      onChangeInboxFilter={setInboxFilter}
                      onMarkInboxItemRead={handleMarkInboxItemReadVoid}
                      onMarkAllInboxRead={handleMarkAllInboxReadVoid}
                      onManageCustomFeed={handleManageActiveCustomFeed}
                      onOpenSubredditInfo={
                        state.activeSubreddit ? handleOpenSubredditInfoModal : undefined
                      }
                      onRefresh={triggerRefresh}
                      searchSubreddit={state.activeSubreddit}
                      activeSearchQuery={
                        state.activeSubreddit && state.activeQuery ? state.activeQuery : null
                      }
                      onSearchInSubreddit={
                        state.activeSubreddit ? handleSearchInActiveSubreddit : undefined
                      }
                      onClearSubredditSearch={
                        state.activeSubreddit && state.activeQuery
                          ? handleClearSubredditSearch
                          : undefined
                      }
                      subscriptionState={activeSubscriptionState}
                      onToggleSubscription={handleToggleSubscriptionVoid}
                      backLabel={backTarget?.label ?? null}
                      onGoBack={backTarget ? handleGoBack : undefined}
                    />
                  )}
                </div>
              )}

              {showSplitter && (
                <div
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label="Resize feed and thread panes"
                  aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
                  aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
                  aria-valuenow={Math.round(state.settings.splitRatio * 100)}
                  className={`mrga-splitter-inline${dragging ? ' is-dragging' : ''}`}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    window.getSelection?.()?.removeAllRanges()
                    setDragging(true)
                  }}
                  onDoubleClick={() => updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') {
                      event.preventDefault()
                      const delta = isSwapped ? 0.02 : -0.02
                      updateSettings({
                        splitRatio: Math.min(
                          MAX_SPLIT_RATIO,
                          Math.max(MIN_SPLIT_RATIO, Number((state.settings.splitRatio + delta).toFixed(3)))
                        )
                      })
                    } else if (event.key === 'ArrowRight') {
                      event.preventDefault()
                      const delta = isSwapped ? -0.02 : 0.02
                      updateSettings({
                        splitRatio: Math.min(
                          MAX_SPLIT_RATIO,
                          Math.max(MIN_SPLIT_RATIO, Number((state.settings.splitRatio + delta).toFixed(3)))
                        )
                      })
                    } else if (event.key === 'Home') {
                      event.preventDefault()
                      updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })
                    }
                  }}
                />
              )}

              {showThreadPane && (
                <div
                  className={`mrga-split-thread${
                    activeFocusPane === 'thread' &&
                    showFeedPane &&
                    Boolean(activePermalink || activeInboxItem)
                      ? ' is-pane-focused'
                      : ''
                  }`}
                >
                  <ErrorBoundary
                    scope="pane"
                    resetKey={activePermalink ?? activeInboxItem?.id ?? 'empty'}
                  >
                    <ThreadPane
                      thread={activeThread}
                      inboxItem={activeInboxItem}
                      status={threadStatus}
                      error={applyLiveRateLimitCountdown(threadError, rateLimitRemainingSec)}
                      commentsLoading={commentsLoading}
                      commentsError={applyLiveRateLimitCountdown(commentsError, rateLimitRemainingSec)}
                      commentsDeferred={commentsDeferred}
                      onLoadDeferredComments={handleLoadDeferredComments}
                      onRetryComments={handleRetryComments}
                      density={state.settings.density}
                      currentUsername={state.account.username}
                      blurNsfw={state.settings.blurNsfw}
                      blurSpoilers={state.settings.blurSpoilers}
                      videoAutoplay={state.settings.videoAutoplay}
                      videoMuted={state.settings.videoMuted}
                      collapseAutoModerator={state.settings.collapseAutoModerator}
                      findRequestNonce={findRequestNonce}
                      translatePostNonce={translatePostNonce}
                      lightboxRequestNonce={lightboxRequestNonce}
                      galleryStepRequest={galleryStepRequest}
                      isNarrow={isNarrow}
                      focusMode={state.focusMode}
                      mediaPaused={mediaPaused || inlineFeedVideoActive}
                      onToggleFocusMode={handleToggleFocusMode}
                      onOpenExternal={handleOpenLink}
                      onOpenInBrowser={handleOpenExternal}
                      onOpenModern={handleOpenModern}
                      onSelectSubreddit={handleSelectSubreddit}
                      onSelectUser={handleSelectUser}
                      onCloseThread={closeThread}
                      onRetry={handleRetryThread}
                      onChangeCommentSort={handleChangeCommentSort}
                      onVotePost={handleVoteActivePost}
                      onSavePost={handleSaveActivePost}
                      onHidePost={state.activeSection === 'hidden' ? undefined : handleHideActivePost}
                      onUnhidePost={state.activeSection === 'hidden' ? handleUnhideActivePost : undefined}
                      onVoteComment={handleVoteComment}
                      onSubmitComment={handleSubmitComment}
                      onEditComment={handleEditComment}
                      onDeleteComment={handleDeleteComment}
                      onLoadMoreComments={handleLoadMoreComments}
                      onCopyImage={handleCopyImage}
                      onSaveMedia={handleSaveMedia}
                      onMarkInboxItemRead={handleMarkInboxItemReadVoid}
                      onResolveRedgifs={handleResolveRedgifs}
                      savedFolders={state.settings.savedFolders}
                      savedItemFolders={state.settings.savedItemFolders}
                      onTogglePostFolder={handleTogglePostFolder}
                      onTranslateText={handleTranslateText}
                      translationProgress={translationProgress}
                    />
                  </ErrorBoundary>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {modal === 'switcher' && (
        <QuickSwitcher
          open
          activeSubreddit={state.activeSubreddit}
          favorites={state.settings.favorites}
          subreddits={state.account.subreddits}
          customFeeds={state.account.customFeeds ?? []}
          recentSubreddits={state.settings.recentSubreddits}
          recentThreads={state.settings.recentThreads}
          onSelectSubreddit={handleSelectSubreddit}
          onSelectCustomFeed={handleSelectCustomFeed}
          onSelectUser={handleSelectUser}
          onOpenThread={openThreadByPermalink}
          onSearchSubreddits={handleSearchSubreddits}
          onSearch={handleSearch}
          onClose={closeModal}
        />
      )}

      {modal === 'settings' && (
        <SettingsDrawer
          open
          settings={state.settings}
          username={state.account.username}
          onUpdateSettings={updateSettings}
          onExportSettings={handleExportSettings}
          onImportSettings={handleImportSettings}
          onGetTranslationCache={handleGetTranslationCache}
          onClearTranslationCache={handleClearTranslationCache}
          onSignOut={state.account.loggedIn ? handleSignOut : undefined}
          onClose={closeModal}
        />
      )}

      {modal === 'shortcuts' && <ShortcutsModal open onClose={closeModal} />}

      {modal === 'custom-feed' && (
        <CustomFeedModal
          open
          feed={editingCustomFeed}
          onCreate={handleCreateCustomFeed}
          onRename={handleUpdateCustomFeed}
          onAddSubreddit={handleAddSubToCustomFeed}
          onRemoveSubreddit={handleRemoveSubFromCustomFeed}
          onDelete={handleDeleteCustomFeed}
          onClose={closeModal}
        />
      )}

      {modal === 'add-subreddit' && (
        <AddSubredditModal
          open
          subscribedSubreddits={state.account.subreddits}
          onSearch={handleSearchSubreddits}
          onSubscribe={handleToggleSubscription}
          onOpenSubreddit={handleSelectSubreddit}
          onClose={closeModal}
        />
      )}

      {modal === 'subreddit-info' && (
        <SubredditInfoModal
          open
          subreddit={state.activeSubreddit}
          onFetchAbout={handleFetchSubredditAbout}
          onSelectFlair={handleSelectFlairBound}
          onOpenLink={handleOpenLink}
          onClose={closeModal}
        />
      )}

      {modal === 'submit-post' && (
        <SubmitPostModal
          open
          defaultSubreddit={state.activeSubreddit}
          onFetchAbout={handleFetchSubredditAbout}
          onSubmit={handleSubmitPost}
          onOpenLink={handleOpenLink}
          onClose={closeModal}
        />
      )}

      {hiddenUndoStack.length > 0 && (() => {
        const latest = hiddenUndoStack[hiddenUndoStack.length - 1]
        const message =
          latest.items.length > 1
            ? `Hidden ${latest.items.length} read posts`
            : hiddenUndoStack.length === 1
              ? `Hidden: "${latest.items[0].title}"`
              : `Hidden (${hiddenUndoStack.length}): "${latest.items[0].title}"`
        return (
          <UndoToast
            message={message}
            shortcutHint={state.platform === 'darwin' ? 'Cmd+Z' : 'Ctrl+Z'}
            onUndo={() => void handleUndoHide()}
            onDismiss={() => {
              setHiddenUndoStack([])
              setToastPaused(false)
            }}
            onPauseTimer={setToastPaused}
          />
        )
      })()}
    </div>
  )
}
