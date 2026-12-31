import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SubmitPostModal } from '../../src/renderer/src/components/SubmitPostModal'

describe('SubmitPostModal', () => {
  it('toggles markdown preview and submits a self post', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true, permalink: '/r/test/comments/1/hi/' })
    const onClose = vi.fn()

    render(
      <SubmitPostModal
        open
        defaultSubreddit="test"
        onSubmit={onSubmit}
        onOpenLink={vi.fn()}
        onClose={onClose}
      />
    )

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Hello MRGA' } })
    fireEvent.change(screen.getByLabelText('Body (Markdown)'), {
      target: { value: '**Bold text**' }
    })

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.getByText('Bold text').tagName).toBe('STRONG')

    fireEvent.click(screen.getByRole('button', { name: 'Submit post' }))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ subreddit: 'test', kind: 'self', title: 'Hello MRGA', text: '**Bold text**' })
      )
    })
    expect(onClose).toHaveBeenCalled()
  })
})
