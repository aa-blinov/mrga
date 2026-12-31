import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SPLITTER_WIDTH,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  NARROW_BREAKPOINT
} from '@core/layout-bounds'
import type {
  CommentSort,
  FeedSort,
  InboxFilter,
  RedditComment,
  RedditCustomFeed,
  RedditInboxItem,
  RedditPost,
  ThreadResult
} from '@core/reddit-types'
import { DEFAULT_SETTINGS, type MrgaSettings } from '@core/settings-store'
import type { NavSection } from '@core/url-router'
import type { ShellStateSnapshot } from '@shared/ipc'
import { AuthGate } from './components/AuthGate'
import { AddSubredditModal } from './components/AddSubredditModal'
import { CustomFeedModal } from './components/CustomFeedModal'
import { FeedPane } from './components/FeedPane'
import { QuickSwitcher } from './components/QuickSwitcher'
import { SettingsDrawer } from './components/SettingsDrawer'
import { ShortcutsModal } from './components/ShortcutsModal'
import { Sidebar } from './components/Sidebar'
import { ThreadPane } from './components/ThreadPane'
import { TopBar } from './components/TopBar'

const INITIAL_STATE: ShellStateSnapshot = {
  settings: DEFAULT_SETTINGS,
  account: { loggedIn: false, username: null, unreadCount: 0, subreddits: [] },
  accountLoading: true,
  activeSection: 'home',
  activeSubreddit: null,
  activeCustomFeed: null,
  activeQuery: null,
  feedSort: 'best',
  feedUrl: 'https://old.reddit.com/best/',
  thread: { url: null, title: '', status: 'empty', errorMessage: null },
  focusMode: false,
  modernOverlayUrl: null,
  shellOverlayOpen: false,
  authRequired: false,
  signingIn: false,
  isNarrow: false,
  platform: 'darwin'
}

type ActiveModal =
  | 'none'
  | 'switcher'
  | 'settings'
  | 'shortcuts'
  | 'custom-feed'
  | 'add-subreddit'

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

export function App() {
  const [state, setState] = useState<ShellStateSnapshot>(INITIAL_STATE)
  const [modal, setModal] = useState<ActiveModal>('none')
  const [editingCustomFeedPath, setEditingCustomFeedPath] = useState<string | null>(null)
  const [subBusy, setSubBusy] = useState(false)
  const [isNarrow, setIsNarrow] = useState(() => window.innerWidth < NARROW_BREAKPOINT)
  const [dragging, setDragging] = useState(false)

  // Structured Feed state
  const [feedTitle, setFeedTitle] = useState('Home')
  const [posts, setPosts] = useState<RedditPost[]>([])
  const [inboxItems, setInboxItems] = useState<RedditInboxItem[]>([])
  const [after, setAfter] = useState<string | null>(null)
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all')
  const [feedLoading, setFeedLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [feedError, setFeedError] = useState<string | null>(null)
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null)
  const [feedNonce, setFeedNonce] = useState(0)

  // Structured Thread state
  const [activePermalink, setActivePermalink] = useState<string | null>(null)
  const [activeThread, setActiveThread] = useState<ThreadResult | null>(null)
  const [activeInboxItem, setActiveInboxItem] = useState<RedditInboxItem | null>(null)
  const [threadStatus, setThreadStatus] = useState<'empty' | 'loading' | 'ready' | 'error'>('empty')
  const [threadError, setThreadError] = useState<string | null>(null)
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [commentSort, setCommentSort] = useState<CommentSort>('confidence')

  const mainRef = useRef<HTMLElement>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const modalRef = useRef(modal)
  modalRef.current = modal
  const postsRef = useRef(posts)
  postsRef.current = posts
  const selectedIdRef = useRef(selectedPostId)
  selectedIdRef.current = selectedPostId
  const activePermalinkRef = useRef(activePermalink)
  activePermalinkRef.current = activePermalink
  const activeThreadRef = useRef(activeThread)
  activeThreadRef.current = activeThread
  const activeInboxItemRef = useRef(activeInboxItem)
  activeInboxItemRef.current = activeInboxItem
  const afterRef = useRef(after)
  afterRef.current = after
  const feedReqIdRef = useRef(0)
  const threadReqIdRef = useRef(0)

  const updateSettings = useCallback((partial: Partial<MrgaSettings>) => {
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }))
    window.mrga?.updateSettings(partial)
  }, [])

  const loadFeed = useCallback(async (opts?: { after?: string | null; inboxFilter?: InboxFilter }) => {
    const bridge = window.mrga
    if (!bridge) return
    const reqId = ++feedReqIdRef.current
    const isAppend = Boolean(opts?.after)
    if (isAppend) setLoadingMore(true)
    else {
      setFeedLoading(true)
      setFeedError(null)
    }

    try {
      const res = await bridge.fetchFeed({
        after: opts?.after,
        inboxFilter: opts?.inboxFilter ?? inboxFilter
      })
      if (reqId !== feedReqIdRef.current) return
      if (res.authRequired) {
        setFeedLoading(false)
        setLoadingMore(false)
        return
      }
      setFeedTitle(res.sourceTitle)
      setAfter(res.after)
      if (res.inboxItems) {
        setInboxItems(isAppend ? (prev) => [...prev, ...res.inboxItems!] : res.inboxItems)
        setPosts([])
      } else {
        setInboxItems([])
        setPosts((prev) => {
          if (!isAppend) return res.items
          const seen = new Set(prev.map((p) => p.id))
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))]
        })
      }
      setFeedError(null)
    } catch (err) {
      if (reqId !== feedReqIdRef.current) return
      setFeedError(err instanceof Error ? err.message : 'Failed to load feed.')
    } finally {
      if (reqId === feedReqIdRef.current) {
        setFeedLoading(false)
        setLoadingMore(false)
      }
    }
  }, [inboxFilter])

  const loadThread = useCallback(
    async (permalink: string, sort: CommentSort, opts?: { commentsOnly?: boolean }) => {
      const bridge = window.mrga
      if (!bridge) return
      const reqId = ++threadReqIdRef.current
      const commentsOnly = Boolean(opts?.commentsOnly)
      setActivePermalink(permalink)

      if (commentsOnly) {
        setCommentsLoading(true)
        setCommentsError(null)
        setActiveThread((prev) => (prev ? { ...prev, sort } : prev))
      } else {
        setThreadStatus('loading')
        setThreadError(null)
        setCommentsLoading(false)
        setCommentsError(null)
      }

      try {
        const res = await bridge.fetchThread(permalink, sort)
        if (reqId !== threadReqIdRef.current) return
        if (commentsOnly) {
          setActiveThread((prev) =>
            prev ? { ...prev, comments: res.comments, sort: res.sort } : res
          )
          setCommentsLoading(false)
        } else {
          setActiveThread(res)
          setThreadStatus('ready')
        }
      } catch (err) {
        if (reqId !== threadReqIdRef.current) return
        const msg = err instanceof Error ? err.message : 'Failed to load comments.'
        if (commentsOnly) {
          setCommentsError(msg)
          setCommentsLoading(false)
        } else {
          setThreadError(err instanceof Error ? err.message : 'Failed to load thread.')
          setThreadStatus('error')
        }
      }
    },
    []
  )

  const openPost = useCallback(
    (post: RedditPost) => {
      setSelectedPostId(post.id)
      setActiveInboxItem(null)
      window.mrga?.openThread(post.permalink, post.title)
      void loadThread(post.permalink, commentSort)
    },
    [commentSort, loadThread]
  )

  const closeThread = useCallback(() => {
    threadReqIdRef.current += 1
    setActivePermalink(null)
    setActiveThread(null)
    setActiveInboxItem(null)
    setThreadStatus('empty')
    setThreadError(null)
    setCommentsLoading(false)
    setCommentsError(null)
    window.mrga?.closeThread()
  }, [])

  useEffect(() => {
    const bridge = window.mrga
    if (!bridge) {
      setState((prev) => ({ ...prev, accountLoading: false }))
      return
    }
    let mounted = true
    bridge.getState().then((snapshot) => {
      if (mounted) setState(snapshot)
    })
    const offState = bridge.onStateUpdated((snapshot) => {
      if (mounted) setState(snapshot)
    })
    const offCmd = bridge.onShellCommand((cmd) => {
      if (cmd === 'quick-switcher') setModal('switcher')
      else if (cmd === 'shortcuts') setModal('shortcuts')
      else if (cmd === 'toggle-sidebar') {
        bridge.updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
      } else if (cmd === 'toggle-focus') {
        bridge.toggleFocusMode()
      } else if (cmd === 'escape') {
        if (modalRef.current !== 'none') setModal('none')
        else if (stateRef.current.modernOverlayUrl) bridge.closeModern()
        else if (activePermalinkRef.current || activeInboxItemRef.current) closeThread()
      }
    })
    return () => {
      mounted = false
      offState()
      offCmd()
    }
  }, [closeThread])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.settings.theme)
  }, [state.settings.theme])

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
    const onResize = () => {
      const nextNarrow = window.innerWidth < NARROW_BREAKPOINT
      setIsNarrow((prev) => (prev === nextNarrow ? prev : nextNarrow))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Trigger structured feed fetch whenever target source, sort, or auth readiness changes
  useEffect(() => {
    if (!window.mrga) return
    if (state.authRequired || state.accountLoading || !state.account.loggedIn) return
    if (state.modernOverlayUrl) return
    void loadFeed({ inboxFilter })
  }, [
    state.authRequired,
    state.accountLoading,
    state.account.loggedIn,
    state.activeSection,
    state.activeSubreddit,
    state.activeCustomFeed?.path,
    state.activeQuery,
    state.feedSort,
    state.modernOverlayUrl,
    inboxFilter,
    feedNonce,
    loadFeed
  ])

  const handleVotePost = useCallback(async (post: RedditPost, dir: 1 | 0 | -1) => {
    const prevLikes = post.likes
    const prevVal = prevLikes === true ? 1 : prevLikes === false ? -1 : 0
    const delta = dir - prevVal
    const nextLikes = dir === 1 ? true : dir === -1 ? false : null

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, likes: nextLikes, score: p.score + delta } : p
      )
    )
    setActiveThread((prev) =>
      prev && prev.post.id === post.id
        ? { ...prev, post: { ...prev.post, likes: nextLikes, score: prev.post.score + delta } }
        : prev
    )

    const res = await window.mrga?.vote(post.fullname, dir)
    if (res && !res.ok) {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likes: prevLikes, score: post.score } : p))
      )
      setActiveThread((prev) =>
        prev && prev.post.id === post.id
          ? { ...prev, post: { ...prev.post, likes: prevLikes, score: post.score } }
          : prev
      )
    }
  }, [])

  const handleSavePost = useCallback(async (post: RedditPost, saved: boolean) => {
    const prevSaved = post.saved
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, saved } : p)))
    setActiveThread((prev) =>
      prev && prev.post.id === post.id ? { ...prev, post: { ...prev.post, saved } } : prev
    )
    const res = await window.mrga?.save(post.fullname, saved)
    if (res && !res.ok) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, saved: prevSaved } : p)))
      setActiveThread((prev) =>
        prev && prev.post.id === post.id
          ? { ...prev, post: { ...prev.post, saved: prevSaved } }
          : prev
      )
    }
  }, [])

  const handleVoteComment = useCallback(async (comment: RedditComment, dir: 1 | 0 | -1) => {
    const prevLikes = comment.likes
    const prevVal = prevLikes === true ? 1 : prevLikes === false ? -1 : 0
    const delta = dir - prevVal
    const nextLikes = dir === 1 ? true : dir === -1 ? false : null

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
    await window.mrga?.vote(comment.fullname, dir)
  }, [])

  const handleSubmitComment = useCallback(
    async (parentFullname: string, text: string) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.submitComment(parentFullname, text)
      if (res.ok && activePermalinkRef.current) {
        void loadThread(activePermalinkRef.current, commentSort, { commentsOnly: true })
      }
      return res
    },
    [commentSort, loadThread]
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setModal((m) => (m === 'switcher' ? 'none' : 'switcher'))
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
        event.preventDefault()
        window.mrga?.toggleFocusMode()
        return
      }
      if (editable || event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === '/') {
        event.preventDefault()
        setModal('switcher')
        return
      }
      if (event.key === '?') {
        event.preventDefault()
        setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts'))
        return
      }
      if (event.key === 'Escape') {
        if (modalRef.current !== 'none') setModal('none')
        else if (stateRef.current.modernOverlayUrl) window.mrga?.closeModern()
        else if (activePermalinkRef.current || activeInboxItemRef.current) closeThread()
        return
      }

      if (modalRef.current !== 'none' || stateRef.current.authRequired || stateRef.current.modernOverlayUrl) {
        return
      }

      const list = postsRef.current
      if (list.length === 0) return

      if (event.key === 'j' || event.key === 'k') {
        event.preventDefault()
        const idx = list.findIndex((p) => p.id === selectedIdRef.current)
        const nextIdx =
          event.key === 'j'
            ? Math.min(list.length - 1, idx < 0 ? 0 : idx + 1)
            : Math.max(0, idx < 0 ? list.length - 1 : idx - 1)
        const nextPost = list[nextIdx]
        setSelectedPostId(nextPost.id)
        document
          .querySelector(`[data-post-id="${nextPost.id}"]`)
          ?.scrollIntoView?.({ block: 'nearest' })
        return
      }

      const currentPost = list.find((p) => p.id === selectedIdRef.current)
      if (!currentPost) return

      if (event.key === 'Enter' || event.key === 'o') {
        event.preventDefault()
        openPost(currentPost)
      } else if (event.key === 'u') {
        void handleVotePost(currentPost, currentPost.likes === true ? 0 : 1)
      } else if (event.key === 'd') {
        void handleVotePost(currentPost, currentPost.likes === false ? 0 : -1)
      } else if (event.key === 's') {
        void handleSavePost(currentPost, !currentPost.saved)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeThread, handleSavePost, handleVotePost, openPost, updateSettings])

  useEffect(() => {
    if (!dragging) return
    const onMove = (event: PointerEvent) => {
      const rect = mainRef.current?.getBoundingClientRect()
      if (!rect) return
      const usable = rect.width - DEFAULT_SPLITTER_WIDTH
      if (usable <= 0) return
      const ratio = (event.clientX - rect.left) / usable
      const clamped = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Number(ratio.toFixed(3))))
      updateSettings({ splitRatio: clamped })
    }
    const onUp = () => setDragging(false)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [dragging, updateSettings])

  const handleSelectSection = useCallback((section: NavSection) => {
    if (section !== 'inbox') setActiveInboxItem(null)
    setState((prev) => ({
      ...prev,
      activeSection: section,
      activeSubreddit: null,
      activeCustomFeed: null,
      activeQuery: null,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateSection(section)
  }, [])

  const handleSelectSubreddit = useCallback((subreddit: string) => {
    setModal('none')
    setActiveInboxItem(null)
    setState((prev) => ({
      ...prev,
      activeSection: null,
      activeSubreddit: subreddit.toLowerCase(),
      activeCustomFeed: null,
      activeQuery: null,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateSubreddit(subreddit)
  }, [])

  const handleSelectCustomFeed = useCallback((feed: RedditCustomFeed) => {
    setModal('none')
    setActiveInboxItem(null)
    setState((prev) => ({
      ...prev,
      activeSection: null,
      activeSubreddit: null,
      activeCustomFeed: feed,
      activeQuery: null,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateCustomFeed(feed)
  }, [])

  const handleSearch = useCallback((query: string) => {
    setModal('none')
    setActiveInboxItem(null)
    setState((prev) => ({
      ...prev,
      activeSection: null,
      activeSubreddit: null,
      activeCustomFeed: null,
      activeQuery: query,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateQuery(query)
  }, [])

  const isInbox = state.activeSection === 'inbox' && !state.activeSubreddit && !state.activeQuery
  const showSortBar =
    !isInbox &&
    !state.activeQuery &&
    state.activeSection !== 'saved' &&
    state.activeSection !== 'upvoted' &&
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
    const res = await bridge.setSubscription(subreddit, subscribe)
    setSubBusy(false)
    return res
  }, [])

  const handleCreateCustomFeed = useCallback(
    async (displayName: string, subreddits: string[]) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.createCustomFeed(displayName, subreddits)
      if (res.ok && res.feed) {
        handleSelectCustomFeed(res.feed)
      }
      return res
    },
    []
  )

  const handleUpdateCustomFeed = useCallback(
    async (path: string, displayName: string, subreddits: string[]) => {
      const bridge = window.mrga
      if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
      const res = await bridge.updateCustomFeed(path, displayName, subreddits)
      if (res.ok && stateRef.current.activeCustomFeed?.path === path) {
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
      setFeedNonce((n) => n + 1)
    }
    return res
  }, [])

  const handleRemoveSubFromCustomFeed = useCallback(async (path: string, subreddit: string) => {
    const bridge = window.mrga
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' }
    const res = await bridge.removeSubredditFromCustomFeed(path, subreddit)
    if (res.ok && stateRef.current.activeCustomFeed?.path === path) {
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

  const handleMarkInboxItemRead = useCallback(
    async (item: RedditInboxItem) => {
      if (!item.isNew) return
      setInboxItems((prev) =>
        inboxFilter === 'unread'
          ? prev.filter((m) => m.id !== item.id)
          : prev.map((m) => (m.id === item.id ? { ...m, isNew: false } : m))
      )
      setActiveInboxItem((prev) => (prev && prev.id === item.id ? { ...prev, isNew: false } : prev))
      setState((prev) => ({
        ...prev,
        account: {
          ...prev.account,
          unreadCount: Math.max(0, prev.account.unreadCount - 1)
        }
      }))
      await window.mrga?.markInboxRead([item.fullname])
    },
    [inboxFilter]
  )

  const handleMarkInboxItemReadVoid = useCallback(
    (item: RedditInboxItem) => {
      void handleMarkInboxItemRead(item)
    },
    [handleMarkInboxItemRead]
  )

  const handleMarkAllInboxRead = useCallback(async () => {
    const unreadFullnames = inboxItems.filter((m) => m.isNew).map((m) => m.fullname)
    setInboxItems((prev) =>
      inboxFilter === 'unread' ? [] : prev.map((m) => (m.isNew ? { ...m, isNew: false } : m))
    )
    setActiveInboxItem((prev) => (prev ? { ...prev, isNew: false } : prev))
    setState((prev) => ({
      ...prev,
      account: { ...prev.account, unreadCount: 0 }
    }))
    await window.mrga?.markAllInboxRead(unreadFullnames)
  }, [inboxFilter, inboxItems])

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

  const handleChangeSort = useCallback((sort: FeedSort) => {
    setState((prev) => ({ ...prev, feedSort: sort }))
    window.mrga?.setSort(sort)
  }, [])

  const handleLoadMore = useCallback(() => {
    void loadFeed({ after: afterRef.current })
  }, [loadFeed])

  const handleRetryFeed = useCallback(() => {
    setFeedNonce((n) => n + 1)
  }, [])

  const handleOpenInboxContext = useCallback(
    (item: RedditInboxItem) => {
      if (item.isNew) void handleMarkInboxItemRead(item)
      if (item.contextUrl) {
        setActiveInboxItem(null)
        window.mrga?.openThread(item.contextUrl, item.subject)
        void loadThread(item.contextUrl, commentSort)
      } else {
        threadReqIdRef.current += 1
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

  const handleRetryComments = useCallback(() => {
    if (activePermalinkRef.current) {
      void loadThread(activePermalinkRef.current, commentSort, { commentsOnly: true })
    }
  }, [commentSort, loadThread])

  const handleRetryThread = useCallback(() => {
    if (activePermalinkRef.current) {
      void loadThread(activePermalinkRef.current, commentSort)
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
      if (activeThreadRef.current) {
        void handleVotePost(activeThreadRef.current.post, dir)
      }
    },
    [handleVotePost]
  )

  const handleSaveActivePost = useCallback(
    (saved: boolean) => {
      if (activeThreadRef.current) {
        void handleSavePost(activeThreadRef.current.post, saved)
      }
    },
    [handleSavePost]
  )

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

  return (
    <div className={`mrga-app platform-${state.platform}`} data-theme={state.settings.theme}>
      <TopBar
        sidebarCollapsed={state.settings.sidebarCollapsed}
        density={state.settings.density}
        theme={state.settings.theme}
        modernOpen={Boolean(state.modernOverlayUrl)}
        onToggleSidebar={() => updateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed })}
        onOpenQuickSwitcher={() => setModal('switcher')}
        onChangeDensity={(density) => updateSettings({ density })}
        onToggleTheme={() =>
          updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onToggleModern={() => {
          if (state.modernOverlayUrl) window.mrga?.closeModern()
          else window.mrga?.openModern(activePermalink ? `https://old.reddit.com${activePermalink}` : state.feedUrl)
        }}
        onRefreshFeed={() => {
          if (state.authRequired || state.modernOverlayUrl) window.mrga?.refreshFeed()
          else setFeedNonce((n) => n + 1)
        }}
        onOpenShortcuts={() => setModal('shortcuts')}
        onOpenSettings={() => setModal('settings')}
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
          onSelectSection={handleSelectSection}
          onSelectSubreddit={handleSelectSubreddit}
          onSelectCustomFeed={handleSelectCustomFeed}
          onCreateCustomFeed={() => {
            setEditingCustomFeedPath(null)
            setModal('custom-feed')
          }}
          onManageCustomFeed={(feed) => {
            setEditingCustomFeedPath(feed.path)
            setModal('custom-feed')
          }}
          onAddSubreddit={() => setModal('add-subreddit')}
          onToggleFavorite={(sub) => window.mrga?.toggleFavorite(sub)}
          onSignIn={() => window.mrga?.openSignIn()}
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
            <div className="mrga-split-layout">
              {showFeedPane && (
                <div
                  className="mrga-split-feed"
                  style={showSplitter ? { flex: `0 0 ${feedPercent}` } : { flex: '1 1 auto' }}
                >
                  <FeedPane
                    sourceTitle={feedTitle}
                    items={posts}
                    inboxItems={inboxItems}
                    isInbox={isInbox}
                    sort={state.feedSort}
                    showSortBar={showSortBar}
                    density={state.settings.density}
                    loading={state.accountLoading || feedLoading}
                    loadingMore={loadingMore}
                    error={feedError}
                    activePostId={activeThread?.post.id ?? null}
                    activeInboxId={activeInboxItem?.id ?? null}
                    selectedPostId={selectedPostId}
                    hasMore={Boolean(after)}
                    onChangeSort={handleChangeSort}
                    onSelectPost={openPost}
                    onSelectSubreddit={handleSelectSubreddit}
                    onVote={handleVotePost}
                    onLoadMore={handleLoadMore}
                    onRetry={handleRetryFeed}
                    onOpenInboxContext={handleOpenInboxContext}
                    onOpenNotifications={handleOpenNotifications}
                    onOpenExternal={handleOpenExternal}
                    inboxFilter={inboxFilter}
                    inboxUnreadCount={state.account.unreadCount}
                    onChangeInboxFilter={setInboxFilter}
                    onMarkInboxItemRead={handleMarkInboxItemReadVoid}
                    onMarkAllInboxRead={handleMarkAllInboxReadVoid}
                    onManageCustomFeed={handleManageActiveCustomFeed}
                    subscriptionState={activeSubscriptionState}
                    onToggleSubscription={handleToggleSubscriptionVoid}
                  />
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
                  onPointerDown={() => setDragging(true)}
                  onDoubleClick={() => updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') {
                      event.preventDefault()
                      updateSettings({
                        splitRatio: Math.max(MIN_SPLIT_RATIO, state.settings.splitRatio - 0.02)
                      })
                    } else if (event.key === 'ArrowRight') {
                      event.preventDefault()
                      updateSettings({
                        splitRatio: Math.min(MAX_SPLIT_RATIO, state.settings.splitRatio + 0.02)
                      })
                    } else if (event.key === 'Home') {
                      event.preventDefault()
                      updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })
                    }
                  }}
                />
              )}

              {showThreadPane && (
                <div className="mrga-split-thread">
                  <ThreadPane
                    thread={activeThread}
                    inboxItem={activeInboxItem}
                    status={threadStatus}
                    error={threadError}
                    commentsLoading={commentsLoading}
                    commentsError={commentsError}
                    onRetryComments={handleRetryComments}
                    density={state.settings.density}
                    isNarrow={isNarrow}
                    focusMode={state.focusMode}
                    mediaPaused={mediaPaused}
                    onToggleFocusMode={handleToggleFocusMode}
                    onOpenExternal={handleOpenExternal}
                    onOpenModern={handleOpenModern}
                    onCloseThread={closeThread}
                    onRetry={handleRetryThread}
                    onChangeCommentSort={handleChangeCommentSort}
                    onVotePost={handleVoteActivePost}
                    onSavePost={handleSaveActivePost}
                    onVoteComment={handleVoteComment}
                    onSubmitComment={handleSubmitComment}
                    onMarkInboxItemRead={handleMarkInboxItemReadVoid}
                    onResolveRedgifs={handleResolveRedgifs}
                  />
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      <QuickSwitcher
        open={modal === 'switcher'}
        favorites={state.settings.favorites}
        subreddits={state.account.subreddits}
        customFeeds={state.account.customFeeds ?? []}
        recentSubreddits={state.settings.recentSubreddits}
        onSelectSubreddit={handleSelectSubreddit}
        onSelectCustomFeed={handleSelectCustomFeed}
        onSearchSubreddits={handleSearchSubreddits}
        onSearch={handleSearch}
        onClose={() => setModal('none')}
      />

      <SettingsDrawer
        open={modal === 'settings'}
        settings={state.settings}
        onUpdateSettings={updateSettings}
        onClose={() => setModal('none')}
      />

      <ShortcutsModal open={modal === 'shortcuts'} onClose={() => setModal('none')} />

      <CustomFeedModal
        open={modal === 'custom-feed'}
        feed={editingCustomFeed}
        onCreate={handleCreateCustomFeed}
        onRename={handleUpdateCustomFeed}
        onAddSubreddit={handleAddSubToCustomFeed}
        onRemoveSubreddit={handleRemoveSubFromCustomFeed}
        onDelete={handleDeleteCustomFeed}
        onClose={() => setModal('none')}
      />

      <AddSubredditModal
        open={modal === 'add-subreddit'}
        subscribedSubreddits={state.account.subreddits}
        onSearch={handleSearchSubreddits}
        onSubscribe={handleToggleSubscription}
        onOpenSubreddit={handleSelectSubreddit}
        onClose={() => setModal('none')}
      />
    </div>
  )
}
