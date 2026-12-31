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

  it('shows honest signed-out empty state with working Sign In action', async () => {
    const user = userEvent.setup()
    const onSignIn = vi.fn()
    render(
      <Sidebar
        {...baseProps}
        account={{ loggedIn: false, username: null, unreadCount: 0, subreddits: [] }}
        onSignIn={onSignIn}
      />
    )

    expect(screen.getByText(/sign in to load your subscriptions/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })

  it('shows loading state while reading subscriptions', () => {
    render(<Sidebar {...baseProps} accountLoading={true} />)
    expect(screen.getByText(/loading subscriptions/i)).toBeInTheDocument()
  })
})
