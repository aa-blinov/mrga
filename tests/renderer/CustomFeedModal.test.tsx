import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CustomFeedModal } from '@renderer/components/CustomFeedModal'

describe('CustomFeedModal', () => {
  const baseProps = {
    open: true,
    feed: null,
    onCreate: vi.fn(async () => ({ ok: true })),
    onRename: vi.fn(async () => ({ ok: true })),
    onAddSubreddit: vi.fn(async () => ({ ok: true })),
    onRemoveSubreddit: vi.fn(async () => ({ ok: true })),
    onDelete: vi.fn(async () => ({ ok: true })),
    onClose: vi.fn()
  }

  it('creates a new custom feed with parsed subreddit list', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn(async () => ({ ok: true }))
    render(<CustomFeedModal {...baseProps} onCreate={onCreate} />)

    await user.type(screen.getByLabelText(/feed name/i), 'Tech News')
    await user.type(screen.getByLabelText(/subreddits/i), 'r/rust, programming,  Rust ')
    await user.click(screen.getByRole('button', { name: 'Create feed' }))

    expect(onCreate).toHaveBeenCalledWith('Tech News', ['rust', 'programming'])
  })

  it('renames, adds/removes subreddits, and confirms delete in manage mode', async () => {
    const user = userEvent.setup()
    const onRename = vi.fn(async () => ({ ok: true }))
    const onAddSubreddit = vi.fn(async () => ({ ok: true }))
    const onRemoveSubreddit = vi.fn(async () => ({ ok: true }))
    const onDelete = vi.fn(async () => ({ ok: true }))

    render(
      <CustomFeedModal
        {...baseProps}
        feed={{
          name: 'ai',
          displayName: 'AI Research',
          path: '/user/alice/m/ai/',
          subreddits: ['localllama', 'machinelearning']
        }}
        onRename={onRename}
        onAddSubreddit={onAddSubreddit}
        onRemoveSubreddit={onRemoveSubreddit}
        onDelete={onDelete}
      />
    )

    const nameInput = screen.getByLabelText(/feed name/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'AI Papers')
    await user.click(screen.getByRole('button', { name: 'Save name' }))
    expect(onRename).toHaveBeenCalledWith('/user/alice/m/ai/', 'AI Papers', [
      'localllama',
      'machinelearning'
    ])

    await user.type(screen.getByLabelText(/add subreddit/i), 'r/singularity')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(onAddSubreddit).toHaveBeenCalledWith('/user/alice/m/ai/', 'singularity')

    await user.click(screen.getByRole('button', { name: 'Remove r/localllama' }))
    expect(onRemoveSubreddit).toHaveBeenCalledWith('/user/alice/m/ai/', 'localllama')

    await user.click(screen.getByRole('button', { name: 'Delete feed' }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(onDelete).toHaveBeenCalledWith('/user/alice/m/ai/')
  })
})
