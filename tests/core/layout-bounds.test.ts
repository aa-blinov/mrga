import { describe, expect, it } from 'vitest'
import {
  computeInitialWindowSize,
  computeLayoutBounds,
  computeResponsiveSidebarWidth,
  type LayoutInput
} from '@core/layout-bounds'

function baseInput(overrides: Partial<LayoutInput> = {}): LayoutInput {
  return {
    windowWidth: 1400,
    windowHeight: 900,
    sidebarCollapsed: false,
    splitRatio: 0.42,
    hasActiveThread: true,
    threadStatus: 'ready',
    focusMode: false,
    modernOverlayUrl: null,
    shellOverlayOpen: false,
    ...overrides
  }
}

describe('layout-bounds', () => {
  it('computes 3-column split-pane geometry with ready thread', () => {
    const out = computeLayoutBounds(baseInput())
    // contentWidth = 1400 - 228 = 1172; usable = 1172 - 6 = 1166; feed = floor(1166 * 0.42) = 489
    expect(out.isNarrow).toBe(false)
    expect(out.sidebarActualWidth).toBe(228)
    expect(out.splitterVisible).toBe(true)
    expect(out.feed).toEqual({ x: 228, y: 44, width: 489, height: 856, visible: true })
    expect(out.splitterX).toBe(228 + 489)
    expect(out.detailHeaderRect).toEqual({ x: 723, y: 44, width: 677, height: 40, visible: true })
    expect(out.thread).toEqual({ x: 723, y: 84, width: 677, height: 816, visible: true })
    expect(out.modern.visible).toBe(false)
  })

  it('hides thread WebContentsView when threadStatus is empty, loading, or error', () => {
    for (const status of ['empty', 'loading', 'error'] as const) {
      const out = computeLayoutBounds(
        baseInput({ hasActiveThread: status !== 'empty', threadStatus: status })
      )
      expect(out.feed.visible).toBe(true)
      expect(out.thread.visible).toBe(false)
      expect(out.detailHeaderRect.visible).toBe(true)
    }
  })

  it('clamps splitRatio to [0.26, 0.65] and keeps minimum pane widths of 280px', () => {
    const tooSmall = computeLayoutBounds(baseInput({ splitRatio: 0.05 }))
    expect(tooSmall.feed.width).toBeGreaterThanOrEqual(280)
    expect(tooSmall.feed.width).toBe(Math.floor((1400 - 228 - 6) * 0.26))

    const tooLarge = computeLayoutBounds(baseInput({ splitRatio: 0.95 }))
    expect(tooLarge.thread.width).toBeGreaterThanOrEqual(280)
    expect(tooLarge.feed.width).toBe(Math.floor((1400 - 228 - 6) * 0.65))

    const tightWide = computeLayoutBounds(baseInput({ windowWidth: 920, splitRatio: 0.26 }))
    // contentWidth = 920 - 228 = 692; usable = 686 -> min 280px per pane
    expect(tightWide.feed.width).toBeGreaterThanOrEqual(280)
    expect(tightWide.thread.width).toBeGreaterThanOrEqual(280)
  })

  it('collapses sidebar to 0 width', () => {
    const out = computeLayoutBounds(baseInput({ sidebarCollapsed: true }))
    expect(out.sidebarActualWidth).toBe(0)
    expect(out.feed.x).toBe(0)
  })

  it('expands thread across content area in focusMode', () => {
    const out = computeLayoutBounds(baseInput({ focusMode: true }))
    expect(out.feed.visible).toBe(false)
    expect(out.splitterVisible).toBe(false)
    expect(out.detailHeaderRect).toEqual({ x: 228, y: 44, width: 1172, height: 40, visible: true })
    expect(out.thread).toEqual({ x: 228, y: 84, width: 1172, height: 816, visible: true })
  })

  it('switches to single-pane toggle on narrow viewports (< 920px)', () => {
    const showingFeed = computeLayoutBounds(
      baseInput({ windowWidth: 800, hasActiveThread: false, threadStatus: 'empty' })
    )
    expect(showingFeed.isNarrow).toBe(true)
    expect(showingFeed.splitterVisible).toBe(false)
    expect(showingFeed.feed).toEqual({ x: 228, y: 44, width: 572, height: 856, visible: true })
    expect(showingFeed.thread.visible).toBe(false)
    expect(showingFeed.detailHeaderRect.visible).toBe(false)

    const showingThread = computeLayoutBounds(
      baseInput({ windowWidth: 800, hasActiveThread: true, threadStatus: 'ready' })
    )
    expect(showingThread.isNarrow).toBe(true)
    expect(showingThread.feed.visible).toBe(false)
    expect(showingThread.thread).toEqual({ x: 228, y: 84, width: 572, height: 816, visible: true })
    expect(showingThread.detailHeaderRect.visible).toBe(true)
  })

  it('hides all views when shellOverlayOpen is true', () => {
    const out = computeLayoutBounds(
      baseInput({ shellOverlayOpen: true, modernOverlayUrl: 'https://www.reddit.com/chat' })
    )
    expect(out.feed.visible).toBe(false)
    expect(out.thread.visible).toBe(false)
    expect(out.modern.visible).toBe(false)
  })

  it('shows modern view filling content area when modernOverlayUrl is set', () => {
    const out = computeLayoutBounds(baseInput({ modernOverlayUrl: 'https://www.reddit.com/chat' }))
    expect(out.feed.visible).toBe(false)
    expect(out.thread.visible).toBe(false)
    expect(out.splitterVisible).toBe(false)
    expect(out.modern).toEqual({ x: 228, y: 44, width: 1172, height: 856, visible: true })
  })

  it('hides all native views when authRequired is true and no modernOverlayUrl is open', () => {
    const out = computeLayoutBounds(baseInput({ authRequired: true, modernOverlayUrl: null }))
    expect(out.feed.visible).toBe(false)
    expect(out.thread.visible).toBe(false)
    expect(out.modern.visible).toBe(false)
    expect(out.splitterVisible).toBe(false)
    expect(out.detailHeaderRect.visible).toBe(false)
  })

  it('shows modern view when authRequired is true and sign-in overlay is active', () => {
    const out = computeLayoutBounds(
      baseInput({ authRequired: true, modernOverlayUrl: 'https://www.reddit.com/login/' })
    )
    expect(out.feed.visible).toBe(false)
    expect(out.thread.visible).toBe(false)
    expect(out.modern).toEqual({ x: 228, y: 44, width: 1172, height: 856, visible: true })
  })

  it('computes initial window sizes that never exceed workArea across HD, Full HD, 2K, and 4K', () => {
    const macHd = computeInitialWindowSize(1280, 775)
    expect(macHd.width).toBeLessThanOrEqual(1280)
    expect(macHd.height).toBeLessThanOrEqual(775)
    expect(macHd.width).toBeGreaterThanOrEqual(1024)

    const hd768 = computeInitialWindowSize(1366, 728)
    expect(hd768.width).toBeLessThanOrEqual(1366)
    expect(hd768.height).toBeLessThanOrEqual(728)

    const fullHd = computeInitialWindowSize(1920, 1040)
    expect(fullHd.width).toBeGreaterThanOrEqual(1440)
    expect(fullHd.width).toBeLessThanOrEqual(1920)
    expect(fullHd.height).toBeLessThanOrEqual(1040)

    const qhd = computeInitialWindowSize(2560, 1400)
    expect(qhd.width).toBeLessThanOrEqual(1960)
    expect(qhd.height).toBeLessThanOrEqual(1220)

    const uhd = computeInitialWindowSize(3840, 2120)
    expect(uhd).toEqual({ width: 1960, height: 1220 })

    const tiny = computeInitialWindowSize(640, 480)
    expect(tiny).toEqual({ width: 640, height: 480 })
  })

  it('computes responsive sidebar width matching CSS breakpoints at HD, 2K, and 4K', () => {
    expect(computeResponsiveSidebarWidth(1280, 800)).toBe(228)
    expect(computeResponsiveSidebarWidth(1920, 1080)).toBe(228)
    expect(computeResponsiveSidebarWidth(2560, 1440)).toBe(256)
    expect(computeResponsiveSidebarWidth(3840, 2160)).toBe(292)
    expect(computeResponsiveSidebarWidth(2560, 1080)).toBe(228)
  })
})
