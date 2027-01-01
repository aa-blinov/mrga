import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UndoToast } from '@renderer/components/UndoToast'

describe('UndoToast', () => {
  it('renders message, handles Undo and Dismiss clicks, and reports hover pause state', async () => {
    const user = userEvent.setup()
    const onUndo = vi.fn()
    const onDismiss = vi.fn()
    const onPauseTimer = vi.fn()

    render(
      <UndoToast
        message='Hidden: "Post title"'
        shortcutHint="Cmd+Z"
        onUndo={onUndo}
        onDismiss={onDismiss}
        onPauseTimer={onPauseTimer}
      />
    )

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Hidden: "Post title"')
    expect(status).toHaveTextContent('Cmd+Z')

    fireEvent.mouseEnter(status)
    expect(onPauseTimer).toHaveBeenCalledWith(true)
    fireEvent.mouseLeave(status)
    expect(onPauseTimer).toHaveBeenCalledWith(false)

    await user.click(screen.getByRole('button', { name: /undo/i }))
    expect(onUndo).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
