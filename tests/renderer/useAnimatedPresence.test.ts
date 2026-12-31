import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAnimatedPresence } from '@renderer/hooks/useAnimatedPresence'

describe('useAnimatedPresence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts unmounted when open is false', () => {
    const { result } = renderHook(({ open }) => useAnimatedPresence(open, 160), {
      initialProps: { open: false }
    })
    expect(result.current).toEqual({ mounted: false, state: 'closed' })
  })

  it('mounts immediately as open when toggled true', () => {
    const { result, rerender } = renderHook(({ open }) => useAnimatedPresence(open, 160), {
      initialProps: { open: false }
    })

    rerender({ open: true })
    expect(result.current).toEqual({ mounted: true, state: 'open' })
  })

  it('keeps element mounted in closing state for durationMs before unmounting', () => {
    const { result, rerender } = renderHook(({ open }) => useAnimatedPresence(open, 160), {
      initialProps: { open: true }
    })

    rerender({ open: false })
    expect(result.current).toEqual({ mounted: true, state: 'closing' })

    act(() => {
      vi.advanceTimersByTime(159)
    })
    expect(result.current).toEqual({ mounted: true, state: 'closing' })

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toEqual({ mounted: false, state: 'closed' })
  })

  it('cancels pending unmount when reopened before duration elapses', () => {
    const { result, rerender } = renderHook(({ open }) => useAnimatedPresence(open, 160), {
      initialProps: { open: true }
    })

    rerender({ open: false })
    act(() => {
      vi.advanceTimersByTime(80)
    })
    rerender({ open: true })
    expect(result.current).toEqual({ mounted: true, state: 'open' })

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current).toEqual({ mounted: true, state: 'open' })
  })
})
