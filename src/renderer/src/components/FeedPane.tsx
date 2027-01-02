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
import { UNTAGGED_SAVED_FOLDER, validateSavedFolderName } from '@core/saved-organizer'
import {
  IconArrowLeft,
  IconCheck,
  IconCheckCheck,
  IconClose,
  IconEye,
  IconEyeOff,
  IconFolder,
  IconInfo,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconSearch,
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
  isSavedSection?: boolean
  isHiddenSection?: boolean
  isPersonalSection?: boolean
  isSearch?: boolean
  savedFolders?: string[]
  savedItemFolders?: Record<string, string[]>
  savedSearchQuery?: string
  activeSavedFolder?: string | null
  savedTotalCount?: number
  savedFolderCounts?: { total: number; untagged: number; byFolder: Record<string, number> }
  onChangeSavedSearch?: (query: string) => void
  onSelectSavedFolder?: (folder: string | null) => void
  onCreateSavedFolder?: (name: string) => void
  onDeleteSavedFolder?: (name: string) => void
  onTogglePostFolder?: (postId: string, folder: string) => void
  sort: FeedSort
  timeRange?: FeedTimeRange
  activeFlair?: string | null
  showSortBar: boolean
  density: DensityMode
  fontScale?: number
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
  onLoadMore: (manual?: boolean) => void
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
  searchSubreddit?: string | null
  activeSearchQuery?: string | null
  onSearchInSubreddit?: (query: string) => void
  onClearSubredditSearch?: () => void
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
            loading="lazy"
            decoding="async"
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
            loading="lazy"
            decoding="async"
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
          loading="lazy"
          decoding="async"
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
      : 16 / 9

  return (
    <button
      type="button"
      className={`mrga-post-preview-btn${blurred ? ' is-blurred' : ''}`}
      style={{ aspectRatio: String(ratio) }}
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
  isSavedSection,
  savedFoldersForPost,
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
  onSelectSavedFolder,
  onHidePost,
  onUnhidePost,
  onVote
}: {
  post: RedditPost
  density: DensityMode
  feedPreview: FeedPreviewMode
  isSavedSection?: boolean
  savedFoldersForPost?: string[]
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
  onSelectSavedFolder?: (folder: string | null) => void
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
          {isSavedSection &&
            savedFoldersForPost &&
            savedFoldersForPost.map((folder) => (
              <button
                key={folder}
                type="button"
                className="mrga-saved-folder-badge"
                onClick={() => onSelectSavedFolder?.(folder)}
              >
                <IconFolder width={10} height={10} />
                <span>{folder}</span>
              </button>
            ))}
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

export const FeedPane = memo(function FeedPane({
  sourceTitle,
  items,
  inboxItems,
  isInbox,
  isSavedSection = false,
  isHiddenSection = false,
  isPersonalSection = false,
  isSearch = false,
  savedFolders = [],
  savedItemFolders,
  savedSearchQuery = '',
  activeSavedFolder = null,
  savedTotalCount = 0,
  savedFolderCounts,
  onChangeSavedSearch,
  onSelectSavedFolder,
  onCreateSavedFolder,
  onDeleteSavedFolder,
  sort,
  timeRange = 'week',
  activeFlair = null,
  showSortBar,
  density,
  fontScale = 1,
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
  searchSubreddit = null,
  activeSearchQuery = null,
  onSearchInSubreddit,
  onClearSubredditSearch,
  subscriptionState = null,
  onToggleSubscription,
  backLabel = null,
  onGoBack
}: FeedPaneProps) {
  const paneRef = useRef<HTMLElement>(null)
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
  const [narrowHeader, setNarrowHeader] = useState(false)
  const [subSearchOpen, setSubSearchOpen] = useState(false)
  const [subSearchDraft, setSubSearchDraft] = useState(activeSearchQuery ?? '')
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderDraft, setNewFolderDraft] = useState('')
  const [folderError, setFolderError] = useState<string | null>(null)
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<string | null>(null)
  useEffect(() => {
    if (!isSavedSection) {
      setPendingDeleteFolder(null)
      return
    }
    if (pendingDeleteFolder && !savedFolders.includes(pendingDeleteFolder)) {
      setPendingDeleteFolder(null)
    }
  }, [isSavedSection, pendingDeleteFolder, savedFolders])
  const subSearchInputRef = useRef<HTMLInputElement>(null)
  const newFolderInputRef = useRef<HTMLInputElement>(null)
  const isEmpty = isInbox ? inboxItems.length === 0 : items.length === 0
  const hasUnread = inboxUnreadCount > 0 || inboxItems.some((m) => m.isNew)
  const handleExternal = onOpenExternal ?? noopExternal
  const resolveRedgifsFn = onResolveRedgifs ?? noopResolveRedgifs
  const showTimeRange = !isInbox && onChangeTimeRange && (sort === 'top' || isSearch)
  const hasSubSearchButton = Boolean(onSearchInSubreddit && searchSubreddit)
  const hasSubredditActions = Boolean(
    subscriptionState ||
      onOpenSubredditInfo ||
      hasSubSearchButton ||
      onManageCustomFeed ||
      (isInbox && (onOpenNotifications || hasUnread))
  )
  const compactThreshold =
    ((hasSubredditActions ? (onGoBack ? 470 : 440) : onGoBack ? 350 : 315) +
      (hasSubSearchButton ? 30 : 0)) *
    Math.max(1, fontScale)
  const isSavedFiltered = Boolean(isSavedSection && (savedSearchQuery || activeSavedFolder))

  useEffect(() => {
    setSubSearchDraft(activeSearchQuery ?? '')
  }, [activeSearchQuery])

  useEffect(() => {
    setSubSearchOpen(false)
  }, [searchSubreddit])

  useEffect(() => {
    if (subSearchOpen) {
      subSearchInputRef.current?.focus()
    }
  }, [subSearchOpen])

  useEffect(() => {
    if (newFolderOpen) {
      newFolderInputRef.current?.focus()
    }
  }, [newFolderOpen])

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
    const liveIds = new Set(items.map((p) => p.id))
    for (const id of Array.from(ratios.keys())) {
      if (!liveIds.has(id)) {
        ratios.delete(id)
      }
    }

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
        setAutoPlayPostId((prev) => (prev === bestId ? prev : bestId))
      },
      { root, threshold: [0, 0.1, 0.4, 0.65, 0.85] }
    )

    const cards = root.querySelectorAll('[data-video-card-id]')
    cards.forEach((el) => observer.observe(el))

    return () => {
      observer.disconnect()
    }
  }, [feedPreview, isInbox, loading, items])

  useEffect(() => {
    if (!loadingMore) {
      autoLoadLockRef.current = false
    }
    if (items.length > 0 && !isSavedFiltered) {
      autoHiddenPagesRef.current = 0
    }
  }, [loadingMore, items.length, inboxItems.length, isSavedFiltered])

  useEffect(() => {
    autoHiddenPagesRef.current = 0
    autoLoadLockRef.current = false
  }, [sourceTitle, savedSearchQuery, activeSavedFolder])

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

    const maybeAutoLoad = () => {
      if (autoLoadLockRef.current) return
      if (isSavedFiltered && autoHiddenPagesRef.current >= 3) return
      autoLoadLockRef.current = true
      if (isSavedFiltered) {
        autoHiddenPagesRef.current += 1
      }
      onLoadMore()
    }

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
          maybeAutoLoad()
        }
      })
    }

    let observer: IntersectionObserver | null = null
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            maybeAutoLoad()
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
  }, [
    hasMore,
    hasHiddenPosts,
    isSavedFiltered,
    loading,
    loadingMore,
    error,
    loadMoreError,
    isEmpty,
    onLoadMore,
    items.length,
    inboxItems.length
  ])

  const headerTabs =
    isInbox && onChangeInboxFilter ? (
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
    ) : showSortBar && !isInbox ? (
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
    ) : null

  return (
    <section
      ref={paneRef}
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
          <h2 className="mrga-pane-title" title={sourceTitle}>{sourceTitle}</h2>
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
          {hasSubSearchButton && searchSubreddit && (
            <button
              type="button"
              className="mrga-icon-btn"
              aria-label={`Search in r/${searchSubreddit}`}
              aria-pressed={subSearchOpen || Boolean(activeSearchQuery)}
              data-tooltip={`Search in r/${searchSubreddit}`}
              data-tooltip-align="left"
              onClick={() => setSubSearchOpen((prev) => !prev)}
            >
              <IconSearch width={14} height={14} />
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
        </div>
        {(!narrowHeader && headerTabs) ||
          onRefresh ||
          (!isInbox && !isHiddenSection && !isPersonalSection && onHideReadPosts) ? (
          <div className="mrga-pane-header-controls">
            {!narrowHeader && headerTabs}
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
                data-tooltip-align="right"
                onClick={() => onHideReadPosts(visibleReadPosts)}
              >
                <IconCheckCheck width={14} height={14} />
              </button>
            )}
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
        ) : null}
      </div>

      {subSearchOpen && onSearchInSubreddit && searchSubreddit && (
        <form
          className="mrga-sub-search-bar"
          role="search"
          aria-label={`Search in r/${searchSubreddit}`}
          onSubmit={(event) => {
            event.preventDefault()
            const q = subSearchDraft.trim()
            if (!q) return
            onSearchInSubreddit(q)
            setSubSearchOpen(false)
          }}
        >
          <IconSearch width={13} height={13} />
          <input
            ref={subSearchInputRef}
            type="text"
            className="mrga-find-input"
            placeholder={`Search in r/${searchSubreddit}...`}
            value={subSearchDraft}
            onChange={(event) => setSubSearchDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                setSubSearchOpen(false)
              }
            }}
          />
          <button
            type="submit"
            className="mrga-btn mrga-btn-sm mrga-btn-accent"
            disabled={!subSearchDraft.trim()}
          >
            Search
          </button>
          <button
            type="button"
            className="mrga-icon-btn mrga-find-btn"
            aria-label="Close subreddit search"
            onClick={() => setSubSearchOpen(false)}
          >
            <IconClose width={13} height={13} />
          </button>
        </form>
      )}

      {isSavedSection && onChangeSavedSearch && (
        <div className="mrga-saved-organizer" aria-label="Saved organizer">
          <div className="mrga-saved-search-row">
            <IconSearch width={13} height={13} />
            <input
              type="text"
              className="mrga-find-input"
              aria-label="Search saved posts"
              placeholder="Search saved posts..."
              value={savedSearchQuery}
              onChange={(event) => onChangeSavedSearch(event.target.value)}
            />
            {savedSearchQuery && (
              <button
                type="button"
                className="mrga-icon-btn mrga-find-btn"
                aria-label="Clear saved search"
                onClick={() => onChangeSavedSearch('')}
              >
                <IconClose width={12} height={12} />
              </button>
            )}
            <span className="mrga-find-count">
              {items.length} / {savedFolderCounts?.total ?? savedTotalCount}
            </span>
          </div>

          <div className="mrga-saved-folders-bar" role="group" aria-label="Saved folders">
            <button
              type="button"
              className="mrga-folder-chip"
              aria-pressed={!activeSavedFolder}
              onClick={() => onSelectSavedFolder?.(null)}
            >
              All ({savedFolderCounts?.total ?? savedTotalCount})
            </button>
            {savedFolders.length > 0 && (
              <button
                type="button"
                className="mrga-folder-chip"
                aria-pressed={activeSavedFolder === UNTAGGED_SAVED_FOLDER}
                onClick={() =>
                  onSelectSavedFolder?.(
                    activeSavedFolder === UNTAGGED_SAVED_FOLDER ? null : UNTAGGED_SAVED_FOLDER
                  )
                }
              >
                Untagged ({savedFolderCounts?.untagged ?? 0})
              </button>
            )}
            {savedFolders.map((folder) => (
              <span key={folder} className="mrga-folder-chip-wrap">
                <button
                  type="button"
                  className="mrga-folder-chip"
                  aria-pressed={
                    Boolean(activeSavedFolder) &&
                    activeSavedFolder!.toLowerCase() === folder.toLowerCase()
                  }
                  onClick={() =>
                    onSelectSavedFolder?.(
                      activeSavedFolder?.toLowerCase() === folder.toLowerCase() ? null : folder
                    )
                  }
                >
                  <IconFolder width={11} height={11} />
                  <span>
                    {folder} ({savedFolderCounts?.byFolder[folder] ?? 0})
                  </span>
                </button>
                {onDeleteSavedFolder &&
                  (pendingDeleteFolder === folder ? (
                    <span className="mrga-folder-confirm-wrap">
                      <button
                        type="button"
                        className="mrga-folder-confirm-btn is-danger"
                        aria-label={`Confirm delete folder ${folder}`}
                        onClick={() => {
                          setPendingDeleteFolder(null)
                          onDeleteSavedFolder(folder)
                        }}
                      >
                        Delete?
                      </button>
                      <button
                        type="button"
                        className="mrga-folder-confirm-btn"
                        aria-label={`Cancel delete folder ${folder}`}
                        onClick={() => setPendingDeleteFolder(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="mrga-folder-delete-btn"
                      aria-label={`Delete folder ${folder}`}
                      onClick={() => {
                        const count = savedFolderCounts?.byFolder[folder] ?? 0
                        if (count > 0) {
                          setPendingDeleteFolder(folder)
                        } else {
                          onDeleteSavedFolder(folder)
                        }
                      }}
                    >
                      <IconClose width={10} height={10} />
                    </button>
                  ))}
              </span>
            ))}
            {onCreateSavedFolder &&
              (newFolderOpen ? (
                <form
                  className="mrga-folder-add-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const res = validateSavedFolderName(savedFolders, newFolderDraft)
                    if (!res.ok) {
                      setFolderError(res.error)
                      return
                    }
                    onCreateSavedFolder(res.name)
                    setNewFolderDraft('')
                    setFolderError(null)
                    setNewFolderOpen(false)
                  }}
                >
                  <input
                    ref={newFolderInputRef}
                    type="text"
                    className="mrga-input mrga-input-sm mrga-folder-input"
                    aria-label="New folder name"
                    placeholder="Folder name"
                    value={newFolderDraft}
                    onChange={(event) => {
                      setNewFolderDraft(event.target.value)
                      if (folderError) setFolderError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        setNewFolderDraft('')
                        setFolderError(null)
                        setNewFolderOpen(false)
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-sm mrga-btn-accent"
                    disabled={!newFolderDraft.trim()}
                  >
                    Add
                  </button>
                  {folderError && (
                    <span className="mrga-form-error" role="alert">
                      {folderError}
                    </span>
                  )}
                </form>
              ) : (
                <button
                  type="button"
                  className="mrga-folder-chip mrga-folder-chip-add"
                  onClick={() => {
                    setFolderError(null)
                    setNewFolderOpen(true)
                  }}
                >
                  <IconPlus width={11} height={11} />
                  <span>Folder</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {((narrowHeader && headerTabs) ||
        showTimeRange ||
        activeFlair ||
        (activeSearchQuery && onClearSubredditSearch)) && (
        <div className="mrga-subbar">
          {narrowHeader && headerTabs}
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
          {activeSearchQuery && onClearSubredditSearch && (
            <button
              type="button"
              className="mrga-active-flair-pill"
              aria-label={`Clear search ${activeSearchQuery}`}
              onClick={onClearSubredditSearch}
            >
              <span>Search: {activeSearchQuery}</span>
              <IconClose width={12} height={12} />
            </button>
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

      <div className="mrga-feed-scroll" ref={scrollRef} tabIndex={-1}>
        {loading ? (
          <div className="mrga-inline-state" role="status">
            <span className="mrga-spinner" aria-hidden="true" />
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
                : isSavedSection && (savedSearchQuery || activeSavedFolder)
                  ? 'No saved posts match this filter.'
                  : isHiddenSection
                    ? 'No hidden posts.'
                    : hasHiddenPosts
                      ? 'All loaded posts are hidden by your filters.'
                      : 'No posts found in this feed.'}
            </p>
            {isSavedFiltered && (
              <div className="mrga-state-actions">
                {hasMore && (
                  <button
                    type="button"
                    className="mrga-btn mrga-btn-accent"
                    disabled={loadingMore}
                    aria-busy={loadingMore}
                    onClick={() => onLoadMore(true)}
                  >
                    {loadingMore && <IconRefresh width={13} height={13} className="is-spinning" />}
                    <span>{loadingMore ? 'Searching older saved posts...' : 'Search older saved posts'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mrga-btn"
                  onClick={() => {
                    onChangeSavedSearch?.('')
                    onSelectSavedFolder?.(null)
                  }}
                >
                  Reset filters
                </button>
              </div>
            )}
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
                isSavedSection={isSavedSection}
                savedFoldersForPost={isSavedSection ? savedItemFolders?.[post.id] : undefined}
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
                onSelectSavedFolder={isSavedSection ? onSelectSavedFolder : undefined}
                onHidePost={onHidePost}
                onUnhidePost={onUnhidePost}
                onVote={onVote}
              />
            ))}
          </ul>
        )}

        {hasMore && !loading && !error && (!isEmpty || (hasHiddenPosts && !isSavedFiltered)) && (
          <div className="mrga-load-more" ref={loadMoreRef}>
            {loadMoreError ? (
              <div className="mrga-load-more-error" role="alert">
                <span>{loadMoreError}</span>
                <button
                  type="button"
                  className="mrga-btn"
                  disabled={loadingMore}
                  onClick={() => onLoadMore(true)}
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
                onClick={() => onLoadMore(true)}
              >
                {loadingMore && <IconRefresh width={13} height={13} className="is-spinning" />}
                <span>
                  {isSavedFiltered
                    ? loadingMore
                      ? 'Searching older saved posts...'
                      : 'Search older saved posts'
                    : loadingMore
                      ? 'Loading more...'
                      : 'Load more'}
                </span>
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
})
