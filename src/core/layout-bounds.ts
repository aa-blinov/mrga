export type ThreadStatus = 'empty' | 'loading' | 'ready' | 'error'

export interface LayoutInput {
  windowWidth: number
  windowHeight: number
  sidebarCollapsed: boolean
  splitRatio: number
  hasActiveThread: boolean
  threadStatus: ThreadStatus
  focusMode: boolean
  modernOverlayUrl: string | null
  shellOverlayOpen: boolean
  authRequired?: boolean
  topBarHeight?: number
  sidebarWidth?: number
  splitterWidth?: number
  detailHeaderHeight?: number
}

export interface ViewRect {
  x: number
  y: number
  width: number
  height: number
  visible: boolean
}

export interface LayoutOutput {
  feed: ViewRect
  thread: ViewRect
  modern: ViewRect
  splitterX: number
  splitterVisible: boolean
  isNarrow: boolean
  sidebarActualWidth: number
  detailHeaderRect: ViewRect
}

export const DEFAULT_TOP_BAR_HEIGHT = 44
export const DEFAULT_SIDEBAR_WIDTH = 228
export const DEFAULT_SPLITTER_WIDTH = 6
export const DEFAULT_DETAIL_HEADER_HEIGHT = 40
export const NARROW_BREAKPOINT = 920
export const MIN_SPLIT_RATIO = 0.26
export const MAX_SPLIT_RATIO = 0.65
export const MIN_PANE_WIDTH = 280

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function hiddenRect(): ViewRect {
  return { x: 0, y: 0, width: 0, height: 0, visible: false }
}

export function computeLayoutBounds(input: LayoutInput): LayoutOutput {
  const topBarHeight = input.topBarHeight ?? DEFAULT_TOP_BAR_HEIGHT
  const sidebarWidth = input.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH
  const splitterWidth = input.splitterWidth ?? DEFAULT_SPLITTER_WIDTH
  const detailHeaderHeight = input.detailHeaderHeight ?? DEFAULT_DETAIL_HEADER_HEIGHT

  const sidebarActualWidth = input.sidebarCollapsed ? 0 : sidebarWidth
  const contentX = sidebarActualWidth
  const contentY = topBarHeight
  const contentWidth = Math.max(0, input.windowWidth - sidebarActualWidth)
  const contentHeight = Math.max(0, input.windowHeight - topBarHeight)
  const isNarrow = input.windowWidth < NARROW_BREAKPOINT

  if (input.shellOverlayOpen) {
    return {
      feed: hiddenRect(),
      thread: hiddenRect(),
      modern: hiddenRect(),
      splitterX: 0,
      splitterVisible: false,
      isNarrow,
      sidebarActualWidth,
      detailHeaderRect: hiddenRect()
    }
  }

  if (input.modernOverlayUrl) {
    return {
      feed: hiddenRect(),
      thread: hiddenRect(),
      modern: {
        x: contentX,
        y: contentY,
        width: contentWidth,
        height: contentHeight,
        visible: true
      },
      splitterX: 0,
      splitterVisible: false,
      isNarrow,
      sidebarActualWidth,
      detailHeaderRect: hiddenRect()
    }
  }

  if (input.authRequired) {
    return {
      feed: hiddenRect(),
      thread: hiddenRect(),
      modern: hiddenRect(),
      splitterX: 0,
      splitterVisible: false,
      isNarrow,
      sidebarActualWidth,
      detailHeaderRect: hiddenRect()
    }
  }

  const threadReady = input.hasActiveThread && input.threadStatus === 'ready'
  const threadHeight = Math.max(0, contentHeight - detailHeaderHeight)

  if (isNarrow) {
    if (threadReady) {
      return {
        feed: hiddenRect(),
        thread: {
          x: contentX,
          y: contentY + detailHeaderHeight,
          width: contentWidth,
          height: threadHeight,
          visible: true
        },
        modern: hiddenRect(),
        splitterX: 0,
        splitterVisible: false,
        isNarrow,
        sidebarActualWidth,
        detailHeaderRect: {
          x: contentX,
          y: contentY,
          width: contentWidth,
          height: detailHeaderHeight,
          visible: true
        }
      }
    }

    return {
      feed: {
        x: contentX,
        y: contentY,
        width: contentWidth,
        height: contentHeight,
        visible: true
      },
      thread: hiddenRect(),
      modern: hiddenRect(),
      splitterX: 0,
      splitterVisible: false,
      isNarrow,
      sidebarActualWidth,
      detailHeaderRect: hiddenRect()
    }
  }

  if (input.focusMode && input.hasActiveThread) {
    return {
      feed: hiddenRect(),
      thread: {
        x: contentX,
        y: contentY + detailHeaderHeight,
        width: contentWidth,
        height: threadHeight,
        visible: threadReady
      },
      modern: hiddenRect(),
      splitterX: 0,
      splitterVisible: false,
      isNarrow,
      sidebarActualWidth,
      detailHeaderRect: {
        x: contentX,
        y: contentY,
        width: contentWidth,
        height: detailHeaderHeight,
        visible: true
      }
    }
  }

  const usableWidth = Math.max(0, contentWidth - splitterWidth)
  const clampedRatio = clamp(input.splitRatio, MIN_SPLIT_RATIO, MAX_SPLIT_RATIO)
  const rawFeedWidth = Math.floor(usableWidth * clampedRatio)
  const minFeed = Math.min(MIN_PANE_WIDTH, usableWidth)
  const maxFeed = Math.max(minFeed, usableWidth - MIN_PANE_WIDTH)
  const feedWidth = clamp(rawFeedWidth, minFeed, maxFeed)
  const threadWidth = Math.max(0, usableWidth - feedWidth)
  const splitterX = contentX + feedWidth
  const threadX = splitterX + splitterWidth

  return {
    feed: {
      x: contentX,
      y: contentY,
      width: feedWidth,
      height: contentHeight,
      visible: true
    },
    thread: {
      x: threadX,
      y: contentY + detailHeaderHeight,
      width: threadWidth,
      height: threadHeight,
      visible: threadReady
    },
    modern: hiddenRect(),
    splitterX,
    splitterVisible: true,
    isNarrow,
    sidebarActualWidth,
    detailHeaderRect: {
      x: threadX,
      y: contentY,
      width: threadWidth,
      height: detailHeaderHeight,
      visible: true
    }
  }
}
