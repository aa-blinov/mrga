import { IconClose } from './Icons'

export interface UndoToastProps {
  message: string
  actionLabel?: string
  shortcutHint?: string
  onUndo: () => void
  onDismiss: () => void
  onPauseTimer?: (paused: boolean) => void
}

export function UndoToast({
  message,
  actionLabel = 'Undo',
  shortcutHint,
  onUndo,
  onDismiss,
  onPauseTimer
}: UndoToastProps) {
  return (
    <div
      className="mrga-toast"
      role="status"
      aria-live="polite"
      onMouseEnter={() => onPauseTimer?.(true)}
      onMouseLeave={() => onPauseTimer?.(false)}
    >
      <span className="mrga-toast-text">{message}</span>
      <button type="button" className="mrga-toast-action" onClick={onUndo}>
        <span>{actionLabel}</span>
        {shortcutHint && <span className="mrga-toast-kbd">{shortcutHint}</span>}
      </button>
      <button
        type="button"
        className="mrga-toast-dismiss"
        aria-label="Dismiss notification"
        onClick={onDismiss}
      >
        <IconClose width={13} height={13} />
      </button>
    </div>
  )
}
