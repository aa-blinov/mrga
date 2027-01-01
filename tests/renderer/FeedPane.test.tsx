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
    const origRaf = window.requestAnimationFrame
    const origCancelRaf = window.cancelAnimationFrame
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }
    window.cancelAnimationFrame = () => undefined
    try {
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
    } finally {
      window.requestAnimationFrame = origRaf
      window.cancelAnimationFrame = origCancelRaf
    }
  })

  it('uses ASCII hyphen separators instead of middle dots in post metadata', () => {
    const { container } = render(<FeedPane {...baseProps} />)
    const seps = Array.from(container.querySelectorAll('.mrga-meta-sep'))
    expect(seps.length).toBeGreaterThan(0)
    for (const sep of seps) {
      expect(sep.textContent).toBe('-')
      expect(sep.textContent).not.toBe('·')
    }
  })

  it('renders full-width preview cards for images, galleries, and videos when feedPreview is full', () => {
    const galleryPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'g1',
      title: 'Gallery showcase',
      media: {
        kind: 'gallery',
        items: [
          { url: 'https://i.redd.it/g1.jpg', width: 1200, height: 800 },
          { url: 'https://i.redd.it/g2.jpg', width: 1200, height: 800 }
        ]
      }
    }
    const videoPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'v1',
      title: 'Video clip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/abc/DASH_720.mp4',
        posterUrl: 'https://i.redd.it/poster.jpg',
        width: 1280,
        height: 720
      }
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        items={[SAMPLE_POST, galleryPost, videoPost]}
      />
    )

    expect(container.querySelector('.mrga-feed-pane.preview-full')).not.toBeNull()
    expect(container.querySelectorAll('.mrga-post-preview-img')).toHaveLength(3)
    expect(container.querySelector('.mrga-post-thumb')).toBeNull()
    expect(container.querySelector('.mrga-post-preview-badge')?.textContent).toBe('1 / 2')
    expect(container.querySelector('.mrga-post-preview-play')).not.toBeNull()
  })

  it('shows Unhide button instead of Hide inside Hidden section', async () => {
    const user = userEvent.setup()
    const onUnhidePost = vi.fn()
    render(
      <FeedPane
        {...baseProps}
        sourceTitle="Hidden"
        isHiddenSection={true}
        onUnhidePost={onUnhidePost}
      />
    )

    expect(screen.queryByRole('button', { name: `Hide ${SAMPLE_POST.title}` })).not.toBeInTheDocument()
    const unhideBtn = screen.getByRole('button', { name: `Unhide ${SAMPLE_POST.title}` })
    await user.click(unhideBtn)
    expect(onUnhidePost).toHaveBeenCalledWith(SAMPLE_POST)
  })

  it('plays only one inline video at a time in Full preview mode with audio sync and global mute', async () => {
    const user = userEvent.setup()
    const videoPost1: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid1',
      title: 'First clip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/one/DASH_720.mp4',
        posterUrl: 'https://i.redd.it/one.jpg',
        hasAudio: true,
        audioUrls: ['https://v.redd.it/one/DASH_AUDIO_128.mp4']
      }
    }
    const videoPost2: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid2',
      title: 'Second clip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/two/DASH_720.mp4',
        posterUrl: 'https://i.redd.it/two.jpg',
        hasAudio: true
      }
    }

    const { container, rerender } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        videoMuted={false}
        items={[videoPost1, videoPost2]}
      />
    )

    expect(container.querySelectorAll('video')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Play video inline for First clip' }))
    expect(container.querySelectorAll('video')).toHaveLength(1)
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      'https://v.redd.it/one/DASH_AUDIO_128.mp4'
    )
    expect(container.querySelector('video')?.muted).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Play video inline for Second clip' }))
    const videos = container.querySelectorAll('video')
    expect(videos).toHaveLength(1)
    expect(videos[0].getAttribute('src')).toBe('https://v.redd.it/two/DASH_720.mp4')

    rerender(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        videoMuted={true}
        items={[videoPost1, videoPost2]}
      />
    )
    expect(container.querySelector('video')?.muted).toBe(true)
  })

  it('resolves RedGIFs inline in Full preview mode and falls back to GIF when unavailable', async () => {
    const user = userEvent.setup()
    const onResolveRedgifs = vi.fn().mockResolvedValue({ ok: false })
    const redgifsPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'rg1',
      title: 'Redgifs clip',
      media: {
        kind: 'video',
        url: '',
        posterUrl: 'https://i.redd.it/rg-poster.jpg',
        redgifsSlug: 'coolcat',
        fallbackGifUrl: 'https://i.redd.it/rg-fallback.gif'
      }
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        onResolveRedgifs={onResolveRedgifs}
        items={[redgifsPost]}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Play video inline for Redgifs clip' }))
    expect(onResolveRedgifs).toHaveBeenCalledWith('coolcat')
    const gifImg = await screen.findByRole('img', { name: 'Redgifs clip' })
    expect(gifImg).toHaveAttribute('src', 'https://i.redd.it/rg-fallback.gif')
    expect(container.querySelectorAll('video')).toHaveLength(0)
  })

  it('opens a post when clicking anywhere on the tile while ignoring nested controls', async () => {
    const user = userEvent.setup()
    const onSelectPost = vi.fn()
    const onVote = vi.fn()
    const onSelectSubreddit = vi.fn()
    const onHidePost = vi.fn()
    const { container } = render(
      <FeedPane
        {...baseProps}
        onSelectPost={onSelectPost}
        onVote={onVote}
        onSelectSubreddit={onSelectSubreddit}
        onHidePost={onHidePost}
      />
    )

    await user.click(screen.getByText('24 comments'))
    expect(onSelectPost).toHaveBeenCalledTimes(1)
    expect(onSelectPost).toHaveBeenLastCalledWith(SAMPLE_POST)

    const row = container.querySelector('.mrga-post-row') as HTMLElement
    await user.click(row)
    expect(onSelectPost).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: `Upvote ${SAMPLE_POST.title}` }))
    await user.click(screen.getByRole('button', { name: 'r/ClaudeDuet' }))
    await user.click(screen.getByRole('button', { name: `Hide ${SAMPLE_POST.title}` }))
    expect(onVote).toHaveBeenCalledTimes(1)
    expect(onSelectSubreddit).toHaveBeenCalledTimes(1)
    expect(onHidePost).toHaveBeenCalledTimes(1)
    expect(onSelectPost).toHaveBeenCalledTimes(2)
  })

  it('disables Hide read button when no posts are read and sweeps read posts when clicked', async () => {
    const user = userEvent.setup()
    const onHideReadPosts = vi.fn()
    const unreadPost = { ...SAMPLE_POST, id: 'p2', title: 'Unread post' }

    const { rerender } = render(
      <FeedPane
        {...baseProps}
        items={[SAMPLE_POST, unreadPost]}
        readPostIds={new Set()}
        onHideReadPosts={onHideReadPosts}
      />
    )
    const sweepBtn = screen.getByRole('button', { name: 'Hide read posts' })
    expect(sweepBtn).toBeDisabled()
    expect(sweepBtn).toHaveAttribute('data-tooltip', 'No read posts to hide')

    rerender(
      <FeedPane
        {...baseProps}
        items={[SAMPLE_POST, unreadPost]}
        readPostIds={new Set([SAMPLE_POST.id])}
        onHideReadPosts={onHideReadPosts}
      />
    )
    expect(sweepBtn).not.toBeDisabled()
    expect(sweepBtn).toHaveAttribute('data-tooltip', 'Hide 1 read post')
    await user.click(sweepBtn)
    expect(onHideReadPosts).toHaveBeenCalledWith([SAMPLE_POST])
  })

  it('marks posts read automatically when scrolled past top edge with markReadOnScroll', async () => {
    const onMarkPostsRead = vi.fn()
    const origRaf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => {
      cb(0)
      return 1
    }
    try {
      const { container } = render(
        <FeedPane
          {...baseProps}
          markReadOnScroll={true}
          readPostIds={new Set()}
          onMarkPostsRead={onMarkPostsRead}
        />
      )
      const scrollEl = container.querySelector('.mrga-feed-scroll') as HTMLDivElement
      const rowEl = container.querySelector('.mrga-post-row') as HTMLElement
      vi.spyOn(scrollEl, 'getBoundingClientRect').mockReturnValue({
        top: 100,
        bottom: 600,
        left: 0,
        right: 400,
        width: 400,
        height: 500,
        x: 0,
        y: 100,
        toJSON: () => ({})
      })
      vi.spyOn(rowEl, 'getBoundingClientRect').mockReturnValue({
        top: 10,
        bottom: 90,
        left: 0,
        right: 400,
        width: 400,
        height: 80,
        x: 0,
        y: 10,
        toJSON: () => ({})
      })

      fireEvent.scroll(scrollEl)
      expect(onMarkPostsRead).toHaveBeenCalledWith(['p1'])
    } finally {
      window.requestAnimationFrame = origRaf
    }
  })

  it('keeps rendered posts visible, pauses auto-scroll, and shows Retry on loadMoreError', async () => {
    const user = userEvent.setup()
    const onLoadMore = vi.fn()
    const { container } = render(
      <FeedPane
        {...baseProps}
        hasMore={true}
        loadingMore={false}
        loadMoreError="Reddit returned HTTP 429 while loading r/KafkaFPS."
        onLoadMore={onLoadMore}
      />
    )

    expect(screen.getByText(SAMPLE_POST.title)).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('HTTP 429')

    const scrollEl = container.querySelector('.mrga-feed-scroll') as HTMLDivElement
    Object.defineProperty(scrollEl, 'scrollHeight', { value: 1200, configurable: true })
    Object.defineProperty(scrollEl, 'clientHeight', { value: 600, configurable: true })
    Object.defineProperty(scrollEl, 'scrollTop', { value: 550, configurable: true })
    fireEvent.scroll(scrollEl)
    expect(onLoadMore).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('shows filtered message and Load more button when all loaded posts are hidden', async () => {
    const user = userEvent.setup()
    const onLoadMore = vi.fn()
    render(
      <FeedPane
        {...baseProps}
        items={[]}
        hasHiddenPosts={true}
        hasMore={true}
        loadingMore={false}
        onLoadMore={onLoadMore}
      />
    )

    expect(screen.getByText('All loaded posts are hidden by your filters.')).toBeInTheDocument()
    const callsBeforeClick = onLoadMore.mock.calls.length
    expect(callsBeforeClick).toBe(1)
    const loadMoreBtn = screen.getByRole('button', { name: 'Load more' })
    await user.click(loadMoreBtn)
    expect(onLoadMore).toHaveBeenCalledTimes(callsBeforeClick + 1)
  })

  it('hides the Hide read posts sweep button inside personal Library sections', () => {
    render(
      <FeedPane
        {...baseProps}
        sourceTitle="Saved"
        isPersonalSection={true}
        readPostIds={new Set([SAMPLE_POST.id])}
        onHideReadPosts={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: 'Hide read posts' })).not.toBeInTheDocument()
  })

  it('renders inline markdown inside full-preview self-post excerpts without nested links', async () => {
    const user = userEvent.setup()
    const onSelectPost = vi.fn()
    const selfPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'self_md',
      title: 'Meteocam',
      isSelf: true,
      thumbnailUrl: null,
      media: { kind: 'none' },
      selftext: 'I built **Meteocam**, an [open-source](https://example.com) `Docker` app.'
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        items={[selfPost]}
        onSelectPost={onSelectPost}
      />
    )

    const excerpt = container.querySelector('.mrga-post-excerpt')
    expect(excerpt).not.toBeNull()
    expect(excerpt?.querySelector('strong')?.textContent).toBe('Meteocam')
    expect(excerpt?.querySelector('code')?.textContent).toBe('Docker')
    expect(excerpt?.querySelector('a')).toBeNull()
    expect(excerpt?.textContent).toContain('open-source')
    expect(excerpt?.textContent).not.toContain('**')
    expect(excerpt?.textContent).not.toContain('https://example.com')

    await user.click(excerpt!)
    expect(onSelectPost).toHaveBeenCalledWith(selfPost)
  })

  it('uses video metadata frame instead of stretching tiny thumbnails in full preview mode', () => {
    const hdPosterVideo: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid_hd_poster',
      title: 'HD poster clip',
      isSelf: false,
      domain: 'v.redd.it',
      url: 'https://v.redd.it/hdclip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/hdclip/CMAF_720.mp4?source=fallback',
        posterUrl: 'https://preview.redd.it/poster.jpg?width=1080&auto=webp&s=abc'
      }
    }
    const tinyThumbVideo: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid_tiny_thumb',
      title: 'Tiny thumb clip',
      isSelf: false,
      domain: 'v.redd.it',
      url: 'https://v.redd.it/tinyclip',
      thumbnailUrl: 'https://b.thumbs.redditmedia.com/tiny.jpg',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/tinyclip/CMAF_360.mp4',
        posterUrl: 'https://external-preview.redd.it/tiny.png?width=140&height=78&auto=webp&s=xyz'
      }
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        items={[hdPosterVideo, tinyThumbVideo]}
      />
    )

    const hdCard = container.querySelector('[data-video-card-id="vid_hd_poster"]')
    expect(hdCard?.querySelector('img')).not.toBeNull()
    expect(hdCard?.querySelector('video')).toBeNull()

    const tinyCard = container.querySelector('[data-video-card-id="vid_tiny_thumb"]')
    const videoEl = tinyCard?.querySelector('video')
    expect(videoEl).not.toBeNull()
    expect(videoEl?.getAttribute('preload')).toBe('metadata')
    expect(videoEl?.getAttribute('src')).toBe('https://v.redd.it/tinyclip/CMAF_360.mp4')
  })

  it('shows embedded preview image and clean text excerpt for self-posts with preview.redd.it links in full mode', () => {
    const previewUrl =
      'https://preview.redd.it/8d42exzi3zai1.png?width=1125&format=png&auto=webp&s=a37a4caf'
    const selfWithPreview: RedditPost = {
      ...SAMPLE_POST,
      id: 'self_preview',
      title: 'SubQ benchmark',
      isSelf: true,
      thumbnailUrl: 'https://b.thumbs.redditmedia.com/small.jpg',
      media: { kind: 'none' },
      selftext: `${previewUrl}\n\nThe SubQ team is absolutely cracked! 418 tok/s is insane.`
    }

    const { container } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        items={[selfWithPreview]}
      />
    )

    const previewImg = container.querySelector('.mrga-post-preview-img')
    expect(previewImg).not.toBeNull()
    expect(previewImg?.getAttribute('src')).toBe(previewUrl)
    expect(container.querySelector('.mrga-thumb-btn')).toBeNull()

    const excerpt = container.querySelector('.mrga-post-excerpt')
    expect(excerpt).not.toBeNull()
    expect(excerpt?.textContent).toBe('The SubQ team is absolutely cracked! 418 tok/s is insane.')
    expect(excerpt?.textContent).not.toContain('preview.redd.it')
  })

  it('shows Read pill and is-read class on read posts except in hidden section', () => {
    const unreadPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'unread_p',
      title: 'Unread post'
    }
    const readPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'read_p',
      title: 'Read post'
    }

    const { container, rerender } = render(
      <FeedPane
        {...baseProps}
        items={[unreadPost, readPost]}
        readPostIds={new Set(['read_p'])}
      />
    )

    const unreadRow = container.querySelector('.mrga-post-row[data-post-id="unread_p"]')
    const readRow = container.querySelector('.mrga-post-row[data-post-id="read_p"]')
    expect(unreadRow).not.toHaveClass('is-read')
    expect(unreadRow?.querySelector('.mrga-read-pill')).toBeNull()
    expect(readRow).toHaveClass('is-read')
    expect(readRow?.querySelector('.mrga-read-pill')).toHaveTextContent('Read')

    rerender(
      <FeedPane
        {...baseProps}
        isHiddenSection
        items={[readPost]}
        readPostIds={new Set(['read_p'])}
      />
    )
    expect(container.querySelector('.mrga-read-pill')).toBeNull()
  })

  it('clears manual inline video playback when feed enters loading state during refresh', async () => {
    const user = userEvent.setup()
    const videoPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid_refresh',
      title: 'Refresh clip',
      isSelf: false,
      domain: 'v.redd.it',
      url: 'https://v.redd.it/refreshclip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/refreshclip/CMAF_720.mp4?source=fallback',
        posterUrl: 'https://preview.redd.it/poster.jpg?width=1080&auto=webp&s=abc'
      }
    }

    const { container, rerender } = render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        items={[videoPost]}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Play video inline for Refresh clip' }))
    expect(container.querySelector('.mrga-post-video-stage')).not.toBeNull()

    rerender(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        loading
        items={[videoPost]}
      />
    )
    rerender(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        loading={false}
        items={[videoPost]}
      />
    )

    expect(container.querySelector('.mrga-post-video-stage')).toBeNull()
    expect(screen.getByRole('button', { name: 'Play video inline for Refresh clip' })).toBeInTheDocument()
  })

  it('auto-advances when all posts on a page are filtered as read (bounded to 3 pages)', () => {
    const onLoadMore = vi.fn()
    const { rerender } = render(
      <FeedPane
        {...baseProps}
        items={[]}
        hasMore
        hasHiddenPosts
        onLoadMore={onLoadMore}
      />
    )
    expect(onLoadMore).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 4; i++) {
      rerender(
        <FeedPane
          {...baseProps}
          items={[]}
          hasMore
          hasHiddenPosts
          loadingMore
          onLoadMore={onLoadMore}
        />
      )
      rerender(
        <FeedPane
          {...baseProps}
          items={[]}
          hasMore
          hasHiddenPosts
          loadingMore={false}
          onLoadMore={onLoadMore}
        />
      )
    }
    expect(onLoadMore).toHaveBeenCalledTimes(3)
  })

  it('skips markReadOnScroll inside personal sections', () => {
    const onMarkPostsRead = vi.fn()
    const { container } = render(
      <FeedPane
        {...baseProps}
        sourceTitle="Saved"
        isPersonalSection
        markReadOnScroll
        items={[SAMPLE_POST]}
        onMarkPostsRead={onMarkPostsRead}
      />
    )
    const scroller = container.querySelector('.mrga-feed-scroll') as HTMLElement
    const row = container.querySelector('.mrga-post-row') as HTMLElement
    Object.defineProperty(scroller, 'getBoundingClientRect', {
      value: () => ({ top: 100, bottom: 500, left: 0, right: 600, width: 600, height: 400 })
    })
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ top: 0, bottom: 80, left: 0, right: 600, width: 600, height: 80 })
    })
    const origRaf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => {
      cb(0)
      return 1
    }
    try {
      scroller.dispatchEvent(new Event('scroll'))
    } finally {
      window.requestAnimationFrame = origRaf
    }
    expect(onMarkPostsRead).not.toHaveBeenCalled()
  })

  it('marks post read when playing an inline video in full preview mode', async () => {
    const user = userEvent.setup()
    const onMarkPostsRead = vi.fn()
    const videoPost: RedditPost = {
      ...SAMPLE_POST,
      id: 'vid_read',
      title: 'Inline read clip',
      isSelf: false,
      domain: 'v.redd.it',
      url: 'https://v.redd.it/readclip',
      media: {
        kind: 'video',
        url: 'https://v.redd.it/readclip/CMAF_720.mp4?source=fallback',
        posterUrl: 'https://preview.redd.it/poster.jpg?width=1080&auto=webp&s=abc'
      }
    }

    render(
      <FeedPane
        {...baseProps}
        feedPreview="full"
        videoAutoplay="click-to-play"
        items={[videoPost]}
        onMarkPostsRead={onMarkPostsRead}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Play video inline for Inline read clip' }))
    expect(onMarkPostsRead).toHaveBeenCalledWith(['vid_read'])
  })

  it('places Join next to the subreddit title and Refresh/Hide read on the right side', () => {
    const { container } = render(
      <FeedPane
        {...baseProps}
        sourceTitle="r/stablediffusion"
        subscriptionState={{ subreddit: 'stablediffusion', subscribed: false }}
        onToggleSubscription={vi.fn()}
        onOpenSubredditInfo={vi.fn()}
        onRefresh={vi.fn()}
        onHideReadPosts={vi.fn()}
      />
    )

    const leftGroup = container.querySelector('.mrga-pane-header-title-group') as HTMLElement
    const rightGroup = container.querySelector('.mrga-pane-header-controls') as HTMLElement
    expect(leftGroup).not.toBeNull()
    expect(rightGroup).not.toBeNull()

    const title = screen.getByRole('heading', { name: 'r/stablediffusion' })
    const joinBtn = screen.getByRole('button', { name: 'Join' })
    const refreshBtn = screen.getByRole('button', { name: 'Refresh feed' })
    const hideReadBtn = screen.getByRole('button', { name: 'Hide read posts' })

    expect(leftGroup).toContainElement(title)
    expect(leftGroup).toContainElement(joinBtn)
    expect(title.nextElementSibling).toBe(joinBtn)
    expect(rightGroup).toContainElement(hideReadBtn)
    expect(rightGroup).toContainElement(refreshBtn)
    expect(hideReadBtn).toHaveAttribute('data-tooltip-align', 'right')
    expect(refreshBtn).toHaveAttribute('data-tooltip-align', 'right')
  })

  it('supports inline subreddit search bar and clear search pill', async () => {
    const user = userEvent.setup()
    const onSearchInSubreddit = vi.fn()
    const onClearSubredditSearch = vi.fn()

    const { rerender } = render(
      <FeedPane
        {...baseProps}
        sourceTitle="r/rust"
        searchSubreddit="rust"
        onSearchInSubreddit={onSearchInSubreddit}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Search in r/rust' }))
    const input = screen.getByPlaceholderText('Search in r/rust...')
    await user.type(input, 'tokio{Enter}')
    expect(onSearchInSubreddit).toHaveBeenCalledWith('tokio')

    await user.click(screen.getByRole('button', { name: 'Search in r/rust' }))
    expect(screen.getByRole('search', { name: 'Search in r/rust' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('search', { name: 'Search in r/rust' })).not.toBeInTheDocument()

    rerender(
      <FeedPane
        {...baseProps}
        sourceTitle="r/rust"
        searchSubreddit="rust"
        activeSearchQuery="tokio"
        isSearch
        onSearchInSubreddit={onSearchInSubreddit}
        onClearSubredditSearch={onClearSubredditSearch}
      />
    )
    const clearBtn = screen.getByRole('button', { name: 'Clear search tokio' })
    await user.click(clearBtn)
    expect(onClearSubredditSearch).toHaveBeenCalledTimes(1)
  })

  it('renders Saved organizer search, folder chips, folder creation, and post badges', async () => {
    const user = userEvent.setup()
    const onChangeSavedSearch = vi.fn()
    const onSelectSavedFolder = vi.fn()
    const onCreateSavedFolder = vi.fn()
    const onDeleteSavedFolder = vi.fn()

    render(
      <FeedPane
        {...baseProps}
        sourceTitle="Saved"
        isSavedSection
        isPersonalSection
        items={[SAMPLE_POST]}
        savedFolders={['AI', 'Linux']}
        savedItemFolders={{ [SAMPLE_POST.id]: ['AI'] }}
        savedFolderCounts={{ total: 1, untagged: 0, byFolder: { AI: 1, Linux: 0 } }}
        onChangeSavedSearch={onChangeSavedSearch}
        onSelectSavedFolder={onSelectSavedFolder}
        onCreateSavedFolder={onCreateSavedFolder}
        onDeleteSavedFolder={onDeleteSavedFolder}
      />
    )

    const searchInput = screen.getByLabelText('Search saved posts')
    await user.type(searchInput, 'wal')
    expect(onChangeSavedSearch).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'AI (1)' }))
    expect(onSelectSavedFolder).toHaveBeenCalledWith('AI')

    // Empty folder deletes immediately
    await user.click(screen.getByRole('button', { name: 'Delete folder Linux' }))
    expect(onDeleteSavedFolder).toHaveBeenCalledWith('Linux')

    // Non-empty folder requires inline confirmation
    onDeleteSavedFolder.mockClear()
    await user.click(screen.getByRole('button', { name: 'Delete folder AI' }))
    expect(onDeleteSavedFolder).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel delete folder AI' }))
    expect(onDeleteSavedFolder).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete folder AI' }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete folder AI' }))
    expect(onDeleteSavedFolder).toHaveBeenCalledWith('AI')

    await user.click(screen.getByRole('button', { name: 'Folder' }))
    await user.type(screen.getByLabelText('New folder name'), 'ai{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i)
    expect(onCreateSavedFolder).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('New folder name'))
    await user.type(screen.getByLabelText('New folder name'), '__proto__{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(/reserved/i)
    expect(onCreateSavedFolder).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('New folder name'))
    await user.type(screen.getByLabelText('New folder name'), 'Read later{Enter}')
    expect(onCreateSavedFolder).toHaveBeenCalledWith('Read later')

    expect(screen.getByRole('button', { name: 'AI' })).toBeInTheDocument()
  })

  it('shows Search older saved posts button when filtered saved view is empty and more pages exist', async () => {
    const user = userEvent.setup()
    const onLoadMore = vi.fn()
    render(
      <FeedPane
        {...baseProps}
        sourceTitle="Saved"
        isSavedSection
        isPersonalSection
        items={[]}
        hasMore
        hasHiddenPosts
        savedSearchQuery="missing"
        onLoadMore={onLoadMore}
        onChangeSavedSearch={vi.fn()}
        onSelectSavedFolder={vi.fn()}
      />
    )

    const olderBtn = screen.getByRole('button', { name: 'Search older saved posts' })
    expect(olderBtn).toBeInTheDocument()
    await user.click(olderBtn)
    expect(onLoadMore).toHaveBeenCalled()
  })
})
