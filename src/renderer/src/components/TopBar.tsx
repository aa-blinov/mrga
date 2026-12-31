import type { UpdateCheckResult } from '@core/reddit-types'
import {
  IconClose,
  IconKeyboard,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSquarePen
} from './Icons'

export interface TopBarProps {
  sidebarCollapsed: boolean
  modernOpen: boolean
  updateInfo?: UpdateCheckResult | null
  onDismissUpdate?: () => void
  onOpenUpdate?: (url: string) => void
  onOpenNewPost?: () => void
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
  updateInfo = null,
  onDismissUpdate,
  onOpenUpdate,
  onOpenNewPost,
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
          title="Toggle sidebar (Cmd/Ctrl+B)"
          onClick={onToggleSidebar}
        >
          <IconSidebar />
        </button>
        <h1 className="mrga-wordmark" title="Misha's Reddit Great Again">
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

        {onOpenNewPost && (
          <button
            type="button"
            className="mrga-icon-btn"
            aria-label="New post"
            title="New post"
            onClick={onOpenNewPost}
          >
            <IconSquarePen />
          </button>
        )}

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Refresh feed"
          title="Refresh feed"
          onClick={onRefreshFeed}
        >
          <IconRefresh />
        </button>

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          onClick={onOpenShortcuts}
        >
          <IconKeyboard />
        </button>

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Settings"
          title="Settings"
          onClick={onOpenSettings}
        >
          <IconSettings />
        </button>
      </div>
    </header>
  )
}
