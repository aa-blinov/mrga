import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatVideoTime, VideoPlayer } from '@renderer/components/VideoPlayer'

describe('VideoPlayer', () => {
  beforeEach(() => {
    const pausedMap = new WeakMap<HTMLMediaElement, boolean>()
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return pausedMap.get(this) ?? true
      }
    })
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: vi.fn(async function (this: HTMLMediaElement) {
        pausedMap.set(this, false)
        this.dispatchEvent(new Event('play'))
      })
    })
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: vi.fn(function (this: HTMLMediaElement) {
        pausedMap.set(this, true)
        this.dispatchEvent(new Event('pause'))
      })
    })
  })

  it('formats video durations and timestamps accurately', () => {
    expect(formatVideoTime(0)).toBe('0:00')
    expect(formatVideoTime(9)).toBe('0:09')
    expect(formatVideoTime(125)).toBe('2:05')
    expect(formatVideoTime(3661)).toBe('1:01:01')
    expect(formatVideoTime(Number.NaN)).toBe('0:00')
    expect(formatVideoTime(-5)).toBe('0:00')
  })

  it('renders custom controls without native controls attribute and supports play, mute, speed, and seek', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" loop autoPlay={false} />
    )

    const video = container.querySelector('video.mrga-media-video') as HTMLVideoElement
    expect(video).not.toBeNull()
    expect(video).not.toHaveAttribute('controls')
    expect(video).toHaveAttribute('loop')
    expect(video).toHaveAttribute('playsinline')

    Object.defineProperty(video, 'duration', { configurable: true, value: 50 })
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 9 })
    fireEvent.loadedMetadata(video)
    fireEvent.timeUpdate(video)
    expect(screen.getByText('0:09 / 0:50')).toBeInTheDocument()

    // Play / Pause toggle
    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()

    // Mute toggle
    await user.click(screen.getByRole('button', { name: 'Mute' }))
    expect(video.muted).toBe(true)
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument()

    // Playback speed cycle: 1x -> 1.25x -> 1.5x -> 2x -> 0.5x -> 1x
    const speedBtn = screen.getByRole('button', { name: 'Playback speed' })
    expect(speedBtn).toHaveTextContent('1x')
    await user.click(speedBtn)
    expect(speedBtn).toHaveTextContent('1.25x')
    expect(video.playbackRate).toBe(1.25)

    // Seek slider
    const seek = screen.getByRole('slider', { name: 'Seek video' })
    fireEvent.change(seek, { target: { value: '25' } })
    expect(video.currentTime).toBe(25)

    expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument()
  })

  it('supports HD/SD quality toggle, disabled audio state, and forwards video errors', async () => {
    const user = userEvent.setup()
    const onToggleQuality = vi.fn()
    const onError = vi.fn()

    const { container } = render(
      <VideoPlayer
        src="https://media.redgifs.com/Clip-hd.mp4"
        initialMuted
        audioDisabled
        quality="HD"
        canToggleQuality
        onToggleQuality={onToggleQuality}
        onError={onError}
      />
    )

    const muteBtn = screen.getByRole('button', { name: 'No audio track' })
    expect(muteBtn).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Switch quality' }))
    expect(onToggleQuality).toHaveBeenCalledTimes(1)

    const video = container.querySelector('video.mrga-media-video')!
    fireEvent.error(video)
    expect(onError).toHaveBeenCalledTimes(1)
  })
})
