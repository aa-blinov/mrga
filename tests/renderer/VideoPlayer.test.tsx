import { StrictMode } from 'react'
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

  it('uses preload=metadata, pauses on pausedExternally/visibilitychange without overriding manual pause, and tears down decoder on unmount', async () => {
    const loadMock = vi.fn()
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadMock
    })

    const { container, rerender, unmount } = render(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" autoPlay={false} pausedExternally={false} />
    )
    const video = container.querySelector('video.mrga-media-video') as HTMLVideoElement
    expect(video).toHaveAttribute('preload', 'metadata')

    const playMock = vi.mocked(HTMLMediaElement.prototype.play)
    const pauseMock = vi.mocked(HTMLMediaElement.prototype.pause)

    // Start playing manually
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await vi.waitFor(() => expect(playMock).toHaveBeenCalledTimes(1))

    // External pause (e.g. modal opened) pauses and resumes when cleared
    rerender(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" autoPlay={false} pausedExternally={true} />
    )
    expect(pauseMock).toHaveBeenCalledTimes(1)
    expect(video.paused).toBe(true)

    rerender(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" autoPlay={false} pausedExternally={false} />
    )
    await vi.waitFor(() => expect(playMock).toHaveBeenCalledTimes(2))

    // Document hidden pauses and resumes when visible again
    const origHidden = Object.getOwnPropertyDescriptor(document, 'hidden')
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    fireEvent(document, new Event('visibilitychange'))
    expect(video.paused).toBe(true)

    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    fireEvent(document, new Event('visibilitychange'))
    await vi.waitFor(() => expect(playMock).toHaveBeenCalledTimes(3))

    // Manual pause is NOT overridden when pausedExternally toggles off
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(video.paused).toBe(true)
    const playCallsAfterManualPause = playMock.mock.calls.length

    rerender(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" autoPlay={false} pausedExternally={true} />
    )
    rerender(
      <VideoPlayer src="https://media.redgifs.com/Clip-hd.mp4" autoPlay={false} pausedExternally={false} />
    )
    expect(playMock).toHaveBeenCalledTimes(playCallsAfterManualPause)

    if (origHidden) Object.defineProperty(document, 'hidden', origHidden)

    // Unmount explicitly releases decoder buffer
    unmount()
    expect(video.hasAttribute('src')).toBe(false)
    expect(loadMock).toHaveBeenCalledTimes(1)
  })

  it('keeps video src intact under React StrictMode double-effect cycle', () => {
    const loadMock = vi.fn()
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadMock
    })

    const { container } = render(
      <StrictMode>
        <VideoPlayer
          src="https://v.redd.it/k1vpud15vtai1/CMAF_720.mp4?source=fallback"
          autoPlay={false}
        />
      </StrictMode>
    )
    const video = container.querySelector('video.mrga-media-video') as HTMLVideoElement
    expect(video).toHaveAttribute(
      'src',
      'https://v.redd.it/k1vpud15vtai1/CMAF_720.mp4?source=fallback'
    )
  })

  it('renders synchronized companion audio track and cascades fallback URLs on error', async () => {
    const loadMock = vi.fn()
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadMock
    })

    const { container } = render(
      <VideoPlayer
        src="https://v.redd.it/k1vpud15vtai1/CMAF_720.mp4?source=fallback"
        audioUrls={[
          'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_128.mp4',
          'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_64.mp4'
        ]}
        autoPlay={false}
      />
    )
    const audio = container.querySelector('audio') as HTMLAudioElement
    expect(audio).not.toBeNull()
    expect(audio).toHaveAttribute('src', 'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_128.mp4')

    fireEvent.error(audio)
    expect(container.querySelector('audio')).toHaveAttribute(
      'src',
      'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_64.mp4'
    )

    fireEvent.error(container.querySelector('audio')!)
    expect(container.querySelector('audio')).toBeNull()
    expect(screen.getByRole('button', { name: 'No audio track' })).toBeDisabled()
  })

  it('respects globalMuted across video switches, live toggling, and local per-video unmute', async () => {
    const loadMock = vi.fn()
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadMock
    })

    const { container, rerender } = render(
      <VideoPlayer
        src="https://v.redd.it/clip1/CMAF_720.mp4"
        audioUrls={['https://v.redd.it/clip1/CMAF_AUDIO_128.mp4']}
        globalMuted={true}
        autoPlay={false}
      />
    )
    const video = container.querySelector('video.mrga-media-video') as HTMLVideoElement
    const audio = container.querySelector('audio') as HTMLAudioElement
    expect(video.muted).toBe(true)
    expect(audio.muted).toBe(true)

    // User can locally unmute one clip
    fireEvent.click(screen.getByRole('button', { name: 'Unmute' }))
    expect(video.muted).toBe(false)
    expect(audio.muted).toBe(false)

    // Opening a new video while global silent mode is still ON starts muted again
    rerender(
      <VideoPlayer
        src="https://v.redd.it/clip2/CMAF_720.mp4"
        audioUrls={['https://v.redd.it/clip2/CMAF_AUDIO_128.mp4']}
        globalMuted={true}
        autoPlay={false}
      />
    )
    expect(video.muted).toBe(true)
    expect(audio.muted).toBe(true)

    // Toggling global silent mode OFF unmutes the active clip immediately
    rerender(
      <VideoPlayer
        src="https://v.redd.it/clip2/CMAF_720.mp4"
        audioUrls={['https://v.redd.it/clip2/CMAF_AUDIO_128.mp4']}
        globalMuted={false}
        autoPlay={false}
      />
    )
    expect(video.muted).toBe(false)
    expect(audio.muted).toBe(false)

    // Toggling global silent mode ON mutes the active clip immediately
    rerender(
      <VideoPlayer
        src="https://v.redd.it/clip2/CMAF_720.mp4"
        audioUrls={['https://v.redd.it/clip2/CMAF_AUDIO_128.mp4']}
        globalMuted={true}
        autoPlay={false}
      />
    )
    expect(video.muted).toBe(true)
    expect(audio.muted).toBe(true)
  })

  it('supports Russian keyboard layout for mute shortcut (KeyM / ь)', () => {
    const loadMock = vi.fn()
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadMock
    })

    const { container } = render(
      <VideoPlayer src="https://v.redd.it/clip-ru/CMAF_720.mp4" autoPlay={false} />
    )
    const stage = container.querySelector('.mrga-player') as HTMLDivElement
    const video = container.querySelector('video.mrga-media-video') as HTMLVideoElement
    expect(video.muted).toBe(false)

    fireEvent.keyDown(stage, { key: 'ь', code: 'KeyM' })
    expect(video.muted).toBe(true)
    fireEvent.keyDown(stage, { key: 'ь', code: 'KeyM' })
    expect(video.muted).toBe(false)
  })
})
