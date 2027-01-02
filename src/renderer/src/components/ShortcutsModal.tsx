import { Fragment, useEffect } from 'react'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

interface ShortcutRow {
  action: string
  keys: string[]
  sep?: string
}

interface ShortcutGroup {
  title: string
  rows: ShortcutRow[]
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Feed & Posts',
    rows: [
      { action: 'Next / Previous post (auto-open)', keys: ['Down', 'Up'], sep: '/' },
      { action: 'Next / Previous post', keys: ['J', 'K'], sep: '/' },
      { action: 'Open selected post', keys: ['Enter', 'O'], sep: '/' },
      { action: 'Upvote / Downvote selected post', keys: ['U', 'D'], sep: '/' },
      { action: 'Save / Hide selected post', keys: ['S', 'H'], sep: '/' },
      { action: 'Toggle silent mode (mute videos)', keys: ['M'] },
      { action: 'Undo last hide', keys: ['Cmd/Ctrl+Z'] },
      { action: 'Refresh feed', keys: ['Cmd/Ctrl+R'] }
    ]
  },
  {
    title: 'Reader & Media',
    rows: [
      { action: 'Find in comments', keys: ['Cmd/Ctrl+F'] },
      { action: 'Next / Previous top-level branch', keys: ['N', 'P'], sep: '/' },
      { action: 'Page scroll down / up', keys: ['Space', 'Shift+Space'], sep: '/' },
      { action: 'Scroll to top / bottom', keys: ['Home', 'End'], sep: '/' },
      { action: 'Translate active post', keys: ['T'] },
      { action: 'Open image / gallery fullscreen', keys: ['L'] },
      { action: 'Gallery previous / next slide', keys: ['[', ']'], sep: '/' },
      { action: 'Lightbox zoom in / out / reset', keys: ['+', '-', '0'], sep: '/' },
      { action: 'Lightbox gallery navigation', keys: ['Left', 'Right'], sep: '/' }
    ]
  },
  {
    title: 'Navigation & Layout',
    rows: [
      { action: 'Quick switcher / URL jump', keys: ['Cmd/Ctrl+K', '/'], sep: 'or' },
      { action: 'Jump to Favorite 1-9', keys: ['Cmd/Ctrl+1..9'] },
      { action: 'Switch focus between feed and reader', keys: ['Left', 'Right'], sep: '/' },
      { action: 'Back to previous feed', keys: ['Cmd+[', 'Alt+Left'], sep: '/' },
      { action: 'Toggle sidebar', keys: ['Cmd/Ctrl+B'] },
      { action: 'Expand reading pane', keys: ['Cmd/Ctrl+\\'] }
    ]
  },
  {
    title: 'Dialogs & Help',
    rows: [
      { action: 'Close dialog or thread', keys: ['Esc'] },
      { action: 'Open this help', keys: ['?'] }
    ]
  }
]

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160)

  useEffect(() => {
    if (!open) return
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
      className="mrga-modal-backdrop"
      data-state={state}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="mrga-modal"
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mrga-shortcuts-title"
      >
        <div className="mrga-modal-header">
          <h2 id="mrga-shortcuts-title">Keyboard Shortcuts</h2>
          <button type="button" className="mrga-icon-btn" aria-label="Close shortcuts" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <div className="mrga-modal-body">
          <div className="mrga-shortcut-groups">
            {SHORTCUT_GROUPS.map((group) => (
              <section key={group.title} className="mrga-shortcut-group">
                <h3 className="mrga-shortcut-group-title">{group.title}</h3>
                <ul className="mrga-shortcut-list">
                  {group.rows.map((row) => (
                    <li key={row.action} className="mrga-shortcut-row">
                      <span className="mrga-shortcut-action">{row.action}</span>
                      <span className="mrga-shortcut-keys">
                        {row.keys.map((key, idx) => (
                          <Fragment key={key}>
                            {idx > 0 && row.sep && <span className="mrga-kbd-sep">{row.sep}</span>}
                            <kbd className="mrga-kbd">{key}</kbd>
                          </Fragment>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
