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

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'ru')
    expect(screen.queryByRole('button', { name: /r\/design/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /r\/rust/i }))
    expect(onSelectSubreddit).toHaveBeenCalledWith('rust')
  })

  it('submits arbitrary subreddit or multi-word search query on Enter', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(<QuickSwitcher {...props} onSearch={onSearch} />)

    const input = screen.getByLabelText(/jump to subreddit/i)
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

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'research')
    const btn = screen.getByRole('button', { name: /AI Research/i })
    expect(btn).toHaveTextContent(/Custom feed/i)

    await user.click(btn)
    expect(onSelectCustomFeed).toHaveBeenCalledWith(customFeed)
  })

  it('fetches live Reddit subreddits, deduplicates local matches, ignores stale responses, and navigates on click', async () => {
    const user = userEvent.setup()
    const onSelectSubreddit = vi.fn()
    let resolveFirst!: (items: Array<{ name: string; title: string; subscribers: number }>) => void
    const onSearchSubreddits = vi.fn((query: string) => {
      if (query === 'ho') {
        return new Promise<Array<{ name: string; title: string; subscribers: number }>>((resolve) => {
          resolveFirst = resolve
        })
      }
      return Promise.resolve([
        { name: 'rust', title: 'Duplicate local sub', subscribers: 300000 },
        { name: 'homelab', title: 'Homelab', subscribers: 1200000 },
        { name: 'homeassistant', title: 'Home Assistant', subscribers: 450000 }
      ])
    })

    render(
      <QuickSwitcher
        {...props}
        onSelectSubreddit={onSelectSubreddit}
        onSearchSubreddits={onSearchSubreddits}
      />
    )

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'ho')
    await vi.waitFor(() => expect(onSearchSubreddits).toHaveBeenCalledWith('ho'))

    await user.clear(input)
    await user.type(input, 'homelab')
    await vi.waitFor(() => expect(onSearchSubreddits).toHaveBeenCalledWith('homelab'))

    const homelabBtn = await screen.findByRole('button', { name: /r\/homelab/i })
    expect(homelabBtn).toHaveTextContent(/1200k members/i)
    expect(screen.getByText('More on Reddit')).toBeInTheDocument()
    // Local subreddit 'rust' should not be duplicated in remote list
    expect(screen.queryByRole('button', { name: /r\/rust/i })).not.toBeInTheDocument()

    // Resolving stale earlier request must not overwrite current results
    resolveFirst([{ name: 'staletopic', title: 'Stale', subscribers: 999 }])
    expect(screen.queryByRole('button', { name: /r\/staletopic/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /r\/homelab/i })).toBeInTheDocument()

    await user.click(homelabBtn)
    expect(onSelectSubreddit).toHaveBeenCalledWith('homelab')
  })

  it('shows explicit Search posts action even for single-word queries', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(<QuickSwitcher {...props} onSearch={onSearch} />)

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'homelab')

    const searchBtn = screen.getByRole('button', { name: /Search posts for "homelab"/i })
    expect(searchBtn).toBeInTheDocument()
    await user.click(searchBtn)
    expect(onSearch).toHaveBeenCalledWith('homelab')
  })

  it('detects pasted Reddit post URLs and u/username shorthand', async () => {
    const user = userEvent.setup()
    const onOpenThread = vi.fn()
    const onSelectUser = vi.fn()
    render(
      <QuickSwitcher
        {...props}
        onOpenThread={onOpenThread}
        onSelectUser={onSelectUser}
      />
    )

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'https://www.reddit.com/r/rust/comments/abc123/hi/')
    await user.click(screen.getByRole('button', { name: /open thread/i }))
    expect(onOpenThread).toHaveBeenCalledWith('/r/rust/comments/abc123/hi/', 'Reddit Thread')

    await user.clear(input)
    await user.type(input, 'u/alice')
    await user.click(screen.getByRole('button', { name: /open profile u\/alice/i }))
    expect(onSelectUser).toHaveBeenCalledWith('alice')
  })

  it('autofocuses the input after transitioning from closed to open', () => {
    const { rerender } = render(<QuickSwitcher {...props} open={false} />)
    expect(screen.queryByLabelText(/jump to subreddit/i)).not.toBeInTheDocument()

    rerender(<QuickSwitcher {...props} open />)
    const input = screen.getByLabelText(/jump to subreddit/i)
    expect(input).toHaveFocus()
  })

  it('falls back to search instead of subreddit navigation for invalid subreddit names', async () => {
    const user = userEvent.setup()
    const onSelectSubreddit = vi.fn()
    const onSearch = vi.fn()
    render(
      <QuickSwitcher
        {...props}
        onSelectSubreddit={onSelectSubreddit}
        onSearch={onSearch}
      />
    )

    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'c++{Enter}')
    expect(onSearch).toHaveBeenCalledWith('c++')
    expect(onSelectSubreddit).not.toHaveBeenCalled()
  })

  it('offers scoped subreddit search and supports explicit r/sub query syntax', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()

    const { rerender } = render(
      <QuickSwitcher {...props} activeSubreddit="rust" onSearch={onSearch} />
    )
    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'async')
    await user.click(screen.getByRole('button', { name: /search in r\/rust for "async"/i }))
    expect(onSearch).toHaveBeenCalledWith('async', 'rust')

    await user.click(screen.getByRole('button', { name: /search all of reddit for "async"/i }))
    expect(onSearch).toHaveBeenCalledWith('async', null)

    rerender(<QuickSwitcher {...props} activeSubreddit={null} onSearch={onSearch} />)
    await user.clear(input)
    await user.type(input, 'r/sqlite wal tuning{Enter}')
    expect(onSearch).toHaveBeenCalledWith('wal tuning', 'sqlite')
  })

  it('shows and filters recent threads and opens the clicked thread', async () => {
    const user = userEvent.setup()
    const onOpenThread = vi.fn()
    render(
      <QuickSwitcher
        {...props}
        onOpenThread={onOpenThread}
        recentThreads={[
          {
            id: 't1',
            title: 'Rust async internals',
            subreddit: 'rust',
            permalink: '/r/rust/comments/t1/rust_async/'
          },
          {
            id: 't2',
            title: 'SQLite WAL tuning',
            subreddit: 'database',
            permalink: '/r/database/comments/t2/sqlite_wal/'
          }
        ]}
      />
    )

    expect(screen.getByText('Recent threads')).toBeInTheDocument()
    const input = screen.getByLabelText(/jump to subreddit/i)
    await user.type(input, 'sqlite')
    expect(screen.queryByRole('button', { name: /Rust async internals/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /SQLite WAL tuning/i }))
    expect(onOpenThread).toHaveBeenCalledWith('/r/database/comments/t2/sqlite_wal/', 'SQLite WAL tuning')

    await user.clear(input)
    await user.type(input, 'r/rust')
    expect(screen.getByRole('button', { name: /Rust async internals/i })).toBeInTheDocument()
  })
})
