import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuickSwitcher } from '@renderer/components/QuickSwitcher'

describe('QuickSwitcher', () => {
  const props = {
    open: true,
    favorites: ['programming'],
    subreddits: ['design', 'hardware', 'programming', 'rust'],
    recentSubreddits: ['typography'],
    onSelectSubreddit: vi.fn(),
    onSearch: vi.fn(),
    onClose: vi.fn()
  }

  it('returns null when closed', () => {
    const { container } = render(<QuickSwitcher {...props} open={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('filters subreddits and navigates on click', async () => {
    const user = userEvent.setup()
    const onSelectSubreddit = vi.fn()
    render(<QuickSwitcher {...props} onSelectSubreddit={onSelectSubreddit} />)

    const input = screen.getByLabelText(/jump to subreddit or search reddit/i)
    await user.type(input, 'ru')
    expect(screen.queryByRole('button', { name: /r\/design/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /r\/rust/i }))
    expect(onSelectSubreddit).toHaveBeenCalledWith('rust')
  })

  it('submits arbitrary subreddit or multi-word search query on Enter', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(<QuickSwitcher {...props} onSearch={onSearch} />)

    const input = screen.getByLabelText(/jump to subreddit or search reddit/i)
    await user.type(input, 'sqlite wal mode{Enter}')
    expect(onSearch).toHaveBeenCalledWith('sqlite wal mode')
  })

  it('closes on Escape key', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<QuickSwitcher {...props} onClose={onClose} />)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('filters and selects custom feeds', async () => {
    const user = userEvent.setup()
    const onSelectCustomFeed = vi.fn()
    const customFeed = {
      name: 'ai',
      displayName: 'AI Research',
      path: '/user/alice/m/ai/',
      subreddits: ['localllama']
    }

    render(
      <QuickSwitcher
        {...props}
        customFeeds={[customFeed]}
        onSelectCustomFeed={onSelectCustomFeed}
      />
    )

    const input = screen.getByLabelText(/jump to subreddit or search reddit/i)
    await user.type(input, 'research')
    const btn = screen.getByRole('button', { name: /AI Research/i })
    expect(btn).toHaveTextContent(/Custom feed/i)

    await user.click(btn)
    expect(onSelectCustomFeed).toHaveBeenCalledWith(customFeed)
  })
})
