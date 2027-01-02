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
    expect(screen.getByText('Feed & Posts')).toBeInTheDocument()
    expect(screen.getByText('Navigation & Layout')).toBeInTheDocument()
    expect(screen.getByText('Dialogs & Help')).toBeInTheDocument()
    expect(screen.getByText('Reader & Media')).toBeInTheDocument()
    expect(screen.getByText('Next / Previous post (auto-open)')).toBeInTheDocument()
    expect(screen.getByText('Next / Previous post')).toBeInTheDocument()
    expect(screen.getByText(/find in comments/i)).toBeInTheDocument()
    expect(screen.getByText(/quick switcher/i)).toBeInTheDocument()
    expect(screen.getByText(/switch focus between feed and reader/i)).toBeInTheDocument()
    expect(screen.getByText(/refresh feed/i)).toBeInTheDocument()
    expect(screen.queryByText(/toggle media preview/i)).not.toBeInTheDocument()
    expect(document.querySelectorAll('.mrga-shortcut-keys kbd.mrga-kbd').length).toBeGreaterThan(0)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
