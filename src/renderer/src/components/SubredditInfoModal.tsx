import { useEffect, useState } from 'react'
import { formatBridgeError, formatCompactScore } from '@core/reddit-parser'
import type { SubredditAbout } from '@core/reddit-types'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'
import { MarkdownText } from './MarkdownText'

export interface SubredditInfoModalProps {
  open: boolean
  subreddit: string | null
  onFetchAbout: (subreddit: string) => Promise<SubredditAbout>
  onSelectFlair: (flair: string) => void
  onOpenLink: (url: string) => void
  onClose: () => void
}

export function SubredditInfoModal({
  open,
  subreddit,
  onFetchAbout,
  onSelectFlair,
  onOpenLink,
  onClose
}: SubredditInfoModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)
  const [about, setAbout] = useState<SubredditAbout | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !subreddit) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setAbout(null)
    onFetchAbout(subreddit)
      .then((res) => {
        if (!cancelled) {
          setAbout(res)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatBridgeError(err, 'Could not load community info.'))
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, subreddit, onFetchAbout])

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

  if (!mounted || !subreddit) return null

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
        aria-labelledby="mrga-sub-info-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-sub-info-title">r/{about?.name || subreddit}</h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close community info" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <div className="mrga-modal-body mrga-info-body">
          {loading ? (
            <p className="mrga-field-help mrga-loading-inline" role="status">
              <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
              <span>Loading community info...</span>
            </p>
          ) : error ? (
            <p className="mrga-form-error" role="alert">
              {error}
            </p>
          ) : about ? (
            <>
              <div className="mrga-info-stats">
                <div className="mrga-info-stat">
                  <strong>{formatCompactScore(about.subscribers)}</strong>
                  <span>members</span>
                </div>
                {about.activeUsers > 0 && (
                  <div className="mrga-info-stat">
                    <strong>{formatCompactScore(about.activeUsers)}</strong>
                    <span>online</span>
                  </div>
                )}
                {about.over18 && <span className="mrga-nsfw-tag">NSFW</span>}
              </div>

              {about.title && about.title !== `r/${about.name}` && (
                <p className="mrga-info-subtitle">{about.title}</p>
              )}

              {about.description && (
                <section className="mrga-info-section">
                  <h3>About</h3>
                  <MarkdownText text={about.description} onOpenExternal={onOpenLink} />
                </section>
              )}

              {about.flairs.length > 0 && (
                <section className="mrga-info-section">
                  <h3>Filter by flair</h3>
                  <div className="mrga-chip-group">
                    {about.flairs.map((flair) => (
                      <button
                        key={flair.id || flair.text}
                        type="button"
                        className="mrga-flair mrga-flair-btn"
                        onClick={() => {
                          onSelectFlair(flair.text)
                          onClose()
                        }}
                      >
                        {flair.text}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {about.rules.length > 0 && (
                <section className="mrga-info-section">
                  <h3>Rules</h3>
                  <ol className="mrga-rules-list">
                    {about.rules.map((rule, idx) => (
                      <li key={`${rule.shortName}-${idx}`} className="mrga-rule-item">
                        <strong>{rule.shortName}</strong>
                        {rule.description && (
                          <div className="mrga-rule-desc">
                            <MarkdownText text={rule.description} onOpenExternal={onOpenLink} />
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
