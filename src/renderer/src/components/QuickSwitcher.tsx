import { useEffect, useMemo, useRef, useState } from 'react'
import type { RedditCustomFeed } from '@core/reddit-types'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface QuickSwitcherProps {
  open: boolean
  favorites: string[]
  subreddits: string[]
  customFeeds?: RedditCustomFeed[]
  recentSubreddits: string[]
  onSelectSubreddit: (subreddit: string) => void
  onSelectCustomFeed?: (feed: RedditCustomFeed) => void
  onSearch: (query: string) => void
  onClose: () => void
}

type SwitcherItem =
  | { kind: 'subreddit'; key: string; label: string; name: string; meta: string }
  | { kind: 'custom'; key: string; label: string; feed: RedditCustomFeed; meta: string }

export function QuickSwitcher({
  open,
  favorites,
  subreddits,
  customFeeds = [],
  recentSubreddits,
  onSelectSubreddit,
  onSelectCustomFeed,
  onSearch,
  onClose
}: QuickSwitcherProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const { mounted, state } = useAnimatedPresence(open, 160)

  useEffect(() => {
    if (!open) return
    setQuery('')
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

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

  if (!mounted) return null

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    if (/\s/.test(trimmed)) {
      onSearch(trimmed)
      return
    }
    const cleaned = trimmed.replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '').toLowerCase()
    if (cleaned) {
      onSelectSubreddit(cleaned)
    } else {
      onSearch(trimmed)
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
          <button type="button" className="mrga-icon-btn" aria-label="Close quick switcher" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <form className="mrga-modal-body" onSubmit={handleSubmit}>
          <div className="mrga-field">
            <label htmlFor="mrga-switcher-input">Jump to subreddit or search Reddit</label>
            <input
              ref={inputRef}
              id="mrga-switcher-input"
              className="mrga-input"
              type="text"
              value={query}
              placeholder="r/programming or search query"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          {items.length > 0 ? (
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
          ) : (
            <p className="mrga-field-help">
              {query.trim()
                ? 'Press Enter to open this subreddit or search Reddit.'
                : 'Type a subreddit name or search query and press Enter.'}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
