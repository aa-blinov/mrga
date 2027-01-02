import { useCallback, useEffect, useRef, useState } from 'react'
import { resolveShortcutKey } from '@core/keyboard-layout'
import { useAnimatedPresence } from '../hooks/useAnimatedPresence'
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCopy,
  IconDownload,
  IconZoomIn,
  IconZoomOut
} from './Icons'

export interface LightboxItem {
  url: string
  fallbackUrl?: string
  caption?: string
}

export interface LightboxProps {
  open: boolean
  items: LightboxItem[]
  initialIndex?: number
  alt?: string
  suggestedName?: string
  onCopyImage?: (url: string) => Promise<{ ok: boolean; error?: string }>
  onSaveImage?: (url: string, suggestedName?: string) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>
  onClose: () => void
}

const MIN_ZOOM = 1
const MAX_ZOOM = 4

export function Lightbox({
  open,
  items,
  initialIndex = 0,
  alt = 'Preview',
  suggestedName,
  onCopyImage,
  onSaveImage,
  onClose
}: LightboxProps) {
  const { mounted, state } = useAnimatedPresence(open, 140)
  const [cachedItems, setCachedItems] = useState<LightboxItem[]>(items)
  const [index, setIndex] = useState(initialIndex)
  const [resolvedSrc, setResolvedSrc] = useState<string>('')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const lightboxRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  useEffect(() => {
    if (open && items.length > 0) {
      setCachedItems(items)
      const safeIdx = Math.min(Math.max(0, initialIndex), items.length - 1)
      setIndex(safeIdx)
      setResolvedSrc(items[safeIdx].url)
      setZoom(1)
      setPan({ x: 0, y: 0 })
      setCopyStatus('idle')
      setSaveStatus('idle')
    }
  }, [open, items, initialIndex])

  useEffect(() => {
    const active = cachedItems[index]
    if (!active) return
    setResolvedSrc(active.url)
    setZoom(1)
    setPan({ x: 0, y: 0 })

    // Preload adjacent gallery images silently
    const preload = (item?: LightboxItem) => {
      if (!item?.url) return
      const img = new Image()
      img.referrerPolicy = 'no-referrer'
      img.src = item.url
    }
    preload(cachedItems[index + 1])
    preload(cachedItems[index - 1])
  }, [index, cachedItems])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    }
  }, [])

  const applyZoom = useCallback((nextZoom: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))))
    setZoom(clamped)
    if (clamped <= 1) {
      setPan({ x: 0, y: 0 })
    }
  }, [])

  const stepIndex = useCallback(
    (delta: number) => {
      setIndex((prev) => {
        if (cachedItems.length <= 1) return prev
        return Math.min(cachedItems.length - 1, Math.max(0, prev + delta))
      })
    },
    [cachedItems.length]
  )

  useEffect(() => {
    if (!open) return
    const blockedNavKeys = new Set([
      'j',
      'k',
      'n',
      'p',
      'u',
      'd',
      's',
      'h',
      'o',
      'm',
      't',
      'l',
      '[',
      ']',
      'Home',
      'End',
      'Enter',
      '/',
      '?',
      'ArrowUp',
      'ArrowDown'
    ])
    const onKeyDown = (event: KeyboardEvent) => {
      const key = resolveShortcutKey(event)
      if (key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      } else if (key === 'ArrowLeft') {
        event.preventDefault()
        event.stopImmediatePropagation()
        stepIndex(-1)
      } else if (key === 'ArrowRight') {
        event.preventDefault()
        event.stopImmediatePropagation()
        stepIndex(1)
      } else if (key === '+' || key === '=') {
        event.preventDefault()
        event.stopImmediatePropagation()
        applyZoom(zoomRef.current + 0.5)
      } else if (key === '-') {
        event.preventDefault()
        event.stopImmediatePropagation()
        applyZoom(zoomRef.current - 0.5)
      } else if (key === '0') {
        event.preventDefault()
        event.stopImmediatePropagation()
        applyZoom(1)
      } else if (event.key === ' ' || event.code === 'Space') {
        if ((event.target as HTMLElement | null)?.tagName !== 'BUTTON') {
          event.preventDefault()
        }
        event.stopImmediatePropagation()
      } else if (
        (event.metaKey || event.ctrlKey) &&
        (/^Digit[1-9]$/.test(event.code) || /^[1-9]$/.test(event.key))
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
      } else if (!event.metaKey && !event.ctrlKey && !event.altKey && blockedNavKeys.has(key)) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose, stepIndex, applyZoom])

  useEffect(() => {
    if (!open || !mounted) return
    const el = lightboxRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 2) return
      event.preventDefault()
      applyZoom(zoomRef.current + (event.deltaY < 0 ? 0.25 : -0.25))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [open, mounted, applyZoom])

  useEffect(() => {
    if (!dragging) return
    const onMove = (event: PointerEvent) => {
      const origin = dragOriginRef.current
      if (!origin) return
      setPan({
        x: origin.panX + (event.clientX - origin.x),
        y: origin.panY + (event.clientY - origin.y)
      })
    }
    const onUp = () => {
      setDragging(false)
      dragOriginRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('blur', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
    }
  }, [dragging])

  if (!mounted || cachedItems.length === 0) return null
  const active = cachedItems[index] || cachedItems[0]
  const currentUrl = resolvedSrc || active.url

  const flashCopyStatus = (value: 'copied' | 'error') => {
    setCopyStatus(value)
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 1600)
  }

  const flashSaveStatus = (value: 'saved' | 'error') => {
    setSaveStatus(value)
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => setSaveStatus('idle'), 1600)
  }

  const handleCopy = async () => {
    if (!onCopyImage) return
    try {
      const res = await onCopyImage(currentUrl)
      flashCopyStatus(res.ok ? 'copied' : 'error')
    } catch {
      flashCopyStatus('error')
    }
  }

  const handleSave = async () => {
    if (!onSaveImage) return
    const name = cachedItems.length > 1 ? `${suggestedName || 'mrga'}-${index + 1}` : suggestedName
    try {
      const res = await onSaveImage(currentUrl, name)
      if (res.canceled) return
      flashSaveStatus(res.ok ? 'saved' : 'error')
    } catch {
      flashSaveStatus('error')
    }
  }

  return (
    <div
      ref={lightboxRef}
      className="mrga-lightbox"
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="mrga-lightbox-toolbar">
        {cachedItems.length > 1 && (
          <span className="mrga-lightbox-counter">
            {index + 1} / {cachedItems.length}
          </span>
        )}
        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Zoom out"
          title="Zoom out (-)"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => applyZoom(zoom - 0.5)}
        >
          <IconZoomOut width={15} height={15} />
        </button>
        <button
          type="button"
          className="mrga-lightbox-zoom-label"
          title="Reset zoom (0)"
          onClick={() => applyZoom(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Zoom in"
          title="Zoom in (+)"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => applyZoom(zoom + 0.5)}
        >
          <IconZoomIn width={15} height={15} />
        </button>
        {onCopyImage && (
          <button
            type="button"
            className="mrga-btn mrga-btn-sm"
            onClick={() => void handleCopy()}
          >
            {copyStatus === 'copied' ? <IconCheck width={13} height={13} /> : <IconCopy width={13} height={13} />}
            <span>{copyStatus === 'copied' ? 'Copied' : copyStatus === 'error' ? 'Failed' : 'Copy'}</span>
          </button>
        )}
        {onSaveImage && (
          <button
            type="button"
            className="mrga-btn mrga-btn-sm"
            onClick={() => void handleSave()}
          >
            {saveStatus === 'saved' ? <IconCheck width={13} height={13} /> : <IconDownload width={13} height={13} />}
            <span>{saveStatus === 'saved' ? 'Saved' : saveStatus === 'error' ? 'Failed' : 'Save'}</span>
          </button>
        )}
        <button
          type="button"
          className="mrga-icon-btn"
          aria-label="Close image preview"
          title="Close (Esc)"
          onClick={onClose}
        >
          <IconClose />
        </button>
      </div>

      {cachedItems.length > 1 && (
        <button
          type="button"
          className="mrga-icon-btn mrga-lightbox-nav mrga-lightbox-prev"
          aria-label="Previous image"
          disabled={index === 0}
          onClick={() => stepIndex(-1)}
        >
          <IconChevronLeft width={18} height={18} />
        </button>
      )}

      <img
        src={currentUrl}
        alt={active.caption || alt}
        decoding="async"
        draggable={false}
        className={`mrga-lightbox-img${zoom > 1 ? ' is-zoomed' : ''}${dragging ? ' is-dragging' : ''}`}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
        }}
        referrerPolicy="no-referrer"
        onDoubleClick={() => applyZoom(zoom > 1 ? 1 : 2.2)}
        onPointerDown={(event) => {
          if (zoom <= 1) return
          event.preventDefault()
          setDragging(true)
          dragOriginRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
        }}
        onError={() => {
          if (active.fallbackUrl && active.fallbackUrl !== resolvedSrc) {
            setResolvedSrc(active.fallbackUrl)
          }
        }}
      />

      {cachedItems.length > 1 && (
        <button
          type="button"
          className="mrga-icon-btn mrga-lightbox-nav mrga-lightbox-next"
          aria-label="Next image"
          disabled={index >= cachedItems.length - 1}
          onClick={() => stepIndex(1)}
        >
          <IconChevronRight width={18} height={18} />
        </button>
      )}

      {active.caption && <p className="mrga-lightbox-caption">{active.caption}</p>}
    </div>
  )
}
