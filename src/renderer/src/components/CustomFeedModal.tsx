import { useEffect, useState } from 'react'
import type { RedditCustomFeed } from '@core/reddit-types'
import { normalizeSubredditName } from '@core/settings-store'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose, IconTrash } from './Icons'

export interface CustomFeedModalProps {
  open: boolean
  feed: RedditCustomFeed | null
  onCreate: (
    displayName: string,
    subreddits: string[]
  ) => Promise<{ ok: boolean; error?: string }>
  onRename: (
    path: string,
    displayName: string,
    subreddits: string[]
  ) => Promise<{ ok: boolean; error?: string }>
  onAddSubreddit: (path: string, subreddit: string) => Promise<{ ok: boolean; error?: string }>
  onRemoveSubreddit: (path: string, subreddit: string) => Promise<{ ok: boolean; error?: string }>
  onDelete: (path: string) => Promise<{ ok: boolean; error?: string }>
  onClose: () => void
}

function parseSubredditInput(raw: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(/[,\s]+/)) {
    const clean = normalizeSubredditName(part)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    result.push(clean)
  }
  return result
}

export function CustomFeedModal({
  open,
  feed,
  onCreate,
  onRename,
  onAddSubreddit,
  onRemoveSubreddit,
  onDelete,
  onClose
}: CustomFeedModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)
  const [name, setName] = useState('')
  const [initialSubs, setInitialSubs] = useState('')
  const [newSub, setNewSub] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(feed?.displayName ?? '')
    setInitialSubs('')
    setNewSub('')
    setConfirmDelete(false)
    setError(null)
    setBusy(false)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, feed?.path, onClose])

  if (!mounted) return null

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('Feed name is required.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await onCreate(name.trim(), parseSubredditInput(initialSubs))
      if (res.ok) onClose()
      else setError(res.error || 'Could not create custom feed.')
    } catch {
      setError('Could not create custom feed.')
    } finally {
      setBusy(false)
    }
  }

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!feed) return
    if (!name.trim()) {
      setError('Feed name is required.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await onRename(feed.path, name.trim(), feed.subreddits)
      if (!res.ok) setError(res.error || 'Could not save feed name.')
    } catch {
      setError('Could not save feed name.')
    } finally {
      setBusy(false)
    }
  }

  const handleAddSub = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!feed) return
    const clean = normalizeSubredditName(newSub)
    if (!clean) return
    setBusy(true)
    setError(null)
    try {
      const res = await onAddSubreddit(feed.path, clean)
      if (res.ok) setNewSub('')
      else setError(res.error || 'Could not add subreddit.')
    } catch {
      setError('Could not add subreddit.')
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveSub = async (sub: string) => {
    if (!feed) return
    setBusy(true)
    setError(null)
    try {
      const res = await onRemoveSubreddit(feed.path, sub)
      if (!res.ok) setError(res.error || 'Could not remove subreddit.')
    } catch {
      setError('Could not remove subreddit.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!feed) return
    setBusy(true)
    setError(null)
    try {
      const res = await onDelete(feed.path)
      if (res.ok) onClose()
      else setError(res.error || 'Could not delete custom feed.')
    } catch {
      setError('Could not delete custom feed.')
    } finally {
      setBusy(false)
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
        aria-labelledby="mrga-custom-feed-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-custom-feed-title">
            {feed ? `Manage ${feed.displayName}` : 'Create Custom Feed'}
          </h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close modal" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <div className="mrga-modal-body">
          {!feed ? (
            <form className="mrga-field" onSubmit={handleCreate}>
              <label htmlFor="mrga-cf-name">Feed name</label>
              <input
                id="mrga-cf-name"
                className="mrga-input"
                type="text"
                value={name}
                placeholder="Tech News"
                onChange={(event) => setName(event.target.value)}
              />

              <label htmlFor="mrga-cf-subs" style={{ marginTop: 6 }}>
                Subreddits (comma separated)
              </label>
              <input
                id="mrga-cf-subs"
                className="mrga-input"
                type="text"
                value={initialSubs}
                placeholder="r/rust, programming, LocalLLaMA"
                onChange={(event) => setInitialSubs(event.target.value)}
              />

              {error && <p className="mrga-form-error">{error}</p>}

              <div className="mrga-state-actions">
                <button type="button" className="mrga-btn" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mrga-btn mrga-btn-accent"
                  disabled={busy || !name.trim()}
                >
                  Create feed
                </button>
              </div>
            </form>
          ) : (
            <>
              <form className="mrga-field" onSubmit={handleRename}>
                <label htmlFor="mrga-cf-name">Feed name</label>
                <div className="mrga-inline-form">
                  <input
                    id="mrga-cf-name"
                    className="mrga-input"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <button type="submit" className="mrga-btn" disabled={busy || !name.trim()}>
                    Save name
                  </button>
                </div>
              </form>

              <form className="mrga-field" onSubmit={handleAddSub}>
                <label htmlFor="mrga-cf-add-sub">Add subreddit</label>
                <div className="mrga-inline-form">
                  <input
                    id="mrga-cf-add-sub"
                    className="mrga-input"
                    type="text"
                    value={newSub}
                    placeholder="r/programming"
                    onChange={(event) => setNewSub(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-accent"
                    disabled={busy || !newSub.trim()}
                  >
                    Add
                  </button>
                </div>
              </form>

              <div className="mrga-field">
                <span className="mrga-field-label">Subreddits ({feed.subreddits.length})</span>
                {feed.subreddits.length === 0 ? (
                  <p className="mrga-field-help">No subreddits in this feed yet.</p>
                ) : (
                  <ul className="mrga-sub-chip-list">
                    {feed.subreddits.map((sub) => (
                      <li key={sub} className="mrga-sub-chip-row">
                        <span>r/{sub}</span>
                        <button
                          type="button"
                          className="mrga-icon-btn"
                          aria-label={`Remove r/${sub}`}
                          disabled={busy}
                          onClick={() => void handleRemoveSub(sub)}
                        >
                          <IconClose width={13} height={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {error && <p className="mrga-form-error">{error}</p>}

              <div className="mrga-state-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                {!confirmDelete ? (
                  <button
                    type="button"
                    className="mrga-btn mrga-btn-danger"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <IconTrash width={14} height={14} />
                    <span>Delete feed</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="mrga-btn"
                      disabled={busy}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="mrga-btn mrga-btn-danger"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                    >
                      Confirm delete
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
