import { useEffect, useMemo, useRef, useState } from 'react'
import { formatCompactScore } from '@core/reddit-parser'
import type { RedditCustomFeed, SubredditSuggestion } from '@core/reddit-types'
import type { RecentThreadEntry } from '@core/settings-store'
import { parseInternalRedditTarget } from '@core/url-router'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface QuickSwitcherProps {
  open: boolean
  activeSubreddit?: string | null
  favorites: string[]
  subreddits: string[]
  customFeeds?: RedditCustomFeed[]
  recentSubreddits: string[]
  recentThreads?: RecentThreadEntry[]
  onSelectSubreddit: (subreddit: string) => void
  onSelectCustomFeed?: (feed: RedditCustomFeed) => void
  onSelectUser?: (username: string) => void
  onOpenThread?: (permalink: string, title: string) => void
  onSearchSubreddits?: (query: string) => Promise<SubredditSuggestion[]>
  onSearch: (query: string, subreddit?: string | null) => void
  onClose: () => void
}

type SwitcherItem =
  | { kind: 'subreddit'; key: string; label: string; name: string; meta: string }
  | { kind: 'custom'; key: string; label: string; feed: RedditCustomFeed; meta: string }

export function QuickSwitcher({
  open,
  activeSubreddit = null,
  favorites,
  subreddits,
  customFeeds = [],
  recentSubreddits,
  recentThreads = [],
  onSelectSubreddit,
  onSelectCustomFeed,
  onSelectUser,
  onOpenThread,
  onSearchSubreddits,
  onSearch,
  onClose
}: QuickSwitcherProps) {
  const [query, setQuery] = useState('')
  const [remoteResults, setRemoteResults] = useState<SubredditSuggestion[]>([])
  const [searching, setSearching] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const searchSeqRef = useRef(0)
  const { mounted, state } = useAnimatedPresence(open, 160)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setRemoteResults([])
    setSearching(false)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  useEffect(() => {
    if (open && mounted) {
      inputRef.current?.focus()
    }
  }, [open, mounted])

  const parsedTarget = useMemo(() => parseInternalRedditTarget(query), [query])
  const scopedMatch = useMemo(() => {
    const trimmed = query.trim()
    const m = trimmed.match(/^\/?r\/([a-z0-9_]{2,40})\s+(.+)$/i)
    if (!m) return null
    const scopedQuery = m[2].trim()
    if (!scopedQuery) return null
    return { subreddit: m[1].toLowerCase(), query: scopedQuery }
  }, [query])

  useEffect(() => {
    if (!open || !onSearchSubreddits) {
      searchSeqRef.current += 1
      setRemoteResults([])
      setSearching(false)
      return
    }
    if (scopedMatch || parsedTarget?.kind === 'thread' || parsedTarget?.kind === 'user') {
      searchSeqRef.current += 1
      setRemoteResults([])
      setSearching(false)
      return
    }
    const cleanQuery = query.trim().replace(/^\/?r\//i, '')
    if (cleanQuery.length < 2 || /^https?:\/\//i.test(cleanQuery)) {
      searchSeqRef.current += 1
      setRemoteResults([])
      setSearching(false)
      return
    }

    const seq = ++searchSeqRef.current
    setSearching(true)
    const timer = window.setTimeout(() => {
      onSearchSubreddits(cleanQuery)
        .then((results) => {
          if (seq === searchSeqRef.current) {
            setRemoteResults(results)
            setSearching(false)
          }
        })
        .catch(() => {
          if (seq === searchSeqRef.current) {
            setRemoteResults([])
            setSearching(false)
          }
        })
    }, 180)

    return () => window.clearTimeout(timer)
  }, [open, query, parsedTarget, scopedMatch, onSearchSubreddits])

  const localSubSet = useMemo(() => {
    const set = new Set<string>()
    for (const sub of favorites) {
      const n = sub.trim().toLowerCase()
      if (n) set.add(n)
    }
    for (const sub of recentSubreddits) {
      const n = sub.trim().toLowerCase()
      if (n) set.add(n)
    }
    for (const sub of subreddits) {
      const n = sub.trim().toLowerCase()
      if (n) set.add(n)
    }
    return set
  }, [favorites, recentSubreddits, subreddits])

  const items = useMemo<SwitcherItem[]>(() => {
    const seenSubs = new Set<string>()
    const all: SwitcherItem[] = []
    for (const feed of customFeeds) {
      all.push({
        kind: 'custom',
        key: `multi:${feed.path}`,
        label: feed.displayName,
        feed,
        meta: 'Custom feed'
      })
    }
    const pushSub = (name: string, meta: string) => {
      const normalized = name.trim().toLowerCase()
      if (!normalized || seenSubs.has(normalized)) return
      seenSubs.add(normalized)
      all.push({
        kind: 'subreddit',
        key: `sub:${normalized}`,
        label: `r/${normalized}`,
        name: normalized,
        meta
      })
    }
    for (const sub of favorites) pushSub(sub, 'Favorite')
    for (const sub of recentSubreddits) pushSub(sub, 'Recent')
    for (const sub of subreddits) pushSub(sub, 'Subscribed')

    const filter = query.trim().toLowerCase().replace(/^\/?r\//, '')
    if (!filter) return all.slice(0, 40)
    return all
      .filter((item) => {
        if (item.kind === 'custom') {
          return (
            item.feed.displayName.toLowerCase().includes(filter) ||
            item.feed.name.toLowerCase().includes(filter)
          )
        }
        return item.name.includes(filter)
      })
      .slice(0, 40)
  }, [customFeeds, favorites, recentSubreddits, subreddits, query])

  const uniqueRemoteResults = useMemo(() => {
    return remoteResults.filter((sub) => !localSubSet.has(sub.name.trim().toLowerCase()))
  }, [remoteResults, localSubSet])

  const matchingRecentThreads = useMemo(() => {
    if (!onOpenThread || recentThreads.length === 0) return []
    const needle = query.trim().toLowerCase()
    if (!needle) return recentThreads.slice(0, 6)
    const subNeedle = needle.replace(/^\/?r\//, '')
    return recentThreads
      .filter(
        (entry) =>
          entry.title.toLowerCase().includes(needle) ||
          (subNeedle.length > 0 && entry.subreddit.toLowerCase().includes(subNeedle))
      )
      .slice(0, 10)
  }, [onOpenThread, recentThreads, query])

  if (!mounted) return null

  const trimmedQuery = query.trim()

  const activateTarget = () => {
    if (!parsedTarget) return false
    if (parsedTarget.kind === 'thread' && onOpenThread) {
      onOpenThread(parsedTarget.permalink, 'Reddit Thread')
      return true
    }
    if (parsedTarget.kind === 'user' && onSelectUser) {
      onSelectUser(parsedTarget.username)
      return true
    }
    if (parsedTarget.kind === 'subreddit') {
      onSelectSubreddit(parsedTarget.subreddit)
      return true
    }
    return false
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!trimmedQuery) return
    if (scopedMatch) {
      onSearch(scopedMatch.query, scopedMatch.subreddit)
      return
    }
    if (activateTarget()) return
    if (/\s/.test(trimmedQuery)) {
      if (activeSubreddit) onSearch(trimmedQuery, activeSubreddit)
      else onSearch(trimmedQuery)
      return
    }
    const cleaned = trimmedQuery.replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
    if (/^[a-z0-9_]{2,40}$/i.test(cleaned)) {
      onSelectSubreddit(cleaned)
    } else {
      onSearch(trimmedQuery)
    }
  }

  return (
    <div
      className="mrga-modal-backdrop"
      data-state={state}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="mrga-modal"
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mrga-switcher-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-switcher-title">Quick Switcher</h2>
          <button
            type="button"
            className="mrga-icon-btn"
            aria-label="Close quick switcher"
            onClick={onClose}
          >
            <IconClose />
          </button>
        </div>

        <form className="mrga-modal-body" onSubmit={handleSubmit}>
          <div className="mrga-field">
            <label htmlFor="mrga-switcher-input">
              Jump to subreddit, u/user, post URL, or search
            </label>
            <input
              ref={inputRef}
              id="mrga-switcher-input"
              className="mrga-input"
              type="text"
              value={query}
              placeholder="r/programming, u/name, Reddit URL, or query"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          {parsedTarget &&
            ((parsedTarget.kind === 'thread' && onOpenThread) ||
              (parsedTarget.kind === 'user' && onSelectUser)) && (
              <button
                type="button"
                className="mrga-option-btn mrga-switcher-search-btn"
                onClick={() => void activateTarget()}
              >
                <span>
                  {parsedTarget.kind === 'thread'
                    ? `Open thread ${parsedTarget.permalink}`
                    : `Open profile u/${parsedTarget.username}`}
                </span>
                <span className="mrga-option-meta">
                  {parsedTarget.kind === 'thread' ? 'Thread' : 'User'}
                </span>
              </button>
            )}

          {items.length > 0 && (
            <ul className="mrga-option-list" aria-label="Matching subreddits">
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className="mrga-option-btn"
                    onClick={() =>
                      item.kind === 'custom'
                        ? onSelectCustomFeed?.(item.feed)
                        : onSelectSubreddit(item.name)
                    }
                  >
                    <span>{item.label}</span>
                    <span className="mrga-option-meta">{item.meta}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {searching && (
            <p className="mrga-field-help" role="status">
              Searching Reddit communities...
            </p>
          )}

          {uniqueRemoteResults.length > 0 && (
            <div className="mrga-switcher-section">
              <div className="mrga-switcher-section-label">More on Reddit</div>
              <ul className="mrga-option-list" aria-label="Reddit communities">
                {uniqueRemoteResults.map((sub) => (
                  <li key={`remote:${sub.name}`}>
                    <button
                      type="button"
                      className="mrga-option-btn"
                      onClick={() => onSelectSubreddit(sub.name)}
                    >
                      <span>r/{sub.name}</span>
                      <span className="mrga-option-meta">
                        {formatCompactScore(sub.subscribers)} members
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {scopedMatch && (
            <button
              type="button"
              className="mrga-option-btn mrga-switcher-search-btn"
              onClick={() => onSearch(scopedMatch.query, scopedMatch.subreddit)}
            >
              <span>
                Search in r/{scopedMatch.subreddit} for "{scopedMatch.query}"
              </span>
              <span className="mrga-option-meta">r/{scopedMatch.subreddit}</span>
            </button>
          )}

          {trimmedQuery && !parsedTarget && !scopedMatch && activeSubreddit ? (
            <>
              <button
                type="button"
                className="mrga-option-btn mrga-switcher-search-btn"
                onClick={() => onSearch(trimmedQuery, activeSubreddit)}
              >
                <span>
                  Search in r/{activeSubreddit} for "{trimmedQuery}"
                </span>
                <span className="mrga-option-meta">r/{activeSubreddit}</span>
              </button>
              <button
                type="button"
                className="mrga-option-btn"
                onClick={() => onSearch(trimmedQuery, null)}
              >
                <span>Search all of Reddit for "{trimmedQuery}"</span>
                <span className="mrga-option-meta">All Reddit</span>
              </button>
            </>
          ) : (
            trimmedQuery &&
            !parsedTarget &&
            !scopedMatch && (
              <button
                type="button"
                className="mrga-option-btn mrga-switcher-search-btn"
                onClick={() => onSearch(trimmedQuery)}
              >
                <span>Search posts for "{trimmedQuery}"</span>
                <span className="mrga-option-meta">Posts</span>
              </button>
            )
          )}

          {matchingRecentThreads.length > 0 && onOpenThread && (
            <div className="mrga-switcher-section">
              <div className="mrga-switcher-section-label">Recent threads</div>
              <ul className="mrga-option-list" aria-label="Recent threads">
                {matchingRecentThreads.map((entry) => (
                  <li key={`thread:${entry.permalink}`}>
                    <button
                      type="button"
                      className="mrga-option-btn"
                      onClick={() => onOpenThread(entry.permalink, entry.title)}
                    >
                      <span className="mrga-switcher-thread-title">{entry.title}</span>
                      <span className="mrga-option-meta">r/{entry.subreddit}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {items.length === 0 &&
            !searching &&
            uniqueRemoteResults.length === 0 &&
            matchingRecentThreads.length === 0 &&
            !parsedTarget &&
            !scopedMatch && (
            <p className="mrga-field-help">
              {trimmedQuery
                ? 'Press Enter to open this subreddit or search Reddit.'
                : 'Type a subreddit name, u/user, Reddit URL, or search query.'}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
