import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AddSubredditModal } from '@renderer/components/AddSubredditModal'

describe('AddSubredditModal', () => {
  it('searches subreddits, subscribes from suggestions, and supports direct submit', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn(async () => [
      { name: 'rust', title: 'The Rust Programming Language', subscribers: 250000 },
      { name: 'typescript', title: 'TypeScript', subscribers: 120000 }
    ])
    const onSubscribe = vi.fn(async () => ({ ok: true }))
    const onOpenSubreddit = vi.fn()
    const onClose = vi.fn()

    render(
      <AddSubredditModal
        open={true}
        subscribedSubreddits={['typescript']}
        onSearch={onSearch}
        onSubscribe={onSubscribe}
        onOpenSubreddit={onOpenSubreddit}
        onClose={onClose}
      />
    )

    const input = screen.getByLabelText(/subreddit name or search/i)
    await user.type(input, 'ru')

    const joinBtn = await screen.findByRole('button', { name: 'Subscribe to r/rust' })
    expect(onSearch).toHaveBeenCalled()
    expect(screen.getByText(/250k members/i)).toBeInTheDocument()

    await user.click(joinBtn)
    expect(onSubscribe).toHaveBeenCalledWith('rust', true)

    await user.click(screen.getByRole('button', { name: 'Unsubscribe from r/typescript' }))
    expect(onSubscribe).toHaveBeenCalledWith('typescript', false)

    await user.clear(input)
    await user.type(input, 'r/golang{Enter}')
    expect(onSubscribe).toHaveBeenCalledWith('golang', true)
    expect(onOpenSubreddit).toHaveBeenCalledWith('golang')
  })
})
