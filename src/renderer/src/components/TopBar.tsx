import type { UpdateCheckResult } from '@core/reddit-types'
import {
  IconClose,
  IconKeyboard,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSquarePen,
  IconVolume,
  IconVolumeOff
} from './Icons'

export interface TopBarProps {
  sidebarCollapsed: boolean
  modernOpen: boolean
  settingsOpen?: boolean
  shortcutsOpen?: boolean
  newPostOpen?: boolean
  videoMuted?: boolean
  refreshing?: boolean
  updateInfo?: UpdateCheckResult | null
  onDismissUpdate?: () => void
  onOpenUpdate?: (url: string) => void
  onOpenNewPost?: () => void
  onToggleVideoMuted?: () => void
  onToggleSidebar: () => void
  onOpenQuickSwitcher: () => void
  onToggleModern: () => void
  onRefreshFeed: () => void
  onOpenShortcuts: () => void
  onOpenSettings: () => void
}

export function TopBar({
  sidebarCollapsed,
  modernOpen,
  settingsOpen = false,
  shortcutsOpen = false,
  newPostOpen = false,
  videoMuted = false,
  refreshing = false,
  updateInfo = null,
  onDismissUpdate,
  onOpenUpdate,
  onOpenNewPost,
  onToggleVideoMuted,
  onToggleSidebar,
  onOpenQuickSwitcher,
  onToggleModern,
  onRefreshFeed,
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
        <span className="mrga-kbd">Cmd+K</span>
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
            onClick={onToggleVideoMuted}
          >
            {videoMuted ? <IconVolumeOff /> : <IconVolume />}
          </button>
        )}

        {onOpenNewPost && (
          <button
            type="button"
            className="mrga-icon-btn"
            aria-label="New post"
            aria-pressed={newPostOpen}
            data-tooltip={newPostOpen ? 'Close new post' : 'New post'}
            onClick={onOpenNewPost}
          >
            <IconSquarePen />
          </button>
        )}

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Refresh feed"
          aria-busy={refreshing}
          data-tooltip="Refresh feed (Cmd/Ctrl+R)"
          onClick={onRefreshFeed}
        >
          <IconRefresh className={refreshing ? 'is-spinning' : undefined} />
        </button>

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Keyboard shortcuts"
          aria-pressed={shortcutsOpen}
          data-tooltip={shortcutsOpen ? 'Close shortcuts (?)' : 'Keyboard shortcuts (?)'}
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
}
