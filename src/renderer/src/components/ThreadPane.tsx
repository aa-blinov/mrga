import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  computeFittedBox,
  computeMediaAspectRatio,
  formatCompactScore,
  formatRelativeTime,
  isExternalDomain
} from '@core/reddit-parser'
import type {
  CommentSort,
  RedditComment,
  RedditCommentMedia,
  RedditInboxItem,
  RedditMoreComments,
  RedditPost,
  RedgifsResolveResult,
  SaveMediaParams,
  SaveMediaResult,
  ThreadResult,
  VideoAutoplayMode
} from '@core/reddit-types'
import type { DensityMode } from '@core/settings-store'
import { validateSavedFolderName } from '@core/saved-organizer'
import type { TranslateTextResult, TranslationProgressEvent } from '../../../shared/ipc'
import {
  collectAncestorIds,
  findMatchingCommentIds,
  formatBlockquote,
  isAutoModeratorComment
} from '@core/thread-search'
import {
  IconArrowLeft,
  IconBookmark,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconCopy,
  IconDownload,
  IconEdit,
  IconExpand,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconFolder,
  IconLink,
  IconQuote,
  IconReply,
  IconSearch,
  IconTranslate,
  IconTrash,
  IconVoteDown,
  IconVoteUp
} from './Icons'
import { Lightbox, type LightboxItem } from './Lightbox'
import { MarkdownText } from './MarkdownText'
import { VideoPlayer } from './VideoPlayer'

export interface ThreadPaneProps {
  thread: ThreadResult | null
  inboxItem?: RedditInboxItem | null
  status: 'empty' | 'loading' | 'ready' | 'error'
  error: string | null
  commentsLoading?: boolean
  commentsError?: string | null
  commentsDeferred?: boolean
  onLoadDeferredComments?: (manual?: boolean) => void
  onRetryComments?: () => void
  density?: DensityMode
  currentUsername?: string | null
  blurNsfw?: boolean
  blurSpoilers?: boolean
  videoAutoplay?: VideoAutoplayMode
  videoMuted?: boolean
  collapseAutoModerator?: boolean
  findRequestNonce?: number
  translatePostNonce?: number
  lightboxRequestNonce?: number
  galleryStepRequest?: { nonce: number; delta: -1 | 1 } | null
  isNarrow: boolean
  focusMode: boolean
  mediaPaused?: boolean
  onToggleFocusMode: () => void
  onOpenExternal: (url: string) => void
  onOpenInBrowser?: (url: string) => void
  onOpenModern?: (url: string) => void
  onSelectSubreddit?: (subreddit: string) => void
  onSelectUser?: (username: string) => void
  onCloseThread: () => void
  onRetry: () => void
  onChangeCommentSort: (sort: CommentSort) => void
  onVotePost: (dir: 1 | 0 | -1) => void
  onSavePost: (saved: boolean) => void
  onHidePost?: () => void
  onUnhidePost?: () => void
  onVoteComment: (comment: RedditComment, dir: 1 | 0 | -1) => void
  onSubmitComment: (parentFullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onEditComment?: (fullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onDeleteComment?: (fullname: string) => Promise<{ ok: boolean; error?: string }>
  onLoadMoreComments?: (
    more: RedditMoreComments,
    isRoot: boolean
  ) => Promise<void | { ok: boolean; error?: string }>
  onCopyImage?: (url: string) => Promise<{ ok: boolean; error?: string }>
  onSaveMedia?: (params: SaveMediaParams) => Promise<SaveMediaResult>
  onMarkInboxItemRead?: (item: RedditInboxItem) => void
  onResolveRedgifs?: (slug: string) => Promise<RedgifsResolveResult>
  savedFolders?: string[]
  savedItemFolders?: Record<string, string[]>
  onTogglePostFolder?: (postId: string, folder: string) => void
  onTranslateText?: (text: string) => Promise<TranslateTextResult>
  translationProgress?: TranslationProgressEvent | null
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

async function copyTextSafe(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall through to execCommand fallback
    }
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'absolute'
  area.style.left = '-9999px'
  document.body.appendChild(area)
  area.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  document.body.removeChild(area)
  return copied
}

const CommentMediaItem = memo(function CommentMediaItem({
  item,
  onOpenExternal,
  onOpenLightbox
}: {
  item: RedditCommentMedia
  onOpenExternal: (url: string) => void
  onOpenLightbox: (items: LightboxItem[], index?: number) => void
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
      onClick={() => onOpenLightbox([{ url: item.fullUrl || item.url, fallbackUrl: item.url }], 0)}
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

const TranslationProgressContext = createContext<TranslationProgressEvent | null>(null)

function ActiveCommentTranslateButton({
  onClick
}: {
  onClick: () => void
}) {
  const progress = useContext(TranslationProgressContext)
  return (
    <button
      type="button"
      className="mrga-comment-action-btn is-translating"
      aria-label="Translate comment"
      aria-pressed={false}
      disabled
      data-tooltip={
        progress?.phase === 'downloading'
          ? `Downloading model ${progress.percent}%...`
          : 'Translating...'
      }
      onClick={onClick}
    >
      <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
    </button>
  )
}

interface CommentNodeProps {
  comment: RedditComment
  isRoot?: boolean
  currentUsername: string | null
  activeMatchId: string | null
  matchIdSet: Set<string>
  autoCollapseAutoMod?: boolean
  forceExpandedIds: Set<string>
  onVoteComment: (comment: RedditComment, dir: 1 | 0 | -1) => void
  onSubmitComment: (parentFullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onEditComment?: (fullname: string, text: string) => Promise<{ ok: boolean; error?: string }>
  onDeleteComment?: (fullname: string) => Promise<{ ok: boolean; error?: string }>
  onLoadMoreComments?: (
    more: RedditMoreComments,
    isRoot: boolean
  ) => Promise<void | { ok: boolean; error?: string }>
  onSelectUser?: (username: string) => void
  onOpenExternal: (url: string) => void
  onOpenInBrowser?: (url: string) => void
  onOpenLightbox: (items: LightboxItem[], index?: number) => void
  onTranslateText?: (text: string) => Promise<TranslateTextResult>
  onCommentTranslateStateChange?: (commentId: string, active: boolean) => void
  externalTranslation?: { text: string; from: string; to: string; sourceBody: string } | null
  onClearExternalTranslation?: (commentId: string) => void
}

const CommentNode = memo(function CommentNode({
  comment,
  isRoot = false,
  currentUsername,
  activeMatchId,
  matchIdSet,
  autoCollapseAutoMod = false,
  forceExpandedIds,
  onVoteComment,
  onSubmitComment,
  onEditComment,
  onDeleteComment,
  onLoadMoreComments,
  onSelectUser,
  onOpenExternal,
  onOpenInBrowser,
  onOpenLightbox,
  onTranslateText,
  onCommentTranslateStateChange,
  externalTranslation = null,
  onClearExternalTranslation
}: CommentNodeProps) {
  const [collapsed, setCollapsed] = useState(() =>
    Boolean(autoCollapseAutoMod && isAutoModeratorComment(comment))
  )
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyPreview, setReplyPreview] = useState(false)
  const [replyError, setReplyError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState(comment.body)
  const [editPreview, setEditPreview] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [editBusy, setEditBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [copiedText, setCopiedText] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const [translatedComment, setTranslatedComment] = useState<{
    text: string
    from: string
    to: string
  } | null>(null)
  const [translatingComment, setTranslatingComment] = useState(false)
  const [translateCommentError, setTranslateCommentError] = useState<string | null>(null)
  const [translateCommentNotice, setTranslateCommentNotice] = useState<string | null>(null)
  const translateCommentNoticeTimerRef = useRef<number | null>(null)
  const commentTranslateReqRef = useRef(0)

  useEffect(() => {
    return () => {
      if (translateCommentNoticeTimerRef.current !== null) {
        window.clearTimeout(translateCommentNoticeTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (isAutoModeratorComment(comment)) {
      setCollapsed(Boolean(autoCollapseAutoMod))
    }
  }, [autoCollapseAutoMod, comment.id, comment.author])

  useEffect(() => {
    if (forceExpandedIds.has(comment.id)) {
      setCollapsed((prev) => (prev ? false : prev))
    }
  }, [forceExpandedIds, comment.id])

  useEffect(() => {
    const id = comment.id
    return () => {
      onCommentTranslateStateChange?.(id, false)
    }
  }, [comment.id, onCommentTranslateStateChange])

  useEffect(() => {
    setEditText(comment.body)
    commentTranslateReqRef.current += 1
    setTranslatedComment(null)
    setTranslatingComment(false)
    setTranslateCommentError(null)
    setTranslateCommentNotice(null)
    if (translateCommentNoticeTimerRef.current !== null) {
      window.clearTimeout(translateCommentNoticeTimerRef.current)
      translateCommentNoticeTimerRef.current = null
    }
    onCommentTranslateStateChange?.(comment.id, false)
  }, [comment.body, comment.id, onCommentTranslateStateChange])

  const isOwnComment = Boolean(
    currentUsername && comment.author.toLowerCase() === currentUsername.toLowerCase()
  )
  const isMatch = matchIdSet.has(comment.id)
  const isActiveMatch = activeMatchId === comment.id
  const hiddenCount = collapsed ? countDescendants(comment) : 0

  const handleReplySubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!replyText.trim()) return
    setSubmitting(true)
    setReplyError(null)
    try {
      const res = await onSubmitComment(comment.fullname, replyText.trim())
      if (res.ok) {
        setReplyText('')
        setReplyPreview(false)
        setReplyOpen(false)
      } else {
        setReplyError(res.error || 'Could not post reply.')
      }
    } catch {
      setReplyError('Could not post reply.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleOpenReply = () => {
    if (!replyOpen) {
      const sel = window.getSelection?.()?.toString() || ''
      if (sel.trim() && comment.body.includes(sel.trim())) {
        setReplyText(formatBlockquote(sel))
      }
    }
    setReplyOpen((r) => !r)
  }

  const handleQuoteSelection = () => {
    const sel = window.getSelection?.()?.toString() || ''
    const quoteSource = sel.trim() || comment.body.trim()
    if (!quoteSource) return
    setReplyOpen(true)
    setReplyPreview(false)
    setReplyText((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n\n' : ''}${formatBlockquote(quoteSource)}`)
  }

  const handleEditSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!onEditComment || !editText.trim()) return
    setEditBusy(true)
    setEditError(null)
    try {
      const res = await onEditComment(comment.fullname, editText.trim())
      if (res.ok) {
        setEditing(false)
        setEditPreview(false)
      } else {
        setEditError(res.error || 'Could not update comment.')
      }
    } catch {
      setEditError('Could not update comment.')
    } finally {
      setEditBusy(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!onDeleteComment) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      const res = await onDeleteComment(comment.fullname)
      if (res && !res.ok) {
        setDeleteError(res.error || 'Could not delete comment.')
      } else {
        setConfirmDelete(false)
      }
    } catch {
      setDeleteError('Could not delete comment.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const handleCopyComment = async () => {
    const ok = await copyTextSafe(comment.body)
    if (ok) {
      setCopiedText(true)
      window.setTimeout(() => setCopiedText(false), 1400)
    }
  }

  const activeExternalTranslation =
    externalTranslation && externalTranslation.sourceBody === comment.body
      ? externalTranslation
      : null

  const handleToggleCommentTranslate = async () => {
    if (!onTranslateText || translatingComment) return
    if (translatedComment || activeExternalTranslation) {
      commentTranslateReqRef.current += 1
      setTranslatedComment(null)
      onClearExternalTranslation?.(comment.id)
      setTranslateCommentError(null)
      return
    }
    const reqId = ++commentTranslateReqRef.current
    setTranslatingComment(true)
    setTranslateCommentError(null)
    setTranslateCommentNotice(null)
    if (translateCommentNoticeTimerRef.current !== null) {
      window.clearTimeout(translateCommentNoticeTimerRef.current)
      translateCommentNoticeTimerRef.current = null
    }
    onCommentTranslateStateChange?.(comment.id, true)
    try {
      const res = await onTranslateText(comment.body)
      if (commentTranslateReqRef.current !== reqId) return
      if (res.ok && res.unchanged) {
        const langName = res.to === 'en' ? 'English' : 'Russian'
        setTranslateCommentNotice(`Already in ${langName}.`)
        translateCommentNoticeTimerRef.current = window.setTimeout(() => {
          translateCommentNoticeTimerRef.current = null
          setTranslateCommentNotice(null)
        }, 3000)
        return
      }
      if (res.ok && res.translatedText) {
        setTranslatedComment({
          text: res.translatedText,
          from: (res.from || 'en').toUpperCase(),
          to: (res.to || 'ru').toUpperCase()
        })
      } else {
        setTranslateCommentError(res.error || 'Could not translate comment.')
      }
    } catch {
      if (commentTranslateReqRef.current === reqId) {
        setTranslateCommentError('Could not translate comment.')
      }
    } finally {
      if (commentTranslateReqRef.current === reqId) {
        setTranslatingComment(false)
        onCommentTranslateStateChange?.(comment.id, false)
      }
    }
  }

  const handleOpenMarkdownImage = useCallback(
    (url: string, caption?: string) => {
      onOpenLightbox([{ url, caption }], 0)
    },
    [onOpenLightbox]
  )

  const handleLoadMore = async () => {
    if (!comment.moreChildren || !onLoadMoreComments || loadingMore) return
    setLoadingMore(true)
    setMoreError(null)
    try {
      const res = await onLoadMoreComments(comment.moreChildren, false)
      if (res && !res.ok) {
        setMoreError(res.error || 'Could not load replies.')
      }
    } catch {
      setMoreError('Could not load replies.')
    } finally {
      setLoadingMore(false)
    }
  }

  const commentClass = `mrga-comment${collapsed ? ' is-collapsed' : ''}${
    isMatch ? ' is-search-match' : ''
  }${isActiveMatch ? ' is-active-match' : ''}`

  return (
    <div
      className={commentClass}
      data-comment-id={comment.id}
      data-root-comment={isRoot ? 'true' : undefined}
    >
      <button
        type="button"
        className="mrga-thread-rail"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
        onClick={() => setCollapsed((c) => !c)}
      />

      <div className="mrga-comment-inner">
        <div className="mrga-comment-meta">
          {onSelectUser && comment.author && comment.author !== '[deleted]' ? (
            <button
              type="button"
              className="mrga-comment-author mrga-meta-link-btn"
              onClick={() => onSelectUser(comment.author)}
            >
              {comment.author}
            </button>
          ) : (
            <span className="mrga-comment-author">{comment.author}</span>
          )}
          {comment.isSubmitter && <span className="mrga-op-badge">OP</span>}
          {comment.distinguished === 'moderator' && <span className="mrga-mod-badge">MOD</span>}
          <span className="mrga-meta-sep" aria-hidden="true">
            -
          </span>
          {collapsed && (
            <>
              <span className="mrga-comment-score">{formatCompactScore(comment.score)} pts</span>
              <span className="mrga-meta-sep" aria-hidden="true">
                -
              </span>
            </>
          )}
          <span>{formatRelativeTime(comment.createdUtc)}</span>
          {collapsed && (
            <>
              <span className="mrga-meta-sep" aria-hidden="true">
                -
              </span>
              <span className="mrga-collapsed-label">
                collapsed (+{hiddenCount} {hiddenCount === 1 ? 'reply' : 'replies'})
              </span>
            </>
          )}
        </div>

        {!collapsed && (
          <>
            {editing ? (
              <form className="mrga-reply-form" onSubmit={handleEditSubmit}>
                <div className="mrga-compose-bar">
                  <span className="mrga-field-help">Edit comment</span>
                  <div className="mrga-segmented" role="group" aria-label="Edit mode">
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={!editPreview}
                      onClick={() => setEditPreview(false)}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={editPreview}
                      onClick={() => setEditPreview(true)}
                    >
                      Preview
                    </button>
                  </div>
                </div>
                {editPreview ? (
                  <div className="mrga-md-preview">
                    <MarkdownText text={editText} onOpenExternal={onOpenExternal} />
                  </div>
                ) : (
                  <textarea
                    className="mrga-textarea"
                    rows={3}
                    value={editText}
                    onChange={(event) => setEditText(event.target.value)}
                  />
                )}
                {editError && <p className="mrga-form-error">{editError}</p>}
                <div className="mrga-state-actions">
                  <button
                    type="button"
                    className="mrga-btn"
                    onClick={() => {
                      setEditing(false)
                      setEditPreview(false)
                      setEditText(comment.body)
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="mrga-btn mrga-btn-accent"
                    disabled={editBusy || !editText.trim()}
                  >
                    {editBusy ? 'Saving...' : 'Save edit'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <MarkdownText
                  text={
                    translatedComment
                      ? translatedComment.text
                      : activeExternalTranslation
                        ? activeExternalTranslation.text
                        : comment.body
                  }
                  onOpenExternal={onOpenExternal}
                  onOpenImage={handleOpenMarkdownImage}
                />
                {translateCommentError && (
                  <p className="mrga-form-error" role="alert">
                    {translateCommentError}
                  </p>
                )}
                {translateCommentNotice && (
                  <p className="mrga-field-help" role="status">
                    {translateCommentNotice}
                  </p>
                )}
              </>
            )}

            {comment.media && comment.media.length > 0 && (
              <div className="mrga-comment-media-list">
                {comment.media.map((item) => (
                  <CommentMediaItem
                    key={item.id}
                    item={item}
                    onOpenExternal={onOpenInBrowser ?? onOpenExternal}
                    onOpenLightbox={onOpenLightbox}
                  />
                ))}
              </div>
            )}

            <div className="mrga-comment-actions">
              <span className="mrga-comment-vote-group">
                <button
                  type="button"
                  className={`mrga-comment-action-btn${comment.likes === true ? ' is-up' : ''}`}
                  aria-label={`Upvote comment by ${comment.author}`}
                  aria-pressed={comment.likes === true}
                  data-tooltip="Upvote"
                  data-tooltip-align="left"
                  onClick={() => onVoteComment(comment, comment.likes === true ? 0 : 1)}
                >
                  <IconVoteUp width={14} height={14} filled={comment.likes === true} />
                </button>
                <span
                  className={`mrga-comment-vote-score${
                    comment.likes === true ? ' is-up' : comment.likes === false ? ' is-down' : ''
                  }`}
                >
                  {formatCompactScore(comment.score)}
                </span>
                <button
                  type="button"
                  className={`mrga-comment-action-btn${comment.likes === false ? ' is-down' : ''}`}
                  aria-label={`Downvote comment by ${comment.author}`}
                  aria-pressed={comment.likes === false}
                  data-tooltip="Downvote"
                  onClick={() => onVoteComment(comment, comment.likes === false ? 0 : -1)}
                >
                  <IconVoteDown width={14} height={14} filled={comment.likes === false} />
                </button>
              </span>
              <button
                type="button"
                className={`mrga-comment-action-btn${replyOpen ? ' is-active' : ''}`}
                aria-label={`Reply to ${comment.author}`}
                aria-pressed={replyOpen}
                data-tooltip="Reply"
                onClick={handleOpenReply}
              >
                <IconReply width={14} height={14} />
              </button>
              <button
                type="button"
                className="mrga-comment-action-btn"
                aria-label={`Quote comment by ${comment.author}`}
                data-tooltip="Quote"
                onClick={handleQuoteSelection}
              >
                <IconQuote width={14} height={14} />
              </button>
              <button
                type="button"
                className={`mrga-comment-action-btn${copiedText ? ' is-copied' : ''}`}
                aria-label={copiedText ? 'Copied comment' : 'Copy comment'}
                data-tooltip={copiedText ? 'Copied' : 'Copy'}
                onClick={() => void handleCopyComment()}
              >
                {copiedText ? <IconCheck width={14} height={14} /> : <IconCopy width={14} height={14} />}
              </button>
              {onTranslateText &&
                (translatingComment ? (
                  <ActiveCommentTranslateButton
                    onClick={() => void handleToggleCommentTranslate()}
                  />
                ) : (
                  <button
                    type="button"
                    className={`mrga-comment-action-btn${translatedComment || activeExternalTranslation ? ' is-translated' : ''}`}
                    aria-label={
                      translatedComment || activeExternalTranslation
                        ? 'Show original comment'
                        : 'Translate comment'
                    }
                    aria-pressed={Boolean(translatedComment || activeExternalTranslation)}
                    data-tooltip={
                      translatedComment
                        ? `Show original (${translatedComment.from} -> ${translatedComment.to})`
                        : activeExternalTranslation
                          ? `Show original (${activeExternalTranslation.from} -> ${activeExternalTranslation.to})`
                          : 'Translate'
                    }
                    onClick={() => void handleToggleCommentTranslate()}
                  >
                    <IconTranslate width={14} height={14} />
                  </button>
                ))}
              {isOwnComment && onEditComment && !editing && (
                <button
                  type="button"
                  className="mrga-vote-inline"
                  onClick={() => setEditing(true)}
                >
                  <IconEdit width={11} height={11} /> Edit
                </button>
              )}
              {isOwnComment && onDeleteComment && !confirmDelete && (
                <button
                  type="button"
                  className="mrga-vote-inline mrga-vote-inline-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  <IconTrash width={11} height={11} /> Delete
                </button>
              )}
              {confirmDelete && (
                <span className="mrga-inline-confirm">
                  <button
                    type="button"
                    className="mrga-vote-inline mrga-vote-inline-danger"
                    disabled={deleteBusy}
                    onClick={() => void handleConfirmDelete()}
                  >
                    {deleteBusy ? 'Deleting...' : 'Confirm delete'}
                  </button>
                  <button
                    type="button"
                    className="mrga-vote-inline"
                    onClick={() => {
                      setConfirmDelete(false)
                      setDeleteError(null)
                    }}
                  >
                    Cancel
                  </button>
                </span>
              )}
            </div>
            {deleteError && <p className="mrga-form-error" role="alert">{deleteError}</p>}

            {replyOpen && (
              <form className="mrga-reply-form" onSubmit={handleReplySubmit}>
                <div className="mrga-compose-bar">
                  <label className="sr-only" htmlFor={`reply-${comment.id}`}>
                    Reply to {comment.author}
                  </label>
                  <span className="mrga-field-help">Reply to u/{comment.author}</span>
                  <div className="mrga-segmented" role="group" aria-label="Reply mode">
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={!replyPreview}
                      onClick={() => setReplyPreview(false)}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={replyPreview}
                      onClick={() => setReplyPreview(true)}
                    >
                      Preview
                    </button>
                  </div>
                </div>
                {replyPreview ? (
                  <div className="mrga-md-preview">
                    {replyText.trim() ? (
                      <MarkdownText text={replyText} onOpenExternal={onOpenExternal} />
                    ) : (
                      <span className="mrga-field-help">Nothing to preview yet.</span>
                    )}
                  </div>
                ) : (
                  <textarea
                    id={`reply-${comment.id}`}
                    className="mrga-textarea"
                    rows={3}
                    value={replyText}
                    placeholder="Write a reply..."
                    onChange={(event) => setReplyText(event.target.value)}
                  />
                )}
                {replyError && <p className="mrga-form-error">{replyError}</p>}
                <div className="mrga-state-actions">
                  <button
                    type="button"
                    className="mrga-btn"
                    onClick={() => {
                      setReplyOpen(false)
                      setReplyPreview(false)
                    }}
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
                    currentUsername={currentUsername}
                    activeMatchId={activeMatchId}
                    matchIdSet={matchIdSet}
                    autoCollapseAutoMod={autoCollapseAutoMod}
                    forceExpandedIds={forceExpandedIds}
                    onVoteComment={onVoteComment}
                    onSubmitComment={onSubmitComment}
                    onEditComment={onEditComment}
                    onDeleteComment={onDeleteComment}
                    onLoadMoreComments={onLoadMoreComments}
                    onSelectUser={onSelectUser}
                    onOpenExternal={onOpenExternal}
                    onOpenInBrowser={onOpenInBrowser}
                    onOpenLightbox={onOpenLightbox}
                    onTranslateText={onTranslateText}
                    onCommentTranslateStateChange={onCommentTranslateStateChange}
                  />
                ))}
              </div>
            )}

            {comment.moreChildren && onLoadMoreComments && (
              <div className="mrga-more-comments">
                <button
                  type="button"
                  className="mrga-vote-inline mrga-more-comments-btn"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? (
                    <span className="mrga-loading-inline">
                      <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                      <span>Loading replies...</span>
                    </span>
                  ) : (
                    `Load more replies (${comment.moreChildren.count})`
                  )}
                </button>
                {moreError && (
                  <p className="mrga-form-error" role="alert">
                    {moreError}
                  </p>
                )}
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
  autoPlay,
  globalMuted = false,
  pausedExternally = false,
  onOpenExternal,
  onSaveMedia,
  onResolveRedgifs
}: {
  post: RedditPost
  media: Extract<RedditPost['media'], { kind: 'video' }>
  autoPlay: boolean
  globalMuted?: boolean
  pausedExternally?: boolean
  onOpenExternal: (url: string) => void
  onSaveMedia?: (params: SaveMediaParams) => Promise<SaveMediaResult>
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
}) {
  const [resolving, setResolving] = useState(Boolean(media.redgifsSlug))
  const [resolved, setResolved] = useState<RedgifsResolveResult | null>(null)
  const [candidateIdx, setCandidateIdx] = useState(0)
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')

  useEffect(() => {
    setCandidateIdx(0)
    setResolved(null)
    setSaveState('idle')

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
  const hdIdx = candidates.findIndex(
    (c) => c.kind === 'video' && c.source === 'redgifs' && c.quality === 'HD'
  )
  const sdIdx = candidates.findIndex(
    (c) => c.kind === 'video' && c.source === 'redgifs' && c.quality === 'SD'
  )
  const canToggleQuality = Boolean(
    active && active.kind === 'video' && active.source === 'redgifs' && hdIdx >= 0 && sdIdx >= 0
  )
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

  const handleSave = async () => {
    if (!onSaveMedia) return
    try {
      const res = await onSaveMedia({
        url: active.url,
        kind: active.kind === 'gif' ? 'gif' : 'video',
        suggestedName: `${post.subreddit}-${post.id}`,
        audioUrls: active.source === 'reddit' && !media.redgifsSlug ? media.audioUrls : undefined
      })
      if (res.canceled) return
      setSaveState(res.ok ? 'saved' : 'error')
    } catch {
      setSaveState('error')
    }
    window.setTimeout(() => setSaveState('idle'), 1600)
  }

  return (
    <div className="mrga-media-frame">
      <div className="mrga-media-stage" style={{ aspectRatio: String(stageRatio) }}>
        {active.kind === 'video' ? (
          <VideoPlayer
            key={post.id}
            src={active.url}
            audioUrls={active.source === 'reddit' && !media.redgifsSlug ? media.audioUrls : undefined}
            poster={posterUrl}
            initialMuted={active.muted}
            globalMuted={globalMuted}
            audioDisabled={audioDisabled}
            loop
            autoPlay={autoPlay}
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
      <div className="mrga-media-bar">
        {showFallbackNote ? (
          <p className="mrga-media-note">RedGIFs unavailable. Playing Reddit preview.</p>
        ) : (
          <span />
        )}
        {onSaveMedia && (
          <button
            type="button"
            className="mrga-btn mrga-btn-sm"
            onClick={() => void handleSave()}
          >
            {saveState === 'saved' ? <IconCheck width={12} height={12} /> : <IconDownload width={12} height={12} />}
            <span>{saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Failed' : 'Save'}</span>
          </button>
        )}
      </div>
    </div>
  )
}

const PostMedia = memo(function PostMedia({
  post,
  blurNsfw,
  blurSpoilers,
  videoAutoplay,
  videoMuted = false,
  pausedExternally = false,
  slideIdx: controlledSlideIdx,
  onChangeSlideIdx,
  revealed: controlledRevealed,
  onReveal,
  onOpenExternal,
  onOpenInBrowser,
  onOpenLightbox,
  onCopyImage,
  onSaveMedia,
  onResolveRedgifs
}: {
  post: RedditPost
  blurNsfw: boolean
  blurSpoilers: boolean
  videoAutoplay: VideoAutoplayMode
  videoMuted?: boolean
  pausedExternally?: boolean
  slideIdx?: number
  onChangeSlideIdx?: (next: number) => void
  revealed?: boolean
  onReveal?: () => void
  onOpenExternal: (url: string) => void
  onOpenInBrowser?: (url: string) => void
  onOpenLightbox: (items: LightboxItem[], index?: number) => void
  onCopyImage?: (url: string) => Promise<{ ok: boolean; error?: string }>
  onSaveMedia?: (params: SaveMediaParams) => Promise<SaveMediaResult>
  onResolveRedgifs: (slug: string) => Promise<RedgifsResolveResult>
}) {
  const openInBrowser = onOpenInBrowser ?? onOpenExternal
  const [internalSlideIdx, setInternalSlideIdx] = useState(0)
  const slideIdx = controlledSlideIdx ?? internalSlideIdx
  const setSlideIdx = useCallback(
    (value: number | ((prev: number) => number)) => {
      const next = typeof value === 'function' ? value(slideIdx) : value
      if (onChangeSlideIdx) onChangeSlideIdx(next)
      else setInternalSlideIdx(next)
    },
    [onChangeSlideIdx, slideIdx]
  )
  const [imgError, setImgError] = useState(false)
  const [internalRevealed, setInternalRevealed] = useState(false)
  const revealed = controlledRevealed ?? internalRevealed
  const revealMedia = () => {
    if (onReveal) onReveal()
    else setInternalRevealed(true)
  }
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')

  useEffect(() => {
    setInternalSlideIdx(0)
    setImgError(false)
    setInternalRevealed(false)
    setCopyState('idle')
    setSaveState('idle')
  }, [post.id])

  useEffect(() => {
    setImgError(false)
  }, [slideIdx])

  const shouldBlur =
    !revealed &&
    post.media.kind !== 'none' &&
    (post.media.kind !== 'link' || Boolean(post.media.previewUrl)) &&
    ((post.over18 && blurNsfw) || (post.spoiler && blurSpoilers))

  if (shouldBlur) {
    const label = post.over18 && post.spoiler ? 'NSFW & Spoiler' : post.over18 ? 'NSFW' : 'Spoiler'
    return (
      <div className="mrga-media-frame">
        <div className="mrga-media-blur-curtain">
          <span className="mrga-nsfw-tag">{label}</span>
          <p>Media hidden by your safety settings.</p>
          <button type="button" className="mrga-btn" onClick={revealMedia}>
            Reveal media
          </button>
        </div>
      </div>
    )
  }

  const runCopy = async (url: string) => {
    if (!onCopyImage) return
    try {
      const res = await onCopyImage(url)
      setCopyState(res.ok ? 'copied' : 'error')
    } catch {
      setCopyState('error')
    }
    window.setTimeout(() => setCopyState('idle'), 1500)
  }

  const runSave = async (url: string, suffix = '') => {
    if (!onSaveMedia) return
    try {
      const res = await onSaveMedia({
        url,
        kind: /\.gif(?:$|\?)/i.test(url) ? 'gif' : 'image',
        suggestedName: `${post.subreddit}-${post.id}${suffix}`
      })
      if (res.canceled) return
      setSaveState(res.ok ? 'saved' : 'error')
    } catch {
      setSaveState('error')
    }
    window.setTimeout(() => setSaveState('idle'), 1500)
  }

  if (post.media.kind === 'image') {
    const imageUrl = post.media.url
    const fullUrl = post.media.fullUrl || imageUrl
    const stageRatio = computeMediaAspectRatio(post.media.width, post.media.height, 16 / 10)
    if (imgError) {
      return (
        <div className="mrga-link-card">
          <span>Could not load image preview.</span>
          <button type="button" className="mrga-btn" onClick={() => openInBrowser(fullUrl)}>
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
            onClick={() => onOpenLightbox([{ url: fullUrl, fallbackUrl: imageUrl }], 0)}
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
        {(onCopyImage || onSaveMedia) && (
          <div className="mrga-media-bar">
            <span />
            <div className="mrga-media-bar-actions">
              {onCopyImage && (
                <button type="button" className="mrga-btn mrga-btn-sm" onClick={() => void runCopy(fullUrl)}>
                  {copyState === 'copied' ? <IconCheck width={12} height={12} /> : <IconCopy width={12} height={12} />}
                  <span>{copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Failed' : 'Copy image'}</span>
                </button>
              )}
              {onSaveMedia && (
                <button type="button" className="mrga-btn mrga-btn-sm" onClick={() => void runSave(fullUrl)}>
                  {saveState === 'saved' ? <IconCheck width={12} height={12} /> : <IconDownload width={12} height={12} />}
                  <span>{saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Failed' : 'Save'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (post.media.kind === 'gallery') {
    const items = post.media.items
    const active = items[slideIdx] || items[0]
    if (!active) return null
    const fullUrl = active.fullUrl || active.url
    const lightboxItems: LightboxItem[] = items.map((it) => ({
      url: it.fullUrl || it.url,
      fallbackUrl: it.url,
      caption: it.caption
    }))
    const slideRatios = items
      .filter(
        (it) =>
          typeof it.width === 'number' &&
          typeof it.height === 'number' &&
          it.width > 0 &&
          it.height > 0
      )
      .map((it) => computeMediaAspectRatio(it.width, it.height, 4 / 3))
    const stageRatio = slideRatios.length > 0 ? Math.min(...slideRatios) : 4 / 3
    return (
      <div className="mrga-media-frame">
        {imgError ? (
          <div className="mrga-link-card">
            <span>Could not load image preview.</span>
            <button type="button" className="mrga-btn" onClick={() => openInBrowser(fullUrl)}>
              Open image in browser
            </button>
          </div>
        ) : (
          <div className="mrga-media-stage" style={{ aspectRatio: String(stageRatio) }}>
            <button
              type="button"
              className="mrga-media-img-btn"
              aria-label="Open gallery image fullscreen"
              onClick={() => onOpenLightbox(lightboxItems, slideIdx)}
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
          <div className="mrga-media-bar-actions">
            {onCopyImage && (
              <button
                type="button"
                className="mrga-btn"
                aria-label="Copy current gallery image"
                onClick={() => void runCopy(fullUrl)}
              >
                {copyState === 'copied' ? <IconCheck width={14} height={14} /> : <IconCopy width={14} height={14} />}
              </button>
            )}
            {onSaveMedia && (
              <button
                type="button"
                className="mrga-btn"
                aria-label="Save current gallery image"
                onClick={() => void runSave(fullUrl, `-${slideIdx + 1}`)}
              >
                {saveState === 'saved' ? <IconCheck width={14} height={14} /> : <IconDownload width={14} height={14} />}
              </button>
            )}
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
      </div>
    )
  }

  if (post.media.kind === 'video') {
    return (
      <VideoMediaPlayer
        post={post}
        media={post.media}
        autoPlay={videoAutoplay === 'autoplay-muted'}
        globalMuted={videoMuted}
        pausedExternally={pausedExternally}
        onOpenExternal={openInBrowser}
        onSaveMedia={onSaveMedia}
        onResolveRedgifs={onResolveRedgifs}
      />
    )
  }

  if (post.media.kind === 'link') {
    const linkMedia = post.media
    const linkUrl = linkMedia.url
    const showPreview = Boolean(linkMedia.previewUrl) && !imgError
    const footer = (
      <div className="mrga-link-card">
        <div className="mrga-link-card-meta">
          <span className="mrga-link-card-domain">{linkMedia.domain || linkUrl}</span>
          {linkMedia.domain && linkUrl !== linkMedia.domain && (
            <span className="mrga-link-card-url">{linkUrl}</span>
          )}
        </div>
        <button type="button" className="mrga-btn" onClick={() => onOpenExternal(linkUrl)}>
          Open link
        </button>
      </div>
    )
    if (!showPreview) {
      return footer
    }
    return (
      <div className="mrga-link-preview-card">
        <button
          type="button"
          className="mrga-link-preview-btn"
          aria-label={`Open ${linkMedia.domain || linkUrl}`}
          onClick={() => onOpenExternal(linkUrl)}
        >
          <img
            src={linkMedia.previewUrl}
            alt={post.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="mrga-link-preview-img"
            onError={() => setImgError(true)}
          />
        </button>
        {footer}
      </div>
    )
  }

  return null
})

export const ThreadPane = memo(function ThreadPane({
  thread,
  inboxItem = null,
  status,
  error,
  commentsLoading = false,
  commentsError = null,
  commentsDeferred = false,
  onLoadDeferredComments,
  onRetryComments,
  density = 'compact',
  currentUsername = null,
  blurNsfw = true,
  blurSpoilers = true,
  videoAutoplay = 'autoplay-muted',
  videoMuted = false,
  collapseAutoModerator = false,
  findRequestNonce = 0,
  translatePostNonce = 0,
  lightboxRequestNonce = 0,
  galleryStepRequest = null,
  isNarrow,
  focusMode,
  mediaPaused = false,
  onToggleFocusMode,
  onOpenExternal,
  onOpenInBrowser,
  onSelectSubreddit,
  onSelectUser,
  onCloseThread,
  onRetry,
  onChangeCommentSort,
  onVotePost,
  onSavePost,
  onHidePost,
  onUnhidePost,
  onVoteComment,
  onSubmitComment,
  onEditComment,
  onDeleteComment,
  onLoadMoreComments,
  onCopyImage,
  onSaveMedia,
  onMarkInboxItemRead,
  onResolveRedgifs,
  savedFolders = [],
  savedItemFolders,
  onTogglePostFolder,
  onTranslateText,
  translationProgress = null
}: ThreadPaneProps) {
  const openInBrowser = onOpenInBrowser ?? onOpenExternal
  const defaultResolveRedgifs = useCallback(
    (slug: string) => window.mrga?.resolveRedgifs(slug) ?? Promise.resolve({ ok: false }),
    []
  )
  const resolveRedgifsFn = onResolveRedgifs ?? defaultResolveRedgifs
  const [commentText, setCommentText] = useState('')
  const [commentPreview, setCommentPreview] = useState(false)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [lightboxState, setLightboxState] = useState<{ items: LightboxItem[]; index: number } | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const copyTimerRef = useRef<number | null>(null)
  const [pmReplyText, setPmReplyText] = useState('')
  const [pmReplyError, setPmReplyError] = useState<string | null>(null)
  const [pmReplySent, setPmReplySent] = useState(false)
  const [pmSubmitting, setPmSubmitting] = useState(false)
  const [visibleTopCount, setVisibleTopCount] = useState(COMMENTS_BATCH_SIZE)
  const [rootMoreLoading, setRootMoreLoading] = useState(false)
  const [rootMoreError, setRootMoreError] = useState<string | null>(null)
  const [folderMenuOpen, setFolderMenuOpen] = useState(false)
  const [newFolderDraft, setNewFolderDraft] = useState('')
  const [folderPickerError, setFolderPickerError] = useState<string | null>(null)
  const [postTranslation, setPostTranslation] = useState<{
    title: string
    selftext: string | null
    from: string
    to: string
  } | null>(null)
  const [translatingPost, setTranslatingPost] = useState(false)
  const [translatePostError, setTranslatePostError] = useState<string | null>(null)
  const [translatePostNotice, setTranslatePostNotice] = useState<string | null>(null)
  const translatePostNoticeTimerRef = useRef<number | null>(null)
  const postTranslateReqRef = useRef(0)
  const [activeTranslatingCommentId, setActiveTranslatingCommentId] = useState<string | null>(null)
  const handleCommentTranslateStateChange = useCallback((commentId: string, active: boolean) => {
    setActiveTranslatingCommentId((prev) => {
      if (active) return commentId
      return prev === commentId ? null : prev
    })
  }, [])

  // In-thread search
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIdx, setFindIdx] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const progressBarRef = useRef<HTMLDivElement>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [gallerySlideIdx, setGallerySlideIdx] = useState(0)
  const [mediaRevealed, setMediaRevealed] = useState(false)
  const [batchTranslations, setBatchTranslations] = useState<
    Record<string, { text: string; from: string; to: string; sourceBody: string }>
  >({})
  const [batchTranslating, setBatchTranslating] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [batchNotice, setBatchNotice] = useState<string | null>(null)
  const batchNoticeTimerRef = useRef<number | null>(null)
  const batchTranslateReqRef = useRef(0)
  const lastTranslatePostNonceRef = useRef(translatePostNonce)
  const lastLightboxNonceRef = useRef(lightboxRequestNonce)
  const lastGalleryStepNonceRef = useRef(galleryStepRequest?.nonce ?? 0)
  const handleTranslatePostRef = useRef<() => Promise<void>>(async () => undefined)

  const post = thread?.post ?? null
  const activePostIdRef = useRef<string | null>(post?.id ?? null)
  activePostIdRef.current = post?.id ?? null
  const activeInboxIdRef = useRef<string | null>(inboxItem?.id ?? null)
  activeInboxIdRef.current = inboxItem?.id ?? null
  const fullPermalink = post ? `https://old.reddit.com${post.permalink}` : null
  const sharePermalink = post ? `https://www.reddit.com${post.permalink}` : null

  const clearExternalTranslation = useCallback((commentId: string) => {
    setBatchTranslations((prev) => {
      if (!(commentId in prev)) return prev
      const next = { ...prev }
      delete next[commentId]
      return next
    })
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let rafId: number | null = null
    const updateProgress = () => {
      rafId = null
      const maxScroll = el.scrollHeight - el.clientHeight
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${ratio})`
      }
      const shouldShow = el.scrollTop > 420
      setShowBackToTop((prev) => (prev === shouldShow ? prev : shouldShow))
    }
    const onScroll = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(updateProgress)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && el.firstElementChild) {
      ro = new ResizeObserver(onScroll)
      ro.observe(el.firstElementChild)
    }
    updateProgress()
    return () => {
      el.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [post?.id, inboxItem?.id, thread?.comments.length, commentsLoading])

  useEffect(() => {
    return () => {
      batchTranslateReqRef.current += 1
      if (batchNoticeTimerRef.current !== null) {
        window.clearTimeout(batchNoticeTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    batchTranslateReqRef.current += 1
    setBatchTranslations({})
    setBatchTranslating(false)
    setBatchProgress(null)
    setBatchError(null)
    setBatchNotice(null)
    setRootMoreLoading(false)
    setRootMoreError(null)
    if (batchNoticeTimerRef.current !== null) {
      window.clearTimeout(batchNoticeTimerRef.current)
      batchNoticeTimerRef.current = null
    }
  }, [post?.id, thread?.sort])

  useEffect(() => {
    if (!commentsDeferred || !onLoadDeferredComments) return
    const el = scrollRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY > 0) {
        onLoadDeferredComments(false)
      }
    }
    const onScroll = () => {
      if (el.scrollTop > 24) {
        onLoadDeferredComments(false)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: true })
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('scroll', onScroll)
    }
  }, [commentsDeferred, onLoadDeferredComments])

  useEffect(() => {
    setVisibleTopCount(COMMENTS_BATCH_SIZE)
  }, [post?.id, thread?.sort])

  useEffect(() => {
    setLightboxState(null)
    setCommentText('')
    setCommentPreview(false)
    setCommentError(null)
    setCopiedLink(false)
    setFindOpen(false)
    setFindQuery('')
    setFindIdx(0)
    setRootMoreError(null)
    setFolderMenuOpen(false)
    setNewFolderDraft('')
    setFolderPickerError(null)
    postTranslateReqRef.current += 1
    setPostTranslation(null)
    setTranslatingPost(false)
    setTranslatePostError(null)
    setTranslatePostNotice(null)
    if (translatePostNoticeTimerRef.current !== null) {
      window.clearTimeout(translatePostNoticeTimerRef.current)
      translatePostNoticeTimerRef.current = null
    }
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = 'scaleX(0)'
    }
    setShowBackToTop(false)
    setGallerySlideIdx(0)
    setMediaRevealed(false)
    setActiveTranslatingCommentId(null)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
  }, [post?.id])

  useEffect(() => {
    if (!findOpen || !post || lightboxState) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setFindOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [findOpen, post, lightboxState])

  const lastFindRequestNonceRef = useRef(0)
  useEffect(() => {
    if (findRequestNonce > 0 && findRequestNonce !== lastFindRequestNonceRef.current && post) {
      setFindOpen(true)
      const timer = window.setTimeout(() => {
        lastFindRequestNonceRef.current = findRequestNonce
        findInputRef.current?.focus()
      }, 20)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [findRequestNonce, post])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      if (translatePostNoticeTimerRef.current !== null) {
        window.clearTimeout(translatePostNoticeTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setPmReplyText('')
    setPmReplyError(null)
    setPmReplySent(false)
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [inboxItem?.id])

  const matchIds = useMemo(() => {
    if (!thread || !findOpen || !findQuery.trim()) return []
    return findMatchingCommentIds(thread.comments, findQuery)
  }, [thread, findOpen, findQuery])

  const matchIdSet = useMemo(() => new Set(matchIds), [matchIds])
  const forceExpandedIds = useMemo(() => {
    if (!thread || matchIdSet.size === 0) return new Set<string>()
    const ids = collectAncestorIds(thread.comments, matchIdSet)
    for (const id of matchIdSet) {
      ids.add(id)
    }
    return ids
  }, [thread, matchIdSet])

  const activeMatchId = matchIds.length > 0 ? matchIds[findIdx % matchIds.length] : null

  useEffect(() => {
    setFindIdx(0)
  }, [findQuery])

  useEffect(() => {
    if (!activeMatchId || !thread) return
    // Ensure the top-level branch containing the match is rendered
    const topIdx = thread.comments.findIndex(
      (root) =>
        root.id === activeMatchId ||
        collectAncestorIds([root], new Set([activeMatchId])).size > 0
    )
    if (topIdx >= visibleTopCount) {
      setVisibleTopCount(topIdx + 10)
    }
    const timer = window.setTimeout(() => {
      const el = scrollRef.current?.querySelector(`[data-comment-id="${activeMatchId}"]`)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    }, 30)
    return () => window.clearTimeout(timer)
  }, [activeMatchId, thread, visibleTopCount])

  const stepMatch = useCallback(
    (delta: number) => {
      if (matchIds.length === 0) return
      setFindIdx((prev) => (prev + delta + matchIds.length) % matchIds.length)
    },
    [matchIds.length]
  )

  const openLightbox = useCallback((items: LightboxItem[], index = 0) => {
    setLightboxState({ items, index })
  }, [])

  const handleOpenMarkdownImage = useCallback(
    (url: string, caption?: string) => {
      openLightbox([{ url, caption }], 0)
    },
    [openLightbox]
  )

  const handleCopyLink = useCallback(async () => {
    if (!sharePermalink) return
    const copied = await copyTextSafe(sharePermalink)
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
    const targetPostId = post.id
    setSubmitting(true)
    setCommentError(null)
    try {
      const res = await onSubmitComment(post.fullname, commentText.trim())
      if (activePostIdRef.current !== targetPostId) return
      if (res.ok) {
        setCommentText('')
        setCommentPreview(false)
      } else {
        setCommentError(res.error || 'Could not post comment.')
      }
    } catch {
      if (activePostIdRef.current === targetPostId) {
        setCommentError('Could not post comment.')
      }
    } finally {
      if (activePostIdRef.current === targetPostId) {
        setSubmitting(false)
      }
    }
  }

  const handlePmReply = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!inboxItem || !pmReplyText.trim()) return
    const targetInboxId = inboxItem.id
    setPmSubmitting(true)
    setPmReplyError(null)
    setPmReplySent(false)
    try {
      const res = await onSubmitComment(inboxItem.fullname, pmReplyText.trim())
      if (activeInboxIdRef.current !== targetInboxId) return
      if (res.ok) {
        setPmReplyText('')
        setPmReplySent(true)
      } else {
        setPmReplyError(res.error || 'Could not send reply.')
      }
    } catch {
      if (activeInboxIdRef.current === targetInboxId) {
        setPmReplyError('Could not send reply.')
      }
    } finally {
      if (activeInboxIdRef.current === targetInboxId) {
        setPmSubmitting(false)
      }
    }
  }

  const handleLoadRootMore = async () => {
    if (!thread?.moreComments || !onLoadMoreComments || rootMoreLoading) return
    const targetPostId = post?.id ?? null
    setRootMoreLoading(true)
    setRootMoreError(null)
    try {
      const res = await onLoadMoreComments(thread.moreComments, true)
      if (activePostIdRef.current !== targetPostId) return
      if (res && !res.ok) {
        setRootMoreError(res.error || 'Could not load more comments.')
      }
    } catch {
      if (activePostIdRef.current === targetPostId) {
        setRootMoreError('Could not load more comments.')
      }
    } finally {
      if (activePostIdRef.current === targetPostId) {
        setRootMoreLoading(false)
      }
    }
  }

  const postFolders = post && savedItemFolders ? (savedItemFolders[post.id] ?? []) : []

  const handleTogglePostTranslate = async () => {
    if (!post || !onTranslateText || translatingPost) return
    if (postTranslation) {
      postTranslateReqRef.current += 1
      setPostTranslation(null)
      setTranslatePostError(null)
      return
    }
    const reqId = ++postTranslateReqRef.current
    setTranslatingPost(true)
    setTranslatePostError(null)
    setTranslatePostNotice(null)
    if (translatePostNoticeTimerRef.current !== null) {
      window.clearTimeout(translatePostNoticeTimerRef.current)
      translatePostNoticeTimerRef.current = null
    }
    try {
      const titleRes = await onTranslateText(post.title)
      if (postTranslateReqRef.current !== reqId) return
      if (!titleRes.ok || !titleRes.translatedText) {
        setTranslatePostError(titleRes.error || 'Could not translate post.')
        return
      }
      let translatedBody: string | null = null
      let bodyUnchanged = true
      if (post.selftext.trim()) {
        const bodyRes = await onTranslateText(post.selftext)
        if (postTranslateReqRef.current !== reqId) return
        if (!bodyRes.ok || !bodyRes.translatedText) {
          setTranslatePostError(bodyRes.error || 'Could not translate post body.')
          return
        }
        translatedBody = bodyRes.translatedText
        bodyUnchanged = Boolean(bodyRes.unchanged)
      }
      if (titleRes.unchanged && bodyUnchanged) {
        const langName = titleRes.to === 'en' ? 'English' : 'Russian'
        setTranslatePostNotice(`Already in ${langName}.`)
        translatePostNoticeTimerRef.current = window.setTimeout(() => {
          translatePostNoticeTimerRef.current = null
          setTranslatePostNotice(null)
        }, 3000)
        return
      }
      setPostTranslation({
        title: titleRes.translatedText,
        selftext: translatedBody,
        from: (titleRes.from || 'en').toUpperCase(),
        to: (titleRes.to || 'ru').toUpperCase()
      })
    } catch {
      if (postTranslateReqRef.current === reqId) {
        setTranslatePostError('Could not translate post.')
      }
    } finally {
      if (postTranslateReqRef.current === reqId) {
        setTranslatingPost(false)
      }
    }
  }
  handleTranslatePostRef.current = handleTogglePostTranslate

  useEffect(() => {
    if (translatePostNonce <= 0 || translatePostNonce === lastTranslatePostNonceRef.current) return
    lastTranslatePostNonceRef.current = translatePostNonce
    if (post && onTranslateText) {
      void handleTranslatePostRef.current()
    }
  }, [translatePostNonce, post, onTranslateText])

  useEffect(() => {
    if (!galleryStepRequest || galleryStepRequest.nonce <= 0) return
    if (galleryStepRequest.nonce === lastGalleryStepNonceRef.current) return
    lastGalleryStepNonceRef.current = galleryStepRequest.nonce
    if (!post || post.media.kind !== 'gallery') return
    const len = post.media.items.length
    if (len <= 1) return
    setGallerySlideIdx((prev) => Math.min(len - 1, Math.max(0, prev + galleryStepRequest.delta)))
  }, [galleryStepRequest, post])

  useEffect(() => {
    if (lightboxRequestNonce <= 0 || lightboxRequestNonce === lastLightboxNonceRef.current) return
    lastLightboxNonceRef.current = lightboxRequestNonce
    if (!post) return
    const isBlurred =
      !mediaRevealed &&
      post.media.kind !== 'none' &&
      (post.media.kind !== 'link' || Boolean(post.media.previewUrl)) &&
      ((post.over18 && blurNsfw) || (post.spoiler && blurSpoilers))
    if (isBlurred) {
      setMediaRevealed(true)
      return
    }
    if (post.media.kind === 'image') {
      openLightbox([{ url: post.media.fullUrl || post.media.url, fallbackUrl: post.media.url }], 0)
    } else if (post.media.kind === 'gallery' && post.media.items.length > 0) {
      const items: LightboxItem[] = post.media.items.map((it) => ({
        url: it.fullUrl || it.url,
        fallbackUrl: it.url,
        caption: it.caption
      }))
      openLightbox(items, Math.min(items.length - 1, Math.max(0, gallerySlideIdx)))
    }
  }, [lightboxRequestNonce, post, gallerySlideIdx, openLightbox, mediaRevealed, blurNsfw, blurSpoilers])

  const handleBatchTranslateComments = async () => {
    if (!onTranslateText || !thread) return
    if (batchTranslating) {
      batchTranslateReqRef.current += 1
      setBatchTranslating(false)
      setBatchProgress(null)
      return
    }
    if (Object.keys(batchTranslations).length > 0) {
      setBatchTranslations({})
      setBatchError(null)
      setBatchNotice(null)
      return
    }
    const candidates = thread.comments
      .slice(0, visibleTopCount)
      .filter((comment) => {
        const body = comment.body.trim()
        if (!body || body === '[deleted]' || body === '[removed]') return false
        if (collapseAutoModerator && isAutoModeratorComment(comment)) return false
        return true
      })
      .slice(0, 25)
    if (candidates.length === 0) return

    const reqId = ++batchTranslateReqRef.current
    setBatchTranslating(true)
    setBatchError(null)
    setBatchNotice(null)
    if (batchNoticeTimerRef.current !== null) {
      window.clearTimeout(batchNoticeTimerRef.current)
      batchNoticeTimerRef.current = null
    }
    setBatchProgress({ done: 0, total: candidates.length })
    let translatedAny = false
    let hadError = false
    let lastTo: string | undefined
    try {
      for (let i = 0; i < candidates.length; i += 1) {
        if (batchTranslateReqRef.current !== reqId) return
        const comment = candidates[i]
        const res = await onTranslateText(comment.body)
        if (batchTranslateReqRef.current !== reqId) return
        if (!res.ok) {
          hadError = true
          setBatchError(res.error || 'Could not translate comments.')
          break
        }
        lastTo = res.to
        if (res.translatedText && !res.unchanged) {
          translatedAny = true
          setBatchTranslations((prev) => ({
            ...prev,
            [comment.id]: {
              text: res.translatedText!,
              from: (res.from || 'en').toUpperCase(),
              to: (res.to || 'ru').toUpperCase(),
              sourceBody: comment.body
            }
          }))
        }
        setBatchProgress({ done: i + 1, total: candidates.length })
      }
      if (!translatedAny && !hadError && batchTranslateReqRef.current === reqId) {
        const langName = lastTo === 'en' ? 'English' : 'Russian'
        setBatchNotice(`Top comments are already in ${langName}.`)
        batchNoticeTimerRef.current = window.setTimeout(() => {
          batchNoticeTimerRef.current = null
          setBatchNotice(null)
        }, 3000)
      }
    } catch {
      if (batchTranslateReqRef.current === reqId) {
        setBatchError('Could not translate comments.')
      }
    } finally {
      if (batchTranslateReqRef.current === reqId) {
        setBatchTranslating(false)
        setBatchProgress(null)
      }
    }
  }

  const showInboxReader = status === 'empty' && Boolean(inboxItem)
  const headerTitle = post
    ? `r/${post.subreddit}`
    : showInboxReader && inboxItem
      ? inboxItem.subject
      : 'Reader'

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
          {post && onSelectSubreddit ? (
            <button
              type="button"
              className="mrga-pane-title mrga-pane-title-btn"
              title={headerTitle}
              onClick={() => onSelectSubreddit(post.subreddit)}
            >
              {headerTitle}
            </button>
          ) : (
            <span className="mrga-pane-title" title={headerTitle}>{headerTitle}</span>
          )}
        </div>

        <div className="mrga-detail-actions">
          {fullPermalink && (
            <>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label="Find in comments"
                aria-pressed={findOpen}
                data-tooltip="Find in comments (Cmd/Ctrl+F)"
                data-tooltip-align="right"
                onClick={() => {
                  setFindOpen((prev) => {
                    const next = !prev
                    if (next) window.setTimeout(() => findInputRef.current?.focus(), 20)
                    return next
                  })
                }}
              >
                <IconSearch width={15} height={15} />
              </button>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label={focusMode ? 'Exit reading focus mode' : 'Expand reading pane'}
                aria-pressed={focusMode}
                data-tooltip={
                  focusMode ? 'Exit focus mode (Cmd/Ctrl+\\)' : 'Expand reading pane (Cmd/Ctrl+\\)'
                }
                data-tooltip-align="right"
                onClick={onToggleFocusMode}
              >
                <IconExpand />
              </button>
              <button
                type="button"
                className="mrga-icon-btn"
                aria-label="Open in browser"
                data-tooltip="Open in browser"
                data-tooltip-align="right"
                onClick={() => openInBrowser(fullPermalink)}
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
              data-tooltip="Close thread (Esc)"
              data-tooltip-align="right"
              onClick={onCloseThread}
            >
              <IconClose />
            </button>
          )}
        </div>
      </div>

      {findOpen && post && (
        <div className="mrga-find-bar" role="search" aria-label="Find in comments">
          <IconSearch width={13} height={13} />
          <input
            ref={findInputRef}
            type="text"
            className="mrga-find-input"
            placeholder="Find in comments..."
            value={findQuery}
            onChange={(event) => setFindQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                stepMatch(event.shiftKey ? -1 : 1)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setFindOpen(false)
              }
            }}
          />
          <span className="mrga-find-count">
            {findQuery.trim()
              ? matchIds.length > 0
                ? `${(findIdx % matchIds.length) + 1} / ${matchIds.length}`
                : '0 / 0'
              : ''}
          </span>
          <button
            type="button"
            className="mrga-icon-btn mrga-find-btn"
            aria-label="Previous match"
            disabled={matchIds.length === 0}
            onClick={() => stepMatch(-1)}
          >
            <IconChevronUp width={14} height={14} />
          </button>
          <button
            type="button"
            className="mrga-icon-btn mrga-find-btn"
            aria-label="Next match"
            disabled={matchIds.length === 0}
            onClick={() => stepMatch(1)}
          >
            <IconChevronDown width={14} height={14} />
          </button>
          <button
            type="button"
            className="mrga-icon-btn mrga-find-btn"
            aria-label="Close find"
            onClick={() => setFindOpen(false)}
          >
            <IconClose width={13} height={13} />
          </button>
        </div>
      )}

      {(post || showInboxReader) && (
        <div className="mrga-read-progress" aria-hidden="true">
          <div className="mrga-read-progress-bar" ref={progressBarRef} />
        </div>
      )}

      <div className="mrga-thread-scroll" ref={scrollRef} tabIndex={-1}>
        {status === 'empty' && !inboxItem && (
          <div className="mrga-thread-empty">
            <div className="mrga-state-card">
              <h2>Select a post to read</h2>
              <p>
                Click any post in the feed to read the full discussion here while keeping your
                scroll position intact.
              </p>
              <p className="mrga-field-help">
                Keyboard: Up/Down to browse, J/K to move, U/D to vote, H to hide, ? for help.
              </p>
            </div>
          </div>
        )}

        {showInboxReader && inboxItem && (
          <article className="mrga-article">
            <header className="mrga-article-header">
              <div className="mrga-post-meta">
                {onSelectUser && inboxItem.author && inboxItem.author !== '[deleted]' ? (
                  <button
                    type="button"
                    className="mrga-meta-link-btn"
                    onClick={() => onSelectUser(inboxItem.author)}
                  >
                    u/{inboxItem.author}
                  </button>
                ) : (
                  <span>u/{inboxItem.author}</span>
                )}
                {inboxItem.subreddit && (
                  <>
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
                    <span className="mrga-post-sub">r/{inboxItem.subreddit}</span>
                  </>
                )}
                {inboxItem.createdUtc > 0 && (
                  <>
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
                    <span>{formatRelativeTime(inboxItem.createdUtc)}</span>
                  </>
                )}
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
              <MarkdownText
                text={inboxItem.body}
                onOpenExternal={onOpenExternal}
                onOpenImage={handleOpenMarkdownImage}
              />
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
            <span className="mrga-spinner" aria-hidden="true" />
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
                {onSelectSubreddit ? (
                  <button
                    type="button"
                    className="mrga-post-sub-btn"
                    onClick={() => onSelectSubreddit(post.subreddit)}
                  >
                    r/{post.subreddit}
                  </button>
                ) : (
                  <span className="mrga-post-sub">r/{post.subreddit}</span>
                )}
                <span className="mrga-meta-sep" aria-hidden="true">
                  -
                </span>
                {onSelectUser && post.author && post.author !== '[deleted]' ? (
                  <button
                    type="button"
                    className="mrga-meta-link-btn"
                    onClick={() => onSelectUser(post.author)}
                  >
                    u/{post.author}
                  </button>
                ) : (
                  <span>u/{post.author}</span>
                )}
                {post.createdUtc > 0 && (
                  <>
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
                    <span>{formatRelativeTime(post.createdUtc)}</span>
                  </>
                )}
                {post.domain && (
                  <>
                    <span className="mrga-meta-sep" aria-hidden="true">
                      -
                    </span>
                    {!post.isSelf && isExternalDomain(post.domain) && /^https?:\/\//i.test(post.url) ? (
                      <button
                        type="button"
                        className="mrga-meta-link-btn"
                        onClick={() => onOpenExternal(post.url)}
                      >
                        {post.domain}
                      </button>
                    ) : (
                      <span>{post.domain}</span>
                    )}
                  </>
                )}
                {post.flairText && <span className="mrga-flair">{post.flairText}</span>}
                {post.over18 && <span className="mrga-nsfw-tag">NSFW</span>}
                {post.spoiler && <span className="mrga-spoiler-tag">Spoiler</span>}
                {post.saved &&
                  postFolders.map((folder) => (
                    <span key={folder} className="mrga-saved-folder-badge">
                      <IconFolder width={10} height={10} />
                      <span>{folder}</span>
                    </span>
                  ))}
              </div>

              <h2 className="mrga-article-title">
                {postTranslation ? postTranslation.title : post.title}
              </h2>

              {translatePostError && (
                <p className="mrga-form-error" role="alert">
                  {translatePostError}
                </p>
              )}
              {translatePostNotice && (
                <p className="mrga-field-help" role="status">
                  {translatePostNotice}
                </p>
              )}

              <div className="mrga-article-actions">
                <div className="mrga-post-vote-pill" role="group" aria-label="Post votes">
                  <button
                    type="button"
                    className={`mrga-post-vote-btn${post.likes === true ? ' is-up' : ''}`}
                    aria-label="Upvote post"
                    aria-pressed={post.likes === true}
                    data-tooltip="Upvote"
                    data-tooltip-align="left"
                    onClick={() => onVotePost(post.likes === true ? 0 : 1)}
                  >
                    <IconVoteUp width={15} height={15} filled={post.likes === true} />
                  </button>
                  <span
                    className={`mrga-post-vote-score${
                      post.likes === true ? ' is-up' : post.likes === false ? ' is-down' : ''
                    }`}
                  >
                    {formatCompactScore(post.score)}
                  </span>
                  <button
                    type="button"
                    className={`mrga-post-vote-btn${post.likes === false ? ' is-down' : ''}`}
                    aria-label="Downvote post"
                    aria-pressed={post.likes === false}
                    data-tooltip="Downvote"
                    onClick={() => onVotePost(post.likes === false ? 0 : -1)}
                  >
                    <IconVoteDown width={15} height={15} filled={post.likes === false} />
                  </button>
                </div>

                <div className="mrga-article-actions-right">
                  <button
                    type="button"
                    className={`mrga-article-action-btn${post.saved ? ' is-active' : ''}`}
                    aria-label={post.saved ? 'Saved' : 'Save'}
                    aria-pressed={post.saved}
                    data-tooltip={post.saved ? 'Saved' : 'Save'}
                    data-tooltip-align="right"
                    onClick={() => onSavePost(!post.saved)}
                  >
                    <IconBookmark
                      width={15}
                      height={15}
                      fill={post.saved ? 'currentColor' : 'none'}
                    />
                  </button>

                  {post.saved && onTogglePostFolder && (
                    <button
                      type="button"
                      className={`mrga-article-action-btn${folderMenuOpen || postFolders.length > 0 ? ' is-active' : ''}`}
                      aria-label="Organize saved post in folders"
                      aria-pressed={folderMenuOpen || postFolders.length > 0}
                      data-tooltip="Folders / tags"
                      data-tooltip-align="right"
                      onClick={() => setFolderMenuOpen((v) => !v)}
                    >
                      <IconFolder width={15} height={15} />
                    </button>
                  )}

                  {onTranslateText && (
                    <button
                      type="button"
                      className={`mrga-article-action-btn${postTranslation ? ' is-active' : ''}${translatingPost ? ' is-translating' : ''}`}
                      aria-label={postTranslation ? 'Show original post' : 'Translate post'}
                      aria-pressed={Boolean(postTranslation)}
                      disabled={translatingPost}
                      data-tooltip={
                        translatingPost
                          ? translationProgress?.phase === 'downloading'
                            ? `Downloading model ${translationProgress.percent}%...`
                            : 'Translating...'
                          : postTranslation
                            ? `Show original (${postTranslation.from} -> ${postTranslation.to})`
                            : 'Translate'
                      }
                      data-tooltip-align="right"
                      onClick={() => void handleTogglePostTranslate()}
                    >
                      {translatingPost ? (
                        <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                      ) : (
                        <IconTranslate width={15} height={15} />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    className={`mrga-article-action-btn${copiedLink ? ' is-copied' : ''}`}
                    aria-label={copiedLink ? 'Link copied' : 'Copy post link'}
                    data-tooltip={copiedLink ? 'Copied' : 'Copy link'}
                    data-tooltip-align="right"
                    onClick={() => void handleCopyLink()}
                  >
                    {copiedLink ? (
                      <IconCheck width={15} height={15} />
                    ) : (
                      <IconLink width={15} height={15} />
                    )}
                  </button>

                  {onUnhidePost ? (
                    <button
                      type="button"
                      className="mrga-article-action-btn"
                      aria-label="Unhide post"
                      data-tooltip="Unhide post (H)"
                      data-tooltip-align="right"
                      onClick={onUnhidePost}
                    >
                      <IconEye width={15} height={15} />
                    </button>
                  ) : (
                    onHidePost && (
                      <button
                        type="button"
                        className="mrga-article-action-btn"
                        aria-label="Hide post"
                        data-tooltip="Hide post (H)"
                        data-tooltip-align="right"
                        onClick={onHidePost}
                      >
                        <IconEyeOff width={15} height={15} />
                      </button>
                    )
                  )}
                </div>
              </div>

              {post.saved && folderMenuOpen && onTogglePostFolder && (
                <div className="mrga-folder-picker" role="group" aria-label="Post folders">
                  {savedFolders.map((folder) => {
                    const assigned = postFolders.some(
                      (f) => f.toLowerCase() === folder.toLowerCase()
                    )
                    return (
                      <button
                        key={folder}
                        type="button"
                        className="mrga-folder-chip"
                        aria-pressed={assigned}
                        onClick={() => onTogglePostFolder(post.id, folder)}
                      >
                        <IconFolder width={11} height={11} />
                        <span>{folder}</span>
                      </button>
                    )
                  })}
                  <form
                    className="mrga-folder-add-form"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const raw = newFolderDraft.trim()
                      if (!raw) return
                      const existing = savedFolders.find(
                        (f) => f.toLowerCase() === raw.toLowerCase()
                      )
                      if (existing) {
                        onTogglePostFolder(post.id, existing)
                        setNewFolderDraft('')
                        setFolderPickerError(null)
                        return
                      }
                      const res = validateSavedFolderName(savedFolders, raw)
                      if (!res.ok) {
                        setFolderPickerError(res.error)
                        return
                      }
                      onTogglePostFolder(post.id, res.name)
                      setNewFolderDraft('')
                      setFolderPickerError(null)
                    }}
                  >
                    <input
                      type="text"
                      className="mrga-input mrga-input-sm mrga-folder-input"
                      aria-label="New folder name"
                      placeholder="New folder..."
                      value={newFolderDraft}
                      onChange={(event) => {
                        setNewFolderDraft(event.target.value)
                        if (folderPickerError) setFolderPickerError(null)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          event.stopPropagation()
                          setFolderMenuOpen(false)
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
                    {folderPickerError && (
                      <span className="mrga-form-error" role="alert">
                        {folderPickerError}
                      </span>
                    )}
                  </form>
                </div>
              )}
            </header>

            <PostMedia
              post={post}
              blurNsfw={blurNsfw}
              blurSpoilers={blurSpoilers}
              videoAutoplay={videoAutoplay}
              videoMuted={videoMuted}
              pausedExternally={mediaPaused || Boolean(lightboxState)}
              slideIdx={gallerySlideIdx}
              onChangeSlideIdx={setGallerySlideIdx}
              revealed={mediaRevealed}
              onReveal={() => setMediaRevealed(true)}
              onOpenExternal={onOpenExternal}
              onOpenInBrowser={openInBrowser}
              onOpenLightbox={openLightbox}
              onCopyImage={onCopyImage}
              onSaveMedia={onSaveMedia}
              onResolveRedgifs={resolveRedgifsFn}
            />

            {post.selftext && (
              <div className="mrga-article-body">
                <MarkdownText
                  text={
                    postTranslation?.selftext != null ? postTranslation.selftext : post.selftext
                  }
                  onOpenExternal={onOpenExternal}
                  onOpenImage={handleOpenMarkdownImage}
                  embedCaptionLinks
                />
              </div>
            )}

            <section className="mrga-comments-section" aria-label="Comments">
              <div className="mrga-comments-header">
                <h3>Comments ({post.numComments})</h3>
                <div className="mrga-comments-header-controls">
                  {onTranslateText && !commentsDeferred && thread.comments.length > 0 && (
                    <button
                      type="button"
                      className={`mrga-btn mrga-btn-sm${
                        Object.keys(batchTranslations).length > 0 ? ' is-translated' : ''
                      }`}
                      onClick={() => void handleBatchTranslateComments()}
                    >
                      {batchTranslating ? (
                        <span className="mrga-loading-inline">
                          <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                          <span>
                            Stop ({batchProgress?.done ?? 0}/{batchProgress?.total ?? 0})
                          </span>
                        </span>
                      ) : Object.keys(batchTranslations).length > 0 ? (
                        'Original comments'
                      ) : (
                        'Translate top comments'
                      )}
                    </button>
                  )}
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
              </div>
              {batchError && (
                <p className="mrga-form-error" role="alert">
                  {batchError}
                </p>
              )}
              {batchNotice && !batchError && (
                <p className="mrga-field-help" role="status">
                  {batchNotice}
                </p>
              )}

              <form className="mrga-reply-form mrga-top-comment-form" onSubmit={handleTopComment}>
                <div className="mrga-compose-bar">
                  <label className="sr-only" htmlFor="mrga-new-comment">
                    Add a comment
                  </label>
                  <span className="mrga-field-help">Markdown supported</span>
                  <div className="mrga-segmented" role="group" aria-label="Comment mode">
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={!commentPreview}
                      onClick={() => setCommentPreview(false)}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      className="mrga-segmented-btn"
                      aria-pressed={commentPreview}
                      onClick={() => setCommentPreview(true)}
                    >
                      Preview
                    </button>
                  </div>
                </div>
                {commentPreview ? (
                  <div className="mrga-md-preview">
                    {commentText.trim() ? (
                      <MarkdownText text={commentText} onOpenExternal={onOpenExternal} />
                    ) : (
                      <span className="mrga-field-help">Nothing to preview yet.</span>
                    )}
                  </div>
                ) : (
                  <textarea
                    id="mrga-new-comment"
                    className="mrga-textarea"
                    rows={3}
                    value={commentText}
                    placeholder="Write a comment..."
                    onChange={(event) => setCommentText(event.target.value)}
                  />
                )}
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
                <div className="mrga-comments-status is-loading" role="status">
                  <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                  <span>Loading comments...</span>
                </div>
              ) : commentsDeferred ? (
                <div className="mrga-comments-status">
                  <button
                    type="button"
                    className="mrga-btn"
                    onClick={() => onLoadDeferredComments?.(true)}
                  >
                    Load comments ({post.numComments})
                  </button>
                  <p className="mrga-field-help">Scroll down or press Enter to load comments.</p>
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
                <TranslationProgressContext.Provider
                  value={activeTranslatingCommentId ? translationProgress : null}
                >
                  <div className="mrga-comment-tree">
                    {thread.comments.slice(0, visibleTopCount).map((comment) => (
                      <CommentNode
                        key={comment.id}
                        comment={comment}
                        isRoot
                        currentUsername={currentUsername}
                        activeMatchId={activeMatchId}
                        matchIdSet={matchIdSet}
                        autoCollapseAutoMod={collapseAutoModerator}
                        forceExpandedIds={forceExpandedIds}
                        onVoteComment={onVoteComment}
                        onSubmitComment={onSubmitComment}
                        onEditComment={onEditComment}
                        onDeleteComment={onDeleteComment}
                        onLoadMoreComments={onLoadMoreComments}
                        onSelectUser={onSelectUser}
                        onOpenExternal={onOpenExternal}
                        onOpenInBrowser={openInBrowser}
                        onOpenLightbox={openLightbox}
                        onTranslateText={onTranslateText}
                        onCommentTranslateStateChange={handleCommentTranslateStateChange}
                        externalTranslation={batchTranslations[comment.id] ?? null}
                        onClearExternalTranslation={clearExternalTranslation}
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
                    {visibleTopCount >= thread.comments.length &&
                      thread.moreComments &&
                      onLoadMoreComments && (
                        <div className="mrga-state-actions">
                          {rootMoreError && (
                            <p className="mrga-form-error" role="alert">
                              {rootMoreError}
                            </p>
                          )}
                          <button
                            type="button"
                            className="mrga-btn"
                            disabled={rootMoreLoading}
                            onClick={() => void handleLoadRootMore()}
                          >
                            {rootMoreLoading ? (
                              <span className="mrga-loading-inline">
                                <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                                <span>Loading more comments...</span>
                              </span>
                            ) : (
                              `Load more comments (${thread.moreComments.count})`
                            )}
                          </button>
                        </div>
                      )}
                  </div>
                </TranslationProgressContext.Provider>
              )}
            </section>
          </article>
        )}
      </div>

      {showBackToTop && (post || showInboxReader) && (
        <button
          type="button"
          className="mrga-btn mrga-back-to-top"
          aria-label="Scroll back to top"
          onClick={() => scrollRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })}
        >
          <IconChevronUp width={14} height={14} />
          <span>Top</span>
        </button>
      )}

      <Lightbox
        open={Boolean(lightboxState)}
        items={lightboxState?.items ?? []}
        initialIndex={lightboxState?.index ?? 0}
        alt={post?.title || 'Preview'}
        suggestedName={post ? `${post.subreddit}-${post.id}` : 'mrga-image'}
        onCopyImage={onCopyImage}
        onSaveImage={
          onSaveMedia
            ? (url, suggestedName) =>
                onSaveMedia({
                  url,
                  kind: /\.gif(?:$|\?)/i.test(url) ? 'gif' : 'image',
                  suggestedName
                })
            : undefined
        }
        onClose={() => setLightboxState(null)}
      />
    </section>
  )
})
