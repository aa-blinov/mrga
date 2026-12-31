import { fireEvent, render, screen } from '@testing-library/react'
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
    expect(screen.queryByRole('dialog', { name: 'Image preview' })).not.toBeInTheDocument()

    fireEvent.error(img)
    const fallbackBtn = screen.getByRole('button', { name: 'Open media in browser' })
    await user.click(fallbackBtn)
    expect(onOpenExternal).toHaveBeenCalledWith('https://preview.redd.it/comment.jpg')
  })

  it('applies density-cozy class when density is cozy', () => {
    const { container } = render(<ThreadPane {...baseProps} density="cozy" />)
    expect(container.querySelector('.mrga-thread-pane')).toHaveClass('density-cozy')
  })
})
