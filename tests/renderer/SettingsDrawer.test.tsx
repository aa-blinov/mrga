import { fireEvent, render, screen, within } from '@testing-library/react'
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

    await user.click(
      within(screen.getByRole('group', { name: 'Theme mode' })).getByRole('button', {
        name: 'Auto'
      })
    )
    expect(onUpdateSettings).toHaveBeenCalledWith({ theme: 'system' })

    await user.click(screen.getByRole('button', { name: 'Light' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ theme: 'light' })

    await user.click(screen.getByRole('button', { name: 'Cozy' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ density: 'cozy' })

    await user.click(screen.getByRole('button', { name: 'Full' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ feedPreview: 'full' })

    await user.click(screen.getByRole('button', { name: 'Feed right' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ paneOrder: 'feed-right' })

    await user.click(screen.getByRole('switch', { name: 'Hide sidebar by default' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({
      sidebarDefaultCollapsed: true,
      sidebarCollapsed: true
    })

    await user.click(screen.getByRole('switch', { name: 'Hide read posts' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ hideReadPosts: true })

    await user.click(screen.getByRole('switch', { name: 'Mark read on scroll' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ markReadOnScroll: true })

    await user.click(screen.getByRole('switch', { name: 'Collapse AutoModerator' }))
    expect(onUpdateSettings).toHaveBeenCalledWith({ collapseAutoModerator: false })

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
    expect(readingSection).toContainElement(
      screen.getByRole('switch', { name: 'Collapse AutoModerator' })
    )
  })

  it('triggers export and import settings actions and shows feedback', async () => {
    const user = userEvent.setup()
    const onExportSettings = vi.fn().mockResolvedValue({ ok: true, path: '/tmp/mrga.json' })
    const onImportSettings = vi.fn().mockResolvedValue({ ok: false, error: 'Bad JSON.' })

    render(
      <SettingsDrawer
        open={true}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onExportSettings={onExportSettings}
        onImportSettings={onImportSettings}
        onClose={vi.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(onExportSettings).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Settings exported.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(onImportSettings).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Bad JSON.')).toBeInTheDocument()
  })

  it('supports Translate language selector and clears translation model cache', async () => {
    const user = userEvent.setup()
    const onUpdateSettings = vi.fn()
    const onGetTranslationCache = vi.fn().mockResolvedValue({
      downloadedPairs: ['en-ru'],
      totalBytes: 35 * 1024 * 1024
    })
    const onClearTranslationCache = vi.fn().mockResolvedValue({ ok: true })

    render(
      <SettingsDrawer
        open={true}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onGetTranslationCache={onGetTranslationCache}
        onClearTranslationCache={onClearTranslationCache}
        onClose={vi.fn()}
      />
    )

    await user.click(
      within(screen.getByRole('group', { name: 'Translate language' })).getByRole('button', {
        name: 'RU'
      })
    )
    expect(onUpdateSettings).toHaveBeenCalledWith({ translationTarget: 'ru' })

    expect(await screen.findByText('EN-RU (35.0 MB)')).toBeInTheDocument()
    const clearButtons = screen.getAllByRole('button', { name: 'Clear' })
    await user.click(clearButtons[clearButtons.length - 1])
    expect(onClearTranslationCache).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText('Not downloaded yet (downloads ~35 MB on first use).')
    ).toBeInTheDocument()
  })

  it('shows bundled EN-RU offline status with Clear disabled when no extra cache exists', async () => {
    const onGetTranslationCache = vi.fn().mockResolvedValue({
      bundledPairs: ['en-ru'],
      downloadedPairs: [],
      totalBytes: 0
    })

    render(
      <SettingsDrawer
        open={true}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onGetTranslationCache={onGetTranslationCache}
        onClearTranslationCache={vi.fn()}
        onClose={vi.fn()}
      />
    )

    expect(await screen.findByText('EN-RU bundled (offline ready)')).toBeInTheDocument()
    const clearButtons = screen.getAllByRole('button', { name: 'Clear' })
    expect(clearButtons[clearButtons.length - 1]).toBeDisabled()
  })
})
