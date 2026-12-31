import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TopBar } from '@renderer/components/TopBar'

describe('TopBar', () => {
  const defaultProps = {
    sidebarCollapsed: false,
    density: 'compact' as const,
    theme: 'dark' as const,
    modernOpen: false,
    onToggleSidebar: vi.fn(),
    onOpenQuickSwitcher: vi.fn(),
    onChangeDensity: vi.fn(),
    onToggleTheme: vi.fn(),
    onToggleModern: vi.fn(),
    onRefreshFeed: vi.fn(),
    onOpenShortcuts: vi.fn(),
    onOpenSettings: vi.fn()
  }

  it('renders MRGA wordmark and exposes accessible state attributes', () => {
    render(<TopBar {...defaultProps} />)
    expect(screen.getByText('MRGA')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /toggle sidebar/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Cozy' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('calls handlers when controls are activated', async () => {
    const user = userEvent.setup()
    const props = {
      ...defaultProps,
      onToggleSidebar: vi.fn(),
      onOpenQuickSwitcher: vi.fn(),
      onChangeDensity: vi.fn(),
      onToggleTheme: vi.fn(),
      onToggleModern: vi.fn(),
      onOpenSettings: vi.fn(),
      onOpenShortcuts: vi.fn()
    }
    render(<TopBar {...props} />)

    await user.click(screen.getByRole('button', { name: /toggle sidebar/i }))
    await user.click(screen.getByRole('button', { name: /jump to subreddit/i }))
    await user.click(screen.getByRole('button', { name: 'Cozy' }))
    await user.click(screen.getByRole('button', { name: /switch to light theme/i }))
    await user.click(screen.getByRole('button', { name: /open new reddit/i }))
    await user.click(screen.getByRole('button', { name: /keyboard shortcuts/i }))
    await user.click(screen.getByRole('button', { name: /settings/i }))

    expect(props.onToggleSidebar).toHaveBeenCalledTimes(1)
    expect(props.onOpenQuickSwitcher).toHaveBeenCalledTimes(1)
    expect(props.onChangeDensity).toHaveBeenCalledWith('cozy')
    expect(props.onToggleTheme).toHaveBeenCalledTimes(1)
    expect(props.onToggleModern).toHaveBeenCalledTimes(1)
    expect(props.onOpenShortcuts).toHaveBeenCalledTimes(1)
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
  })
})
