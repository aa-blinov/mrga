import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RedditComment, RedditPost } from '@core/reddit-types'
import { ThreadPane } from '@renderer/components/ThreadPane'

const POST: RedditPost = {
  id: 'p1',
  fullname: 't3_p1',
  title: 'Duet on CarPlay',
  author: 'alice',
  subreddit: 'ClaudeDuet',
  domain: 'self.ClaudeDuet',
  permalink: '/r/ClaudeDuet/comments/p1/duet/',
  url: 'https://old.reddit.com/r/ClaudeDuet/comments/p1/duet/',
  score: 194,
  likes: null,
  numComments: 2,
  createdUtc: Math.floor(Date.now() / 1000) - 7200,
  thumbnailUrl: null,
  flairText: null,
  isSelf: true,
  selftext: 'First paragraph here.\n\nUse `wal` mode.',
  saved: false,
  stickied: false,
  over18: false,
  spoiler: false,
  media: { kind: 'none' }
}

const COMMENTS: RedditComment[] = [
  {
    id: 'c1',
    fullname: 't1_c1',
    author: 'bob',
    body: 'Top-level insight',
    score: 40,
    likes: null,
    createdUtc: Math.floor(Date.now() / 1000) - 3600,
    isSubmitter: false,
    distinguished: null,
    depth: 0,
    permalink: '/r/ClaudeDuet/comments/p1/duet/c1/',
    replies: [
      {
        id: 'c2',
        fullname: 't1_c2',
        author: 'alice',
        body: 'OP follow-up',
        score: 18,
        likes: null,
        createdUtc: Math.floor(Date.now() / 1000) - 1800,
        isSubmitter: true,
        distinguished: null,
        depth: 1,
        permalink: '/r/ClaudeDuet/comments/p1/duet/c2/',
        replies: []
      }
    ]
  }
]

describe('ThreadPane', () => {
  const baseProps = {
    thread: { post: POST, comments: COMMENTS, sort: 'confidence' as const },
    status: 'ready' as const,
    error: null,
    isNarrow: false,
    focusMode: false,
    onToggleFocusMode: vi.fn(),
    onOpenExternal: vi.fn(),
    onOpenModern: vi.fn(),
    onCloseThread: vi.fn(),
    onRetry: vi.fn(),
    onChangeCommentSort: vi.fn(),
    onVotePost: vi.fn(),
    onSavePost: vi.fn(),
    onVoteComment: vi.fn(),
    onSubmitComment: vi.fn(async () => ({ ok: true }))
  }

  it('renders post body, OP badge, and collapses comment branches via vertical rail button', async () => {
    const user = userEvent.setup()
    render(<ThreadPane {...baseProps} />)

    expect(screen.getByRole('heading', { name: 'Duet on CarPlay' })).toBeInTheDocument()
    expect(screen.getByText('Top-level insight')).toBeInTheDocument()
    expect(screen.getByText('OP follow-up')).toBeInTheDocument()
    expect(screen.getByText('OP')).toBeInTheDocument()

    const rails = screen.getAllByRole('button', { name: 'Collapse thread' })
    await user.click(rails[0])
    expect(screen.queryByText('Top-level insight')).not.toBeInTheDocument()
    expect(screen.queryByText('OP follow-up')).not.toBeInTheDocument()
    expect(screen.getByText(/collapsed \(\+1 reply\)/i)).toBeInTheDocument()
  })

  it('handles vote, save, sort change, and top-level comment submit', async () => {
    const user = userEvent.setup()
    const onVotePost = vi.fn()
    const onSavePost = vi.fn()
    const onChangeCommentSort = vi.fn()
    const onSubmitComment = vi.fn(async () => ({ ok: true }))

    render(
      <ThreadPane
        {...baseProps}
        onVotePost={onVotePost}
        onSavePost={onSavePost}
        onChangeCommentSort={onChangeCommentSort}
        onSubmitComment={onSubmitComment}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Upvote post' }))
    expect(onVotePost).toHaveBeenCalledWith(1)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSavePost).toHaveBeenCalledWith(true)

    await user.click(screen.getByRole('button', { name: 'Top' }))
    expect(onChangeCommentSort).toHaveBeenCalledWith('top')

    await user.type(screen.getByLabelText('Add a comment'), 'Great post!')
    await user.click(screen.getByRole('button', { name: 'Post comment' }))
    expect(onSubmitComment).toHaveBeenCalledWith('t3_p1', 'Great post!')
  })

  it('renders clear empty state when no thread is selected', () => {
    render(<ThreadPane {...baseProps} thread={null} status="empty" />)
    expect(screen.getByRole('heading', { name: 'Select a post to read' })).toBeInTheDocument()
  })

  it('sets no-referrer on media images and shows fallback action on load error', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const imagePost: RedditPost = {
      ...POST,
      isSelf: false,
      url: 'https://i.redd.it/duet.jpg',
      media: { kind: 'image', url: 'https://i.redd.it/duet.jpg', width: 1200, height: 800 }
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: imagePost, comments: COMMENTS, sort: 'confidence' }}
        onOpenExternal={onOpenExternal}
      />
    )

    const img = screen.getByRole('img', { name: 'Duet on CarPlay' })
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')

    fireEvent.error(img)
    expect(screen.getByText('Could not load image preview.')).toBeInTheDocument()

    const fallbackBtn = screen.getByRole('button', { name: 'Open image in browser' })
    await user.click(fallbackBtn)
    expect(onOpenExternal).toHaveBeenCalledWith('https://i.redd.it/duet.jpg')
  })

  it('renders comment media inline, opens lightbox on click, and shows fallback on error', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const commentsWithMedia: RedditComment[] = [
      {
        ...COMMENTS[0],
        media: [
          {
            id: 'm1',
            kind: 'image',
            url: 'https://preview.redd.it/comment.jpg',
            width: 400,
            height: 300
          }
        ]
      }
    ]

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: POST, comments: commentsWithMedia, sort: 'confidence' }}
        onOpenExternal={onOpenExternal}
      />
    )

    const img = screen.getByRole('img', { name: 'Comment image' })
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')

    await user.click(screen.getByRole('button', { name: 'Open comment image fullscreen' }))
    expect(screen.getByRole('dialog', { name: 'Image preview' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close image preview' }))
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Image preview' })).not.toBeInTheDocument()
    })

    fireEvent.error(img)
    const fallbackBtn = screen.getByRole('button', { name: 'Open media in browser' })
    await user.click(fallbackBtn)
    expect(onOpenExternal).toHaveBeenCalledWith('https://preview.redd.it/comment.jpg')
  })

  it('applies density-cozy class when density is cozy', () => {
    const { container } = render(<ThreadPane {...baseProps} density="cozy" />)
    expect(container.querySelector('.mrga-thread-pane')).toHaveClass('density-cozy')
  })

  it('resolves RedGIFs video via API and cascades HD -> SD -> Reddit MP4 -> Reddit GIF on error', async () => {
    const onResolveRedgifs = vi.fn(async () => ({
      ok: true,
      hdUrl: 'https://media.redgifs.com/Clip-hd.mp4',
      sdUrl: 'https://media.redgifs.com/Clip-sd.mp4',
      posterUrl: 'https://media.redgifs.com/Clip-poster.jpg',
      hasAudio: true
    }))
    const redgifsPost: RedditPost = {
      ...POST,
      isSelf: false,
      domain: 'v3.redgifs.com',
      url: 'https://www.redgifs.com/watch/Clip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/prev/DASH_720.mp4',
        posterUrl: 'https://preview.redd.it/poster.jpg',
        redgifsSlug: 'clip',
        fallbackUrl: 'https://v.redd.it/prev/DASH_720.mp4',
        fallbackGifUrl: 'https://preview.redd.it/clip.gif'
      }
    }

    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: redgifsPost, comments: [], sort: 'confidence' }}
        onResolveRedgifs={onResolveRedgifs}
      />
    )

    expect(onResolveRedgifs).toHaveBeenCalledWith('clip')

    const hdVideo = await vi.waitFor(() => {
      const el = container.querySelector('video.mrga-media-video')
      expect(el).not.toBeNull()
      expect(el).toHaveAttribute('src', 'https://media.redgifs.com/Clip-hd.mp4')
      return el!
    })
    expect(hdVideo).not.toHaveAttribute('controls')
    expect(hdVideo).toHaveAttribute('loop')
    expect(screen.getByRole('slider', { name: 'Seek video' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument()

    const qualityBtn = screen.getByRole('button', { name: 'Switch quality' })
    expect(qualityBtn).toHaveTextContent('HD')
    fireEvent.click(qualityBtn)
    expect(container.querySelector('video.mrga-media-video')).toHaveAttribute(
      'src',
      'https://media.redgifs.com/Clip-sd.mp4'
    )
    expect(screen.getByRole('button', { name: 'Switch quality' })).toHaveTextContent('SD')

    // Switch back to HD then cascade HD -> SD -> Reddit MP4 -> Reddit GIF on error
    fireEvent.click(screen.getByRole('button', { name: 'Switch quality' }))
    const hdAgain = container.querySelector('video.mrga-media-video')!
    expect(hdAgain).toHaveAttribute('src', 'https://media.redgifs.com/Clip-hd.mp4')

    fireEvent.error(hdAgain)
    const sdVideo = container.querySelector('video.mrga-media-video')!
    expect(sdVideo).toHaveAttribute('src', 'https://media.redgifs.com/Clip-sd.mp4')

    // SD fails -> Reddit MP4 fallback
    fireEvent.error(sdVideo)
    const redditVideo = container.querySelector('video.mrga-media-video')!
    expect(redditVideo).toHaveAttribute('src', 'https://v.redd.it/prev/DASH_720.mp4')
    expect(screen.getByText(/RedGIFs unavailable/i)).toBeInTheDocument()

    // Reddit MP4 fails -> Reddit GIF fallback
    fireEvent.error(redditVideo)
    const gifFallback = screen.getByRole('img', { name: redgifsPost.title })
    expect(gifFallback).toHaveAttribute('src', 'https://preview.redd.it/clip.gif')
    expect(gifFallback).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('falls back immediately to Reddit preview when RedGIFs API is unavailable', async () => {
    const onResolveRedgifs = vi.fn(async () => ({ ok: false }))
    const redgifsPost: RedditPost = {
      ...POST,
      isSelf: false,
      domain: 'redgifs.com',
      url: 'https://www.redgifs.com/watch/BlockedClip',
      media: {
        kind: 'video',
        url: 'https://preview.redd.it/blocked.gif',
        redgifsSlug: 'blockedclip',
        fallbackGifUrl: 'https://preview.redd.it/blocked.gif'
      }
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: redgifsPost, comments: [], sort: 'confidence' }}
        onResolveRedgifs={onResolveRedgifs}
      />
    )

    const gifImg = await screen.findByRole('img', { name: redgifsPost.title })
    expect(gifImg).toHaveAttribute('src', 'https://preview.redd.it/blocked.gif')
    expect(screen.getByText(/RedGIFs unavailable/i)).toBeInTheDocument()
  })

  it('keeps post header, body, and media mounted while comments reload or fail', async () => {
    const user = userEvent.setup()
    const onRetryComments = vi.fn()
    const imagePost: RedditPost = {
      ...POST,
      isSelf: false,
      url: 'https://i.redd.it/duet.jpg',
      media: { kind: 'image', url: 'https://i.redd.it/duet.jpg', width: 1200, height: 800 }
    }

    const { rerender } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: imagePost, comments: COMMENTS, sort: 'top' }}
        commentsLoading={true}
      />
    )

    expect(screen.getByRole('heading', { name: 'Duet on CarPlay' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Duet on CarPlay' })).toBeInTheDocument()
    expect(screen.getByText(/First paragraph here/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/loading comments/i)
    expect(screen.queryByText('Top-level insight')).not.toBeInTheDocument()

    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: imagePost, comments: COMMENTS, sort: 'top' }}
        commentsLoading={false}
        commentsError="Could not load comments."
        onRetryComments={onRetryComments}
      />
    )

    expect(screen.getByRole('heading', { name: 'Duet on CarPlay' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Duet on CarPlay' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load comments.')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetryComments).toHaveBeenCalledTimes(1)
  })

  it('reserves aspect-ratio stages and fades images in on load to prevent layout shift', async () => {
    const imagePost: RedditPost = {
      ...POST,
      isSelf: false,
      url: 'https://i.redd.it/duet.jpg',
      media: { kind: 'image', url: 'https://i.redd.it/duet.jpg', width: 1200, height: 800 }
    }

    const { container, rerender } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: imagePost, comments: [], sort: 'confidence' }}
      />
    )

    const stage = container.querySelector('.mrga-media-stage') as HTMLElement
    expect(stage).not.toBeNull()
    expect(stage.style.aspectRatio).toBe('1.5')

    const img = screen.getByRole('img', { name: 'Duet on CarPlay' })
    expect(img).not.toHaveClass('is-loaded')
    fireEvent.load(img)
    expect(img).toHaveClass('is-loaded')

    // RedGIFs resolving keeps the same reserved aspect-ratio stage and keeps status inside it
    let resolveFn!: (v: { ok: boolean; hdUrl?: string }) => void
    const onResolveRedgifs = vi.fn(
      () => new Promise<{ ok: boolean; hdUrl?: string }>((resolve) => { resolveFn = resolve })
    )
    const verticalVideoPost: RedditPost = {
      ...POST,
      id: 'p_tall',
      isSelf: false,
      media: {
        kind: 'video',
        url: 'https://v.redd.it/tall/DASH_720.mp4',
        width: 1080,
        height: 1920,
        redgifsSlug: 'tall'
      }
    }

    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: verticalVideoPost, comments: [], sort: 'confidence' }}
        onResolveRedgifs={onResolveRedgifs}
      />
    )

    const videoStage = container.querySelector('.mrga-media-stage') as HTMLElement
    expect(videoStage).not.toBeNull()
    expect(Number(videoStage.style.aspectRatio)).toBeCloseTo(1080 / 1920, 3)
    expect(videoStage.querySelector('.mrga-media-pill-status')).toHaveTextContent(/resolving redgifs/i)

    resolveFn({ ok: true, hdUrl: 'https://media.redgifs.com/Tall.mp4' })
    await vi.waitFor(() => {
      expect(container.querySelector('video.mrga-media-video')).not.toBeNull()
    })
    const videoStageAfter = container.querySelector('.mrga-media-stage') as HTMLElement
    expect(Number(videoStageAfter.style.aspectRatio)).toBeCloseTo(1080 / 1920, 3)

    // Comment media reserves fitted box and fades in on load
    const commentsWithMedia: RedditComment[] = [
      {
        ...COMMENTS[0],
        media: [{ id: 'cm1', kind: 'image', url: 'https://preview.redd.it/c.jpg', width: 800, height: 600 }]
      }
    ]
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: POST, comments: commentsWithMedia, sort: 'confidence' }}
      />
    )
    const cmBtn = screen.getByRole('button', { name: 'Open comment image fullscreen' })
    expect(cmBtn.style.width).toBe('340px')
    expect(Number(cmBtn.style.aspectRatio)).toBeCloseTo(800 / 600, 3)
    const cmImg = screen.getByRole('img', { name: 'Comment image' })
    expect(cmImg).not.toHaveClass('is-loaded')
    fireEvent.load(cmImg)
    expect(cmImg).toHaveClass('is-loaded')
  })

  it('renders private inbox message reader with Markdown body, Mark read, and reply form', async () => {
    const user = userEvent.setup()
    const onSubmitComment = vi.fn(async () => ({ ok: true }))
    const onMarkInboxItemRead = vi.fn()
    const onCloseThread = vi.fn()
    const onOpenExternal = vi.fn()
    const pm = {
      id: 'pm1',
      fullname: 't4_pm1',
      subject: 'Hello from alice',
      author: 'alice',
      body: 'Thanks for the feedback. See [rules](/r/rust/about/rules).',
      subreddit: 'rust',
      contextUrl: null,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      isNew: true,
      wasComment: false
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={null}
        status="empty"
        inboxItem={pm}
        onMarkInboxItemRead={onMarkInboxItemRead}
        onSubmitComment={onSubmitComment}
        onCloseThread={onCloseThread}
        onOpenExternal={onOpenExternal}
      />
    )

    expect(screen.getByRole('heading', { name: 'Hello from alice' })).toBeInTheDocument()
    expect(screen.getByText('u/alice')).toBeInTheDocument()
    expect(screen.getByText('r/rust')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'rules' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://old.reddit.com/r/rust/about/rules')

    await user.click(screen.getByRole('button', { name: 'Mark read' }))
    expect(onMarkInboxItemRead).toHaveBeenCalledWith(pm)

    await user.type(screen.getByLabelText('Reply to message'), 'Thanks!')
    await user.click(screen.getByRole('button', { name: 'Send reply' }))
    expect(onSubmitComment).toHaveBeenCalledWith('t4_pm1', 'Thanks!')
    expect(await screen.findByText(/reply sent/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close thread' }))
    expect(onCloseThread).toHaveBeenCalledTimes(1)
  })

  it('renders top-level comments in batches of 40 and expands on demand', async () => {
    const user = userEvent.setup()
    const manyComments: RedditComment[] = Array.from({ length: 45 }, (_, idx) => ({
      id: `mc-${idx}`,
      fullname: `t1_mc-${idx}`,
      author: `user_${idx}`,
      body: `Comment body ${idx}`,
      score: 100 - idx,
      likes: null,
      createdUtc: Math.floor(Date.now() / 1000) - idx * 60,
      isSubmitter: false,
      distinguished: null,
      depth: 0,
      permalink: `/r/ClaudeDuet/comments/p1/duet/mc-${idx}/`,
      replies: []
    }))

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: POST, comments: manyComments, sort: 'confidence' }}
      />
    )

    expect(screen.getByText('Comment body 0')).toBeInTheDocument()
    expect(screen.getByText('Comment body 39')).toBeInTheDocument()
    expect(screen.queryByText('Comment body 40')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /show more comments \(5 remaining\)/i }))
    expect(screen.getByText('Comment body 44')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /show more comments/i })).not.toBeInTheDocument()
  })

  it('copies canonical post link and does not render duplicate Open link button for media posts', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })

    const videoPost: RedditPost = {
      ...POST,
      isSelf: false,
      domain: 'v.redd.it',
      url: 'https://v.redd.it/k1vpud15vtai1',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/k1vpud15vtai1/CMAF_720.mp4?source=fallback',
        hasAudio: true,
        audioUrls: ['https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_128.mp4']
      }
    }

    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: videoPost, comments: [], sort: 'confidence' }}
        onHidePost={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: 'Open link' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open in browser' })).toBeInTheDocument()

    const upvotePostBtn = screen.getByRole('button', { name: 'Upvote post' })
    const downvotePostBtn = screen.getByRole('button', { name: 'Downvote post' })
    const saveBtn = screen.getByRole('button', { name: 'Save' })
    const copyBtn = screen.getByRole('button', { name: 'Copy post link' })
    const hideBtn = screen.getByRole('button', { name: 'Hide post' })

    const rightGroup = container.querySelector('.mrga-article-actions-right')
    expect(rightGroup).not.toBeNull()
    expect(rightGroup?.contains(saveBtn)).toBe(true)
    expect(rightGroup?.contains(copyBtn)).toBe(true)
    expect(rightGroup?.contains(hideBtn)).toBe(true)

    for (const [btn, tooltip] of [
      [upvotePostBtn, 'Upvote'],
      [downvotePostBtn, 'Downvote'],
      [saveBtn, 'Save'],
      [copyBtn, 'Copy link'],
      [hideBtn, 'Hide post (H)']
    ] as Array<[HTMLElement, string]>) {
      expect(btn.querySelector('svg')).not.toBeNull()
      expect(btn.textContent).toBe('')
      expect(btn).toHaveAttribute('data-tooltip', tooltip)
    }

    await user.click(copyBtn)
    expect(writeText).toHaveBeenCalledWith('https://www.reddit.com/r/ClaudeDuet/comments/p1/duet/')
    const copiedBtn = screen.getByRole('button', { name: 'Link copied' })
    expect(copiedBtn).toHaveAttribute('data-tooltip', 'Copied')
    expect(copiedBtn.querySelector('svg')).not.toBeNull()
    expect(copiedBtn.textContent).toBe('')
  })

  it('renders comment upvote, downvote, reply, quote, and copy as icon-only buttons with tooltips', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    const onVoteComment = vi.fn()

    const singleComment = { ...COMMENTS[0], replies: [] }
    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: POST, comments: [singleComment], sort: 'confidence' }}
        onVoteComment={onVoteComment}
      />
    )

    const upvoteBtn = screen.getByRole('button', { name: 'Upvote comment by bob' })
    const downvoteBtn = screen.getByRole('button', { name: 'Downvote comment by bob' })
    const voteGroup = container.querySelector('.mrga-comment-vote-group')
    expect(voteGroup).not.toBeNull()
    expect(voteGroup?.contains(upvoteBtn)).toBe(true)
    expect(voteGroup?.contains(downvoteBtn)).toBe(true)
    expect(voteGroup?.querySelector('.mrga-comment-vote-score')?.textContent).toBe('40')
    expect(container.querySelector('.mrga-comment-meta .mrga-comment-score')).toBeNull()
    const headerSeps = Array.from(container.querySelectorAll('.mrga-article-header .mrga-meta-sep'))
    const commentSeps = Array.from(container.querySelectorAll('.mrga-comment-meta .mrga-meta-sep'))
    expect(headerSeps.length).toBeGreaterThan(0)
    expect(commentSeps.length).toBeGreaterThan(0)
    for (const sep of [...headerSeps, ...commentSeps]) {
      expect(sep.textContent).toBe('-')
      expect(sep.textContent).not.toBe('·')
    }
    const replyBtn = screen.getByRole('button', { name: 'Reply to bob' })
    const quoteBtn = screen.getByRole('button', { name: 'Quote comment by bob' })
    const copyBtn = screen.getByRole('button', { name: 'Copy comment' })

    const actionEntries: Array<[HTMLElement, string]> = [
      [upvoteBtn, 'Upvote'],
      [downvoteBtn, 'Downvote'],
      [replyBtn, 'Reply'],
      [quoteBtn, 'Quote'],
      [copyBtn, 'Copy']
    ]
    for (const [btn, tooltip] of actionEntries) {
      expect(btn.querySelector('svg')).not.toBeNull()
      expect(btn.textContent).toBe('')
      expect(btn).toHaveAttribute('data-tooltip', tooltip)
    }

    await user.click(upvoteBtn)
    expect(onVoteComment).toHaveBeenCalledWith(singleComment, 1)

    await user.click(downvoteBtn)
    expect(onVoteComment).toHaveBeenCalledWith(singleComment, -1)

    await user.click(copyBtn)
    expect(writeText).toHaveBeenCalledWith('Top-level insight')
    const copiedBtn = await screen.findByRole('button', { name: 'Copied comment' })
    expect(copiedBtn).toHaveAttribute('data-tooltip', 'Copied')

    await user.click(quoteBtn)
    const replyBox = screen.getByRole('textbox', { name: 'Reply to bob' }) as HTMLTextAreaElement
    expect(replyBox.value).toContain('> Top-level insight')
  })

  it('uses ASCII hyphen separators in inbox reader metadata', () => {
    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={null}
        status="empty"
        inboxItem={{
          id: 'm1',
          fullname: 't4_m1',
          subject: 'Hello',
          author: 'alice',
          body: 'Test message',
          subreddit: 'rust',
          contextUrl: null,
          createdUtc: Math.floor(Date.now() / 1000) - 3600,
          isNew: true,
          wasComment: false
        }}
      />
    )
    const seps = Array.from(container.querySelectorAll('.mrga-article-header .mrga-meta-sep'))
    expect(seps.length).toBeGreaterThanOrEqual(2)
    for (const sep of seps) {
      expect(sep.textContent).toBe('-')
    }
  })

  it('renders Unhide post button instead of Hide post when onUnhidePost is provided', async () => {
    const user = userEvent.setup()
    const onUnhidePost = vi.fn()
    const onHidePost = vi.fn()
    render(
      <ThreadPane
        {...baseProps}
        onHidePost={onHidePost}
        onUnhidePost={onUnhidePost}
      />
    )

    expect(screen.queryByRole('button', { name: 'Hide post' })).not.toBeInTheDocument()
    const unhideBtn = screen.getByRole('button', { name: 'Unhide post' })
    expect(unhideBtn).toHaveAttribute('data-tooltip', 'Unhide post (H)')
    await user.click(unhideBtn)
    expect(onUnhidePost).toHaveBeenCalledTimes(1)
  })

  it('routes Open in browser to onOpenInBrowser while keeping Markdown links on onOpenExternal', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const onOpenInBrowser = vi.fn()

    render(
      <ThreadPane
        {...baseProps}
        thread={{
          post: {
            ...POST,
            selftext: 'Check [internal thread](https://old.reddit.com/r/rust/comments/abc/test/)'
          },
          comments: [],
          sort: 'confidence'
        }}
        onOpenExternal={onOpenExternal}
        onOpenInBrowser={onOpenInBrowser}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Open in browser' }))
    expect(onOpenInBrowser).toHaveBeenCalledWith(
      'https://old.reddit.com/r/ClaudeDuet/comments/p1/duet/'
    )
    expect(onOpenExternal).not.toHaveBeenCalled()

    await user.click(screen.getByRole('link', { name: 'internal thread' }))
    expect(onOpenExternal).toHaveBeenCalledWith(
      'https://old.reddit.com/r/rust/comments/abc/test/'
    )
  })

  it('renders clickable link preview card and domain button for external link posts', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const ghPost: RedditPost = {
      ...POST,
      id: 'gh1',
      isSelf: false,
      domain: 'github.com',
      url: 'https://github.com/org/repo',
      media: {
        kind: 'link',
        url: 'https://github.com/org/repo',
        domain: 'github.com',
        previewUrl: 'https://external-preview.redd.it/gh-card.png',
        width: 1200,
        height: 600
      }
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: ghPost, comments: [], sort: 'confidence' }}
        onOpenExternal={onOpenExternal}
      />
    )

    await user.click(screen.getByRole('button', { name: 'github.com' }))
    await user.click(screen.getByRole('button', { name: 'Open github.com' }))
    await user.click(screen.getByRole('button', { name: 'Open link' }))

    expect(onOpenExternal).toHaveBeenCalledTimes(3)
    expect(onOpenExternal).toHaveBeenNthCalledWith(1, 'https://github.com/org/repo')
    expect(onOpenExternal).toHaveBeenNthCalledWith(2, 'https://github.com/org/repo')
    expect(onOpenExternal).toHaveBeenNthCalledWith(3, 'https://github.com/org/repo')
  })

  it('closes Find in comments on Escape even when focus moved outside the input without closing thread', async () => {
    const user = userEvent.setup()
    const onCloseThread = vi.fn()
    const bgEsc = vi.fn((e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseThread()
    })
    window.addEventListener('keydown', bgEsc)
    try {
      render(
        <ThreadPane
          {...baseProps}
          thread={{ post: POST, comments: [], sort: 'confidence' }}
          onCloseThread={onCloseThread}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Find in comments' }))
      const findInput = screen.getByPlaceholderText('Find in comments...')
      expect(findInput).toBeInTheDocument()

      // Move focus outside the find input before pressing Escape
      findInput.blur()
      await user.keyboard('{Escape}')

      expect(screen.queryByPlaceholderText('Find in comments...')).not.toBeInTheDocument()
      expect(onCloseThread).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', bgEsc)
    }
  })

  it('resets Load more replies and shows error when loading fails', async () => {
    const user = userEvent.setup()
    const onLoadMoreComments = vi.fn().mockRejectedValue(new Error('Network down'))
    const commentWithMore: RedditComment = {
      id: 'c_more',
      fullname: 't1_c_more',
      author: 'bob',
      body: 'Parent comment',
      score: 10,
      likes: null,
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      isSubmitter: false,
      distinguished: null,
      depth: 0,
      permalink: '/r/ClaudeDuet/comments/p1/duet/c_more/',
      replies: [],
      moreChildren: {
        count: 5,
        children: ['x1', 'x2'],
        parentFullname: 't1_c_more',
        depth: 1
      }
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: POST, comments: [commentWithMore], sort: 'confidence' }}
        onLoadMoreComments={onLoadMoreComments}
      />
    )

    const btn = screen.getByRole('button', { name: 'Load more replies (5)' })
    await user.click(btn)

    expect(await screen.findByText('Could not load replies.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load more replies (5)' })).not.toBeDisabled()
  })

  it('shows inline error instead of silently closing when comment deletion fails', async () => {
    const user = userEvent.setup()
    const onDeleteComment = vi.fn().mockResolvedValue({ ok: false, error: 'HTTP 500 deleting' })
    const ownComment: RedditComment = {
      id: 'c_own',
      fullname: 't1_c_own',
      author: 'alice',
      body: 'My comment',
      score: 1,
      likes: true,
      createdUtc: Math.floor(Date.now() / 1000) - 60,
      isSubmitter: false,
      distinguished: null,
      depth: 0,
      permalink: '/r/ClaudeDuet/comments/p1/duet/c_own/',
      replies: []
    }

    render(
      <ThreadPane
        {...baseProps}
        currentUsername="alice"
        thread={{ post: POST, comments: [ownComment], sort: 'confidence' }}
        onDeleteComment={onDeleteComment}
      />
    )

    await user.click(screen.getByRole('button', { name: /Delete/i }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    expect(await screen.findByText('HTTP 500 deleting')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
  })

  it('remounts VideoPlayer cleanly when switching between video posts', () => {
    const videoPostA: RedditPost = {
      ...POST,
      id: 'vidA',
      media: { kind: 'video', url: 'https://v.redd.it/a/CMAF_360.mp4', hasAudio: false }
    }
    const videoPostB: RedditPost = {
      ...POST,
      id: 'vidB',
      media: { kind: 'video', url: 'https://v.redd.it/b/CMAF_360.mp4', hasAudio: false }
    }

    const { container, rerender } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: videoPostA, comments: [], sort: 'confidence' }}
      />
    )
    const videoElA = container.querySelector('video')
    expect(videoElA).not.toBeNull()

    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: videoPostB, comments: [], sort: 'confidence' }}
      />
    )
    const videoElB = container.querySelector('video')
    expect(videoElB).not.toBeNull()
    expect(videoElB).not.toBe(videoElA)
  })

  it('auto-collapses AutoModerator comments when enabled and lets users expand them manually', async () => {
    const user = userEvent.setup()
    const autoMod: RedditComment = {
      id: 'am1',
      fullname: 't1_am1',
      author: 'AutoModerator',
      body: 'Read the sidebar rules before posting.',
      score: 1,
      likes: null,
      createdUtc: Math.floor(Date.now() / 1000) - 60,
      isSubmitter: false,
      distinguished: 'moderator',
      depth: 0,
      permalink: '/r/ClaudeDuet/comments/p1/duet/am1/',
      replies: []
    }

    render(
      <ThreadPane
        {...baseProps}
        collapseAutoModerator={true}
        thread={{ post: POST, comments: [autoMod], sort: 'confidence' }}
      />
    )

    expect(screen.queryByText('Read the sidebar rules before posting.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Expand thread' }))
    expect(screen.getByText('Read the sidebar rules before posting.')).toBeInTheDocument()
  })

  it('uses uniform button sizing across gallery Previous, Copy, Save, and Next controls', () => {
    const galleryPost: RedditPost = {
      ...POST,
      id: 'gal1',
      media: {
        kind: 'gallery',
        items: [
          { url: 'https://i.redd.it/one.jpg', fullUrl: 'https://i.redd.it/one.jpg' },
          { url: 'https://i.redd.it/two.jpg', fullUrl: 'https://i.redd.it/two.jpg' }
        ]
      }
    }

    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: [], sort: 'confidence' }}
        onCopyImage={vi.fn(async () => ({ ok: true }))}
        onSaveMedia={vi.fn(async () => ({ ok: true }))}
      />
    )

    const buttons = Array.from(container.querySelectorAll('.mrga-gallery-bar button'))
    expect(buttons).toHaveLength(4)
    for (const btn of buttons) {
      expect(btn).toHaveClass('mrga-btn')
      expect(btn).not.toHaveClass('mrga-btn-sm')
    }
  })

  it('supports Saved folder picker on saved posts and toggles post/comment translation', async () => {
    const user = userEvent.setup()
    const onTogglePostFolder = vi.fn()
    const onTranslateText = vi.fn(async (text: string) => ({
      ok: true,
      translatedText: `RU:${text}`,
      from: 'en' as const,
      to: 'ru' as const
    }))

    const savedPost: RedditPost = { ...POST, saved: true }
    const { container } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: savedPost, comments: [COMMENTS[0]], sort: 'confidence' }}
        savedFolders={['AI']}
        savedItemFolders={{ [savedPost.id]: ['AI'] }}
        onTogglePostFolder={onTogglePostFolder}
        onTranslateText={onTranslateText}
      />
    )

    // Saved folder picker
    await user.click(screen.getByRole('button', { name: 'Organize saved post in folders' }))
    await user.click(screen.getByRole('button', { name: 'AI' }))
    expect(onTogglePostFolder).toHaveBeenCalledWith(savedPost.id, 'AI')

    await user.type(screen.getByLabelText('New folder name'), 'Guides{Enter}')
    expect(onTogglePostFolder).toHaveBeenCalledWith(savedPost.id, 'Guides')

    // Post translation & revert via highlighted toggle button (no banner block)
    await user.click(screen.getByRole('button', { name: 'Translate post' }))
    expect(await screen.findByText(`RU:${savedPost.title}`)).toBeInTheDocument()
    expect(container.querySelector('.mrga-translate-banner')).toBeNull()
    const revertPostBtn = screen.getByRole('button', { name: 'Show original post' })
    expect(revertPostBtn).toHaveClass('is-active')
    expect(revertPostBtn).toHaveAttribute('aria-pressed', 'true')

    await user.click(revertPostBtn)
    expect(screen.getByText(savedPost.title)).toBeInTheDocument()
    const translatePostBtn = screen.getByRole('button', { name: 'Translate post' })
    expect(translatePostBtn).not.toHaveClass('is-active')

    // Comment translation & revert via highlighted toggle button
    await user.click(screen.getAllByRole('button', { name: 'Translate comment' })[0])
    expect(await screen.findByText(`RU:${COMMENTS[0].body}`)).toBeInTheDocument()
    expect(container.querySelector('.mrga-translate-banner')).toBeNull()
    const revertCommentBtn = screen.getByRole('button', { name: 'Show original comment' })
    expect(revertCommentBtn).toHaveClass('is-translated')
    expect(revertCommentBtn).toHaveAttribute('aria-pressed', 'true')

    await user.click(revertCommentBtn)
    expect(screen.getByText(COMMENTS[0].body)).toBeInTheDocument()
  })

  it('ignores stale post translation responses, clears stale comment translation on edit, and expands matching AutoModerator comment', async () => {
    const user = userEvent.setup()
    let resolveFirstTitle!: (v: { ok: boolean; translatedText: string; from: 'en'; to: 'ru' }) => void
    const onTranslateText = vi.fn((text: string) => {
      if (text === 'Post A title') {
        return new Promise<{ ok: boolean; translatedText: string; from: 'en'; to: 'ru' }>((resolve) => {
          resolveFirstTitle = resolve
        })
      }
      return Promise.resolve({ ok: true, translatedText: `RU:${text}`, from: 'en' as const, to: 'ru' as const })
    })

    const postA: RedditPost = { ...POST, id: 'pa', title: 'Post A title', selftext: '' }
    const postB: RedditPost = { ...POST, id: 'pb', title: 'Post B title', selftext: '' }
    const autoModComment = {
      ...COMMENTS[0],
      id: 'am1',
      author: 'AutoModerator',
      body: 'Rules summary needle',
      replies: []
    }

    const { rerender } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: postA, comments: [autoModComment], sort: 'confidence' }}
        collapseAutoModerator
        onTranslateText={onTranslateText}
      />
    )

    // Start translating Post A, then switch to Post B before Post A finishes
    await user.click(screen.getByRole('button', { name: 'Translate post' }))
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: postB, comments: [autoModComment], sort: 'confidence' }}
        collapseAutoModerator
        onTranslateText={onTranslateText}
      />
    )
    resolveFirstTitle({ ok: true, translatedText: 'RU:STALE_A', from: 'en', to: 'ru' })
    await Promise.resolve()
    expect(screen.queryByText('RU:STALE_A')).toBeNull()
    expect(screen.getByText('Post B title')).toBeInTheDocument()

    // Search expands matching AutoModerator comment itself
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: postB, comments: [autoModComment], sort: 'confidence' }}
        collapseAutoModerator
        findRequestNonce={1}
        onTranslateText={onTranslateText}
      />
    )
    const findInput = within(screen.getByRole('search', { name: 'Find in comments' })).getByRole(
      'textbox'
    )
    await user.type(findInput, 'needle')
    expect(await screen.findByText('Rules summary needle')).toBeInTheDocument()

    // Translate comment, then update its body -> stale translation clears
    await user.click(screen.getByRole('button', { name: 'Translate comment' }))
    expect(await screen.findByText('RU:Rules summary needle')).toBeInTheDocument()
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{
          post: postB,
          comments: [{ ...autoModComment, body: 'Edited rules body' }],
          sort: 'confidence'
        }}
        collapseAutoModerator
        onTranslateText={onTranslateText}
      />
    )
    expect(screen.queryByText('RU:Rules summary needle')).toBeNull()
    expect(screen.getByText('Edited rules body')).toBeInTheDocument()
  })

  it('allows collapsing a matching comment during find and shows notice when text is already in target language', async () => {
    const user = userEvent.setup()
    const onTranslateText = vi.fn(async (text: string) => ({
      ok: true,
      translatedText: text,
      from: 'ru' as const,
      to: 'ru' as const,
      unchanged: true
    }))

    const ruPost: RedditPost = { ...POST, id: 'ru1', title: 'Привет мир', selftext: '' }
    const ruComment: RedditComment = {
      ...COMMENTS[0],
      id: 'rc1',
      author: 'AutoModerator',
      body: 'Тестовый комментарий needle',
      replies: []
    }

    render(
      <ThreadPane
        {...baseProps}
        thread={{ post: ruPost, comments: [ruComment], sort: 'confidence' }}
        collapseAutoModerator
        findRequestNonce={1}
        onTranslateText={onTranslateText}
      />
    )

    const findInput = within(screen.getByRole('search', { name: 'Find in comments' })).getByRole(
      'textbox'
    )
    await user.type(findInput, 'needle')
    expect(await screen.findByText('Тестовый комментарий needle')).toBeInTheDocument()

    // Collapse the matching comment manually while find is active
    await user.click(screen.getByRole('button', { name: 'Collapse thread' }))
    expect(screen.queryByText('Тестовый комментарий needle')).toBeNull()

    // Unchanged post translation shows clear status notice
    await user.click(screen.getByRole('button', { name: 'Translate post' }))
    expect(await screen.findByText('Already in Russian.')).toBeInTheDocument()
  })

  it('resets thread scroll position to top when switching to a different post', () => {
    const postA: RedditPost = { ...POST, id: 'sa', title: 'Scroll post A' }
    const postB: RedditPost = { ...POST, id: 'sb', title: 'Scroll post B' }
    const { container, rerender } = render(
      <ThreadPane {...baseProps} thread={{ post: postA, comments: [], sort: 'confidence' }} />
    )
    const scrollEl = container.querySelector('.mrga-thread-scroll') as HTMLDivElement
    expect(scrollEl).not.toBeNull()
    scrollEl.scrollTop = 420

    rerender(
      <ThreadPane {...baseProps} thread={{ post: postB, comments: [], sort: 'confidence' }} />
    )
    expect(scrollEl.scrollTop).toBe(0)
  })

  it('defers comments behind Load comments button and triggers on downward wheel or click', async () => {
    const user = userEvent.setup()
    const onLoadDeferredComments = vi.fn()
    const { container } = render(
      <ThreadPane
        {...baseProps}
        commentsDeferred={true}
        onLoadDeferredComments={onLoadDeferredComments}
        thread={{ post: { ...POST, numComments: 12 }, comments: [], sort: 'confidence' }}
      />
    )

    const btn = screen.getByRole('button', { name: 'Load comments (12)' })
    expect(btn).toBeInTheDocument()

    const scrollEl = container.querySelector('.mrga-thread-scroll') as HTMLDivElement
    fireEvent.wheel(scrollEl, { deltaY: -40 })
    expect(onLoadDeferredComments).not.toHaveBeenCalled()

    fireEvent.wheel(scrollEl, { deltaY: 60 })
    expect(onLoadDeferredComments).toHaveBeenCalledTimes(1)
    expect(onLoadDeferredComments).toHaveBeenLastCalledWith(false)

    await user.click(btn)
    expect(onLoadDeferredComments).toHaveBeenCalledTimes(2)
    expect(onLoadDeferredComments).toHaveBeenLastCalledWith(true)
  })

  it('supports batch comment translation, keyboard gallery/lightbox/translate nonces, and back-to-top button', async () => {
    const user = userEvent.setup()
    const onTranslateText = vi.fn(async (text: string) => ({
      ok: true,
      translatedText: `RU:${text}`,
      from: 'en' as const,
      to: 'ru' as const
    }))
    const galleryPost: RedditPost = {
      ...POST,
      id: 'kb1',
      media: {
        kind: 'gallery',
        items: [
          { url: 'https://i.redd.it/one.jpg', fullUrl: 'https://i.redd.it/one.jpg' },
          { url: 'https://i.redd.it/two.jpg', fullUrl: 'https://i.redd.it/two.jpg' }
        ]
      }
    }

    const { container, rerender } = render(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: COMMENTS, sort: 'confidence' }}
        onTranslateText={onTranslateText}
      />
    )

    // Batch translate visible top-level comments and toggle back to original
    await user.click(screen.getByRole('button', { name: 'Translate top comments' }))
    expect(await screen.findByText(`RU:${COMMENTS[0].body}`)).toBeInTheDocument()

    // Editing a comment hides stale batch translation
    const editedComments = [{ ...COMMENTS[0], body: 'Edited comment body' }, ...COMMENTS.slice(1)]
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: editedComments, sort: 'confidence' }}
        onTranslateText={onTranslateText}
      />
    )
    expect(screen.getByText('Edited comment body')).toBeInTheDocument()
    expect(screen.queryByText(`RU:${COMMENTS[0].body}`)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Original comments' }))
    expect(screen.getByText('Edited comment body')).toBeInTheDocument()

    // Gallery step request advances slide from 1/2 to 2/2
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: COMMENTS, sort: 'confidence' }}
        galleryStepRequest={{ nonce: 1, delta: 1 }}
        onTranslateText={onTranslateText}
      />
    )
    expect(screen.getByText('2 / 2')).toBeInTheDocument()

    // Lightbox request opens at active gallery slide
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: COMMENTS, sort: 'confidence' }}
        galleryStepRequest={{ nonce: 1, delta: 1 }}
        lightboxRequestNonce={1}
        onTranslateText={onTranslateText}
      />
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /close/i }))

    // Translate post request translates post title
    rerender(
      <ThreadPane
        {...baseProps}
        thread={{ post: galleryPost, comments: COMMENTS, sort: 'confidence' }}
        translatePostNonce={1}
        onTranslateText={onTranslateText}
      />
    )
    expect(await screen.findByText(`RU:${galleryPost.title}`)).toBeInTheDocument()

    // Scroll progress bar exists and Back-to-top button appears after scrolling > 420px
    expect(container.querySelector('.mrga-read-progress-bar')).not.toBeNull()
    const scrollEl = container.querySelector('.mrga-thread-scroll') as HTMLDivElement
    Object.defineProperty(scrollEl, 'scrollHeight', { value: 1200, configurable: true })
    Object.defineProperty(scrollEl, 'clientHeight', { value: 400, configurable: true })
    scrollEl.scrollTop = 500
    const origRaf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }
    try {
      fireEvent.scroll(scrollEl)
      expect(screen.getByRole('button', { name: 'Scroll back to top' })).toBeInTheDocument()
    } finally {
      window.requestAnimationFrame = origRaf
    }
  })

  it('does not replay non-zero nonces on remount and reveals blurred NSFW media on L without opening lightbox', () => {
    const nsfwPost: RedditPost = {
      ...POST,
      id: 'nsfw1',
      over18: true,
      media: { kind: 'image', url: 'https://i.redd.it/nsfw.jpg', fullUrl: 'https://i.redd.it/nsfw.jpg' }
    }
    const { rerender } = render(
      <ThreadPane
        {...baseProps}
        blurNsfw={true}
        thread={{ post: nsfwPost, comments: [], sort: 'confidence' }}
        lightboxRequestNonce={5}
        translatePostNonce={3}
      />
    )
    // Mounting with non-zero nonces must NOT replay Lightbox
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Reveal media')).toBeInTheDocument()

    // Incrementing lightboxRequestNonce on blurred NSFW media reveals it without opening Lightbox
    rerender(
      <ThreadPane
        {...baseProps}
        blurNsfw={true}
        thread={{ post: nsfwPost, comments: [], sort: 'confidence' }}
        lightboxRequestNonce={6}
        translatePostNonce={3}
      />
    )
    expect(screen.queryByText('Reveal media')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
