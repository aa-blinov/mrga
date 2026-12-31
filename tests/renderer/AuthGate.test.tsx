import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthGate } from '@renderer/components/AuthGate'

describe('AuthGate', () => {
  it('renders clear Old Reddit sign-in prompt and fires actions', async () => {
    const user = userEvent.setup()
    const onSignIn = vi.fn()
    const onRetry = vi.fn()

    render(<AuthGate signingIn={false} onSignIn={onSignIn} onRetry={onRetry} />)

    expect(screen.getByRole('heading', { name: 'Sign in to use Old Reddit' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in with Reddit' }))
    await user.click(screen.getByRole('button', { name: 'Retry Old Reddit' }))

    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('shows honest status and disables sign-in button while opening login', () => {
    render(<AuthGate signingIn={true} onSignIn={vi.fn()} onRetry={vi.fn()} />)

    expect(screen.getByText('Opening Reddit sign-in...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Opening Reddit sign-in...' })).toBeDisabled()
  })
})
