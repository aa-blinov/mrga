import type { DensityMode, ThemeMode } from '@core/settings-store'
import {
  IconGlobe,
  IconKeyboard,
  IconMoon,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSun
} from './Icons'

export interface TopBarProps {
  sidebarCollapsed: boolean
  density: DensityMode
  theme: ThemeMode
  modernOpen: boolean
  onToggleSidebar: () => void
  onOpenQuickSwitcher: () => void
  onChangeDensity: (density: DensityMode) => void
  onToggleTheme: () => void
  onToggleModern: () => void
  onRefreshFeed: () => void
  onOpenShortcuts: () => void
  onOpenSettings: () => void
}

export function TopBar({
  sidebarCollapsed,
  density,
  theme,
  modernOpen,
  onToggleSidebar,
  onOpenQuickSwitcher,
  onChangeDensity,
  onToggleTheme,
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
        <h1 className="mrga-wordmark">MRGA</h1>
      </div>

      <button
        type="button"
        className="mrga-jump-trigger"
        aria-label="Jump to subreddit or search Reddit"
        onClick={onOpenQuickSwitcher}
      >
        <span className="mrga-jump-label">
          <IconSearch width={14} height={14} />
          <span>Jump to subreddit or search...</span>
        </span>
        <span className="mrga-kbd">Cmd+K</span>
      </button>

      <div className="mrga-topbar-right">
        <div className="mrga-segmented" role="group" aria-label="Feed density">
          <button
            type="button"
            className="mrga-segmented-btn"
            aria-pressed={density === 'compact'}
            onClick={() => onChangeDensity('compact')}
          >
            Compact
          </button>
          <button
            type="button"
            className="mrga-segmented-btn"
            aria-pressed={density === 'cozy'}
            onClick={() => onChangeDensity('cozy')}
          >
            Cozy
          </button>
        </div>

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
          aria-label={modernOpen ? 'Return to split view' : 'Open New Reddit'}
          aria-pressed={modernOpen}
          title={modernOpen ? 'Return to split view' : 'Open New Reddit (Chat, galleries)'}
          onClick={onToggleModern}
        >
          <IconGlobe />
        </button>

        <button
          type="button"
          className="mrga-icon-btn"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to Editorial Paper (Light)' : 'Switch to Obsidian Studio (Dark)'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <IconSun /> : <IconMoon />}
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
