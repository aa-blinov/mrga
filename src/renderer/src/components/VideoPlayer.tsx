import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { resolveShortcutKey } from '@core/keyboard-layout'
import {
  IconExitFullscreen,
  IconFullscreen,
  IconPause,
  IconPlay,
  IconVolume,
  IconVolumeOff
} from './Icons'

export interface VideoPlayerProps {
  src: string
  audioUrls?: string[]
  poster?: string
  initialMuted?: boolean
  globalMuted?: boolean
  audioDisabled?: boolean
  loop?: boolean
  autoPlay?: boolean
  pausedExternally?: boolean
  quality?: 'HD' | 'SD'
  canToggleQuality?: boolean
  onToggleQuality?: () => void
  onError?: () => void
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2, 0.5]

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const paddedSecs = String(secs).padStart(2, '0')
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${paddedSecs}`
  }
  return `${mins}:${paddedSecs}`
}

export const VideoPlayer = memo(function VideoPlayer({
  src,
  audioUrls,
  poster,
  initialMuted = false,
  globalMuted = false,
  audioDisabled = false,
  loop = true,
  autoPlay = true,
  pausedExternally = false,
  quality,
  canToggleQuality = false,
  onToggleQuality,
  onError
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const hideTimerRef = useRef<number | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const prevSrcRef = useRef(src)
  const prevGlobalMutedRef = useRef(globalMuted)
  const autoPausedRef = useRef(false)
  const lastTimeUpdateRef = useRef(-1)
  const [docHidden, setDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  )
  const [inView, setInView] = useState(true)
  const [audioIdx, setAudioIdx] = useState(0)
  const [audioFailed, setAudioFailed] = useState(false)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [muted, setMuted] = useState(audioDisabled || globalMuted ? true : initialMuted)
  const [volume, setVolume] = useState(1)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [hoveringControls, setHoveringControls] = useState(false)
  const [mediaReady, setMediaReady] = useState(false)

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const revealControls = useCallback(() => {
    setControlsVisible(true)
    clearHideTimer()
    if (playing && !hoveringControls) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false)
      }, 2200)
    }
  }, [clearHideTimer, hoveringControls, playing])

  useEffect(() => {
    return () => clearHideTimer()
  }, [clearHideTimer])

  useEffect(() => {
    if (!playing || hoveringControls) {
      clearHideTimer()
      setControlsVisible(true)
      return
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false)
    }, 2200)
    return () => clearHideTimer()
  }, [clearHideTimer, hoveringControls, playing])

  const audioUrlsKey = audioUrls?.join('|') ?? ''
  const activeAudioUrl =
    !audioDisabled && audioUrls && audioUrls.length > 0 && !audioFailed
      ? audioUrls[audioIdx]
      : undefined
  const effectiveAudioDisabled =
    audioDisabled || (Boolean(audioUrls && audioUrls.length > 0) && audioFailed)

  useEffect(() => {
    setAudioIdx(0)
    setAudioFailed(false)
  }, [src, audioUrlsKey])

  useEffect(() => {
    if (effectiveAudioDisabled) setMuted(true)
  }, [effectiveAudioDisabled])

  useEffect(() => {
    if (prevGlobalMutedRef.current === globalMuted) return
    prevGlobalMutedRef.current = globalMuted
    if (globalMuted) {
      setMuted(true)
    } else {
      setMuted(effectiveAudioDisabled ? true : initialMuted)
    }
  }, [effectiveAudioDisabled, globalMuted, initialMuted])

  useEffect(() => {
    if (prevSrcRef.current !== src) {
      setMediaReady(false)
      lastTimeUpdateRef.current = -1
      if (globalMuted) {
        setMuted(true)
      }
      prevSrcRef.current = src
    }
  }, [globalMuted, src])

  useEffect(() => {
    const onVisibilityChange = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) setInView(entry.isIntersecting)
      },
      { threshold: 0.15 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const shouldSuspend = pausedExternally || docHidden || !inView

  const syncAudioToVideo = useCallback(
    (forcePlay = false) => {
      const video = videoRef.current
      const audio = audioRef.current
      if (!video || !audio || !activeAudioUrl) return
      audio.muted = effectiveAudioDisabled ? true : muted
      audio.volume = volume
      audio.playbackRate = playbackRate
      if (Math.abs(audio.currentTime - video.currentTime) > 0.25) {
        try {
          audio.currentTime = video.currentTime
        } catch {
          // Ignore seek errors before audio metadata is ready
        }
      }
      if ((forcePlay || !video.paused) && !shouldSuspend) {
        audio.play()?.catch?.(() => undefined)
      } else {
        audio.pause()
      }
    },
    [activeAudioUrl, effectiveAudioDisabled, muted, playbackRate, shouldSuspend, volume]
  )

  useEffect(() => {
    const video = videoRef.current
    const audio = audioRef.current
    if (!video) return
    if (shouldSuspend) {
      if (!video.paused) {
        autoPausedRef.current = true
        video.pause()
      }
      audio?.pause()
    } else if (autoPausedRef.current) {
      autoPausedRef.current = false
      video.play()?.catch?.(() => undefined)
      if (audio && activeAudioUrl) {
        audio.play()?.catch?.(() => undefined)
      }
    }
  }, [activeAudioUrl, shouldSuspend])

  // Restore src on mount/remount so React StrictMode double-effect cycles do not leave
  // the video element permanently stripped of its source after the simulated cleanup.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (video.getAttribute('src') !== src) {
      video.setAttribute('src', src)
      video.load()
    }
    if (video.readyState >= 2) {
      setMediaReady(true)
    }
    if (autoPlay && !shouldSuspend && video.paused) {
      const playPromise = video.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (!video.muted && !effectiveAudioDisabled) {
            video.muted = true
            setMuted(true)
            video.play()?.catch?.(() => undefined)
          }
        })
      }
    }
    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [src])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !activeAudioUrl) return
    if (audio.getAttribute('src') !== activeAudioUrl) {
      audio.setAttribute('src', activeAudioUrl)
      audio.load()
    }
    const video = videoRef.current
    if (video && !video.paused && !shouldSuspend) {
      try {
        audio.currentTime = video.currentTime
      } catch {
        // Ignore seek before metadata
      }
      audio.play()?.catch?.(() => undefined)
    }
    return () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [activeAudioUrl])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = effectiveAudioDisabled ? true : muted
    video.volume = volume
    video.playbackRate = playbackRate
    const audio = audioRef.current
    if (audio && activeAudioUrl) {
      audio.muted = effectiveAudioDisabled ? true : muted
      audio.volume = volume
      audio.playbackRate = playbackRate
    }
  }, [activeAudioUrl, effectiveAudioDisabled, muted, playbackRate, src, volume])

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    if (!isFullscreen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (document.fullscreenElement === containerRef.current) {
          document.exitFullscreen?.().catch?.(() => undefined)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isFullscreen])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    autoPausedRef.current = false
    if (video.paused || !playing) {
      video.play()?.catch?.(() => undefined)
    } else {
      video.pause()
    }
    revealControls()
  }, [playing, revealControls])

  const toggleMute = useCallback(() => {
    if (effectiveAudioDisabled) return
    setMuted((prev) => {
      const next = !prev
      if (!next && volume === 0) setVolume(0.8)
      return next
    })
    revealControls()
  }, [effectiveAudioDisabled, revealControls, volume])

  const cycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_OPTIONS.indexOf(prev)
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]
    })
    revealControls()
  }, [revealControls])

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch?.(() => undefined)
    } else {
      el.requestFullscreen?.().catch?.(() => undefined)
    }
    revealControls()
  }, [revealControls])

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.target.value)
    if (!Number.isFinite(next)) return
    setCurrentTime(next)
    if (videoRef.current) {
      videoRef.current.currentTime = next
    }
    if (audioRef.current && activeAudioUrl) {
      try {
        audioRef.current.currentTime = next
      } catch {
        // Ignore seek before metadata
      }
    }
    revealControls()
  }

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.target.value)
    if (!Number.isFinite(next)) return
    setVolume(next)
    setMuted(next === 0)
    revealControls()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    if (target?.tagName === 'INPUT') return
    const key = resolveShortcutKey(event)

    if (key === ' ') {
      event.preventDefault()
      togglePlay()
    } else if (key === 'm') {
      event.preventDefault()
      toggleMute()
    } else if (key === 'f') {
      event.preventDefault()
      toggleFullscreen()
    } else if (key === 'ArrowLeft') {
      event.preventDefault()
      if (videoRef.current) {
        const next = Math.max(0, videoRef.current.currentTime - 5)
        videoRef.current.currentTime = next
        if (audioRef.current && activeAudioUrl) {
          try {
            audioRef.current.currentTime = next
          } catch {
            // Ignore seek before metadata
          }
        }
        setCurrentTime(next)
      }
      revealControls()
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (videoRef.current) {
        const max = duration || videoRef.current.duration || 0
        const next = max > 0 ? Math.min(max, videoRef.current.currentTime + 5) : videoRef.current.currentTime + 5
        videoRef.current.currentTime = next
        if (audioRef.current && activeAudioUrl) {
          try {
            audioRef.current.currentTime = next
          } catch {
            // Ignore seek before metadata
          }
        }
        setCurrentTime(next)
      }
      revealControls()
    }
  }

  const handleQualityClick = () => {
    const video = videoRef.current
    if (video && video.currentTime > 0) {
      pendingSeekRef.current = video.currentTime
      autoPausedRef.current = !video.paused
    }
    onToggleQuality?.()
    revealControls()
  }

  const playedPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0
  const showOverlay = controlsVisible || !playing

  return (
    <div
      ref={containerRef}
      className={`mrga-player${playing ? ' is-playing' : ''}${isFullscreen ? ' is-fullscreen' : ''}`}
      tabIndex={0}
      onPointerMove={revealControls}
      onPointerLeave={() => {
        if (playing) setControlsVisible(false)
      }}
      onKeyDown={handleKeyDown}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        loop={loop}
        autoPlay={autoPlay && !shouldSuspend}
        preload="metadata"
        playsInline
        muted={effectiveAudioDisabled ? true : muted}
        className={`mrga-media-video${mediaReady || Boolean(poster) ? ' is-loaded' : ''}`}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true)
          syncAudioToVideo(true)
        }}
        onPlaying={() => {
          setMediaReady(true)
          setPlaying(true)
          syncAudioToVideo(true)
        }}
        onPause={() => {
          setPlaying(false)
          audioRef.current?.pause()
        }}
        onWaiting={() => {
          audioRef.current?.pause()
        }}
        onSeeked={() => {
          if (videoRef.current && audioRef.current && activeAudioUrl) {
            try {
              audioRef.current.currentTime = videoRef.current.currentTime
            } catch {
              // Ignore seek before metadata
            }
          }
        }}
        onEnded={() => {
          audioRef.current?.pause()
        }}
        onLoadedData={() => setMediaReady(true)}
        onCanPlay={() => setMediaReady(true)}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget
          if (Number.isFinite(video.duration)) setDuration(video.duration)
          if (pendingSeekRef.current !== null) {
            const targetTime = pendingSeekRef.current
            pendingSeekRef.current = null
            if (!video.duration || targetTime < video.duration) {
              video.currentTime = targetTime
              setCurrentTime(targetTime)
              lastTimeUpdateRef.current = targetTime
            }
          }
          if (autoPlay && !shouldSuspend && pendingSeekRef.current === null) {
            video.muted = effectiveAudioDisabled ? true : muted
            video.playbackRate = playbackRate
          }
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget
          const hasDuration = Number.isFinite(video.duration) && video.duration > 0
          const nearEnd = hasDuration && video.duration - video.currentTime < 0.25
          if (
            lastTimeUpdateRef.current < 0 ||
            Math.abs(video.currentTime - lastTimeUpdateRef.current) >= 0.25 ||
            nearEnd
          ) {
            lastTimeUpdateRef.current = video.currentTime
            setCurrentTime(video.currentTime)
          }
          if (hasDuration) {
            setDuration((prev) => (prev === video.duration ? prev : video.duration))
          }
          if (video.buffered && video.buffered.length > 0) {
            const nextBuf = video.buffered.end(video.buffered.length - 1)
            setBufferedEnd((prev) => (Math.abs(prev - nextBuf) >= 0.5 ? nextBuf : prev))
          }
          const audio = audioRef.current
          if (audio && activeAudioUrl && !video.paused && !shouldSuspend) {
            if (audio.paused) {
              syncAudioToVideo(true)
            } else if (Math.abs(audio.currentTime - video.currentTime) > 0.3) {
              try {
                audio.currentTime = video.currentTime
              } catch {
                // Ignore sync drift errors before audio metadata is loaded
              }
            }
          }
        }}
        onProgress={(event) => {
          const video = event.currentTarget
          if (video.buffered && video.buffered.length > 0) {
            const nextBuf = video.buffered.end(video.buffered.length - 1)
            setBufferedEnd((prev) => (Math.abs(prev - nextBuf) >= 0.5 ? nextBuf : prev))
          }
        }}
        onError={(event) => {
          if (!event.currentTarget.getAttribute('src')) return
          onError?.()
        }}
      />

      {activeAudioUrl && (
        <audio
          ref={audioRef}
          src={activeAudioUrl}
          loop={loop}
          preload="metadata"
          muted={effectiveAudioDisabled ? true : muted}
          onLoadedMetadata={() => {
            syncAudioToVideo(false)
          }}
          onError={(event) => {
            if (!event.currentTarget.getAttribute('src')) return
            if (audioUrls && audioIdx + 1 < audioUrls.length) {
              setAudioIdx((idx) => idx + 1)
            } else {
              setAudioFailed(true)
            }
          }}
        />
      )}

      {!playing && (
        <button
          type="button"
          className="mrga-player-center-btn"
          aria-label="Play video"
          onClick={togglePlay}
        >
          <IconPlay width={22} height={22} />
        </button>
      )}

      <div
        className={`mrga-player-controls${showOverlay ? ' is-visible' : ''}`}
        onPointerEnter={() => {
          setHoveringControls(true)
          clearHideTimer()
          setControlsVisible(true)
        }}
        onPointerLeave={() => {
          setHoveringControls(false)
        }}
      >
        <div className="mrga-player-scrubber">
          <div className="mrga-player-track">
            <div className="mrga-player-buffered" style={{ width: `${bufferedPct}%` }} />
            <div className="mrga-player-played" style={{ width: `${playedPct}%` }} />
            <div className="mrga-player-thumb" style={{ left: `${playedPct}%` }} />
          </div>
          <input
            type="range"
            className="mrga-player-seek-input"
            aria-label="Seek video"
            min={0}
            max={duration > 0 ? duration : 0}
            step={0.1}
            value={Math.min(currentTime, duration > 0 ? duration : currentTime)}
            onChange={handleSeek}
          />
        </div>

        <div className="mrga-player-bar">
          <div className="mrga-player-bar-left">
            <button
              type="button"
              className="mrga-player-btn"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={togglePlay}
            >
              {playing ? <IconPause width={15} height={15} /> : <IconPlay width={15} height={15} />}
            </button>
            <span className="mrga-player-time">
              {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
            </span>
          </div>

          <div className="mrga-player-bar-right">
            <div className="mrga-player-volume">
              <button
                type="button"
                className="mrga-player-btn"
                disabled={effectiveAudioDisabled}
                title={effectiveAudioDisabled ? 'No audio track' : muted ? 'Unmute' : 'Mute'}
                aria-label={effectiveAudioDisabled ? 'No audio track' : muted ? 'Unmute' : 'Mute'}
                onClick={toggleMute}
              >
                {effectiveAudioDisabled || muted || volume === 0 ? (
                  <IconVolumeOff width={15} height={15} />
                ) : (
                  <IconVolume width={15} height={15} />
                )}
              </button>
              {!effectiveAudioDisabled && (
                <input
                  type="range"
                  className="mrga-player-volume-range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={handleVolumeChange}
                />
              )}
            </div>

            <button
              type="button"
              className="mrga-player-pill"
              aria-label="Playback speed"
              title="Playback speed"
              onClick={cycleSpeed}
            >
              {playbackRate}x
            </button>

            {canToggleQuality && quality && onToggleQuality && (
              <button
                type="button"
                className="mrga-player-pill"
                aria-label="Switch quality"
                title="Switch video quality"
                onClick={handleQualityClick}
              >
                {quality}
              </button>
            )}

            <button
              type="button"
              className="mrga-player-btn"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              onClick={toggleFullscreen}
            >
              {isFullscreen ? (
                <IconExitFullscreen width={15} height={15} />
              ) : (
                <IconFullscreen width={15} height={15} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
})
