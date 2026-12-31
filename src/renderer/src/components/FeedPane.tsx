import { Fragment, memo, useEffect, useState, type ReactNode } from 'react'
import { formatCompactScore, formatRelativeTime, isExternalDomain } from '@core/reddit-parser'
import type { FeedSort, InboxFilter, RedditInboxItem, RedditPost } from '@core/reddit-types'
import type { DensityMode } from '@core/settings-store'
import { IconArrowLeft } from './Icons'
import { MarkdownText } from './MarkdownText'

const noopExternal = () => undefined

export interface FeedPaneProps {
  sourceTitle: string
  items: RedditPost[]
  inboxItems: RedditInboxItem[]
  isInbox: boolean
  sort: FeedSort
  showSortBar: boolean
  density: DensityMode
  loading: boolean
  loadingMore: boolean
  error: string | null
  activePostId: string | null
  activeInboxId?: string | null
  selectedPostId: string | null
  hasMore: boolean
  onChangeSort: (sort: FeedSort) => void
  onSelectPost: (post: RedditPost) => void
  onSelectSubreddit: (subreddit: string) => void
  onVote: (post: RedditPost, dir: 1 | 0 | -1) => void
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

function FeedThumbnail({
  src,
  title,
  onClick
}: {
  src: string
  title: string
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
      className="mrga-post-thumb-btn"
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
  onSelectPost,
  onSelectSubreddit,
  onVote
}: {
  post: RedditPost
  density: DensityMode
  isActive: boolean
  isSelected: boolean
  onSelectPost: (post: RedditPost) => void
  onSelectSubreddit: (subreddit: string) => void
  onVote: (post: RedditPost, dir: 1 | 0 | -1) => void
}) {
  const rowClass = `mrga-post-row${isActive ? ' is-active' : ''}${isSelected ? ' is-kb-selected' : ''}`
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
            if (density === 'cozy' && post.author) {
              metaParts.push(<span key="author">u/{post.author}</span>)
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
          {post.flairText && <span className="mrga-flair">{post.flairText}</span>}
          {post.over18 && <span className="mrga-nsfw-tag">NSFW</span>}
        </div>
      </div>

      {post.thumbnailUrl && (
        <FeedThumbnail
          src={post.thumbnailUrl}
          title={post.title}
          onClick={() => onSelectPost(post)}
        />
      )}
    </li>
  )
})

export function FeedPane({
  sourceTitle,
  items,
  inboxItems,
  isInbox,
  sort,
  showSortBar,
  density,
  loading,
  loadingMore,
  error,
  activePostId,
  activeInboxId = null,
  selectedPostId,
  hasMore,
  onChangeSort,
  onSelectPost,
  onSelectSubreddit,
  onVote,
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
  subscriptionState = null,
  onToggleSubscription,
  backLabel = null,
  onGoBack
}: FeedPaneProps) {
  const isEmpty = isInbox ? inboxItems.length === 0 : items.length === 0
  const hasUnread = inboxUnreadCount > 0 || inboxItems.some((m) => m.isNew)
  const handleExternal = onOpenExternal ?? noopExternal

  return (
    <section className={`mrga-feed-pane density-${density}`} aria-label={`${sourceTitle} feed`}>
      <div className="mrga-pane-header">
        <div className="mrga-pane-header-title-group">
          {onGoBack && (
            <button
              type="button"
              className="mrga-icon-btn mrga-pane-back-btn"
              aria-label={backLabel ? `Back to ${backLabel}` : 'Back'}
              title={backLabel ? `Back to ${backLabel} (Cmd+[ / Alt+Left)` : 'Back'}
              onClick={onGoBack}
            >
              <IconArrowLeft width={15} height={15} />
            </button>
          )}
          <h2 className="mrga-pane-title">{sourceTitle}</h2>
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

      <div className="mrga-feed-scroll">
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
                    <span>u/{msg.author}</span>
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
                onSelectPost={onSelectPost}
                onSelectSubreddit={onSelectSubreddit}
                onVote={onVote}
              />
            ))}
          </ul>
        )}

        {hasMore && !loading && !error && !isEmpty && (
          <div className="mrga-load-more">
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
