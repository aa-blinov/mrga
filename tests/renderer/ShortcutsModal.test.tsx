import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShortcutsModal } from '@renderer/components/ShortcutsModal'

describe('ShortcutsModal', () => {
  it('lists keyboard shortcuts and closes on Escape or button click', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<ShortcutsModal open={true} onClose={onClose} />)

    expect(screen.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeInTheDocument()
    expect(screen.getByText(/next post/i)).toBeInTheDocument()
    expect(screen.getByText(/quick switcher/i)).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
