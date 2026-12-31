import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DetailPane } from '@renderer/components/DetailPane'

describe('DetailPane', () => {
  const baseProps = {
    style: { left: 723, width: 677 },
    isNarrow: false,
    focusMode: false,
    onToggleFocusMode: vi.fn(),
    onOpenExternal: vi.fn(),
    onOpenModern: vi.fn(),
    onCloseThread: vi.fn(),
    onRetryThread: vi.fn()
  }

  it('renders clear empty state when no post is selected', () => {
    render(
      <DetailPane
        {...baseProps}
        thread={{ url: null, title: '', status: 'empty', errorMessage: null }}
      />
    )
    expect(screen.getByRole('heading', { name: /select a post to read/i })).toBeInTheDocument()
  })

  it('renders loading state naming the post being loaded', () => {
    render(
      <DetailPane
        {...baseProps}
        thread={{
          url: 'https://old.reddit.com/r/rust/comments/1/test/',
          title: 'Zero-copy IPC in Rust',
          status: 'loading',
          errorMessage: null
        }}
      />
    )
    expect(screen.getByText(/loading thread/i)).toBeInTheDocument()
    expect(screen.getAllByText('Zero-copy IPC in Rust').length).toBeGreaterThan(0)
  })

  it('renders error state with reason and Retry button', async () => {
    const user = userEvent.setup()
    const onRetryThread = vi.fn()
    render(
      <DetailPane
        {...baseProps}
        onRetryThread={onRetryThread}
        thread={{
          url: 'https://old.reddit.com/r/rust/comments/1/test/',
          title: 'Broken thread',
          status: 'error',
          errorMessage: 'Network timeout while loading Reddit.'
        }}
      />
    )
    expect(screen.getByText('Network timeout while loading Reddit.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetryThread).toHaveBeenCalledTimes(1)
  })

  it('wires header actions when a thread is ready', async () => {
    const user = userEvent.setup()
    const onToggleFocusMode = vi.fn()
    const onOpenExternal = vi.fn()
    const onOpenModern = vi.fn()
    const onCloseThread = vi.fn()
    render(
      <DetailPane
        {...baseProps}
        onToggleFocusMode={onToggleFocusMode}
        onOpenExternal={onOpenExternal}
        onOpenModern={onOpenModern}
        onCloseThread={onCloseThread}
        thread={{
          url: 'https://old.reddit.com/r/design/comments/1/grid/',
          title: 'Swiss grids',
          status: 'ready',
          errorMessage: null
        }}
      />
    )

    await user.click(screen.getByRole('button', { name: /expand reading pane/i }))
    await user.click(screen.getByRole('button', { name: /open in browser/i }))
    await user.click(screen.getByRole('button', { name: /open in new reddit/i }))
    await user.click(screen.getByRole('button', { name: /close thread/i }))

    expect(onToggleFocusMode).toHaveBeenCalledTimes(1)
    expect(onOpenExternal).toHaveBeenCalledWith('https://old.reddit.com/r/design/comments/1/grid/')
    expect(onOpenModern).toHaveBeenCalledWith('https://old.reddit.com/r/design/comments/1/grid/')
    expect(onCloseThread).toHaveBeenCalledTimes(1)
  })
})
