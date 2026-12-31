import { useEffect } from 'react'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import { IconClose } from './Icons'

export interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

const SHORTCUTS: Array<{ action: string; keys: string }> = [
  { action: 'Next post', keys: 'J' },
  { action: 'Previous post', keys: 'K' },
  { action: 'Open selected post', keys: 'Enter / O' },
  { action: 'Upvote / Downvote selected post', keys: 'U / D' },
  { action: 'Save selected post', keys: 'S' },
  { action: 'Toggle media preview', keys: 'X' },
  { action: 'Quick switcher', keys: 'Cmd/Ctrl+K or /' },
  { action: 'Toggle sidebar', keys: 'Cmd/Ctrl+B' },
  { action: 'Expand reading pane', keys: 'Cmd/Ctrl+\\' },
  { action: 'Close dialog or thread', keys: 'Esc' },
  { action: 'Open this help', keys: '?' }
]

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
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
          <table className="mrga-shortcut-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {SHORTCUTS.map((row) => (
                <tr key={row.action}>
                  <td>{row.action}</td>
                  <td>
                    <span className="mrga-kbd">{row.keys}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
