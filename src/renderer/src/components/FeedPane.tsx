import { Fragment, memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatCompactScore, formatRelativeTime, isExternalDomain } from '@core/reddit-parser'
import type {
  FeedSort,
  FeedTimeRange,
  InboxFilter,
  RedditInboxItem,
  RedditPost
} from '@core/reddit-types'
import type { DensityMode } from '@core/settings-store'
import { IconArrowLeft, IconClose, IconEyeOff, IconInfo, IconRefresh, IconSquarePen } from './Icons'
import { MarkdownText } from './MarkdownText'

const noopExternal = () => undefined

export interface FeedPaneProps {
  sourceTitle: string
  items: RedditPost[]
  inboxItems: RedditInboxItem[]
  isInbox: boolean
  isSearch?: boolean
  sort: FeedSort
  timeRange?: FeedTimeRange
  activeFlair?: string | null
  showSortBar: boolean
  density: DensityMode
  blurNsfw?: boolean
  blurSpoilers?: boolean
  readPostIds?: Set<string>
  loading: boolean
  loadingMore: boolean
  error: string | null
  activePostId: string | null
  activeInboxId?: string | null
  selectedPostId: string | null
  hasMore: boolean
  onChangeSort: (sort: FeedSort) => void
  onChangeTimeRange?: (range: FeedTimeRange) => void
  onSelectFlair?: (flair: string | null) => void
  onSelectPost: (post: RedditPost) => void
  onSelectSubreddit: (subreddit: string) => void
  onSelectUser?: (username: string) => void
  onVote: (post: RedditPost, dir: 1 | 0 | -1) => void
  onHidePost?: (post: RedditPost) => void
  onLoadMore: () => void
  onRetry: () => void
  onOpenInboxContext: (item: RedditInboxItem) => void
  onOpenNotifications?: () => void
  onOpenExternal?: (url: string) => void
  inboxFilter?: InboxFilter
  inboxUnreadCount?: number
  onChangeInboxFilter?: (filter: InboxFilter) => void
  onMarkInboxItemRead?: (item: RedditInboxItem) => void
  onMarkAllInboxRead?: () => void
  onManageCustomFeed?: () => void
  onOpenSubredditInfo?: () => void
  onOpenNewPost?: () => void
  onRefresh?: () => void
  subscriptionState?: { subreddit: string; subscribed: boolean; busy?: boolean } | null
  onToggleSubscription?: (subreddit: string, subscribe: boolean) => void
  backLabel?: string | null
  onGoBack?: () => void
}

const SORT_OPTIONS: Array<{ id: FeedSort; label: string }> = [
  { id: 'best', label: 'Best' },
  { id: 'hot', label: 'Hot' },
  { id: 'new', label: 'New' },
  { id: 'top', label: 'Top' }
]

const TIME_RANGE_OPTIONS: Array<{ id: FeedTimeRange; label: string }> = [
  { id: 'hour', label: 'Hour' },
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All' }
]

function FeedThumbnail({
  src,
  title,
  blurred,
  onClick
}: {
  src: string
  title: string
  blurred: boolean
  onClick: () => void
}) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (failed) return null

  return (
    <button
      type="button"
      className={`mrga-post-thumb-btn${blurred ? ' is-blurred' : ''}`}
      aria-label={`Preview ${title}`}
      onClick={onClick}
    >
      <img
        src={src}
        alt=""
        width={60}
        height={60}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="mrga-post-thumb"
        onError={() => setFailed(true)}
      />
    </button>
  )
}

const FeedPostRow = memo(function FeedPostRow({
  post,
  density,
  isActive,
  isSelected,
  isRead,
  blurNsfw,
  blurSpoilers,
  onSelectPost,
  onSelectSubreddit,
  onSelectUser,
  onSelectFlair,
  onHidePost,
  onVote
}: {
  post: RedditPost
  density: DensityMode
  isActive: boolean
  isSelected: boolean
  isRead: boolean
  blurNsfw: boolean
  blurSpoilers: boolean
  onSelectPost: (post: RedditPost) => void
  onSelectSubreddit: (subreddit: string) => void
  onSelectUser?: (username: string) => void
  onSelectFlair?: (flair: string | null) => void
  onHidePost?: (post: RedditPost) => void
  onVote: (post: RedditPost, dir: 1 | 0 | -1) => void
}) {
  const rowClass = `mrga-post-row${isActive ? ' is-active' : ''}${isSelected ? ' is-kb-selected' : ''}${isRead ? ' is-read' : ''}`
  const thumbBlurred = (post.over18 && blurNsfw) || (post.spoiler && blurSpoilers)
  return (
    <li className={rowClass} data-post-id={post.id}>
      <div className="mrga-vote-col">
        <button
          type="button"
          className={`mrga-vote-btn${post.likes === true ? ' is-up' : ''}`}
          aria-label={`Upvote ${post.title}`}
          aria-pressed={post.likes === true}
          onClick={() => onVote(post, post.likes === true ? 0 : 1)}
        >
          <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true">
            <path d="M5 0.5 9.5 7.5H0.5Z" fill="currentColor" />
          </svg>
        </button>
        <span
          className={`mrga-vote-score${
            post.likes === true ? ' is-up' : post.likes === false ? ' is-down' : ''
          }`}
        >
          {formatCompactScore(post.score)}
        </span>
        <button
          type="button"
          className={`mrga-vote-btn${post.likes === false ? ' is-down' : ''}`}
          aria-label={`Downvote ${post.title}`}
          aria-pressed={post.likes === false}
          onClick={() => onVote(post, post.likes === false ? 0 : -1)}
        >
          <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true">
            <path d="M5 7.5 0.5 0.5H9.5Z" fill="currentColor" />
          </svg>
        </button>
      </div>

      <div className="mrga-post-main">
        <button
          type="button"
          className="mrga-post-title-btn"
          onClick={() => onSelectPost(post)}
        >
          {post.title}
        </button>

        <div className="mrga-post-meta">
          {(() => {
            const metaParts: ReactNode[] = []
            if (post.subreddit) {
              metaParts.push(
                <button
                  key="sub"
                  type="button"
                  className="mrga-post-sub-btn"
                  onClick={() => onSelectSubreddit(post.subreddit)}
                >
                  r/{post.subreddit}
                </button>
              )
            }
            if (density === 'cozy' && post.author && post.author !== '[deleted]') {
              metaParts.push(
                onSelectUser ? (
                  <button
                    key="author"
                    type="button"
                    className="mrga-meta-link-btn"
                    onClick={() => onSelectUser(post.author)}
                  >
                    u/{post.author}
                  </button>
                ) : (
                  <span key="author">u/{post.author}</span>
                )
              )
            }
            if (post.createdUtc > 0) {
              metaParts.push(
                <span key="age">{formatRelativeTime(post.createdUtc)}</span>
              )
            }
            if (post.domain && isExternalDomain(post.domain)) {
              metaParts.push(<span key="domain">{post.domain}</span>)
            }
            metaParts.push(
              <span key="comments">{post.numComments} comments</span>
            )
            return metaParts.map((part, idx) => (
              <Fragment key={idx}>
                {idx > 0 && (
                  <span className="mrga-meta-sep" aria-hidden="true">
                    ·
                  </span>
                )}
                {part}
              </Fragment>
            ))
          })()}
          {post.flairText &&
            (onSelectFlair ? (
              <button
                type="button"
                className="mrga-flair mrga-flair-btn"
                title={`Filter by ${post.flairText}`}
                onClick={() => onSelectFlair(post.flairText)}
              >
                {post.flairText}
              </button>
            ) : (
              <span className="mrga-flair">{post.flairText}</span>
            ))}
          {post.over18 && <span className="mrga-nsfw-tag">NSFW</span>}
          {post.spoiler && <span className="mrga-spoiler-tag">Spoiler</span>}
        </div>
      </div>

      {post.thumbnailUrl && (
        <FeedThumbnail
          src={post.thumbnailUrl}
          title={post.title}
          blurred={thumbBlurred}
          onClick={() => onSelectPost(post)}
        />
      )}

      {onHidePost && (
        <button
          type="button"
          className="mrga-post-hide-btn"
          aria-label={`Hide ${post.title}`}
          title="Hide post (H)"
          onClick={() => onHidePost(post)}
        >
          <IconEyeOff width={12} height={12} />
        </button>
      )}
    </li>
  )
})

export function FeedPane({
  sourceTitle,
  items,
  inboxItems,
  isInbox,
  isSearch = false,
  sort,
  timeRange = 'week',
  activeFlair = null,
  showSortBar,
  density,
  blurNsfw = true,
  blurSpoilers = true,
  readPostIds,
  loading,
  loadingMore,
  error,
  activePostId,
  activeInboxId = null,
  selectedPostId,
  hasMore,
  onChangeSort,
  onChangeTimeRange,
  onSelectFlair,
  onSelectPost,
  onSelectSubreddit,
  onSelectUser,
  onVote,
  onHidePost,
  onLoadMore,
  onRetry,
  onOpenInboxContext,
  onOpenNotifications,
  onOpenExternal,
  inboxFilter = 'all',
  inboxUnreadCount = 0,
  onChangeInboxFilter,
  onMarkInboxItemRead,
  onMarkAllInboxRead,
  onManageCustomFeed,
  onOpenSubredditInfo,
  onOpenNewPost,
  onRefresh,
  subscriptionState = null,
  onToggleSubscription,
  backLabel = null,
  onGoBack
}: FeedPaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const loadMoreRef = useRef<HTMLDivElement>(null)
  const autoLoadLockRef = useRef(false)
  const isEmpty = isInbox ? inboxItems.length === 0 : items.length === 0
  const hasUnread = inboxUnreadCount > 0 || inboxItems.some((m) => m.isNew)
  const handleExternal = onOpenExternal ?? noopExternal
  const showTimeRange = !isInbox && onChangeTimeRange && (sort === 'top' || isSearch)

  useEffect(() => {
    if (!loadingMore) {
      autoLoadLockRef.current = false
    }
  }, [loadingMore, items.length, inboxItems.length])

  useEffect(() => {
    if (!hasMore || loading || loadingMore || error || isEmpty) return
    const scrollEl = scrollRef.current
    const sentinel = loadMoreRef.current

    const triggerIfNearBottom = () => {
      if (autoLoadLockRef.current) return
      const container = scrollRef.current
      if (!container) return
      const remaining = container.scrollHeight - container.scrollTop - container.clientHeight
      if (remaining <= 420) {
        autoLoadLockRef.current = true
        onLoadMore()
      }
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
        { root: scrollEl, rootMargin: '0px 0px 420px 0px' }
      )
      observer.observe(sentinel)
    }

    if (scrollEl) {
      scrollEl.addEventListener('scroll', triggerIfNearBottom, { passive: true })
    }

    return () => {
      observer?.disconnect()
      if (scrollEl) {
        scrollEl.removeEventListener('scroll', triggerIfNearBottom)
      }
    }
  }, [hasMore, loading, loadingMore, error, isEmpty, onLoadMore, items.length, inboxItems.length])

  return (
    <section className={`mrga-feed-pane density-${density}`} aria-label={`${sourceTitle} feed`}>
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
          <h2 className="mrga-pane-title">{sourceTitle}</h2>
          {onRefresh && (
            <button
              type="button"
              className="mrga-icon-btn mrga-pane-refresh-btn"
              aria-label="Refresh feed"
              aria-busy={loading}
              data-tooltip="Refresh feed (Cmd/Ctrl+R)"
              data-tooltip-align="left"
              onClick={onRefresh}
            >
              <IconRefresh width={14} height={14} className={loading ? 'is-spinning' : undefined} />
            </button>
          )}
          {isInbox && onOpenNotifications && (
            <button type="button" className="mrga-btn mrga-btn-sm" onClick={onOpenNotifications}>
              Notifications
            </button>
          )}
          {isInbox && hasUnread && onMarkAllInboxRead && (
            <button type="button" className="mrga-btn mrga-btn-sm" onClick={onMarkAllInboxRead}>
              Mark all read
            </button>
          )}
          {onManageCustomFeed && (
            <button type="button" className="mrga-btn mrga-btn-sm" onClick={onManageCustomFeed}>
              Manage
            </button>
          )}
          {onOpenSubredditInfo && (
            <button
              type="button"
              className="mrga-icon-btn"
              aria-label="Community info and rules"
              data-tooltip="Community info and rules"
              data-tooltip-align="left"
              onClick={onOpenSubredditInfo}
            >
              <IconInfo width={15} height={15} />
            </button>
          )}
          {onOpenNewPost && (
            <button
              type="button"
              className="mrga-icon-btn"
              aria-label="Create new post"
              data-tooltip="Create new post"
              onClick={onOpenNewPost}
            >
              <IconSquarePen width={15} height={15} />
            </button>
          )}
          {subscriptionState && onToggleSubscription && (
            <button
              type="button"
              className={`mrga-btn mrga-btn-sm${subscriptionState.subscribed ? '' : ' mrga-btn-accent'}`}
              disabled={subscriptionState.busy}
              aria-pressed={subscriptionState.subscribed}
              onClick={() =>
                onToggleSubscription(subscriptionState.subreddit, !subscriptionState.subscribed)
              }
            >
              {subscriptionState.subscribed ? 'Joined' : 'Join'}
            </button>
          )}
        </div>
        {isInbox && onChangeInboxFilter && (
          <div className="mrga-sort-tabs" role="group" aria-label="Inbox filter">
            <button
              type="button"
              className="mrga-sort-btn"
              aria-pressed={inboxFilter === 'all'}
              onClick={() => onChangeInboxFilter('all')}
            >
              All
            </button>
            <button
              type="button"
              className="mrga-sort-btn"
              aria-pressed={inboxFilter === 'unread'}
              onClick={() => onChangeInboxFilter('unread')}
            >
              Unread
            </button>
          </div>
        )}
        {showSortBar && !isInbox && (
          <div className="mrga-sort-tabs" role="group" aria-label="Feed sort">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="mrga-sort-btn"
                aria-pressed={sort === opt.id}
                onClick={() => onChangeSort(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {(showTimeRange || activeFlair) && (
        <div className="mrga-subbar">
          {showTimeRange && onChangeTimeRange && (
            <div className="mrga-range-tabs" role="group" aria-label="Time range">
              {TIME_RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="mrga-range-btn"
                  aria-pressed={timeRange === opt.id}
                  onClick={() => onChangeTimeRange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          {activeFlair && onSelectFlair && (
            <button
              type="button"
              className="mrga-active-flair-pill"
              aria-label={`Clear flair filter ${activeFlair}`}
              onClick={() => onSelectFlair(null)}
            >
              <span>Flair: {activeFlair}</span>
              <IconClose width={12} height={12} />
            </button>
          )}
        </div>
      )}

      <div className="mrga-feed-scroll" ref={scrollRef}>
        {loading ? (
          <div className="mrga-inline-state" role="status">
            <p>Loading posts from old.reddit.com...</p>
          </div>
        ) : error ? (
          <div className="mrga-inline-state" role="alert">
            <p>{error}</p>
            <button type="button" className="mrga-btn mrga-btn-accent" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : isEmpty ? (
          <div className="mrga-inline-state">
            <p>{isInbox ? 'No messages in your inbox.' : 'No posts found in this feed.'}</p>
          </div>
        ) : isInbox ? (
          <ul className="mrga-inbox-list">
            {inboxItems.map((msg) => {
              const isActive = activeInboxId === msg.id
              return (
                <li
                  key={msg.id}
                  className={`mrga-inbox-row${msg.isNew ? ' is-unread' : ''}${isActive ? ' is-active' : ''}`}
                >
                  <div className="mrga-inbox-meta">
                    <span className="mrga-post-sub">{msg.subject}</span>
                    {onSelectUser && msg.author && msg.author !== '[deleted]' ? (
                      <button
                        type="button"
                        className="mrga-meta-link-btn"
                        onClick={() => onSelectUser(msg.author)}
                      >
                        u/{msg.author}
                      </button>
                    ) : (
                      <span>u/{msg.author}</span>
                    )}
                    {msg.subreddit && <span>r/{msg.subreddit}</span>}
                    <span>{formatRelativeTime(msg.createdUtc)}</span>
                  </div>
                  <div className="mrga-inbox-body">
                    <MarkdownText text={msg.body} onOpenExternal={handleExternal} />
                  </div>
                  <div className="mrga-inbox-actions" style={{ gap: 8 }}>
                    {msg.isNew && onMarkInboxItemRead && (
                      <button
                        type="button"
                        className="mrga-btn"
                        onClick={() => onMarkInboxItemRead(msg)}
                      >
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      className="mrga-btn"
                      onClick={() => onOpenInboxContext(msg)}
                    >
                      {msg.contextUrl ? 'Open thread' : 'Read'}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <ul className="mrga-post-list">
            {items.map((post) => (
              <FeedPostRow
                key={post.id}
                post={post}
                density={density}
                isActive={activePostId === post.id}
                isSelected={selectedPostId === post.id}
                isRead={Boolean(readPostIds?.has(post.id))}
                blurNsfw={blurNsfw}
                blurSpoilers={blurSpoilers}
                onSelectPost={onSelectPost}
                onSelectSubreddit={onSelectSubreddit}
                onSelectUser={onSelectUser}
                onSelectFlair={onSelectFlair}
                onHidePost={onHidePost}
                onVote={onVote}
              />
            ))}
          </ul>
        )}

        {hasMore && !loading && !error && !isEmpty && (
          <div className="mrga-load-more" ref={loadMoreRef}>
            <button
              type="button"
              className="mrga-btn"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              {loadingMore ? 'Loading more...' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
