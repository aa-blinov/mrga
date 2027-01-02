import { memo, useEffect, useRef, useState } from 'react'
import { formatCompactScore, formatRelativeTime } from '@core/reddit-parser'
import type { RedditPost, UserProfileResult, UserProfileTab } from '@core/reddit-types'
import type { DensityMode } from '@core/settings-store'
import { IconArrowLeft, IconRefresh } from './Icons'
import { MarkdownText } from './MarkdownText'

export interface UserProfilePaneProps {
  username: string
  tab: UserProfileTab
  profile: UserProfileResult | null
  density: DensityMode
  fontScale?: number
  loading: boolean
  loadingMore: boolean
  error: string | null
  loadMoreError?: string | null
  activePostId: string | null
  backLabel?: string | null
  onGoBack?: () => void
  onChangeTab: (tab: UserProfileTab) => void
  onSelectPost: (post: RedditPost) => void
  onSelectSubreddit: (subreddit: string) => void
  onOpenThreadByPermalink: (permalink: string, title: string) => void
  onOpenLink: (url: string) => void
  onLoadMore: () => void
  onRetry: () => void
  onRefresh?: () => void
}

const PROFILE_TABS: Array<{ id: UserProfileTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'submitted', label: 'Posts' },
  { id: 'comments', label: 'Comments' }
]

export const UserProfilePane = memo(function UserProfilePane({
  username,
  tab,
  profile,
  density,
  fontScale = 1,
  loading,
  loadingMore,
  error,
  loadMoreError = null,
  activePostId,
  backLabel = null,
  onGoBack,
  onChangeTab,
  onSelectPost,
  onSelectSubreddit,
  onOpenThreadByPermalink,
  onOpenLink,
  onLoadMore,
  onRetry,
  onRefresh
}: UserProfilePaneProps) {
  const paneRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const loadMoreRef = useRef<HTMLDivElement>(null)
  const autoLoadLockRef = useRef(false)
  const [narrowHeader, setNarrowHeader] = useState(false)
  const items = profile?.items ?? []
  const hasMore = Boolean(profile?.after)
  const compactThreshold = (onGoBack ? 400 : 365) * Math.max(1, fontScale)

  useEffect(() => {
    const el = paneRef.current
    if (!el) return
    const updateWidth = (width: number) => {
      if (width <= 0) return
      setNarrowHeader(width < compactThreshold)
    }
    updateWidth(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) {
        updateWidth(entry.contentRect.width)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [compactThreshold])

  useEffect(() => {
    if (!loadingMore) {
      autoLoadLockRef.current = false
    }
  }, [loadingMore, items.length])

  useEffect(() => {
    if (!hasMore || loading || loadingMore || error || loadMoreError || items.length === 0) return
    const scrollEl = scrollRef.current
    const sentinel = loadMoreRef.current

    let scrollRafId: number | null = null
    const triggerIfNearBottom = () => {
      if (scrollRafId !== null || autoLoadLockRef.current) return
      scrollRafId = window.requestAnimationFrame(() => {
        scrollRafId = null
        if (autoLoadLockRef.current) return
        const container = scrollRef.current
        if (!container) return
        const remaining = container.scrollHeight - container.scrollTop - container.clientHeight
        if (remaining <= 960) {
          autoLoadLockRef.current = true
          onLoadMore()
        }
      })
    }

    let observer: IntersectionObserver | null = null
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting) && !autoLoadLockRef.current) {
            autoLoadLockRef.current = true
            onLoadMore()
          }
        },
        { root: scrollEl, rootMargin: '0px 0px 960px 0px' }
      )
      observer.observe(sentinel)
    }

    if (scrollEl) {
      scrollEl.addEventListener('scroll', triggerIfNearBottom, { passive: true })
    }

    return () => {
      observer?.disconnect()
      if (scrollRafId !== null) {
        window.cancelAnimationFrame(scrollRafId)
      }
      if (scrollEl) {
        scrollEl.removeEventListener('scroll', triggerIfNearBottom)
      }
    }
  }, [hasMore, loading, loadingMore, error, loadMoreError, items.length, onLoadMore])

  const headerTabs = (
    <div className="mrga-sort-tabs" role="group" aria-label="Profile tab">
      {PROFILE_TABS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className="mrga-sort-btn"
          aria-pressed={tab === opt.id}
          onClick={() => onChangeTab(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )

  return (
    <section
      ref={paneRef}
      className={`mrga-feed-pane density-${density}`}
      aria-label={`u/${username} profile`}
    >
      <div className="mrga-pane-header">
        <div className="mrga-pane-header-title-group">
          {onGoBack && (
            <button
              type="button"
              className="mrga-icon-btn mrga-pane-back-btn"
              aria-label={backLabel ? `Back to ${backLabel}` : 'Back'}
              data-tooltip={backLabel ? `Back to ${backLabel} (Cmd+[ / Alt+Left)` : 'Back'}
              data-tooltip-align="left"
              onClick={onGoBack}
            >
              <IconArrowLeft width={15} height={15} />
            </button>
          )}
          <h2 className="mrga-pane-title" title={`u/${profile?.username || username}`}>
            u/{profile?.username || username}
          </h2>
        </div>

        {(!narrowHeader || onRefresh) && (
          <div className="mrga-pane-header-controls">
            {!narrowHeader && headerTabs}
            {onRefresh && (
              <button
                type="button"
                className="mrga-icon-btn mrga-pane-refresh-btn"
                aria-label="Refresh feed"
                aria-busy={loading}
                data-tooltip="Refresh feed (Cmd/Ctrl+R)"
                data-tooltip-align="right"
                onClick={onRefresh}
              >
                <IconRefresh width={14} height={14} className={loading ? 'is-spinning' : undefined} />
              </button>
            )}
          </div>
        )}
      </div>

      {narrowHeader && <div className="mrga-subbar">{headerTabs}</div>}

      {profile && (profile.linkKarma > 0 || profile.commentKarma > 0 || profile.createdUtc > 0) && (
        <div className="mrga-profile-stats">
          <span>
            <strong>{formatCompactScore(profile.linkKarma)}</strong> post karma
          </span>
          <span className="mrga-meta-sep" aria-hidden="true">
            -
          </span>
          <span>
            <strong>{formatCompactScore(profile.commentKarma)}</strong> comment karma
          </span>
          {profile.createdUtc > 0 && (
            <>
              <span className="mrga-meta-sep" aria-hidden="true">
                -
              </span>
              <span>joined {formatRelativeTime(profile.createdUtc)}</span>
            </>
          )}
        </div>
      )}

      <div className="mrga-feed-scroll" ref={scrollRef} tabIndex={-1}>
        {loading ? (
          <div className="mrga-inline-state" role="status">
            <span className="mrga-spinner" aria-hidden="true" />
            <p>Loading profile u/{username}...</p>
          </div>
        ) : error ? (
          <div className="mrga-inline-state" role="alert">
            <p>{error}</p>
            <button type="button" className="mrga-btn mrga-btn-accent" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="mrga-inline-state">
            <p>No items found for u/{username}.</p>
          </div>
        ) : (
          <ul className="mrga-post-list">
            {items.map((entry) => {
              if (entry.kind === 'post') {
                const post = entry.post
                return (
                  <li
                    key={`post-${post.id}`}
                    className={`mrga-post-row mrga-profile-row${activePostId === post.id ? ' is-active' : ''}`}
                    onClick={(event) => {
                      if (event.defaultPrevented) return
                      if (window.getSelection?.()?.toString().trim()) return
                      if ((event.target as HTMLElement | null)?.closest('button, a')) return
                      onSelectPost(post)
                    }}
                  >
                    <div className="mrga-post-main">
                      <button
                        type="button"
                        className="mrga-post-title-btn"
                        onClick={() => onSelectPost(post)}
                      >
                        {post.title}
                      </button>
                      <div className="mrga-post-meta">
                        <button
                          type="button"
                          className="mrga-post-sub-btn"
                          onClick={() => onSelectSubreddit(post.subreddit)}
                        >
                          r/{post.subreddit}
                        </button>
                        <span className="mrga-meta-sep" aria-hidden="true">
                          -
                        </span>
                        <span>{formatCompactScore(post.score)} pts</span>
                        <span className="mrga-meta-sep" aria-hidden="true">
                          -
                        </span>
                        <span>{post.numComments} comments</span>
                        {post.createdUtc > 0 && (
                          <>
                            <span className="mrga-meta-sep" aria-hidden="true">
                              -
                            </span>
                            <span>{formatRelativeTime(post.createdUtc)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                )
              }

              const c = entry.comment
              return (
                <li key={`comment-${c.id}`} className="mrga-inbox-row mrga-profile-comment">
                  <div className="mrga-inbox-meta">
                    <button
                      type="button"
                      className="mrga-post-sub-btn"
                      onClick={() => onSelectSubreddit(c.subreddit)}
                    >
                      r/{c.subreddit}
                    </button>
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
                    <span>{formatCompactScore(c.score)} pts</span>
                    {c.createdUtc > 0 && (
                      <>
                        <span className="mrga-meta-sep" aria-hidden="true">
                          -
                        </span>
                        <span>{formatRelativeTime(c.createdUtc)}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    className="mrga-profile-comment-title"
                    onClick={() => onOpenThreadByPermalink(c.linkPermalink, c.linkTitle)}
                  >
                    {c.linkTitle}
                  </button>
                  <div className="mrga-inbox-body">
                    <MarkdownText text={c.body} onOpenExternal={onOpenLink} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {profile?.after && !loading && !error && (
          <div className="mrga-load-more" ref={loadMoreRef}>
            {loadMoreError ? (
              <div className="mrga-load-more-error" role="alert">
                <span>{loadMoreError}</span>
                <button
                  type="button"
                  className="mrga-btn"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  Retry
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="mrga-btn"
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore ? (
                  <span className="mrga-loading-inline">
                    <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                    <span>Loading more...</span>
                  </span>
                ) : (
                  'Load more'
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
})
