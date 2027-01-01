import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TopBar } from '@renderer/components/TopBar'

describe('TopBar', () => {
  const defaultProps = {
    sidebarCollapsed: false,
    modernOpen: false,
    onToggleSidebar: vi.fn(),
    onOpenQuickSwitcher: vi.fn(),
    onToggleModern: vi.fn(),
    onOpenShortcuts: vi.fn(),
    onOpenSettings: vi.fn()
  }

  it('renders MRGA wordmark without duplicating Settings controls, browser globe, new post, or refresh', () => {
    render(<TopBar {...defaultProps} />)
    expect(screen.getByText('MRGA')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /toggle sidebar/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.queryByRole('button', { name: 'Compact' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cozy' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /switch to light theme/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /open new reddit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new post/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /refresh feed/i })).not.toBeInTheDocument()
  })

  it('calls handlers when controls are activated and shows Back when modern overlay is open', async () => {
    const user = userEvent.setup()
    const props = {
      ...defaultProps,
      onToggleSidebar: vi.fn(),
      onOpenQuickSwitcher: vi.fn(),
      onToggleModern: vi.fn(),
      onOpenShortcuts: vi.fn(),
      onOpenSettings: vi.fn()
    }
    const { rerender } = render(<TopBar {...props} />)

    await user.click(screen.getByRole('button', { name: /toggle sidebar/i }))
    await user.click(screen.getByRole('button', { name: /jump to subreddit/i }))
    await user.click(screen.getByRole('button', { name: /keyboard shortcuts/i }))
    await user.click(screen.getByRole('button', { name: /settings/i }))

    expect(props.onToggleSidebar).toHaveBeenCalledTimes(1)
    expect(props.onOpenQuickSwitcher).toHaveBeenCalledTimes(1)
    expect(props.onOpenShortcuts).toHaveBeenCalledTimes(1)
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)

    rerender(<TopBar {...props} modernOpen={true} />)
    await user.click(screen.getByRole('button', { name: /return to split view/i }))
    expect(props.onToggleModern).toHaveBeenCalledTimes(1)
  })

  it('exposes themed tooltip text and aria-pressed state for toggleable TopBar overlays', () => {
    const props = {
      ...defaultProps,
      settingsOpen: false,
      shortcutsOpen: false
    }
    const { rerender } = render(<TopBar {...props} />)

    expect(screen.getByRole('button', { name: /toggle sidebar/i })).toHaveAttribute(
      'data-tooltip',
      'Hide sidebar (Cmd/Ctrl+B)'
    )
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAttribute(
      'data-tooltip',
      'Settings'
    )
    expect(screen.getByRole('button', { name: /keyboard shortcuts/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    )

    rerender(<TopBar {...props} sidebarCollapsed={true} settingsOpen={true} shortcutsOpen={true} />)
    expect(screen.getByRole('button', { name: /toggle sidebar/i })).toHaveAttribute(
      'data-tooltip',
      'Show sidebar (Cmd/Ctrl+B)'
    )
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAttribute(
      'data-tooltip',
      'Close settings'
    )
    expect(screen.getByRole('button', { name: /keyboard shortcuts/i })).toHaveAttribute(
      'data-tooltip',
      'Close shortcuts (?)'
    )
  })

  it('toggles global silent mode button with aria-pressed and themed tooltip', async () => {
    const user = userEvent.setup()
    const onToggleVideoMuted = vi.fn()
    const { rerender } = render(
      <TopBar {...defaultProps} videoMuted={false} onToggleVideoMuted={onToggleVideoMuted} />
    )

    const muteBtn = screen.getByRole('button', { name: /mute all videos/i })
    expect(muteBtn).toHaveAttribute('aria-pressed', 'false')
    expect(muteBtn).toHaveAttribute('data-tooltip', 'Silent mode (mute all videos)')
    await user.click(muteBtn)
    expect(onToggleVideoMuted).toHaveBeenCalledTimes(1)

    rerender(<TopBar {...defaultProps} videoMuted={true} onToggleVideoMuted={onToggleVideoMuted} />)
    const unmuteBtn = screen.getByRole('button', { name: /unmute all videos/i })
    expect(unmuteBtn).toHaveAttribute('aria-pressed', 'true')
    expect(unmuteBtn).toHaveAttribute(
      'data-tooltip',
      'Silent mode on (click to unmute videos)'
    )
  })

  it('right-aligns all right-cluster tooltips so they cannot clip past the window edge', () => {
    render(
      <TopBar {...defaultProps} videoMuted={true} onToggleVideoMuted={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /unmute all videos/i })).toHaveAttribute(
      'data-tooltip-align',
      'right'
    )
    expect(screen.getByRole('button', { name: /keyboard shortcuts/i })).toHaveAttribute(
      'data-tooltip-align',
      'right'
    )
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAttribute(
      'data-tooltip-align',
      'right'
    )
  })
})
