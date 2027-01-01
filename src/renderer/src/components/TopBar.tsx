import { memo } from 'react'
import type { UpdateCheckResult } from '@core/reddit-types'
import {
  IconClose,
  IconKeyboard,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconVolume,
  IconVolumeOff
} from './Icons'

export interface TopBarProps {
  sidebarCollapsed: boolean
  modernOpen: boolean
  settingsOpen?: boolean
  shortcutsOpen?: boolean
  videoMuted?: boolean
  platform?: string
  updateInfo?: UpdateCheckResult | null
  onDismissUpdate?: () => void
  onOpenUpdate?: (url: string) => void
  onToggleVideoMuted?: () => void
  onToggleSidebar: () => void
  onOpenQuickSwitcher: () => void
  onToggleModern: () => void
  onOpenShortcuts: () => void
  onOpenSettings: () => void
}

export const TopBar = memo(function TopBar({
  sidebarCollapsed,
  modernOpen,
  settingsOpen = false,
  shortcutsOpen = false,
  videoMuted = false,
  platform = 'darwin',
  updateInfo = null,
  onDismissUpdate,
  onOpenUpdate,
  onToggleVideoMuted,
  onToggleSidebar,
  onOpenQuickSwitcher,
  onToggleModern,
  onOpenShortcuts,
  onOpenSettings
}: TopBarProps) {
  return (
    <header className="mrga-topbar">
      <div className="mrga-topbar-left">
        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Toggle sidebar"
          aria-expanded={!sidebarCollapsed}
          data-tooltip={sidebarCollapsed ? 'Show sidebar (Cmd/Ctrl+B)' : 'Hide sidebar (Cmd/Ctrl+B)'}
          data-tooltip-align="left"
          onClick={onToggleSidebar}
        >
          <IconSidebar />
        </button>
        <h1 className="mrga-wordmark" data-tooltip="Misha's Reddit Great Again" data-tooltip-align="left">
          MRGA
        </h1>
      </div>

      <button
        type="button"
        className="mrga-jump-trigger"
        aria-label="Jump to subreddit or search Reddit"
        onClick={onOpenQuickSwitcher}
      >
        <span className="mrga-jump-label">
          <IconSearch width={14} height={14} />
          <span>Jump to subreddit, u/user, or URL...</span>
        </span>
        <span className="mrga-kbd">{platform === 'darwin' ? 'Cmd+K' : 'Ctrl+K'}</span>
      </button>

      <div className="mrga-topbar-right">
        {updateInfo?.hasUpdate && (
          <div className="mrga-update-pill">
            <button
              type="button"
              className="mrga-update-btn"
              onClick={() => onOpenUpdate?.(updateInfo.releaseUrl)}
            >
              v{updateInfo.latestVersion} available
            </button>
            {onDismissUpdate && (
              <button
                type="button"
                className="mrga-update-dismiss"
                aria-label="Dismiss update notice"
                onClick={onDismissUpdate}
              >
                <IconClose width={11} height={11} />
              </button>
            )}
          </div>
        )}

        {modernOpen && (
          <button
            type="button"
            className="mrga-btn mrga-btn-sm"
            aria-label="Return to split view"
            onClick={onToggleModern}
          >
            Back
          </button>
        )}

        {onToggleVideoMuted && (
          <button
            type="button"
            className="mrga-icon-btn"
            aria-label={videoMuted ? 'Unmute all videos' : 'Mute all videos'}
            aria-pressed={videoMuted}
            data-tooltip={
              videoMuted
                ? 'Silent mode on (click to unmute videos)'
                : 'Silent mode (mute all videos)'
            }
            data-tooltip-align="right"
            onClick={onToggleVideoMuted}
          >
            {videoMuted ? <IconVolumeOff /> : <IconVolume />}
          </button>
        )}

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Keyboard shortcuts"
          aria-pressed={shortcutsOpen}
          data-tooltip={shortcutsOpen ? 'Close shortcuts (?)' : 'Keyboard shortcuts (?)'}
          data-tooltip-align="right"
          onClick={onOpenShortcuts}
        >
          <IconKeyboard />
        </button>

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Settings"
          aria-pressed={settingsOpen}
          data-tooltip={settingsOpen ? 'Close settings' : 'Settings'}
          data-tooltip-align="right"
          onClick={onOpenSettings}
        >
          <IconSettings />
        </button>
      </div>
    </header>
  )
})
