import type { CSSProperties } from 'react'
import type { ActiveThreadState } from '@shared/ipc'
import { IconArrowLeft, IconClose, IconExpand, IconExternal, IconGlobe } from './Icons'

export interface DetailPaneProps {
  style: CSSProperties
  thread: ActiveThreadState
  isNarrow: boolean
  focusMode: boolean
  onToggleFocusMode: () => void
  onOpenExternal: (url: string) => void
  onOpenModern: (url: string) => void
  onCloseThread: () => void
  onRetryThread: () => void
}

export function DetailPane({
  style,
  thread,
  isNarrow,
  focusMode,
  onToggleFocusMode,
  onOpenExternal,
  onOpenModern,
  onCloseThread,
  onRetryThread
}: DetailPaneProps) {
  const hasUrl = Boolean(thread.url)

  return (
    <>
      <div className="mrga-detail-header" style={style}>
        {isNarrow && hasUrl && (
          <button
            type="button"
            className="mrga-icon-btn"
            aria-label="Back to feed"
            title="Back to feed"
            onClick={onCloseThread}
          >
            <IconArrowLeft />
          </button>
        )}

        <h2 className="mrga-detail-title">{thread.title || 'Reader'}</h2>

        <div className="mrga-detail-actions">
          {hasUrl && (
            <>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label={focusMode ? 'Exit reading focus mode' : 'Expand reading pane'}
                aria-pressed={focusMode}
                title="Expand reading pane (Cmd/Ctrl+\)"
                onClick={onToggleFocusMode}
              >
                <IconExpand />
              </button>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label="Open in New Reddit"
                title="Open in New Reddit"
                onClick={() => thread.url && onOpenModern(thread.url)}
              >
                <IconGlobe />
              </button>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label="Open in browser"
                title="Open in system browser"
                onClick={() => thread.url && onOpenExternal(thread.url)}
              >
                <IconExternal />
              </button>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label="Close thread"
                title="Close thread (Esc)"
                onClick={onCloseThread}
              >
                <IconClose />
              </button>
            </>
          )}
        </div>
      </div>

      {thread.status === 'empty' && (
        <div className="mrga-detail-state" style={style}>
          <div className="mrga-state-card">
            <h2>Select a post to read</h2>
            <p>
              Click any title or comment link in the feed to open the discussion here while keeping
              your scroll position intact.
            </p>
            <p className="mrga-field-help">
              Keyboard: use J and K to move, Enter or O to open, and ? for all shortcuts.
            </p>
          </div>
        </div>
      )}

      {thread.status === 'loading' && (
        <div className="mrga-detail-state" style={style} role="status" aria-live="polite">
          <div className="mrga-state-card">
            <h2>Loading thread</h2>
            <p>{thread.title || 'Fetching discussion from old.reddit.com...'}</p>
          </div>
        </div>
      )}

      {thread.status === 'error' && (
        <div className="mrga-detail-state" style={style} role="alert">
          <div className="mrga-state-card">
            <h2>Could not load thread</h2>
            <p>{thread.errorMessage || 'An unexpected network error occurred.'}</p>
            <div className="mrga-state-actions">
              {thread.url && (
                <button
                  type="button"
                  className="mrga-btn"
                  onClick={() => thread.url && onOpenExternal(thread.url)}
                >
                  Open in browser
                </button>
              )}
              <button type="button" className="mrga-btn mrga-btn-accent" onClick={onRetryThread}>
                Retry
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
