import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Sidebar } from '@renderer/components/Sidebar'

describe('Sidebar', () => {
  const baseProps = {
    collapsed: false,
    activeSection: 'home' as const,
    activeSubreddit: null,
    favorites: ['programming'],
    account: {
      loggedIn: true,
      username: 'alice',
      unreadCount: 3,
      subreddits: ['design', 'programming', 'rust']
    },
    accountLoading: false,
    onSelectSection: vi.fn(),
    onSelectSubreddit: vi.fn(),
    onToggleFavorite: vi.fn(),
    onSignIn: vi.fn()
  }

  it('renders quick nav with active marker and real unread count', () => {
    render(<Sidebar {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: /inbox/i })).toHaveTextContent('3')
  })

  it('renders favorites and subscriptions and supports pin/unpin', async () => {
    const user = userEvent.setup()
    const onSelectSubreddit = vi.fn()
    const onToggleFavorite = vi.fn()
    render(
      <Sidebar
        {...baseProps}
        onSelectSubreddit={onSelectSubreddit}
        onToggleFavorite={onToggleFavorite}
      />
    )

    await user.click(screen.getByRole('button', { name: 'r/rust' }))
    expect(onSelectSubreddit).toHaveBeenCalledWith('rust')

    await user.click(screen.getByRole('button', { name: 'Pin r/design' }))
    expect(onToggleFavorite).toHaveBeenCalledWith('design')

    await user.click(screen.getByRole('button', { name: 'Unpin r/programming' }))
    expect(onToggleFavorite).toHaveBeenCalledWith('programming')
  })

  it('shows signed-out card in the bottom footer without empty Subreddits heading', async () => {
    const user = userEvent.setup()
    const onSignIn = vi.fn()
    const { container } = render(
      <Sidebar
        {...baseProps}
        account={{ loggedIn: false, username: null, unreadCount: 0, subreddits: [] }}
        onSignIn={onSignIn}
      />
    )

    expect(screen.queryByRole('heading', { name: 'Subreddits' })).not.toBeInTheDocument()
    expect(screen.queryByText('Signed out')).not.toBeInTheDocument()
    const footer = container.querySelector('.mrga-sidebar-footer')
    expect(footer).toHaveTextContent(/sign in to start using the service/i)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })

  it('shows borderless loading state while reading subscriptions', () => {
    const { container } = render(<Sidebar {...baseProps} accountLoading={true} />)
    const status = screen.getByText(/loading subscriptions/i)
    expect(status).toBeInTheDocument()
    expect(status).toHaveClass('mrga-sidebar-status')
    expect(container.querySelector('.mrga-sidebar-note')).toBeNull()
  })

  it('wraps navigation groups in .mrga-sidebar-scroll with footer as a sibling', () => {
    const { container } = render(<Sidebar {...baseProps} />)
    const scrollRegion = container.querySelector('.mrga-sidebar-scroll')
    const footer = container.querySelector('.mrga-sidebar-footer')
    expect(scrollRegion).not.toBeNull()
    expect(footer).not.toBeNull()
    expect(scrollRegion?.contains(footer)).toBe(false)
    expect(footer?.parentElement).toBe(scrollRegion?.parentElement)
    expect(scrollRegion?.contains(screen.getByRole('heading', { name: 'Feeds' }))).toBe(true)
    expect(scrollRegion?.contains(screen.getByRole('heading', { name: 'Library' }))).toBe(true)
    expect(scrollRegion?.contains(screen.getByRole('heading', { name: 'Favorites' }))).toBe(true)
    expect(scrollRegion?.contains(screen.getByRole('heading', { name: 'Subreddits' }))).toBe(true)
  })

  it('renders custom feeds, marks active custom feed, and handles selection', async () => {
    const user = userEvent.setup()
    const onSelectCustomFeed = vi.fn()
    const customFeed = {
      name: 'ai',
      displayName: 'AI Research',
      path: '/user/alice/m/ai/',
      subreddits: ['localllama', 'machinelearning']
    }

    render(
      <Sidebar
        {...baseProps}
        account={{ ...baseProps.account, customFeeds: [customFeed] }}
        activeCustomFeedPath={customFeed.path}
        onSelectCustomFeed={onSelectCustomFeed}
      />
    )

    expect(screen.getByRole('heading', { name: 'Custom Feeds' })).toBeInTheDocument()
    const feedBtn = screen.getByRole('button', { name: /AI Research/i })
    expect(feedBtn).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current')

    await user.click(feedBtn)
    expect(onSelectCustomFeed).toHaveBeenCalledWith(customFeed)
  })

  it('exposes create/manage buttons for custom feeds and add button for subreddits', async () => {
    const user = userEvent.setup()
    const onCreateCustomFeed = vi.fn()
    const onManageCustomFeed = vi.fn()
    const onAddSubreddit = vi.fn()
    const customFeed = {
      name: 'ai',
      displayName: 'AI Research',
      path: '/user/alice/m/ai/',
      subreddits: ['localllama']
    }

    render(
      <Sidebar
        {...baseProps}
        account={{ ...baseProps.account, customFeeds: [customFeed] }}
        onCreateCustomFeed={onCreateCustomFeed}
        onManageCustomFeed={onManageCustomFeed}
        onAddSubreddit={onAddSubreddit}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Create custom feed' }))
    expect(onCreateCustomFeed).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Manage AI Research' }))
    expect(onManageCustomFeed).toHaveBeenCalledWith(customFeed)

    await user.click(screen.getByRole('button', { name: 'Add subreddit' }))
    expect(onAddSubreddit).toHaveBeenCalledTimes(1)
  })

  it('shows Hidden inside Library and navigates to hidden section', async () => {
    const user = userEvent.setup()
    const onSelectSection = vi.fn()
    render(<Sidebar {...baseProps} onSelectSection={onSelectSection} />)

    const hiddenBtn = screen.getByRole('button', { name: 'Hidden' })
    expect(hiddenBtn).toBeInTheDocument()
    await user.click(hiddenBtn)
    expect(onSelectSection).toHaveBeenCalledWith('hidden')
  })
})
