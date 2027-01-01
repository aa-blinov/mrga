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

    await user.click(screen.getByRole('button', { name: 'Full' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ feedPreview: 'full' })

    await user.click(screen.getByRole('switch', { name: 'Hide read posts' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ hideReadPosts: true })

    await user.click(screen.getByRole('switch', { name: 'Mark read on scroll' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ markReadOnScroll: true })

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

  it('groups settings into six semantic blocks with Hide read posts in Reading and feed', () => {
    render(
      <SettingsDrawer
        open={true}
        settings={DEFAULT_SETTINGS}
        username="alice"
        onUpdateSettings={vi.fn()}
        onSignOut={vi.fn()}
        onClose={vi.fn()}
      />
    )

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.trim())
    expect(headings).toEqual([
      'Appearance',
      'Reading and feed',
      'Media and video',
      'Content filters',
      'History and data',
      'Account'
    ])

    const readingSection = screen.getByRole('region', { name: 'Reading and feed' })
    expect(readingSection).toContainElement(screen.getByRole('switch', { name: 'Hide read posts' }))
    expect(readingSection).toContainElement(
      screen.getByRole('switch', { name: 'Mark read on scroll' })
    )
  })
})
