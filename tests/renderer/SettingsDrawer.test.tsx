import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@core/settings-store'
import { SettingsDrawer } from '@renderer/components/SettingsDrawer'

describe('SettingsDrawer', () => {
  it('updates theme, density, font scale, ad blocker, and resets split ratio', async () => {
    const user = userEvent.setup()
    const onUpdateSettings = vi.fn()
    const onClose = vi.fn()

    render(
      <SettingsDrawer
        open={true}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onClose={onClose}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Light' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ theme: 'light' })

    await user.click(screen.getByRole('button', { name: 'Cozy' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ density: 'cozy' })

    const slider = screen.getByLabelText(/font scale/i)
    fireEvent.change(slider, { target: { value: '1.15' } })
    expect(onUpdateSettings).toHaveBeenCalledWith({ fontScale: 1.15 })

    await user.click(screen.getByRole('switch', { name: /ad and tracker blocker/i }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ adBlockEnabled: false })

    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ splitRatio: 0.42 })

    await user.click(screen.getByRole('switch', { name: /blur nsfw previews/i }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ blurNsfw: false })

    await user.click(screen.getByRole('button', { name: 'Click' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ videoAutoplay: 'click-to-play' })

    const muteInput = screen.getByLabelText(/muted subreddits/i)
    await user.type(muteInput, 'r/Politics{Enter}')
    expect(onUpdateSettings).toHaveBeenCalledWith({ mutedSubreddits: ['politics'] })

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
