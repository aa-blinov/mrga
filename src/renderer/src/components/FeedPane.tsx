import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { extractFirstMarkdownPreviewImage } from '@core/markdown-parser'
import { formatCompactScore, formatRelativeTime, isExternalDomain } from '@core/reddit-parser'
import type {
  FeedSort,
  FeedTimeRange,
  InboxFilter,
  RedditInboxItem,
  RedditPost,
  RedgifsResolveResult,
  VideoAutoplayMode
} from '@core/reddit-types'
import type { DensityMode, FeedPreviewMode } from '@core/settings-store'
import {
  IconArrowLeft,
  IconCheck,
  IconCheckCheck,
  IconClose,
  IconEye,
  IconEyeOff,
  IconInfo,
  IconPlay,
  IconRefresh,
  IconSquarePen
} from './Icons'
import { MarkdownExcerpt, MarkdownText } from './MarkdownText'
import { VideoPlayer } from './VideoPlayer'

const noopExternal = () => undefined
const noopResolveRedgifs = async (): Promise<RedgifsResolveResult> => ({ ok: false })

export interface FeedPaneProps {
  sourceTitle: string
  items: RedditPost[]
  inboxItems: RedditInboxItem[]
  isInbox: boolean
  isHiddenSection?: boolean
  isPersonalSection?: boolean
  isSearch?: boolean
  sort: FeedSort
  timeRange?: FeedTimeRange
  activeFlair?: string | null
  showSortBar: boolean
  density: DensityMode
  feedPreview?: FeedPreviewMode
  blurNsfw?: boolean
  blurSpoilers?: boolean
  videoAutoplay?: VideoAutoplayMode
  videoMuted?: boolean
  mediaPaused?: boolean
  onResolveRedgifs?: (slug: string) => Promise<RedgifsResolveResult>
  onInlinePlayingChange?: (playing: boolean) => void
  readPostIds?: Set<string>
  loading: boolean
  loadingMore: boolean
  error: string | null
  loadMoreError?: string | null
  hasHiddenPosts?: boolean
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
  onUnhidePost?: (post: RedditPost) => void
  markReadOnScroll?: boolean
  onHideReadPosts?: (posts: RedditPost[]) => void
  onMarkPostsRead?: (postIds: string[]) => void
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

interface FullPreviewDescriptor {
  kind: 'image' | 'gallery' | 'video'
  src: string
  videoUrl?: string
  count?: number
  width?: number
  height?: number
}

function isLowResThumbnailUrl(url: string): boolean {
  if (!url) return true
  try {
    const parsed = new URL(url)
    if (/(?:^|\.)thumbs\.redditmedia\.com$/i.test(parsed.hostname)) {
      return true
    }
    const widthParam = parsed.searchParams.get('width')
    if (widthParam) {
      const w = Number.parseInt(widthParam, 10)
      if (Number.isFinite(w) && w > 0 && w <= 240) return true
    }
  } catch {
    return false
  }
  return false
}

function resolveFullPreview(post: RedditPost): FullPreviewDescriptor | null {
  if (post.media.kind === 'image') {
    return {
      kind: 'image',
      src: post.media.url,
      width: post.media.width,
      height: post.media.height
    }
  }
  if (post.media.kind === 'gallery' && post.media.items[0]) {
    const first = post.media.items[0]
    return {
      kind: 'gallery',
      src: first.url,
      count: post.media.items.length,
      width: first.width,
      height: first.height
    }
  }
  if (post.media.kind === 'video') {
    if (!post.media.url && !post.media.redgifsSlug) return null
    return {
      kind: 'video',
      src: post.media.posterUrl || post.thumbnailUrl || '',
      videoUrl: post.media.url || undefined,
      width: post.media.width,
      height: post.media.height
    }
  }
  if (post.media.kind === 'link' && post.media.previewUrl) {
    return {
      kind: 'image',
      src: post.media.previewUrl,
      width: post.media.width,
      height: post.media.height
    }
  }
  if (post.media.kind === 'none' && post.isSelf && post.selftext) {
    const embedded = extractFirstMarkdownPreviewImage(post.selftext)
    if (embedded) {
      return {
        kind: 'image',
        src: embedded
      }
    }
  }
  return null
}

function InlineFeedVideo({
  post,
  videoMuted,
  pausedExternally,
  onResolveRedgifs,
  onOpenPost
}: {
  post: RedditPost
  videoMuted: boolean
  pausedExternally: boolean
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
  onOpenPost: () => void
}) {
  const media = post.media
  const slug = media.kind === 'video' ? media.redgifsSlug : undefined
  const fallbackUrl = media.kind === 'video' ? media.fallbackUrl : undefined
  const fallbackGifUrl = media.kind === 'video' ? media.fallbackGifUrl : undefined
  const poster = media.kind === 'video' ? media.posterUrl || post.thumbnailUrl || undefined : undefined
  const baseUrl = media.kind === 'video' ? media.url : ''
  const audioUrls = media.kind === 'video' ? media.audioUrls : undefined
  const hasAudio = media.kind === 'video' ? media.hasAudio : undefined
  const width = media.kind === 'video' ? media.width : undefined
  const height = media.kind === 'video' ? media.height : undefined

  const [resolved, setResolved] = useState<RedgifsResolveResult | null>(null)
  const [resolving, setResolving] = useState(Boolean(slug))
  const [candidateIdx, setCandidateIdx] = useState(0)

  useEffect(() => {
    setCandidateIdx(0)
    if (!slug) {
      setResolved(null)
      setResolving(false)
      return
    }
    let cancelled = false
    setResolving(true)
    onResolveRedgifs(slug)
      .then((res) => {
        if (!cancelled) {
          setResolved(res)
          setResolving(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolved({ ok: false })
          setResolving(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [slug, onResolveRedgifs])

  const candidates = useMemo(() => {
    const list: Array<{ kind: 'video' | 'gif'; url: string; audioDisabled?: boolean }> = []
    if (slug) {
      if (resolved?.ok && resolved.hdUrl) {
        list.push({ kind: 'video', url: resolved.hdUrl, audioDisabled: resolved.hasAudio === false })
      }
      if (resolved?.ok && resolved.sdUrl && resolved.sdUrl !== resolved.hdUrl) {
        list.push({ kind: 'video', url: resolved.sdUrl, audioDisabled: resolved.hasAudio === false })
      }
      if (fallbackUrl) {
        list.push({ kind: 'video', url: fallbackUrl, audioDisabled: true })
      }
      if (fallbackGifUrl) {
        list.push({ kind: 'gif', url: fallbackGifUrl })
      }
    } else if (baseUrl) {
      list.push({ kind: 'video', url: baseUrl, audioDisabled: hasAudio === false })
      if (fallbackGifUrl) {
        list.push({ kind: 'gif', url: fallbackGifUrl })
      }
    }
    return list
  }, [slug, resolved, fallbackUrl, fallbackGifUrl, baseUrl, hasAudio])

  const ratio =
    width && height && width > 0 && height > 0
      ? Math.min(2.4, Math.max(0.65, width / height))
      : 16 / 9

  if (resolving && candidates.length === 0) {
    return (
      <div className="mrga-post-video-stage" style={{ aspectRatio: String(ratio) }}>
        {poster ? (
          <img
            src={poster}
            alt=""
            className="mrga-post-preview-img"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="mrga-post-preview-placeholder" />
        )}
      </div>
    )
  }

  const active = candidates[candidateIdx]
  if (!active) {
    return (
      <button
        type="button"
        className="mrga-post-preview-btn"
        style={{ aspectRatio: String(ratio) }}
        aria-label={`Open preview for ${post.title}`}
        onClick={onOpenPost}
      >
        {poster ? (
          <img
            src={poster}
            alt=""
            className="mrga-post-preview-img"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="mrga-post-preview-placeholder" />
        )}
      </button>
    )
  }

  const handleError = () => {
    setCandidateIdx((idx) => idx + 1)
  }

  return (
    <div className="mrga-post-video-stage" style={{ aspectRatio: String(ratio) }}>
      {active.kind === 'video' ? (
        <VideoPlayer
          key={post.id}
          src={active.url}
          audioUrls={!slug ? audioUrls : undefined}
          poster={resolved?.posterUrl || poster}
          initialMuted={videoMuted}
          globalMuted={videoMuted}
          audioDisabled={Boolean(active.audioDisabled)}
          loop={true}
          autoPlay={true}
          pausedExternally={pausedExternally}
          onError={handleError}
        />
      ) : (
        <img
          src={active.url}
          alt={post.title}
          className="mrga-post-preview-img"
          referrerPolicy="no-referrer"
          onError={handleError}
        />
      )}
    </div>
  )
}

function FeedCardPreview({
  preview,
  title,
  blurred,
  blurLabel,
  onClick
}: {
  preview: FullPreviewDescriptor
  title: string
  blurred: boolean
  blurLabel: string
  onClick: () => void
}) {
  const [failed, setFailed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [preview.src])

  useEffect(() => {
    setVideoFailed(false)
  }, [preview.videoUrl])

  const useVideoFrame =
    preview.kind === 'video' &&
    !blurred &&
    Boolean(preview.videoUrl) &&
    isLowResThumbnailUrl(preview.src) &&
    !videoFailed

  if (failed && !useVideoFrame) return null

  const ratio =
    preview.width && preview.height && preview.width > 0 && preview.height > 0
      ? Math.min(2.4, Math.max(0.65, preview.width / preview.height))
      : undefined

  return (
    <button
      type="button"
      className={`mrga-post-preview-btn${blurred ? ' is-blurred' : ''}`}
      style={ratio ? { aspectRatio: String(ratio) } : undefined}
      aria-label={
        preview.kind === 'video' && !blurred
          ? `Play video inline for ${title}`
          : `Open preview for ${title}`
      }
      onClick={onClick}
    >
      {useVideoFrame ? (
        <video
          src={preview.videoUrl}
          poster={preview.src || undefined}
          preload="metadata"
          muted
          playsInline
          className="mrga-post-preview-img"
          onError={() => setVideoFailed(true)}
        />
      ) : preview.src ? (
        <img
          src={preview.src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="mrga-post-preview-img"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="mrga-post-preview-placeholder" />
      )}
      {preview.kind === 'video' && !blurred && (
        <span className="mrga-post-preview-play" aria-hidden="true">
          <IconPlay width={18} height={18} />
        </span>
      )}
      {preview.kind === 'gallery' && preview.count && preview.count > 1 && !blurred && (
        <span className="mrga-post-preview-badge" aria-hidden="true">
          1 / {preview.count}
        </span>
      )}
      {blurred && (
        <span className="mrga-post-preview-shield" aria-hidden="true">
          {blurLabel}
        </span>
      )}
    </button>
  )
}

const FeedPostRow = memo(function FeedPostRow({
  post,
  density,
  feedPreview,
  isHiddenSection,
  isActive,
  isSelected,
  isRead,
  isInlinePlaying,
  videoMuted,
  mediaPaused,
  blurNsfw,
  blurSpoilers,
  onSelectPost,
  onStartInlinePlay,
  onResolveRedgifs,
  onSelectSubreddit,
  onSelectUser,
  onSelectFlair,
  onHidePost,
  onUnhidePost,
  onVote
}: {
  post: RedditPost
  density: DensityMode
  feedPreview: FeedPreviewMode
  isHiddenSection: boolean
  isActive: boolean
  isSelected: boolean
  isRead: boolean
  isInlinePlaying: boolean
  videoMuted: boolean
  mediaPaused: boolean
  blurNsfw: boolean
  blurSpoilers: boolean
  onSelectPost: (post: RedditPost) => void
  onStartInlinePlay: (postId: string) => void
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
  onSelectSubreddit: (subreddit: string) => void
  onSelectUser?: (username: string) => void
  onSelectFlair?: (flair: string | null) => void
  onHidePost?: (post: RedditPost) => void
  onUnhidePost?: (post: RedditPost) => void
  onVote: (post: RedditPost, dir: 1 | 0 | -1) => void
}) {
  const rowClass = `mrga-post-row${isActive ? ' is-active' : ''}${isSelected ? ' is-kb-selected' : ''}${isRead ? ' is-read' : ''}`
  const thumbBlurred = (post.over18 && blurNsfw) || (post.spoiler && blurSpoilers)
  const blurLabel = post.over18 && blurNsfw ? 'NSFW' : 'Spoiler'
  const fullPreview = feedPreview === 'full' ? resolveFullPreview(post) : null
  const excerpt =
    feedPreview === 'full' && post.isSelf && post.selftext.trim()
      ? post.selftext.trim()
      : null
  const handleRowClick = (event: React.MouseEvent<HTMLLIElement>) => {
    if (event.defaultPrevented) return
    if (window.getSelection?.()?.toString().trim()) return
    const target = event.target as HTMLElement | null
    if (
      target?.closest(
        'button, a, input, textarea, select, [role="slider"], .mrga-post-video-stage'
      )
    ) {
      return
    }
    onSelectPost(post)
  }

  return (
    <li className={rowClass} data-post-id={post.id} onClick={handleRowClick}>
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
                    -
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
          {isRead && !isHiddenSection && (
            <span className="mrga-read-pill" aria-label="Read">
              <IconCheck width={10} height={10} />
              <span>Read</span>
            </span>
          )}
        </div>

        {fullPreview && fullPreview.kind === 'video' ? (
          <div data-video-card-id={thumbBlurred ? undefined : post.id}>
            {isInlinePlaying && !thumbBlurred ? (
              <InlineFeedVideo
                post={post}
                videoMuted={videoMuted}
                pausedExternally={mediaPaused}
                onResolveRedgifs={onResolveRedgifs}
                onOpenPost={() => onSelectPost(post)}
              />
            ) : (
              <FeedCardPreview
                preview={fullPreview}
                title={post.title}
                blurred={thumbBlurred}
                blurLabel={blurLabel}
                onClick={() =>
                  thumbBlurred ? onSelectPost(post) : onStartInlinePlay(post.id)
                }
              />
            )}
          </div>
        ) : (
          fullPreview && (
            <FeedCardPreview
              preview={fullPreview}
              title={post.title}
              blurred={thumbBlurred}
              blurLabel={blurLabel}
              onClick={() => onSelectPost(post)}
            />
          )
        )}

        {excerpt && <MarkdownExcerpt text={excerpt} className="mrga-post-excerpt" />}
      </div>

      {!fullPreview && post.thumbnailUrl && (
        <FeedThumbnail
          src={post.thumbnailUrl}
          title={post.title}
          blurred={thumbBlurred}
          onClick={() => onSelectPost(post)}
        />
      )}

      {isHiddenSection && onUnhidePost ? (
        <button
          type="button"
          className="mrga-post-hide-btn"
          aria-label={`Unhide ${post.title}`}
          title="Unhide post"
          onClick={() => onUnhidePost(post)}
        >
          <IconEye width={12} height={12} />
        </button>
      ) : (
        onHidePost && (
          <button
            type="button"
            className="mrga-post-hide-btn"
            aria-label={`Hide ${post.title}`}
            title="Hide post (H)"
            onClick={() => onHidePost(post)}
          >
            <IconEyeOff width={12} height={12} />
          </button>
        )
      )}
    </li>
  )
})

export function FeedPane({
  sourceTitle,
  items,
  inboxItems,
  isInbox,
  isHiddenSection = false,
  isPersonalSection = false,
  isSearch = false,
  sort,
  timeRange = 'week',
  activeFlair = null,
  showSortBar,
  density,
  feedPreview = 'thumbnail',
  blurNsfw = true,
  blurSpoilers = true,
  videoAutoplay = 'autoplay-muted',
  videoMuted = false,
  mediaPaused = false,
  onResolveRedgifs,
  onInlinePlayingChange,
  readPostIds,
  loading,
  loadingMore,
  error,
  loadMoreError = null,
  hasHiddenPosts = false,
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
  onUnhidePost,
  markReadOnScroll = false,
  onHideReadPosts,
  onMarkPostsRead,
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
  const autoHiddenPagesRef = useRef(0)
  const videoRatiosRef = useRef<Map<string, number>>(new Map())
  const readPostIdsRef = useRef(readPostIds)
  readPostIdsRef.current = readPostIds
  const manualPlayIdRef = useRef<string | null>(null)
  const [manualPlayId, setManualPlayId] = useState<string | null>(null)
  manualPlayIdRef.current = manualPlayId
  const [autoPlayPostId, setAutoPlayPostId] = useState<string | null>(null)
  const isEmpty = isInbox ? inboxItems.length === 0 : items.length === 0
  const hasUnread = inboxUnreadCount > 0 || inboxItems.some((m) => m.isNew)
  const handleExternal = onOpenExternal ?? noopExternal
  const resolveRedgifsFn = onResolveRedgifs ?? noopResolveRedgifs
  const showTimeRange = !isInbox && onChangeTimeRange && (sort === 'top' || isSearch)

  const visibleReadPosts = useMemo(
    () =>
      isInbox || isHiddenSection || !readPostIds
        ? []
        : items.filter((p) => readPostIds.has(p.id)),
    [isInbox, isHiddenSection, items, readPostIds]
  )

  useEffect(() => {
    if (
      !markReadOnScroll ||
      !onMarkPostsRead ||
      isInbox ||
      isHiddenSection ||
      isPersonalSection ||
      loading ||
      items.length === 0
    ) {
      return
    }
    const scrollEl = scrollRef.current
    if (!scrollEl) return
    let rafId: number | null = null

    const scanPassedRows = () => {
      rafId = null
      const rootRect = scrollEl.getBoundingClientRect()
      const passed: string[] = []
      const rows = scrollEl.querySelectorAll<HTMLElement>('.mrga-post-row[data-post-id]')
      rows.forEach((row) => {
        const id = row.dataset.postId
        if (!id || readPostIdsRef.current?.has(id)) return
        const rect = row.getBoundingClientRect()
        if (rect.height > 0 && rect.bottom < rootRect.top + 8) {
          passed.push(id)
        }
      })
      if (passed.length > 0) {
        onMarkPostsRead(passed)
      }
    }

    const onScroll = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(scanPassedRows)
    }

    scrollEl.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scrollEl.removeEventListener('scroll', onScroll)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [
    markReadOnScroll,
    onMarkPostsRead,
    isInbox,
    isHiddenSection,
    isPersonalSection,
    loading,
    items
  ])

  const activeVideoPostId =
    feedPreview !== 'full' || mediaPaused || isInbox || loading
      ? null
      : manualPlayId ?? (!activePostId && videoAutoplay === 'autoplay-muted' ? autoPlayPostId : null)

  const handleStartInlinePlay = useCallback(
    (postId: string) => {
      setManualPlayId(postId)
      if (!isInbox && !isHiddenSection && !isPersonalSection) {
        onMarkPostsRead?.([postId])
      }
    },
    [isInbox, isHiddenSection, isPersonalSection, onMarkPostsRead]
  )

  useEffect(() => {
    if (activePostId || feedPreview !== 'full' || loading) {
      setManualPlayId(null)
    }
  }, [activePostId, feedPreview, loading])

  useEffect(() => {
    if (manualPlayId && !items.some((p) => p.id === manualPlayId)) {
      setManualPlayId(null)
    }
  }, [items, manualPlayId])

  useEffect(() => {
    onInlinePlayingChange?.(Boolean(activeVideoPostId))
  }, [activeVideoPostId, onInlinePlayingChange])

  useEffect(() => {
    return () => onInlinePlayingChange?.(false)
  }, [onInlinePlayingChange])

  useEffect(() => {
    if (feedPreview !== 'full' || isInbox || loading || typeof IntersectionObserver === 'undefined') {
      setAutoPlayPostId(null)
      return
    }
    const root = scrollRef.current
    if (!root) return
    const ratios = videoRatiosRef.current
    ratios.clear()

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.videoCardId
          if (!id) continue
          ratios.set(id, entry.isIntersecting ? entry.intersectionRatio : 0)
          if (manualPlayIdRef.current && id === manualPlayIdRef.current && entry.intersectionRatio < 0.1) {
            setManualPlayId(null)
          }
        }
        let bestId: string | null = null
        let bestRatio = 0.55
        for (const [id, ratio] of ratios.entries()) {
          if (ratio >= bestRatio) {
            bestRatio = ratio
            bestId = id
          }
        }
        setAutoPlayPostId(bestId)
      },
      { root, threshold: [0, 0.1, 0.4, 0.65, 0.85] }
    )

    const cards = root.querySelectorAll('[data-video-card-id]')
    cards.forEach((el) => observer.observe(el))

    return () => {
      observer.disconnect()
      ratios.clear()
    }
  }, [feedPreview, isInbox, loading, items])

  useEffect(() => {
    if (!loadingMore) {
      autoLoadLockRef.current = false
    }
    if (items.length > 0) {
      autoHiddenPagesRef.current = 0
    }
  }, [loadingMore, items.length, inboxItems.length])

  useEffect(() => {
    autoHiddenPagesRef.current = 0
  }, [sourceTitle])

  useEffect(() => {
    if (!hasMore || loading || loadingMore || error || loadMoreError || (isEmpty && !hasHiddenPosts)) {
      return
    }
    if (isEmpty && hasHiddenPosts) {
      if (!autoLoadLockRef.current && autoHiddenPagesRef.current < 3) {
        autoLoadLockRef.current = true
        autoHiddenPagesRef.current += 1
        onLoadMore()
      }
      return
    }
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
  }, [
    hasMore,
    hasHiddenPosts,
    loading,
    loadingMore,
    error,
    loadMoreError,
    isEmpty,
    onLoadMore,
    items.length,
    inboxItems.length
  ])

  return (
    <section
      className={`mrga-feed-pane density-${density} preview-${feedPreview}`}
      aria-label={`${sourceTitle} feed`}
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
          {!isInbox && !isHiddenSection && !isPersonalSection && onHideReadPosts && (
            <button
              type="button"
              className="mrga-icon-btn mrga-pane-refresh-btn"
              aria-label="Hide read posts"
              disabled={visibleReadPosts.length === 0}
              data-tooltip={
                visibleReadPosts.length > 0
                  ? `Hide ${visibleReadPosts.length} read ${visibleReadPosts.length === 1 ? 'post' : 'posts'}`
                  : 'No read posts to hide'
              }
              data-tooltip-align="left"
              onClick={() => onHideReadPosts(visibleReadPosts)}
            >
              <IconCheckCheck width={14} height={14} />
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
            <p>
              {isInbox
                ? 'No messages in your inbox.'
                : isHiddenSection
                  ? 'No hidden posts.'
                  : hasHiddenPosts
                    ? 'All loaded posts are hidden by your filters.'
                    : 'No posts found in this feed.'}
            </p>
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
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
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
                    {msg.subreddit && (
                      <>
                        <span className="mrga-meta-sep" aria-hidden="true">
                          -
                        </span>
                        <span>r/{msg.subreddit}</span>
                      </>
                    )}
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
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
                feedPreview={feedPreview}
                isHiddenSection={isHiddenSection}
                isActive={activePostId === post.id}
                isSelected={selectedPostId === post.id}
                isRead={Boolean(readPostIds?.has(post.id))}
                isInlinePlaying={activeVideoPostId === post.id}
                videoMuted={videoMuted}
                mediaPaused={mediaPaused}
                blurNsfw={blurNsfw}
                blurSpoilers={blurSpoilers}
                onSelectPost={onSelectPost}
                onStartInlinePlay={handleStartInlinePlay}
                onResolveRedgifs={resolveRedgifsFn}
                onSelectSubreddit={onSelectSubreddit}
                onSelectUser={onSelectUser}
                onSelectFlair={onSelectFlair}
                onHidePost={onHidePost}
                onUnhidePost={onUnhidePost}
                onVote={onVote}
              />
            ))}
          </ul>
        )}

        {hasMore && !loading && !error && (!isEmpty || hasHiddenPosts) && (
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
                className="mrga-btn mrga-load-more-btn"
                disabled={loadingMore}
                aria-busy={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore && <IconRefresh width={13} height={13} className="is-spinning" />}
                <span>{loadingMore ? 'Loading more...' : 'Load more'}</span>
              </button>
            )}
          </div>
        )}

        {!hasMore && !loading && !error && !isEmpty && !isInbox && (
          <div className="mrga-load-more is-end">
            <span className="mrga-field-help">End of feed</span>
          </div>
        )}
      </div>
    </section>
  )
}
