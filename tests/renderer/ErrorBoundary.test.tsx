import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '@renderer/components/ErrorBoundary'

function Boom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Malformed comment payload')
  }
  return <div>Healthy content</div>
}

describe('ErrorBoundary', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('catches render errors and recovers via Try again button', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <ErrorBoundary scope="pane">
        <Boom shouldThrow={true} />
      </ErrorBoundary>
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Could not display this thread')).toBeInTheDocument()
    expect(screen.getByText('Malformed comment payload')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reload app' })).not.toBeInTheDocument()

    rerender(
      <ErrorBoundary scope="pane">
        <Boom shouldThrow={false} />
      </ErrorBoundary>
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Healthy content')).toBeInTheDocument()
  })

  it('resets automatically when resetKey changes and shows Reload app at app scope', () => {
    const { rerender } = render(
      <ErrorBoundary scope="app" resetKey="post-1">
        <Boom shouldThrow={true} />
      </ErrorBoundary>
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload app' })).toBeInTheDocument()

    rerender(
      <ErrorBoundary scope="app" resetKey="post-2">
        <Boom shouldThrow={false} />
      </ErrorBoundary>
    )
    expect(screen.getByText('Healthy content')).toBeInTheDocument()
  })
})
