import { useEffect, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  normalizeDomainFilter,
  normalizeSubredditName,
  normalizeTextFilter,
  type MrgaSettings
} from '@core/settings-store'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose, IconLogOut } from './Icons'

export interface SettingsDrawerProps {
  open: boolean
  settings: MrgaSettings
  username?: string | null
  onUpdateSettings: (partial: Partial<MrgaSettings>) => void
  onSignOut?: () => void
  onClose: () => void
}

function FilterChipEditor({
  id,
  label,
  placeholder,
  values,
  normalize,
  prefix = '',
  onChange
}: {
  id: string
  label: string
  placeholder: string
  values: string[]
  normalize: (raw: string) => string
  prefix?: string
  onChange: (next: string[]) => void
}) {
  const [draft, setDraft] = useState('')

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault()
    const clean = normalize(draft)
    if (!clean) return
    if (!values.includes(clean)) {
      onChange([...values, clean])
    }
    setDraft('')
  }

  return (
    <div className="mrga-filter-block">
      <label className="mrga-field-label" htmlFor={id}>
        {label}
      </label>
      <form className="mrga-filter-form" onSubmit={handleAdd}>
        <input
          id={id}
          className="mrga-input mrga-input-sm"
          type="text"
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="mrga-btn mrga-btn-sm" disabled={!draft.trim()}>
          Add
        </button>
      </form>
      {values.length > 0 && (
        <div className="mrga-chip-group">
          {values.map((item) => (
            <button
              key={item}
              type="button"
              className="mrga-filter-chip"
              aria-label={`Remove ${prefix}${item}`}
              onClick={() => onChange(values.filter((v) => v !== item))}
            >
              <span>
                {prefix}
                {item}
              </span>
              <IconClose width={11} height={11} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SettingsDrawer({
  open,
  settings,
  username = null,
  onUpdateSettings,
  onSignOut,
  onClose
}: SettingsDrawerProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)
  const [confirmSignOut, setConfirmSignOut] = useState(false)

  useEffect(() => {
    if (!open) {
      setConfirmSignOut(false)
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  if (!mounted) return null

  return (
    <div
      className="mrga-drawer-backdrop"
      data-state={state}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="mrga-drawer"
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mrga-settings-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-settings-title">Settings</h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close settings" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <div className="mrga-modal-body mrga-drawer-scroll">
          <section className="mrga-settings-section" aria-labelledby="mrga-settings-appearance">
            <h3 id="mrga-settings-appearance" className="mrga-settings-group-title">
              Appearance
            </h3>
            <div className="mrga-settings-card">
              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Theme</div>
                  <p className="mrga-field-help">Obsidian Studio (Dark) or Editorial Paper (Light).</p>
                </div>
                <div className="mrga-segmented" role="group" aria-label="Theme mode">
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.theme === 'dark'}
                    onClick={() => onUpdateSettings({ theme: 'dark' })}
                  >
                    Dark
                  </button>
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.theme === 'light'}
                    onClick={() => onUpdateSettings({ theme: 'light' })}
                  >
                    Light
                  </button>
                </div>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Feed density</div>
                  <p className="mrga-field-help">Adjust row height in the post feed.</p>
                </div>
                <div className="mrga-segmented" role="group" aria-label="Density mode">
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.density === 'compact'}
                    onClick={() => onUpdateSettings({ density: 'compact' })}
                  >
                    Compact
                  </button>
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.density === 'cozy'}
                    onClick={() => onUpdateSettings({ density: 'cozy' })}
                  >
                    Cozy
                  </button>
                </div>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Feed preview</div>
                  <p className="mrga-field-help">
                    Show side thumbnails or full-width media previews in the feed.
                  </p>
                </div>
                <div className="mrga-segmented" role="group" aria-label="Feed preview mode">
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.feedPreview === 'thumbnail'}
                    onClick={() => onUpdateSettings({ feedPreview: 'thumbnail' })}
                  >
                    Compact
                  </button>
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.feedPreview === 'full'}
                    onClick={() => onUpdateSettings({ feedPreview: 'full' })}
                  >
                    Full
                  </button>
                </div>
              </div>

              <div className="mrga-setting-slider-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="mrga-field-label" htmlFor="mrga-font-scale">
                    Font scale
                  </label>
                  <span className="mrga-option-meta">{Math.round(settings.fontScale * 100)}%</span>
                </div>
                <input
                  id="mrga-font-scale"
                  className="mrga-range"
                  type="range"
                  min={MIN_FONT_SCALE}
                  max={MAX_FONT_SCALE}
                  step={0.05}
                  value={settings.fontScale}
                  onChange={(event) => onUpdateSettings({ fontScale: Number(event.target.value) })}
                />
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Split layout</div>
                  <p className="mrga-field-help">Restore default feed and thread column widths.</p>
                </div>
                <button
                  type="button"
                  className="mrga-btn"
                  onClick={() => onUpdateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })}
                >
                  Reset
                </button>
              </div>
            </div>
          </section>

          <section className="mrga-settings-section" aria-labelledby="mrga-settings-reading">
            <h3 id="mrga-settings-reading" className="mrga-settings-group-title">
              Reading and feed
            </h3>
            <div className="mrga-settings-card">
              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Hide read posts</div>
                  <p className="mrga-field-help">
                    Hide previously read posts when refreshing or switching feeds.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Hide read posts"
                  aria-checked={settings.hideReadPosts}
                  onClick={() => onUpdateSettings({ hideReadPosts: !settings.hideReadPosts })}
                >
                  {settings.hideReadPosts ? 'On' : 'Off'}
                </button>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Mark read on scroll</div>
                  <p className="mrga-field-help">
                    Mark posts as read automatically after scrolling past them.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Mark read on scroll"
                  aria-checked={settings.markReadOnScroll}
                  onClick={() => onUpdateSettings({ markReadOnScroll: !settings.markReadOnScroll })}
                >
                  {settings.markReadOnScroll ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </section>

          <section className="mrga-settings-section" aria-labelledby="mrga-settings-media">
            <h3 id="mrga-settings-media" className="mrga-settings-group-title">
              Media and video
            </h3>
            <div className="mrga-settings-card">
              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Video playback</div>
                  <p className="mrga-field-help">Start videos automatically or wait for click.</p>
                </div>
                <div className="mrga-segmented" role="group" aria-label="Video playback">
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.videoAutoplay === 'autoplay-muted'}
                    onClick={() => onUpdateSettings({ videoAutoplay: 'autoplay-muted' })}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    className="mrga-segmented-btn"
                    aria-pressed={settings.videoAutoplay === 'click-to-play'}
                    onClick={() => onUpdateSettings({ videoAutoplay: 'click-to-play' })}
                  >
                    Click
                  </button>
                </div>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Silent mode</div>
                  <p className="mrga-field-help">Start all videos muted.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Toggle silent mode"
                  aria-checked={settings.videoMuted}
                  onClick={() => onUpdateSettings({ videoMuted: !settings.videoMuted })}
                >
                  {settings.videoMuted ? 'On' : 'Off'}
                </button>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Blur NSFW previews</div>
                  <p className="mrga-field-help">Click to reveal NSFW media inside posts.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Blur NSFW previews"
                  aria-checked={settings.blurNsfw}
                  onClick={() => onUpdateSettings({ blurNsfw: !settings.blurNsfw })}
                >
                  {settings.blurNsfw ? 'On' : 'Off'}
                </button>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Blur spoilers</div>
                  <p className="mrga-field-help">
                    Hide spoiler images until you choose to reveal them.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Blur spoilers"
                  aria-checked={settings.blurSpoilers}
                  onClick={() => onUpdateSettings({ blurSpoilers: !settings.blurSpoilers })}
                >
                  {settings.blurSpoilers ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </section>

          <section className="mrga-settings-section" aria-labelledby="mrga-settings-filters">
            <h3 id="mrga-settings-filters" className="mrga-settings-group-title">
              Content filters
            </h3>
            <div className="mrga-settings-card">
              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Ad and tracker blocker</div>
                  <p className="mrga-field-help">
                    Cancels ad and telemetry requests at the network layer.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="mrga-btn mrga-switch-btn"
                  aria-label="Ad and tracker blocker"
                  aria-checked={settings.adBlockEnabled}
                  onClick={() => onUpdateSettings({ adBlockEnabled: !settings.adBlockEnabled })}
                >
                  {settings.adBlockEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <FilterChipEditor
                id="mrga-mute-sub"
                label="Muted subreddits"
                placeholder="e.g. politics"
                prefix="r/"
                values={settings.mutedSubreddits}
                normalize={normalizeSubredditName}
                onChange={(mutedSubreddits) => onUpdateSettings({ mutedSubreddits })}
              />

              <FilterChipEditor
                id="mrga-mute-domain"
                label="Muted domains"
                placeholder="e.g. tiktok.com"
                values={settings.mutedDomains}
                normalize={normalizeDomainFilter}
                onChange={(mutedDomains) => onUpdateSettings({ mutedDomains })}
              />

              <FilterChipEditor
                id="mrga-mute-keyword"
                label="Muted keywords"
                placeholder="word or phrase"
                values={settings.mutedKeywords}
                normalize={normalizeTextFilter}
                onChange={(mutedKeywords) => onUpdateSettings({ mutedKeywords })}
              />

              <FilterChipEditor
                id="mrga-mute-flair"
                label="Muted flairs"
                placeholder="e.g. Meme"
                values={settings.mutedFlairs}
                normalize={normalizeTextFilter}
                onChange={(mutedFlairs) => onUpdateSettings({ mutedFlairs })}
              />
            </div>
          </section>

          <section className="mrga-settings-section" aria-labelledby="mrga-settings-history">
            <h3 id="mrga-settings-history" className="mrga-settings-group-title">
              History and data
            </h3>
            <div className="mrga-settings-card">
              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Read history</div>
                  <p className="mrga-field-help">
                    {settings.readPostIds.length} posts marked read locally.
                  </p>
                </div>
                <button
                  type="button"
                  className="mrga-btn"
                  disabled={settings.readPostIds.length === 0}
                  onClick={() => onUpdateSettings({ readPostIds: [] })}
                >
                  Clear
                </button>
              </div>

              <div className="mrga-setting-row">
                <div>
                  <div className="mrga-field-label">Hidden posts</div>
                  <p className="mrga-field-help">
                    {settings.hiddenPostIds.length} hidden posts tracked.
                  </p>
                </div>
                <button
                  type="button"
                  className="mrga-btn"
                  disabled={settings.hiddenPostIds.length === 0}
                  onClick={() => onUpdateSettings({ hiddenPostIds: [] })}
                >
                  Clear
                </button>
              </div>
            </div>
          </section>

          {onSignOut && (
            <section className="mrga-settings-section" aria-labelledby="mrga-settings-account">
              <h3 id="mrga-settings-account" className="mrga-settings-group-title">
                Account
              </h3>
              <div className="mrga-settings-card">
                <div className="mrga-setting-row">
                  <div>
                    <div className="mrga-field-label">
                      {username ? `u/${username}` : 'Signed out'}
                    </div>
                    <p className="mrga-field-help">
                      Sign out and switch to another Reddit account.
                    </p>
                  </div>
                  {confirmSignOut ? (
                    <div className="mrga-inline-confirm">
                      <button
                        type="button"
                        className="mrga-btn mrga-btn-sm"
                        onClick={() => setConfirmSignOut(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="mrga-btn mrga-btn-sm mrga-btn-danger"
                        onClick={() => {
                          setConfirmSignOut(false)
                          onSignOut()
                        }}
                      >
                        Confirm
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="mrga-btn"
                      onClick={() => setConfirmSignOut(true)}
                    >
                      <IconLogOut width={14} height={14} />
                      <span>Sign out</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
