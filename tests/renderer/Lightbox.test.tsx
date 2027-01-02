import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Lightbox } from '../../src/renderer/src/components/Lightbox'

describe('Lightbox', () => {
  it('supports gallery navigation, zoom controls, copy, and save', async () => {
    const onCopy = vi.fn().mockResolvedValue({ ok: true })
    const onSave = vi.fn().mockResolvedValue({ ok: true })
    const onClose = vi.fn()

    render(
      <Lightbox
        open
        items={[
          { url: 'https://i.redd.it/1.jpg', caption: 'First' },
          { url: 'https://i.redd.it/2.jpg', caption: 'Second' }
        ]}
        onCopyImage={onCopy}
        onSaveImage={onSave}
        onClose={onClose}
      />
    )

    expect(screen.getByText('1 / 2')).toBeTruthy()
    expect(screen.getByText('First')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Next image'))
    expect(screen.getByText('2 / 2')).toBeTruthy()
    expect(screen.getByText('Second')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Zoom in'))
    expect(screen.getByText('150%')).toBeTruthy()

    fireEvent.click(screen.getByText('Copy'))
    expect(onCopy).toHaveBeenCalledWith('https://i.redd.it/2.jpg')

    fireEvent.click(screen.getByText('Save'))
    expect(onSave).toHaveBeenCalledWith('https://i.redd.it/2.jpg', 'mrga-2')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('intercepts Escape and navigation keys in capture phase so background listeners do not fire', () => {
    const onClose = vi.fn()
    const bgHandler = vi.fn()
    window.addEventListener('keydown', bgHandler)
    try {
      render(
        <Lightbox
          open
          items={[{ url: 'https://i.redd.it/1.jpg', caption: 'Single' }]}
          onClose={onClose}
        />
      )

      fireEvent.keyDown(window, { key: 'j' })
      fireEvent.keyDown(window, { key: 'ArrowDown' })
      fireEvent.keyDown(window, { key: 'ArrowUp' })
      expect(bgHandler).not.toHaveBeenCalled()

      fireEvent.keyDown(window, { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(bgHandler).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', bgHandler)
    }
  })

  it('releases pan dragging state on pointercancel and window blur', () => {
    const { container } = render(
      <Lightbox
        open
        items={[{ url: 'https://i.redd.it/1.jpg', caption: 'Zoomable' }]}
        onClose={vi.fn()}
      />
    )
    const img = container.querySelector('.mrga-lightbox-img') as HTMLElement
    fireEvent.click(screen.getByLabelText('Zoom in'))

    fireEvent.pointerDown(img, { clientX: 10, clientY: 10 })
    expect(img.classList.contains('is-dragging')).toBe(true)
    fireEvent.pointerCancel(window)
    expect(img.classList.contains('is-dragging')).toBe(false)

    fireEvent.pointerDown(img, { clientX: 20, clientY: 20 })
    expect(img.classList.contains('is-dragging')).toBe(true)
    fireEvent.blur(window)
    expect(img.classList.contains('is-dragging')).toBe(false)
  })

  it('blocks reader and favorite shortcuts while open', () => {
    const onWindowKey = vi.fn()
    window.addEventListener('keydown', onWindowKey)
    try {
      render(
        <Lightbox
          open
          items={[{ url: 'https://i.redd.it/1.jpg', caption: 'Modal' }]}
          onClose={vi.fn()}
        />
      )
      for (const init of [
        { key: 'm', code: 'KeyM' },
        { key: 't', code: 'KeyT' },
        { key: 'l', code: 'KeyL' },
        { key: '[', code: 'BracketLeft' },
        { key: ']', code: 'BracketRight' },
        { key: 'Home', code: 'Home' },
        { key: 'End', code: 'End' },
        { key: ' ', code: 'Space' },
        { key: '1', code: 'Digit1', metaKey: true }
      ]) {
        fireEvent.keyDown(window, init)
      }
      expect(onWindowKey).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', onWindowKey)
    }
  })
})
