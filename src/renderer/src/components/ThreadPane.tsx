import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  computeFittedBox,
  computeMediaAspectRatio,
  formatCompactScore,
  formatRelativeTime
} from '@core/reddit-parser'
import type {
  CommentSort,
  RedditComment,
  RedditCommentMedia,
  RedditInboxItem,
  RedditPost,
  RedgifsResolveResult,
  ThreadResult
} from '@core/reddit-types'
import type { DensityMode } from '@core/settings-store'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import {
  IconArrowLeft,
  IconBookmark,
  IconCheck,
  IconClose,
  IconExpand,
  IconExternal,
  IconLink
} from './Icons'
import { MarkdownText } from './MarkdownText'
import { VideoPlayer } from './VideoPlayer'

export interface ThreadPaneProps {
  thread: ThreadResult | null
  inboxItem?: RedditInboxItem | null
  status: 'empty' | 'loading' | 'ready' | 'error'
  error: string | null
  commentsLoading?: boolean
  commentsError?: string | null
  onRetryComments?: () => void
  density?: DensityMode
  isNarrow: boolean
  focusMode: boolean
  mediaPaused?: boolean
  onToggleFocusMode: () => void
  onOpenExternal: (url: string) => void
  onOpenModern?: (url: string) => void
  onCloseThread: () => void
  onRetry: () => void
  onChangeCommentSort: (sort: CommentSort) => void
  onVotePost: (dir: 1 | 0 | -1) => void
  onSavePost: (saved: boolean) => void
  onVoteComment: (comment: RedditComment, dir: 1 | 0 | -1) => void
  onSubmitComment: (parentFullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onMarkInboxItemRead?: (item: RedditInboxItem) => void
  onResolveRedgifs?: (slug: string) => Promise<RedgifsResolveResult>
}

const COMMENT_SORTS: Array<{ id: CommentSort; label: string }> = [
  { id: 'confidence', label: 'Best' },
  { id: 'top', label: 'Top' },
  { id: 'new', label: 'New' },
  { id: 'controversial', label: 'Controversial' }
]

const COMMENTS_BATCH_SIZE = 40

function countDescendants(comment: RedditComment): number {
  let total = 0
  for (const child of comment.replies) {
    total += 1 + countDescendants(child)
  }
  return total
}

const CommentMediaItem = memo(function CommentMediaItem({
  item,
  onOpenExternal,
  onOpenLightbox
}: {
  item: RedditCommentMedia
  onOpenExternal: (url: string) => void
  onOpenLightbox: (url: string, fallbackUrl?: string) => void
}) {
  const imgRef = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [item.url])

  if (failed) {
    return (
      <div className="mrga-comment-media-fallback">
        <button type="button" className="mrga-btn" onClick={() => onOpenExternal(item.url)}>
          Open media in browser
        </button>
      </div>
    )
  }

  const hasDims =
    typeof item.width === 'number' &&
    item.width > 0 &&
    typeof item.height === 'number' &&
    item.height > 0
  const fitted = hasDims ? computeFittedBox(item.width!, item.height!, 340, 280) : null
  const btnStyle = fitted
    ? { width: `${fitted.width}px`, aspectRatio: String(item.width! / item.height!) }
    : !loaded
      ? { width: '240px', aspectRatio: String(4 / 3) }
      : undefined

  return (
    <button
      type="button"
      className={`mrga-comment-media-btn${!loaded ? ' is-loading' : ''}`}
      style={btnStyle}
      aria-label={item.kind === 'gif' ? 'Open GIF fullscreen' : 'Open comment image fullscreen'}
      onClick={() => onOpenLightbox(item.fullUrl || item.url, item.url)}
    >
      <img
        ref={imgRef}
        src={item.url}
        alt={item.kind === 'gif' ? 'Comment GIF' : 'Comment image'}
        className={`mrga-comment-media-img${loaded ? ' is-loaded' : ''}`}
        width={item.width}
        height={item.height}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </button>
  )
})

interface CommentNodeProps {
  comment: RedditComment
  onVoteComment: (comment: RedditComment, dir: 1 | 0 | -1) => void
  onSubmitComment: (parentFullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onOpenExternal: (url: string) => void
  onOpenLightbox: (url: string, fallbackUrl?: string) => void
}

const CommentNode = memo(function CommentNode({
  comment,
  onVoteComment,
  onSubmitComment,
  onOpenExternal,
  onOpenLightbox
}: CommentNodeProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyError, setReplyError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const hiddenCount = collapsed ? countDescendants(comment) : 0

  const handleReplySubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!replyText.trim()) return
    setSubmitting(true)
    setReplyError(null)
    const res = await onSubmitComment(comment.fullname, replyText.trim())
    setSubmitting(false)
    if (res.ok) {
      setReplyText('')
      setReplyOpen(false)
    } else {
      setReplyError(res.error || 'Could not post reply.')
    }
  }

  return (
    <div className={`mrga-comment${collapsed ? ' is-collapsed' : ''}`}>
      <button
        type="button"
        className="mrga-thread-rail"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
        onClick={() => setCollapsed((c) => !c)}
      />

      <div className="mrga-comment-inner">
        <div className="mrga-comment-meta">
          <span className="mrga-comment-author">{comment.author}</span>
          {comment.isSubmitter && <span className="mrga-op-badge">OP</span>}
          {comment.distinguished === 'moderator' && <span className="mrga-mod-badge">MOD</span>}
          <span className="mrga-comment-score">{formatCompactScore(comment.score)} pts</span>
          <span>{formatRelativeTime(comment.createdUtc)}</span>
          {collapsed && (
            <span className="mrga-collapsed-label">
              collapsed (+{hiddenCount} {hiddenCount === 1 ? 'reply' : 'replies'})
            </span>
          )}
        </div>

        {!collapsed && (
          <>
            <MarkdownText text={comment.body} onOpenExternal={onOpenExternal} />

            {comment.media && comment.media.length > 0 && (
              <div className="mrga-comment-media-list">
                {comment.media.map((item) => (
                  <CommentMediaItem
                    key={item.id}
                    item={item}
                    onOpenExternal={onOpenExternal}
                    onOpenLightbox={onOpenLightbox}
                  />
                ))}
              </div>
            )}

            <div className="mrga-comment-actions">
              <button
                type="button"
                className={`mrga-vote-inline${comment.likes === true ? ' is-up' : ''}`}
                aria-label={`Upvote comment by ${comment.author}`}
                aria-pressed={comment.likes === true}
                onClick={() => onVoteComment(comment, comment.likes === true ? 0 : 1)}
              >
                Upvote
              </button>
              <button
                type="button"
                className={`mrga-vote-inline${comment.likes === false ? ' is-down' : ''}`}
                aria-label={`Downvote comment by ${comment.author}`}
                aria-pressed={comment.likes === false}
                onClick={() => onVoteComment(comment, comment.likes === false ? 0 : -1)}
              >
                Downvote
              </button>
              <button
                type="button"
                className="mrga-vote-inline"
                onClick={() => setReplyOpen((r) => !r)}
              >
                Reply
              </button>
            </div>

            {replyOpen && (
              <form className="mrga-reply-form" onSubmit={handleReplySubmit}>
                <label className="sr-only" htmlFor={`reply-${comment.id}`}>
                  Reply to {comment.author}
                </label>
                <textarea
                  id={`reply-${comment.id}`}
                  className="mrga-textarea"
                  rows={3}
                  value={replyText}
                  placeholder="Write a reply..."
                  onChange={(event) => setReplyText(event.target.value)}
                />
                {replyError && <p className="mrga-form-error">{replyError}</p>}
                <div className="mrga-state-actions">
                  <button
                    type="button"
                    className="mrga-btn"
                    onClick={() => setReplyOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-accent"
                    disabled={submitting || !replyText.trim()}
                  >
                    {submitting ? 'Posting...' : 'Post reply'}
                  </button>
                </div>
              </form>
            )}

            {comment.replies.length > 0 && (
              <div className="mrga-comment-children">
                {comment.replies.map((child) => (
                  <CommentNode
                    key={child.id}
                    comment={child}
                    onVoteComment={onVoteComment}
                    onSubmitComment={onSubmitComment}
                    onOpenExternal={onOpenExternal}
                    onOpenLightbox={onOpenLightbox}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
})

type PlaybackCandidate =
  | {
      kind: 'video'
      url: string
      muted: boolean
      source: 'redgifs' | 'reddit'
      quality?: 'HD' | 'SD'
    }
  | { kind: 'gif'; url: string; source: 'reddit' }

function FadeStageImage({
  src,
  alt,
  width,
  height,
  onError
}: {
  src: string
  alt: string
  width?: number
  height?: number
  onError?: () => void
}) {
  const imgRef = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [src])

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      width={width}
      height={height}
      decoding="async"
      className={`mrga-media-img${loaded ? ' is-loaded' : ''}`}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={onError}
    />
  )
}

function VideoMediaPlayer({
  post,
  media,
  pausedExternally = false,
  onOpenExternal,
  onResolveRedgifs
}: {
  post: RedditPost
  media: Extract<RedditPost['media'], { kind: 'video' }>
  pausedExternally?: boolean
  onOpenExternal: (url: string) => void
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
}) {
  const [resolving, setResolving] = useState(Boolean(media.redgifsSlug))
  const [resolved, setResolved] = useState<RedgifsResolveResult | null>(null)
  const [candidateIdx, setCandidateIdx] = useState(0)

  useEffect(() => {
    setCandidateIdx(0)
    setResolved(null)

    if (!media.redgifsSlug) {
      setResolving(false)
      return
    }

    let cancelled = false
    setResolving(true)
    onResolveRedgifs(media.redgifsSlug)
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
  }, [post.id, media.redgifsSlug, onResolveRedgifs])

  const candidates: PlaybackCandidate[] = []
  const seenUrls = new Set<string>()
  const pushVideo = (
    url: string | undefined,
    muted: boolean,
    source: 'redgifs' | 'reddit',
    quality?: 'HD' | 'SD'
  ) => {
    if (!url || seenUrls.has(url)) return
    seenUrls.add(url)
    candidates.push({ kind: 'video', url, muted, source, quality })
  }
  const pushGif = (url: string | undefined) => {
    if (!url || seenUrls.has(url)) return
    seenUrls.add(url)
    candidates.push({ kind: 'gif', url, source: 'reddit' })
  }

  if (media.redgifsSlug) {
    if (resolved?.ok) {
      const muted = resolved.hasAudio === false
      pushVideo(resolved.hdUrl, muted, 'redgifs', 'HD')
      pushVideo(resolved.sdUrl, muted, 'redgifs', 'SD')
    }
    pushVideo(media.fallbackUrl, true, 'reddit')
    pushGif(media.fallbackGifUrl)
    if (!media.fallbackUrl && !media.fallbackGifUrl && media.url) {
      if (/\.gif(?:$|\?)/i.test(media.url)) pushGif(media.url)
      else pushVideo(media.url, true, 'reddit')
    }
  } else {
    pushVideo(media.url, false, 'reddit')
    pushGif(media.fallbackGifUrl)
  }

  const posterUrl = resolved?.posterUrl || media.posterUrl
  const stageRatio = computeMediaAspectRatio(media.width, media.height, 16 / 9)
  const active = candidates[candidateIdx]
  const hdIdx = candidates.findIndex((c) => c.kind === 'video' && c.source === 'redgifs' && c.quality === 'HD')
  const sdIdx = candidates.findIndex((c) => c.kind === 'video' && c.source === 'redgifs' && c.quality === 'SD')
  const canToggleQuality =
    Boolean(active && active.kind === 'video' && active.source === 'redgifs' && hdIdx >= 0 && sdIdx >= 0)
  const audioDisabled = Boolean(
    active &&
      active.kind === 'video' &&
      ((active.source === 'reddit' && Boolean(media.redgifsSlug)) ||
        (active.source === 'reddit' && !media.redgifsSlug && media.hasAudio === false) ||
        (active.source === 'redgifs' && resolved?.ok && resolved.hasAudio === false))
  )

  if (resolving) {
    return (
      <div className="mrga-media-frame">
        <div
          className={`mrga-media-stage${!posterUrl ? ' is-loading' : ''}`}
          style={{ aspectRatio: String(stageRatio) }}
        >
          {posterUrl && <FadeStageImage src={posterUrl} alt={post.title} />}
          <span className="mrga-media-pill-status">Resolving RedGIFs video...</span>
        </div>
      </div>
    )
  }

  if (!active) {
    return (
      <div className="mrga-link-card">
        <span>Could not play video preview.</span>
        <button type="button" className="mrga-btn" onClick={() => onOpenExternal(post.url)}>
          Open in browser
        </button>
      </div>
    )
  }

  const showFallbackNote = Boolean(media.redgifsSlug && active.source === 'reddit')
  const advanceCandidate = () => setCandidateIdx((i) => i + 1)

  return (
    <div className="mrga-media-frame">
      <div className="mrga-media-stage" style={{ aspectRatio: String(stageRatio) }}>
        {active.kind === 'video' ? (
          <VideoPlayer
            src={active.url}
            audioUrls={active.source === 'reddit' && !media.redgifsSlug ? media.audioUrls : undefined}
            poster={posterUrl}
            initialMuted={active.muted}
            audioDisabled={audioDisabled}
            loop
            autoPlay
            pausedExternally={pausedExternally}
            quality={active.quality}
            canToggleQuality={canToggleQuality}
            onToggleQuality={() => {
              if (active.quality === 'HD' && sdIdx >= 0) setCandidateIdx(sdIdx)
              else if (active.quality === 'SD' && hdIdx >= 0) setCandidateIdx(hdIdx)
            }}
            onError={advanceCandidate}
          />
        ) : (
          <FadeStageImage src={active.url} alt={post.title} onError={advanceCandidate} />
        )}
      </div>
      {showFallbackNote && (
        <p className="mrga-media-note">RedGIFs unavailable. Playing Reddit preview.</p>
      )}
    </div>
  )
}

const PostMedia = memo(function PostMedia({
  post,
  pausedExternally = false,
  onOpenExternal,
  onOpenLightbox,
  onResolveRedgifs
}: {
  post: RedditPost
  pausedExternally?: boolean
  onOpenExternal: (url: string) => void
  onOpenLightbox: (url: string, fallbackUrl?: string) => void
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
}) {
  const [slideIdx, setSlideIdx] = useState(0)
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setSlideIdx(0)
    setImgError(false)
  }, [post.id])

  useEffect(() => {
    setImgError(false)
  }, [slideIdx])

  if (post.media.kind === 'image') {
    const imageUrl = post.media.url
    const fullUrl = post.media.fullUrl || imageUrl
    const stageRatio = computeMediaAspectRatio(post.media.width, post.media.height, 16 / 10)
    if (imgError) {
      return (
        <div className="mrga-link-card">
          <span>Could not load image preview.</span>
          <button type="button" className="mrga-btn" onClick={() => onOpenExternal(fullUrl)}>
            Open image in browser
          </button>
        </div>
      )
    }
    return (
      <div className="mrga-media-frame">
        <div className="mrga-media-stage" style={{ aspectRatio: String(stageRatio) }}>
          <button
            type="button"
            className="mrga-media-img-btn"
            aria-label="Open image fullscreen"
            onClick={() => onOpenLightbox(fullUrl, imageUrl)}
          >
            <FadeStageImage
              src={imageUrl}
              alt={post.title}
              width={post.media.width}
              height={post.media.height}
              onError={() => setImgError(true)}
            />
          </button>
        </div>
      </div>
    )
  }

  if (post.media.kind === 'gallery') {
    const items = post.media.items
    const active = items[slideIdx] || items[0]
    if (!active) return null
    const fullUrl = active.fullUrl || active.url
    const slideRatios = items
      .filter((it) => typeof it.width === 'number' && typeof it.height === 'number' && it.width > 0 && it.height > 0)
      .map((it) => computeMediaAspectRatio(it.width, it.height, 4 / 3))
    const stageRatio = slideRatios.length > 0 ? Math.min(...slideRatios) : 4 / 3
    return (
      <div className="mrga-media-frame">
        {imgError ? (
          <div className="mrga-link-card">
            <span>Could not load image preview.</span>
            <button type="button" className="mrga-btn" onClick={() => onOpenExternal(fullUrl)}>
              Open image in browser
            </button>
          </div>
        ) : (
          <div className="mrga-media-stage" style={{ aspectRatio: String(stageRatio) }}>
            <button
              type="button"
              className="mrga-media-img-btn"
              aria-label="Open gallery image fullscreen"
              onClick={() => onOpenLightbox(fullUrl, active.url)}
            >
              <FadeStageImage
                src={active.url}
                alt={active.caption || post.title}
                width={active.width}
                height={active.height}
                onError={() => setImgError(true)}
              />
            </button>
          </div>
        )}
        <div className="mrga-gallery-bar">
          <button
            type="button"
            className="mrga-btn"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
          >
            Previous
          </button>
          <span className="mrga-option-meta">
            {slideIdx + 1} / {items.length}
            {active.caption ? `: ${active.caption}` : ''}
          </span>
          <button
            type="button"
            className="mrga-btn"
            disabled={slideIdx >= items.length - 1}
            onClick={() => setSlideIdx((i) => Math.min(items.length - 1, i + 1))}
          >
            Next
          </button>
        </div>
      </div>
    )
  }

  if (post.media.kind === 'video') {
    return (
      <VideoMediaPlayer
        post={post}
        media={post.media}
        pausedExternally={pausedExternally}
        onOpenExternal={onOpenExternal}
        onResolveRedgifs={onResolveRedgifs}
      />
    )
  }

  if (post.media.kind === 'link') {
    return (
      <div className="mrga-link-card">
        <span>{post.media.domain || post.media.url}</span>
        <button
          type="button"
          className="mrga-btn"
          onClick={() => onOpenExternal(post.media.kind === 'link' ? post.media.url : post.url)}
        >
          Open external link
        </button>
      </div>
    )
  }

  return null
})

export function ThreadPane({
  thread,
  inboxItem = null,
  status,
  error,
  commentsLoading = false,
  commentsError = null,
  onRetryComments,
  density = 'compact',
  isNarrow,
  focusMode,
  mediaPaused = false,
  onToggleFocusMode,
  onOpenExternal,
  onCloseThread,
  onRetry,
  onChangeCommentSort,
  onVotePost,
  onSavePost,
  onVoteComment,
  onSubmitComment,
  onMarkInboxItemRead,
  onResolveRedgifs
}: ThreadPaneProps) {
  const defaultResolveRedgifs = useCallback(
    (slug: string) => window.mrga?.resolveRedgifs(slug) ?? Promise.resolve({ ok: false }),
    []
  )
  const resolveRedgifsFn = onResolveRedgifs ?? defaultResolveRedgifs
  const [commentText, setCommentText] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [lightbox, setLightbox] = useState<{ url: string; fallbackUrl?: string } | null>(null)
  const [lastLightbox, setLastLightbox] = useState<{ url: string; fallbackUrl?: string } | null>(null)
  const { mounted: lightboxMounted, state: lightboxState } = useAnimatedPresence(
    Boolean(lightbox),
    140
  )
  const [copiedLink, setCopiedLink] = useState(false)
  const copyTimerRef = useRef<number | null>(null)
  const [pmReplyText, setPmReplyText] = useState('')
  const [pmReplyError, setPmReplyError] = useState<string | null>(null)
  const [pmReplySent, setPmReplySent] = useState(false)
  const [pmSubmitting, setPmSubmitting] = useState(false)
  const [visibleTopCount, setVisibleTopCount] = useState(COMMENTS_BATCH_SIZE)

  const post = thread?.post ?? null
  const fullPermalink = post ? `https://old.reddit.com${post.permalink}` : null
  const sharePermalink = post ? `https://www.reddit.com${post.permalink}` : null

  useEffect(() => {
    setVisibleTopCount(COMMENTS_BATCH_SIZE)
  }, [post?.id, thread?.sort])

  useEffect(() => {
    setLightbox(null)
    setCommentText('')
    setCommentError(null)
    setCopiedLink(false)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
  }, [post?.id])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setPmReplyText('')
    setPmReplyError(null)
    setPmReplySent(false)
  }, [inboxItem?.id])

  useEffect(() => {
    if (!lightbox) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setLightbox(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox])

  const openLightbox = useCallback((url: string, fallbackUrl?: string) => {
    const next = { url, fallbackUrl }
    setLastLightbox(next)
    setLightbox(next)
  }, [])

  const handleCopyLink = useCallback(async () => {
    if (!sharePermalink) return
    let copied = false
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(sharePermalink)
        copied = true
      } catch {
        copied = false
      }
    }
    if (!copied) {
      const area = document.createElement('textarea')
      area.value = sharePermalink
      area.setAttribute('readonly', '')
      area.style.position = 'absolute'
      area.style.left = '-9999px'
      document.body.appendChild(area)
      area.select()
      try {
        copied = document.execCommand('copy')
      } catch {
        copied = false
      }
      document.body.removeChild(area)
    }
    if (copied) {
      setCopiedLink(true)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null
        setCopiedLink(false)
      }, 1600)
    }
  }, [sharePermalink])

  const handleTopComment = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!post || !commentText.trim()) return
    setSubmitting(true)
    setCommentError(null)
    const res = await onSubmitComment(post.fullname, commentText.trim())
    setSubmitting(false)
    if (res.ok) {
      setCommentText('')
    } else {
      setCommentError(res.error || 'Could not post comment.')
    }
  }

  const handlePmReply = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!inboxItem || !pmReplyText.trim()) return
    setPmSubmitting(true)
    setPmReplyError(null)
    setPmReplySent(false)
    const res = await onSubmitComment(inboxItem.fullname, pmReplyText.trim())
    setPmSubmitting(false)
    if (res.ok) {
      setPmReplyText('')
      setPmReplySent(true)
    } else {
      setPmReplyError(res.error || 'Could not send reply.')
    }
  }

  const showInboxReader = status === 'empty' && Boolean(inboxItem)
  const headerTitle = post ? `r/${post.subreddit}` : showInboxReader && inboxItem ? inboxItem.subject : 'Reader'

  return (
    <section className={`mrga-thread-pane density-${density}`} aria-label="Post and comments reader">
      <div className="mrga-pane-header">
        <div className="mrga-thread-header-left">
          {isNarrow && (post || showInboxReader || status === 'loading' || status === 'error') && (
            <button
              type="button"
              className="mrga-icon-btn"
              aria-label="Back to feed"
              onClick={onCloseThread}
            >
              <IconArrowLeft />
            </button>
          )}
          <span className="mrga-pane-title">{headerTitle}</span>
        </div>

        <div className="mrga-detail-actions">
          {fullPermalink && (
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
                aria-label="Open in browser"
                title="Open in system browser"
                onClick={() => onOpenExternal(fullPermalink)}
              >
                <IconExternal />
              </button>
            </>
          )}
          {(fullPermalink || showInboxReader) && (
            <button
              type="button"
              className="mrga-icon-btn"
              aria-label="Close thread"
              title="Close thread (Esc)"
              onClick={onCloseThread}
            >
              <IconClose />
            </button>
          )}
        </div>
      </div>

      <div className="mrga-thread-scroll">
        {status === 'empty' && !inboxItem && (
          <div className="mrga-thread-empty">
            <div className="mrga-state-card">
              <h2>Select a post to read</h2>
              <p>
                Click any post in the feed to read the full discussion here while keeping your
                scroll position intact.
              </p>
              <p className="mrga-field-help">
                Keyboard: J and K to move, Enter or O to open, U and D to vote, ? for help.
              </p>
            </div>
          </div>
        )}

        {showInboxReader && inboxItem && (
          <article className="mrga-article">
            <header className="mrga-article-header">
              <div className="mrga-post-meta">
                <span>u/{inboxItem.author}</span>
                {inboxItem.subreddit && <span className="mrga-post-sub">r/{inboxItem.subreddit}</span>}
                {inboxItem.createdUtc > 0 && <span>{formatRelativeTime(inboxItem.createdUtc)}</span>}
              </div>

              <h2 className="mrga-article-title">{inboxItem.subject}</h2>

              {inboxItem.isNew && onMarkInboxItemRead && (
                <div className="mrga-article-actions">
                  <button
                    type="button"
                    className="mrga-btn"
                    onClick={() => onMarkInboxItemRead(inboxItem)}
                  >
                    Mark read
                  </button>
                </div>
              )}
            </header>

            <div className="mrga-article-body">
              <MarkdownText text={inboxItem.body} onOpenExternal={onOpenExternal} />
            </div>

            <section className="mrga-comments-section" aria-label="Message reply">
              <form className="mrga-reply-form mrga-top-comment-form" onSubmit={handlePmReply}>
                <label className="sr-only" htmlFor="mrga-pm-reply">
                  Reply to message
                </label>
                <textarea
                  id="mrga-pm-reply"
                  className="mrga-textarea"
                  rows={4}
                  value={pmReplyText}
                  placeholder="Write a reply..."
                  onChange={(event) => {
                    setPmReplyText(event.target.value)
                    if (pmReplySent) setPmReplySent(false)
                  }}
                />
                {pmReplyError && <p className="mrga-form-error">{pmReplyError}</p>}
                {pmReplySent && (
                  <p className="mrga-field-help" role="status">
                    Reply sent.
                  </p>
                )}
                <div className="mrga-state-actions">
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-accent"
                    disabled={pmSubmitting || !pmReplyText.trim()}
                  >
                    {pmSubmitting ? 'Sending...' : 'Send reply'}
                  </button>
                </div>
              </form>
            </section>
          </article>
        )}

        {status === 'loading' && (
          <div className="mrga-inline-state" role="status">
            <p>Loading discussion from old.reddit.com...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="mrga-inline-state" role="alert">
            <p>{error || 'Could not load thread.'}</p>
            <button type="button" className="mrga-btn mrga-btn-accent" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}

        {status === 'ready' && post && thread && (
          <article className="mrga-article">
            <header className="mrga-article-header">
              <div className="mrga-post-meta">
                <span className="mrga-post-sub">r/{post.subreddit}</span>
                <span>u/{post.author}</span>
                {post.createdUtc > 0 && <span>{formatRelativeTime(post.createdUtc)}</span>}
                {post.domain && <span>{post.domain}</span>}
                {post.flairText && <span className="mrga-flair">{post.flairText}</span>}
              </div>

              <h2 className="mrga-article-title">{post.title}</h2>

              <div className="mrga-article-actions">
                <div className="mrga-segmented" role="group" aria-label="Post votes">
                  <button
                    type="button"
                    className={`mrga-segmented-btn${post.likes === true ? ' is-up-text' : ''}`}
                    aria-label="Upvote post"
                    aria-pressed={post.likes === true}
                    onClick={() => onVotePost(post.likes === true ? 0 : 1)}
                  >
                    {formatCompactScore(post.score)} Upvote
                  </button>
                  <button
                    type="button"
                    className={`mrga-segmented-btn${post.likes === false ? ' is-down-text' : ''}`}
                    aria-label="Downvote post"
                    aria-pressed={post.likes === false}
                    onClick={() => onVotePost(post.likes === false ? 0 : -1)}
                  >
                    Downvote
                  </button>
                </div>

                <button
                  type="button"
                  className="mrga-btn"
                  aria-pressed={post.saved}
                  onClick={() => onSavePost(!post.saved)}
                >
                  <IconBookmark width={14} height={14} />
                  <span>{post.saved ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  className="mrga-btn"
                  aria-label={copiedLink ? 'Link copied' : 'Copy post link'}
                  onClick={() => void handleCopyLink()}
                >
                  {copiedLink ? <IconCheck width={14} height={14} /> : <IconLink width={14} height={14} />}
                  <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
                </button>
              </div>
            </header>

            <PostMedia
              post={post}
              pausedExternally={mediaPaused || Boolean(lightbox)}
              onOpenExternal={onOpenExternal}
              onOpenLightbox={openLightbox}
              onResolveRedgifs={resolveRedgifsFn}
            />

            {post.selftext && (
              <div className="mrga-article-body">
                <MarkdownText text={post.selftext} onOpenExternal={onOpenExternal} />
              </div>
            )}

            <section className="mrga-comments-section" aria-label="Comments">
              <div className="mrga-comments-header">
                <h3>Comments ({post.numComments})</h3>
                <div className="mrga-sort-tabs" role="group" aria-label="Comment sort">
                  {COMMENT_SORTS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className="mrga-sort-btn"
                      aria-pressed={thread.sort === opt.id}
                      onClick={() => onChangeCommentSort(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <form className="mrga-reply-form mrga-top-comment-form" onSubmit={handleTopComment}>
                <label className="sr-only" htmlFor="mrga-new-comment">
                  Add a comment
                </label>
                <textarea
                  id="mrga-new-comment"
                  className="mrga-textarea"
                  rows={3}
                  value={commentText}
                  placeholder="Write a comment..."
                  onChange={(event) => setCommentText(event.target.value)}
                />
                {commentError && <p className="mrga-form-error">{commentError}</p>}
                <div className="mrga-state-actions">
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-accent"
                    disabled={submitting || !commentText.trim()}
                  >
                    {submitting ? 'Posting...' : 'Post comment'}
                  </button>
                </div>
              </form>

              {commentsLoading ? (
                <div className="mrga-comments-status" role="status">
                  Loading comments...
                </div>
              ) : commentsError ? (
                <div className="mrga-comments-status" role="alert">
                  <p>{commentsError}</p>
                  {onRetryComments && (
                    <button type="button" className="mrga-btn" onClick={onRetryComments}>
                      Retry
                    </button>
                  )}
                </div>
              ) : thread.comments.length === 0 ? (
                <p className="mrga-field-help">No comments yet.</p>
              ) : (
                <div className="mrga-comment-tree">
                  {thread.comments.slice(0, visibleTopCount).map((comment) => (
                    <CommentNode
                      key={comment.id}
                      comment={comment}
                      onVoteComment={onVoteComment}
                      onSubmitComment={onSubmitComment}
                      onOpenExternal={onOpenExternal}
                      onOpenLightbox={openLightbox}
                    />
                  ))}
                  {visibleTopCount < thread.comments.length && (
                    <div className="mrga-state-actions">
                      <button
                        type="button"
                        className="mrga-btn"
                        onClick={() => setVisibleTopCount((prev) => prev + COMMENTS_BATCH_SIZE)}
                      >
                        Show more comments ({thread.comments.length - visibleTopCount} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </article>
        )}
      </div>

      {lightboxMounted && lastLightbox && (
        <div
          className="mrga-lightbox"
          data-state={lightboxState}
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLightbox(null)
          }}
        >
          <button
            type="button"
            className="mrga-icon-btn mrga-lightbox-close"
            aria-label="Close image preview"
            onClick={() => setLightbox(null)}
          >
            <IconClose />
          </button>
          <img
            src={lastLightbox.url}
            alt={post?.title || 'Preview'}
            decoding="async"
            className="mrga-lightbox-img"
            referrerPolicy="no-referrer"
            onError={() => {
              if (lastLightbox.fallbackUrl && lastLightbox.fallbackUrl !== lastLightbox.url) {
                const next = { url: lastLightbox.fallbackUrl }
                setLastLightbox(next)
                setLightbox((prev) => (prev ? next : prev))
              }
            }}
          />
        </div>
      )}
    </section>
  )
}
