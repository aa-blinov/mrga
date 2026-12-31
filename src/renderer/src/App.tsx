import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  computeLayoutBounds,
  DEFAULT_SPLITTER_WIDTH,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO
} from '@core/layout-bounds'
import { DEFAULT_SETTINGS, type MrgaSettings } from '@core/settings-store'
import type { NavSection } from '@core/url-router'
import type { ShellStateSnapshot } from '@shared/ipc'
import { AuthGate } from './components/AuthGate'
import { DetailPane } from './components/DetailPane'
import { QuickSwitcher } from './components/QuickSwitcher'
import { SettingsDrawer } from './components/SettingsDrawer'
import { ShortcutsModal } from './components/ShortcutsModal'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'

const INITIAL_STATE: ShellStateSnapshot = {
  settings: DEFAULT_SETTINGS,
  account: { loggedIn: false, username: null, unreadCount: 0, subreddits: [] },
  accountLoading: true,
  activeSection: 'home',
  activeSubreddit: null,
  feedSort: 'hot',
  feedUrl: 'https://old.reddit.com/best/',
  thread: { url: null, title: '', status: 'empty', errorMessage: null },
  focusMode: false,
  modernOverlayUrl: null,
  shellOverlayOpen: false,
  authRequired: false,
  signingIn: false,
  isNarrow: false,
  platform: 'darwin'
}

type ActiveModal = 'none' | 'switcher' | 'settings' | 'shortcuts'

export function App() {
  const [state, setState] = useState<ShellStateSnapshot>(INITIAL_STATE)
  const [modal, setModal] = useState<ActiveModal>('none')
  const [windowSize, setWindowSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }))
  const [dragging, setDragging] = useState(false)
  const workspaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const bridge = window.mrga
    if (!bridge) {
      setState((prev) => ({ ...prev, accountLoading: false }))
      return
    }
    let mounted = true
    bridge.getState().then((snapshot) => {
      if (mounted) setState(snapshot)
    })
    const offState = bridge.onStateUpdated((snapshot) => {
      if (mounted) setState(snapshot)
    })
    const offCmd = bridge.onShellCommand((cmd) => {
      if (cmd === 'quick-switcher') setModal('switcher')
      else if (cmd === 'shortcuts') setModal('shortcuts')
      else if (cmd === 'toggle-sidebar') {
        bridge.updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
      } else if (cmd === 'toggle-focus') {
        bridge.toggleFocusMode()
      } else if (cmd === 'escape') {
        if (modalRef.current !== 'none') setModal('none')
        else if (stateRef.current.modernOverlayUrl) bridge.closeModern()
        else if (stateRef.current.thread.url) bridge.closeThread()
      }
    })
    return () => {
      mounted = false
      offState()
      offCmd()
    }
  }, [])

  const stateRef = useRef(state)
  stateRef.current = state
  const modalRef = useRef(modal)
  modalRef.current = modal

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.settings.theme)
  }, [state.settings.theme])

  useEffect(() => {
    const bridge = window.mrga
    if (!bridge) return
    if (modal !== 'none') {
      bridge.setOverlayOpen(true)
      return
    }
    const timer = window.setTimeout(() => {
      bridge.setOverlayOpen(false)
    }, 165)
    return () => window.clearTimeout(timer)
  }, [modal])

  useEffect(() => {
    const onResize = () => setWindowSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const updateSettings = useCallback((partial: Partial<MrgaSettings>) => {
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }))
    window.mrga?.updateSettings(partial)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setModal((m) => (m === 'switcher' ? 'none' : 'switcher'))
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        updateSettings({ sidebarCollapsed: !stateRef.current.settings.sidebarCollapsed })
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
        event.preventDefault()
        window.mrga?.toggleFocusMode()
        return
      }
      if (!editable && !event.metaKey && !event.ctrlKey && event.key === '?') {
        event.preventDefault()
        setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts'))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [updateSettings])

  const layout = useMemo(
    () =>
      computeLayoutBounds({
        windowWidth: windowSize.width,
        windowHeight: windowSize.height,
        sidebarCollapsed: state.settings.sidebarCollapsed,
        splitRatio: state.settings.splitRatio,
        hasActiveThread: Boolean(state.thread.url),
        threadStatus: state.thread.status,
        focusMode: state.focusMode,
        modernOverlayUrl: state.modernOverlayUrl,
        shellOverlayOpen: modal !== 'none',
        authRequired: state.authRequired
      }),
    [windowSize, state, modal]
  )

  useEffect(() => {
    if (!dragging) return
    const onMove = (event: PointerEvent) => {
      const contentWidth = windowSize.width - layout.sidebarActualWidth - DEFAULT_SPLITTER_WIDTH
      if (contentWidth <= 0) return
      const ratio = (event.clientX - layout.sidebarActualWidth) / contentWidth
      const clamped = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Number(ratio.toFixed(3))))
      updateSettings({ splitRatio: clamped })
    }
    const onUp = () => setDragging(false)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [dragging, windowSize.width, layout.sidebarActualWidth, updateSettings])

  const handleSelectSection = (section: NavSection) => {
    setState((prev) => ({
      ...prev,
      activeSection: section,
      activeSubreddit: null,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateSection(section)
  }

  const handleSelectSubreddit = (subreddit: string) => {
    setModal('none')
    setState((prev) => ({
      ...prev,
      activeSection: null,
      activeSubreddit: subreddit,
      modernOverlayUrl: null
    }))
    window.mrga?.navigateSubreddit(subreddit)
  }

  const handleSearch = (query: string) => {
    setModal('none')
    window.mrga?.navigateQuery(query)
  }

  const detailLocalLeft = Math.max(0, layout.detailHeaderRect.x - layout.sidebarActualWidth)
  const splitterLocalLeft = Math.max(0, layout.splitterX - layout.sidebarActualWidth)

  return (
    <div className={`mrga-app platform-${state.platform}`} data-theme={state.settings.theme}>
      <TopBar
        sidebarCollapsed={state.settings.sidebarCollapsed}
        density={state.settings.density}
        theme={state.settings.theme}
        modernOpen={Boolean(state.modernOverlayUrl)}
        onToggleSidebar={() => updateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed })}
        onOpenQuickSwitcher={() => setModal('switcher')}
        onChangeDensity={(density) => updateSettings({ density })}
        onToggleTheme={() =>
          updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onToggleModern={() => {
          if (state.modernOverlayUrl) window.mrga?.closeModern()
          else window.mrga?.openModern(state.thread.url ?? state.feedUrl)
        }}
        onRefreshFeed={() => window.mrga?.refreshFeed()}
        onOpenShortcuts={() => setModal('shortcuts')}
        onOpenSettings={() => setModal('settings')}
      />

      <div className="mrga-workspace" ref={workspaceRef}>
        <Sidebar
          collapsed={state.settings.sidebarCollapsed}
          activeSection={state.activeSection}
          activeSubreddit={state.activeSubreddit}
          favorites={state.settings.favorites}
          account={state.account}
          accountLoading={state.accountLoading}
          onSelectSection={handleSelectSection}
          onSelectSubreddit={handleSelectSubreddit}
          onToggleFavorite={(sub) => window.mrga?.toggleFavorite(sub)}
          onSignIn={() => window.mrga?.openSignIn()}
        />

        <main className="mrga-main" aria-label="Reddit workspace">
          {state.authRequired && !state.modernOverlayUrl && (
            <AuthGate
              signingIn={state.signingIn}
              onSignIn={() => window.mrga?.openSignIn()}
              onRetry={() => window.mrga?.refreshFeed()}
            />
          )}

          {layout.feed.visible && (
            <div className="mrga-feed-backdrop" style={{ width: layout.feed.width }}>
              Loading feed from old.reddit.com...
            </div>
          )}

          {layout.splitterVisible && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Resize feed and thread panes"
              aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
              aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
              aria-valuenow={Math.round(state.settings.splitRatio * 100)}
              className={`mrga-splitter${dragging ? ' is-dragging' : ''}`}
              style={{ left: splitterLocalLeft }}
              onPointerDown={() => setDragging(true)}
              onDoubleClick={() => updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') {
                  event.preventDefault()
                  updateSettings({
                    splitRatio: Math.max(MIN_SPLIT_RATIO, state.settings.splitRatio - 0.02)
                  })
                } else if (event.key === 'ArrowRight') {
                  event.preventDefault()
                  updateSettings({
                    splitRatio: Math.min(MAX_SPLIT_RATIO, state.settings.splitRatio + 0.02)
                  })
                } else if (event.key === 'Home') {
                  event.preventDefault()
                  updateSettings({ splitRatio: DEFAULT_SETTINGS.splitRatio })
                }
              }}
            />
          )}

          {layout.detailHeaderRect.visible && (
            <DetailPane
              style={{ left: detailLocalLeft, width: layout.detailHeaderRect.width }}
              thread={state.thread}
              isNarrow={layout.isNarrow}
              focusMode={state.focusMode}
              onToggleFocusMode={() => window.mrga?.toggleFocusMode()}
              onOpenExternal={(url) => window.mrga?.openExternal(url)}
              onOpenModern={(url) => window.mrga?.openModern(url)}
              onCloseThread={() => window.mrga?.closeThread()}
              onRetryThread={() => window.mrga?.retryThread()}
            />
          )}
        </main>
      </div>

      <QuickSwitcher
        open={modal === 'switcher'}
        favorites={state.settings.favorites}
        subreddits={state.account.subreddits}
        recentSubreddits={state.settings.recentSubreddits}
        onSelectSubreddit={handleSelectSubreddit}
        onSearch={handleSearch}
        onClose={() => setModal('none')}
      />

      <SettingsDrawer
        open={modal === 'settings'}
        settings={state.settings}
        onUpdateSettings={updateSettings}
        onClose={() => setModal('none')}
      />

      <ShortcutsModal open={modal === 'shortcuts'} onClose={() => setModal('none')} />
    </div>
  )
}
