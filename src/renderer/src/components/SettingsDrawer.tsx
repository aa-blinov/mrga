import { useEffect } from 'react'
import {
  DEFAULT_SETTINGS,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  type MrgaSettings
} from '@core/settings-store'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface SettingsDrawerProps {
  open: boolean
  settings: MrgaSettings
  onUpdateSettings: (partial: Partial<MrgaSettings>) => void
  onClose: () => void
}

export function SettingsDrawer({ open, settings, onUpdateSettings, onClose }: SettingsDrawerProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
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

        <div className="mrga-modal-body">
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

          <div className="mrga-field" style={{ padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="mrga-font-scale">Font scale</label>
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
              <div className="mrga-field-label">Ad and tracker blocker</div>
              <p className="mrga-field-help">Cancels ad and telemetry requests at the network layer.</p>
            </div>
            <button
              type="button"
              role="switch"
              className="mrga-btn"
              aria-label="Ad and tracker blocker"
              aria-checked={settings.adBlockEnabled}
              onClick={() => onUpdateSettings({ adBlockEnabled: !settings.adBlockEnabled })}
            >
              {settings.adBlockEnabled ? 'On' : 'Off'}
            </button>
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
              Reset split width
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
