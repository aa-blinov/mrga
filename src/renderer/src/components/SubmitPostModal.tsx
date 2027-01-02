import { useEffect, useState } from 'react'
import type {
  SubmitPostParams,
  SubmitPostResult,
  SubredditAbout,
  SubredditFlair
} from '@core/reddit-types'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'
import { MarkdownText } from './MarkdownText'

export interface SubmitPostModalProps {
  open: boolean
  defaultSubreddit?: string | null
  onFetchAbout?: (subreddit: string) => Promise<SubredditAbout>
  onSubmit: (params: SubmitPostParams) => Promise<SubmitPostResult>
  onOpenLink: (url: string) => void
  onClose: () => void
}

export function SubmitPostModal({
  open,
  defaultSubreddit,
  onFetchAbout,
  onSubmit,
  onOpenLink,
  onClose
}: SubmitPostModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)
  const [subreddit, setSubreddit] = useState('')
  const [kind, setKind] = useState<'self' | 'link'>('self')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState(false)
  const [flairs, setFlairs] = useState<SubredditFlair[]>([])
  const [flairId, setFlairId] = useState('')
  const [nsfw, setNsfw] = useState(false)
  const [spoiler, setSpoiler] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSubreddit(defaultSubreddit || '')
    setKind('self')
    setTitle('')
    setText('')
    setUrl('')
    setPreview(false)
    setFlairId('')
    setNsfw(false)
    setSpoiler(false)
    setError(null)
    setSubmitting(false)
  }, [open, defaultSubreddit])

  useEffect(() => {
    if (!open || !onFetchAbout) return
    const clean = subreddit.trim().replace(/^\/?r\//i, '').replace(/^\/+|\/+$/g, '')
    if (clean.length < 2) {
      setFlairs([])
      setFlairId('')
      return
    }
    setFlairId('')
    let cancelled = false
    const normalizedDefault = (defaultSubreddit || '')
      .trim()
      .replace(/^\/?r\//i, '')
      .replace(/^\/+|\/+$/g, '')
    const loadFlairs = () => {
      onFetchAbout(clean)
        .then((about) => {
          if (!cancelled) setFlairs(about.flairs)
        })
        .catch(() => {
          if (!cancelled) setFlairs([])
        })
    }
    if (normalizedDefault && clean.toLowerCase() === normalizedDefault.toLowerCase()) {
      loadFlairs()
      return () => {
        cancelled = true
      }
    }
    const timer = window.setTimeout(loadFlairs, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, subreddit, defaultSubreddit, onFetchAbout])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  if (!mounted) return null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!subreddit.trim() || !title.trim()) {
      setError('Subreddit and title are required.')
      return
    }
    if (kind === 'link' && !url.trim()) {
      setError('URL is required for link posts.')
      return
    }
    setSubmitting(true)
    setError(null)
    const selectedFlair = flairs.find((f) => f.id === flairId)
    try {
      const res = await onSubmit({
        subreddit: subreddit.trim(),
        kind,
        title: title.trim(),
        text: kind === 'self' ? text : undefined,
        url: kind === 'link' ? url.trim() : undefined,
        flairId: selectedFlair?.id || undefined,
        flairText: selectedFlair?.text || undefined,
        nsfw,
        spoiler
      })
      if (res.ok) {
        onClose()
      } else {
        setError(res.error || 'Could not submit post.')
      }
    } catch {
      setError('Could not submit post.')
    } finally {
      setSubmitting(false)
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
        className="mrga-modal mrga-modal-wide"
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mrga-submit-post-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-submit-post-title">New Post</h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close new post" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <form className="mrga-modal-body" onSubmit={handleSubmit}>
          <div className="mrga-field">
            <label htmlFor="mrga-post-sub">Subreddit</label>
            <input
              id="mrga-post-sub"
              className="mrga-input"
              type="text"
              placeholder="programming"
              value={subreddit}
              onChange={(event) => setSubreddit(event.target.value)}
            />
          </div>

          <div className="mrga-segmented" role="group" aria-label="Post type">
            <button
              type="button"
              className="mrga-segmented-btn"
              aria-pressed={kind === 'self'}
              onClick={() => setKind('self')}
            >
              Text
            </button>
            <button
              type="button"
              className="mrga-segmented-btn"
              aria-pressed={kind === 'link'}
              onClick={() => setKind('link')}
            >
              Link
            </button>
          </div>

          <div className="mrga-field">
            <label htmlFor="mrga-post-title">Title</label>
            <input
              id="mrga-post-title"
              className="mrga-input"
              type="text"
              placeholder="Write a clear title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          {kind === 'self' ? (
            <div className="mrga-field">
              <div className="mrga-compose-bar">
                <label htmlFor="mrga-post-body">Body (Markdown)</label>
                <div className="mrga-segmented" role="group" aria-label="Body mode">
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={!preview}
                    onClick={() => setPreview(false)}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={preview}
                    onClick={() => setPreview(true)}
                  >
                    Preview
                  </button>
                </div>
              </div>
              {preview ? (
                <div className="mrga-md-preview">
                  {text.trim() ? (
                    <MarkdownText text={text} onOpenExternal={onOpenLink} />
                  ) : (
                    <span className="mrga-field-help">Nothing to preview yet.</span>
                  )}
                </div>
              ) : (
                <textarea
                  id="mrga-post-body"
                  className="mrga-textarea"
                  rows={6}
                  placeholder="Optional text..."
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
              )}
            </div>
          ) : (
            <div className="mrga-field">
              <label htmlFor="mrga-post-url">URL</label>
              <input
                id="mrga-post-url"
                className="mrga-input"
                type="url"
                placeholder="https://example.com"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </div>
          )}

          {flairs.length > 0 && (
            <div className="mrga-field">
              <label htmlFor="mrga-post-flair">Flair (optional)</label>
              <select
                id="mrga-post-flair"
                className="mrga-input"
                value={flairId}
                onChange={(event) => setFlairId(event.target.value)}
              >
                <option value="">None</option>
                {flairs.map((flair) => (
                  <option key={flair.id || flair.text} value={flair.id}>
                    {flair.text}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mrga-checkbox-row">
            <label className="mrga-checkbox-label">
              <input
                type="checkbox"
                checked={nsfw}
                onChange={(event) => setNsfw(event.target.checked)}
              />
              <span>NSFW</span>
            </label>
            <label className="mrga-checkbox-label">
              <input
                type="checkbox"
                checked={spoiler}
                onChange={(event) => setSpoiler(event.target.checked)}
              />
              <span>Spoiler</span>
            </label>
          </div>

          {error && (
            <p className="mrga-form-error" role="alert">
              {error}
            </p>
          )}

          <div className="mrga-state-actions">
            <button type="button" className="mrga-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="mrga-btn mrga-btn-accent"
              disabled={submitting || !subreddit.trim() || !title.trim()}
            >
              {submitting ? 'Submitting...' : 'Submit post'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
