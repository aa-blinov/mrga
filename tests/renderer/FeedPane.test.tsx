import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RedditPost } from '@core/reddit-types'
import { FeedPane } from '@renderer/components/FeedPane'

const SAMPLE_POST: RedditPost = {
  id: 'p1',
  fullname: 't3_p1',
  title: 'Duet on Apple CarPlay',
  author: 'alice',
  subreddit: 'ClaudeDuet',
  domain: 'i.redd.it',
  permalink: '/r/ClaudeDuet/comments/p1/duet/',
  url: 'https://i.redd.it/duet.jpg',
  score: 194,
  likes: null,
  numComments: 24,
  createdUtc: Math.floor(Date.now() / 1000) - 3600,
  thumbnailUrl: 'https://b.thumbs.redditmedia.com/duet.jpg',
  flairText: 'Showcase',
  isSelf: false,
  selftext: '',
  saved: false,
  stickied: false,
  over18: false,
  spoiler: false,
  media: { kind: 'image', url: 'https://i.redd.it/duet.jpg' }
}

describe('FeedPane', () => {
  const baseProps = {
    sourceTitle: 'Home',
    items: [SAMPLE_POST],
    inboxItems: [],
    isInbox: false,
    sort: 'best' as const,
    showSortBar: true,
    density: 'compact' as const,
    loading: false,
    loadingMore: false,
    error: null,
    activePostId: null,
    selectedPostId: null,
    hasMore: true,
    onChangeSort: vi.fn(),
    onSelectPost: vi.fn(),
    onSelectSubreddit: vi.fn(),
    onVote: vi.fn(),
    onLoadMore: vi.fn(),
    onRetry: vi.fn(),
    onOpenInboxContext: vi.fn()
  }

  it('renders structured post row, selects post without navigating away, and handles subreddit click', async () => {
    const user = userEvent.setup()
    const onSelectPost = vi.fn()
    const onSelectSubreddit = vi.fn()
    const onVote = vi.fn()
    render(
      <FeedPane
        {...baseProps}
        activePostId="p1"
        onSelectPost={onSelectPost}
        onSelectSubreddit={onSelectSubreddit}
        onVote={onVote}
      />
    )

    expect(screen.getByText('Duet on Apple CarPlay')).toBeInTheDocument()
    expect(screen.getByText('Showcase')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Duet on Apple CarPlay' }))
    expect(onSelectPost).toHaveBeenCalledWith(SAMPLE_POST)

    await user.click(screen.getByRole('button', { name: 'r/ClaudeDuet' }))
    expect(onSelectSubreddit).toHaveBeenCalledWith('ClaudeDuet')

    await user.click(screen.getByRole('button', { name: 'Upvote Duet on Apple CarPlay' }))
    expect(onVote).toHaveBeenCalledWith(SAMPLE_POST, 1)
  })

  it('switches feed sort and loads next page', async () => {
    const user = userEvent.setup()
    const onChangeSort = vi.fn()
    const onLoadMore = vi.fn()
    render(<FeedPane {...baseProps} onChangeSort={onChangeSort} onLoadMore={onLoadMore} />)

    await user.click(screen.getByRole('button', { name: 'Top' }))
    expect(onChangeSort).toHaveBeenCalledWith('top')

    await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('renders loading, empty, and error states cleanly', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()

    const { rerender } = render(<FeedPane {...baseProps} items={[]} loading={true} />)
    expect(screen.getByText(/loading posts/i)).toBeInTheDocument()

    rerender(<FeedPane {...baseProps} items={[]} loading={false} />)
    expect(screen.getByText(/no posts found/i)).toBeInTheDocument()

    rerender(<FeedPane {...baseProps} items={[]} error="HTTP 503" onRetry={onRetry} />)
    expect(screen.getByText('HTTP 503')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('sets no-referrer on thumbnails and hides broken images on error', () => {
    const { container } = render(<FeedPane {...baseProps} />)
    const img = container.querySelector('img.mrga-post-thumb')
    expect(img).not.toBeNull()
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')

    fireEvent.error(img!)
    expect(screen.queryByRole('button', { name: 'Preview Duet on Apple CarPlay' })).not.toBeInTheDocument()
  })

  it('keeps compact meta clean by hiding author and internal reddit domains while showing them appropriately', () => {
    const externalPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'ext1',
      title: 'External GitHub link',
      domain: 'github.com',
      author: 'bob'
    }

    const { rerender } = render(<FeedPane {...baseProps} items={[SAMPLE_POST, externalPost]} density="compact" />)
    expect(screen.queryByText('u/alice')).not.toBeInTheDocument()
    expect(screen.queryByText('i.redd.it')).not.toBeInTheDocument()
    expect(screen.getByText('github.com')).toBeInTheDocument()

    rerender(<FeedPane {...baseProps} items={[SAMPLE_POST, externalPost]} density="cozy" />)
    expect(screen.getByText('u/alice')).toBeInTheDocument()
    expect(screen.queryByText('i.redd.it')).not.toBeInTheDocument()
    expect(screen.getByText('github.com')).toBeInTheDocument()
  })

  it('renders header Manage and Join/Joined buttons when callbacks are supplied', async () => {
    const user = userEvent.setup()
    const onManageCustomFeed = vi.fn()
    const onToggleSubscription = vi.fn()

    const { rerender } = render(
      <FeedPane
        {...baseProps}
        onManageCustomFeed={onManageCustomFeed}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Manage' }))
    expect(onManageCustomFeed).toHaveBeenCalledTimes(1)

    rerender(
      <FeedPane
        {...baseProps}
        subscriptionState={{ subreddit: 'rust', subscribed: false }}
        onToggleSubscription={onToggleSubscription}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Join' }))
    expect(onToggleSubscription).toHaveBeenCalledWith('rust', true)

    rerender(
      <FeedPane
        {...baseProps}
        subscriptionState={{ subreddit: 'rust', subscribed: true }}
        onToggleSubscription={onToggleSubscription}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Joined' }))
    expect(onToggleSubscription).toHaveBeenCalledWith('rust', false)
  })

  it('supports Inbox All/Unread filter, Mark read per unread item, and Mark all read', async () => {
    const user = userEvent.setup()
    const onChangeInboxFilter = vi.fn()
    const onMarkInboxItemRead = vi.fn()
    const onMarkAllInboxRead = vi.fn()
    const onOpenInboxContext = vi.fn()
    const unreadMsg = {
      id: 'm1',
      fullname: 't1_m1',
      subject: 'comment reply',
      author: 'alice',
      body: 'Unread message',
      subreddit: 'rust',
      contextUrl: '/r/rust/comments/1/a/m1/',
      createdUtc: Math.floor(Date.now() / 1000) - 600,
      isNew: true,
      wasComment: true
    }
    const readMsg = {
      ...unreadMsg,
      id: 'm2',
      fullname: 't1_m2',
      body: 'Read message',
      isNew: false
    }

    render(
      <FeedPane
        {...baseProps}
        sourceTitle="Inbox"
        isInbox={true}
        items={[]}
        inboxItems={[unreadMsg, readMsg]}
        inboxFilter="all"
        inboxUnreadCount={1}
        onChangeInboxFilter={onChangeInboxFilter}
        onMarkInboxItemRead={onMarkInboxItemRead}
        onMarkAllInboxRead={onMarkAllInboxRead}
        onOpenInboxContext={onOpenInboxContext}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Unread' }))
    expect(onChangeInboxFilter).toHaveBeenCalledWith('unread')

    await user.click(screen.getByRole('button', { name: 'Mark all read' }))
    expect(onMarkAllInboxRead).toHaveBeenCalledTimes(1)

    const markReadButtons = screen.getAllByRole('button', { name: 'Mark read' })
    expect(markReadButtons).toHaveLength(1)
    await user.click(markReadButtons[0])
    expect(onMarkInboxItemRead).toHaveBeenCalledWith(unreadMsg)

    await user.click(screen.getAllByRole('button', { name: 'Open thread' })[0])
    expect(onOpenInboxContext).toHaveBeenCalledWith(unreadMsg)
  })

  it('renders Notifications button, Markdown body with relative links, and Read button for private messages', async () => {
    const user = userEvent.setup()
    const onOpenNotifications = vi.fn()
    const onOpenExternal = vi.fn()
    const onOpenInboxContext = vi.fn()
    const pm = {
      id: 'pm1',
      fullname: 't4_pm1',
      subject: 'Welcome message',
      author: 'AutoModerator',
      body: '*Bot note.* Please [contact mods](/message/compose/?to=/r/rust).',
      subreddit: 'rust',
      contextUrl: null,
      createdUtc: Math.floor(Date.now() / 1000) - 300,
      isNew: false,
      wasComment: false
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        sourceTitle="Inbox"
        isInbox={true}
        items={[]}
        inboxItems={[pm]}
        activeInboxId="pm1"
        onOpenNotifications={onOpenNotifications}
        onOpenExternal={onOpenExternal}
        onOpenInboxContext={onOpenInboxContext}
      />
    )

    expect(container.querySelector('.mrga-inbox-row.is-active')).not.toBeNull()
    expect(container.querySelector('em')).toHaveTextContent('Bot note.')

    await user.click(screen.getByRole('button', { name: 'Notifications' }))
    expect(onOpenNotifications).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('link', { name: 'contact mods' }))
    expect(onOpenExternal).toHaveBeenCalledWith(
      'https://old.reddit.com/message/compose/?to=/r/rust'
    )

    await user.click(screen.getByRole('button', { name: 'Read' }))
    expect(onOpenInboxContext).toHaveBeenCalledWith(pm)
  })

  it('keeps active post distinct from keyboard-selected cursor row', () => {
    const secondPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'p2',
      fullname: 't3_p2',
      title: 'Second post'
    }
    const { container } = render(
      <FeedPane
        {...baseProps}
        items={[SAMPLE_POST, secondPost]}
        activePostId="p1"
        selectedPostId="p2"
      />
    )

    const activeRows = container.querySelectorAll('.mrga-post-row.is-active')
    expect(activeRows).toHaveLength(1)
    expect(activeRows[0]).toHaveAttribute('data-post-id', 'p1')

    const kbRows = container.querySelectorAll('.mrga-post-row.is-kb-selected')
    expect(kbRows).toHaveLength(1)
    expect(kbRows[0]).toHaveAttribute('data-post-id', 'p2')
    expect(kbRows[0]).not.toHaveClass('is-active')
  })

  it('shows Back button when onGoBack is provided and hides it otherwise', async () => {
    const user = userEvent.setup()
    const onGoBack = vi.fn()
    const { rerender } = render(<FeedPane {...baseProps} />)
    expect(screen.queryByRole('button', { name: /back/i })).not.toBeInTheDocument()

    rerender(<FeedPane {...baseProps} sourceTitle="r/rust" backLabel="Home" onGoBack={onGoBack} />)
    const btn = screen.getByRole('button', { name: 'Back to Home' })
    await user.click(btn)
    expect(onGoBack).toHaveBeenCalledTimes(1)
  })

  it('renders Refresh feed button in the feed header with spinning loading state', async () => {
    const user = userEvent.setup()
    const onRefresh = vi.fn()
    const { rerender } = render(<FeedPane {...baseProps} onRefresh={onRefresh} />)
    const refreshBtn = screen.getByRole('button', { name: 'Refresh feed' })
    expect(refreshBtn).toHaveAttribute('aria-busy', 'false')
    expect(refreshBtn.querySelector('svg')).not.toHaveClass('is-spinning')
    await user.click(refreshBtn)
    expect(onRefresh).toHaveBeenCalledTimes(1)

    rerender(<FeedPane {...baseProps} loading={true} onRefresh={onRefresh} />)
    expect(screen.getByRole('button', { name: 'Refresh feed' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Refresh feed' }).querySelector('svg')).toHaveClass(
      'is-spinning'
    )
  })

  it('triggers onLoadMore automatically via IntersectionObserver when scrolling near bottom', () => {
    let observerCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null
    const observe = vi.fn()
    const disconnect = vi.fn()
    const origIO = globalThis.IntersectionObserver

    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = (entries) => cb(entries, this as unknown as IntersectionObserver)
      }
      observe = observe
      unobserve = vi.fn()
      disconnect = disconnect
      takeRecords = () => []
      root = null
      rootMargin = ''
      thresholds = []
    } as unknown as typeof IntersectionObserver

    try {
      const onLoadMore = vi.fn()
      const { rerender } = render(
        <FeedPane {...baseProps} hasMore={true} loadingMore={false} onLoadMore={onLoadMore} />
      )
      expect(observe).toHaveBeenCalledTimes(1)
      const fire = observerCallback as ((entries: IntersectionObserverEntry[]) => void) | null
      fire?.([{ isIntersecting: true } as IntersectionObserverEntry])
      fire?.([{ isIntersecting: true } as IntersectionObserverEntry])
      expect(onLoadMore).toHaveBeenCalledTimes(1)

      rerender(
        <FeedPane {...baseProps} hasMore={true} loadingMore={true} onLoadMore={onLoadMore} />
      )
      expect(disconnect).toHaveBeenCalled()
    } finally {
      globalThis.IntersectionObserver = origIO
    }
  })

  it('triggers onLoadMore via scroll fallback when scrolled near the bottom', () => {
    const onLoadMore = vi.fn()
    const { container } = render(
      <FeedPane {...baseProps} hasMore={true} loadingMore={false} onLoadMore={onLoadMore} />
    )
    const scrollEl = container.querySelector('.mrga-feed-scroll') as HTMLDivElement
    expect(scrollEl).not.toBeNull()

    Object.defineProperty(scrollEl, 'scrollHeight', { value: 1200, configurable: true })
    Object.defineProperty(scrollEl, 'clientHeight', { value: 600, configurable: true })
    Object.defineProperty(scrollEl, 'scrollTop', { value: 250, configurable: true })

    fireEvent.scroll(scrollEl)
    expect(onLoadMore).toHaveBeenCalledTimes(1)

    fireEvent.scroll(scrollEl)
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })
})
