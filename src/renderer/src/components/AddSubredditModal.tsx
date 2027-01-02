import { useEffect, useRef, useState } from 'react'
import { formatCompactScore } from '@core/reddit-parser'
import type { SubredditSuggestion } from '@core/reddit-types'
import { normalizeSubredditName } from '@core/settings-store'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface AddSubredditModalProps {
  open: boolean
  subscribedSubreddits: string[]
  onSearch: (query: string) => Promise<SubredditSuggestion[]>
  onSubscribe: (subreddit: string, subscribe: boolean) => Promise<{ ok: boolean; error?: string }>
  onOpenSubreddit: (subreddit: string) => void
  onClose: () => void
}

export function AddSubredditModal({
  open,
  subscribedSubreddits,
  onSearch,
  onSubscribe,
  onOpenSubreddit,
  onClose
}: AddSubredditModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SubredditSuggestion[]>([])
  const [searching, setSearching] = useState(false)
  const [busySub, setBusySub] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const searchSeqRef = useRef(0)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setResults([])
    setSearching(false)
    setBusySub(null)
    setError(null)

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

  useEffect(() => {
    if (!open) return
    const q = query.trim().replace(/^\/?r\//i, '')
    if (!q) {
      searchSeqRef.current += 1
      setResults([])
      setSearching(false)
      return
    }
    const seq = ++searchSeqRef.current
    setSearching(true)
    const timer = window.setTimeout(() => {
      onSearch(q)
        .then((items) => {
          if (seq === searchSeqRef.current) {
            setResults(items)
            setSearching(false)
          }
        })
        .catch(() => {
          if (seq === searchSeqRef.current) {
            setResults([])
            setSearching(false)
          }
        })
    }, 180)
    return () => window.clearTimeout(timer)
  }, [open, query, onSearch])

  if (!mounted) return null

  const subSet = new Set(subscribedSubreddits.map((s) => s.toLowerCase()))

  const handleToggle = async (sub: string, subscribe: boolean) => {
    setBusySub(sub)
    setError(null)
    try {
      const res = await onSubscribe(sub, subscribe)
      if (!res.ok) setError(res.error || 'Could not update subscription.')
    } catch {
      setError('Could not update subscription.')
    } finally {
      setBusySub(null)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const clean = normalizeSubredditName(query)
    if (!clean) return
    setBusySub(clean)
    setError(null)
    try {
      const res = await onSubscribe(clean, true)
      if (res.ok) {
        onOpenSubreddit(clean)
        onClose()
      } else {
        setError(res.error || 'Could not subscribe to subreddit.')
      }
    } catch {
      setError('Could not subscribe to subreddit.')
    } finally {
      setBusySub(null)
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
        aria-labelledby="mrga-add-sub-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-add-sub-title">Add Subreddit</h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close modal" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <form className="mrga-modal-body" onSubmit={handleSubmit}>
          <div className="mrga-field">
            <label htmlFor="mrga-add-sub-input">Subreddit name or search</label>
            <div className="mrga-inline-form">
              <input
                ref={inputRef}
                id="mrga-add-sub-input"
                className="mrga-input"
                type="text"
                value={query}
                placeholder="r/programming"
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                type="submit"
                className="mrga-btn mrga-btn-accent"
                disabled={busySub !== null || !normalizeSubredditName(query)}
              >
                Subscribe
              </button>
            </div>
          </div>

          {error && <p className="mrga-form-error">{error}</p>}

          {searching && <p className="mrga-field-help">Searching Reddit...</p>}

          {results.length > 0 && (
            <ul className="mrga-option-list" aria-label="Subreddit search results">
              {results.map((item) => {
                const isJoined = subSet.has(item.name.toLowerCase())
                return (
                  <li key={item.name} className="mrga-sub-chip-row">
                    <button
                      type="button"
                      className="mrga-option-btn"
                      onClick={() => {
                        onOpenSubreddit(item.name)
                        onClose()
                      }}
                    >
                      <span>r/{item.name}</span>
                      <span className="mrga-option-meta">
                        {formatCompactScore(item.subscribers)} members
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`mrga-btn mrga-btn-sm${isJoined ? '' : ' mrga-btn-accent'}`}
                      aria-label={
                        isJoined ? `Unsubscribe from r/${item.name}` : `Subscribe to r/${item.name}`
                      }
                      disabled={busySub === item.name}
                      onClick={() => void handleToggle(item.name, !isJoined)}
                    >
                      {isJoined ? 'Joined' : 'Join'}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {!searching && !query.trim() && (
            <p className="mrga-field-help">
              Type a subreddit name to search Reddit and subscribe, or press Enter to join directly.
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
