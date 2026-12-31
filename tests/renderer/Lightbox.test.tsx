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
})
