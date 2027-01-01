import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

function base(props: IconProps): IconProps {
  return {
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...props
  }
}

export function IconSidebar(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <line x1="6" y1="2.5" x2="6" y2="13.5" />
    </svg>
  )
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="7" cy="7" r="4.25" />
      <line x1="10.2" y1="10.2" x2="13.5" y2="13.5" />
    </svg>
  )
}

export function IconSun(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="2.75" />
      <line x1="8" y1="1.75" x2="8" y2="3.25" />
      <line x1="8" y1="12.75" x2="8" y2="14.25" />
      <line x1="1.75" y1="8" x2="3.25" y2="8" />
      <line x1="12.75" y1="8" x2="14.25" y2="8" />
      <line x1="3.6" y1="3.6" x2="4.65" y2="4.65" />
      <line x1="11.35" y1="11.35" x2="12.4" y2="12.4" />
      <line x1="12.4" y1="3.6" x2="11.35" y2="4.65" />
      <line x1="4.65" y1="11.35" x2="3.6" y2="12.4" />
    </svg>
  )
}

export function IconMoon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12.75 9.6A5.25 5.25 0 0 1 6.4 3.25a5.25 5.25 0 1 0 6.35 6.35Z" />
    </svg>
  )
}

export function IconSettings(props: IconProps) {
  return (
    <svg
      {...base({
        viewBox: '0 0 24 24',
        strokeWidth: 1.9,
        ...props
      })}
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function IconKeyboard(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="1.75" y="4" width="12.5" height="8" rx="1.5" />
      <line x1="4.5" y1="6.75" x2="4.5" y2="6.75" />
      <line x1="7" y1="6.75" x2="7" y2="6.75" />
      <line x1="9.5" y1="6.75" x2="9.5" y2="6.75" />
      <line x1="11.5" y1="6.75" x2="11.5" y2="6.75" />
      <line x1="5" y1="9.5" x2="11" y2="9.5" />
    </svg>
  )
}

export function IconRefresh(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 8a5 5 0 1 1-1.46-3.54L13 6" />
      <polyline points="13 2.5 13 6 9.5 6" />
    </svg>
  )
}

export function IconHome(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.5 7.25 8 2.75l5.5 4.5" />
      <path d="M4 6.75V13h8V6.75" />
    </svg>
  )
}

export function IconPopular(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="2.5 11.5 6.25 7.75 9 10.25 13.5 4.75" />
      <polyline points="10.25 4.75 13.5 4.75 13.5 8" />
    </svg>
  )
}

export function IconList(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="3" y1="4.25" x2="13" y2="4.25" />
      <line x1="3" y1="8" x2="13" y2="8" />
      <line x1="3" y1="11.75" x2="13" y2="11.75" />
    </svg>
  )
}

export function IconBookmark(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 2.75h8v10.5L8 10.5l-4 2.75V2.75Z" />
    </svg>
  )
}

export function IconHistory(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="5.25" />
      <polyline points="8 5 8 8 10.25 9.5" />
    </svg>
  )
}

export function IconUpvote(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="3.5 9.5 8 5 12.5 9.5" />
      <line x1="8" y1="5" x2="8" y2="12.5" />
    </svg>
  )
}

export function IconInbox(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2" y="3.5" width="12" height="9" rx="1.5" />
      <polyline points="2.5 4.25 8 8.75 13.5 4.25" />
    </svg>
  )
}

export function IconPin(props: IconProps & { filled?: boolean }) {
  const { filled, ...rest } = props
  return (
    <svg {...base({ ...rest, fill: filled ? 'currentColor' : 'none' })}>
      <path d="M8 2.5 9.6 5.9l3.7.45-2.75 2.55.72 3.65L8 10.75l-3.27 1.8.72-3.65L2.7 6.35l3.7-.45L8 2.5Z" />
    </svg>
  )
}

export function IconClose(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="4" y1="4" x2="12" y2="12" />
      <line x1="12" y1="4" x2="4" y2="12" />
    </svg>
  )
}

export function IconExpand(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="10 2.75 13.25 2.75 13.25 6" />
      <polyline points="6 13.25 2.75 13.25 2.75 10" />
      <line x1="13" y1="3" x2="9.25" y2="6.75" />
      <line x1="3" y1="13" x2="6.75" y2="9.25" />
    </svg>
  )
}

export function IconExternal(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.5 3h3.5v3.5" />
      <line x1="13" y1="3" x2="7.5" y2="8.5" />
      <path d="M12 9.25V12.5a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1H6.75" />
    </svg>
  )
}

export function IconArrowLeft(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="13" y1="8" x2="3.5" y2="8" />
      <polyline points="7.25 4.25 3.5 8 7.25 11.75" />
    </svg>
  )
}

export function IconGlobe(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="5.5" />
      <ellipse cx="8" cy="8" rx="2.4" ry="5.5" />
      <line x1="2.5" y1="8" x2="13.5" y2="8" />
    </svg>
  )
}

export function IconLayers(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polygon points="8 2.25 13.75 5.25 8 8.25 2.25 5.25 8 2.25" />
      <polyline points="2.25 8.25 8 11.25 13.75 8.25" />
      <polyline points="2.25 11.25 8 14.25 13.75 11.25" />
    </svg>
  )
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="8" y1="3" x2="8" y2="13" />
      <line x1="3" y1="8" x2="13" y2="8" />
    </svg>
  )
}

export function IconSliders(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="2.5" y1="5" x2="13.5" y2="5" />
      <line x1="2.5" y1="11" x2="13.5" y2="11" />
      <circle cx="5.75" cy="5" r="1.5" fill="var(--bg-sidebar)" />
      <circle cx="10.25" cy="11" r="1.5" fill="var(--bg-sidebar)" />
    </svg>
  )
}

export function IconTrash(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="3 4.5 13 4.5" />
      <path d="M5.5 4.5V3.25a.75.75 0 0 1 .75-.75h3.5a.75.75 0 0 1 .75.75V4.5" />
      <path d="M4.25 4.5 4.85 12.75a1 1 0 0 0 1 .93h4.3a1 1 0 0 0 1-.93l.6-8.25" />
    </svg>
  )
}

export function IconPlay(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polygon points="4.5 3 13 8 4.5 13 4.5 3" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconPause(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="3" width="2.8" height="10" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconVolume(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polygon points="3 6.2 5.8 6.2 9.2 3.2 9.2 12.8 5.8 9.8 3 9.8 3 6.2" fill="currentColor" stroke="none" />
      <path d="M11.3 5.5a3.5 3.5 0 0 1 0 5" />
      <path d="M13 3.8a6 6 0 0 1 0 8.4" />
    </svg>
  )
}

export function IconVolumeOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polygon points="3 6.2 5.8 6.2 9.2 3.2 9.2 12.8 5.8 9.8 3 9.8 3 6.2" fill="currentColor" stroke="none" />
      <line x1="11.2" y1="6" x2="14.2" y2="10" />
      <line x1="14.2" y1="6" x2="11.2" y2="10" />
    </svg>
  )
}

export function IconFullscreen(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="2.5 6 2.5 2.5 6 2.5" />
      <polyline points="10 2.5 13.5 2.5 13.5 6" />
      <polyline points="13.5 10 13.5 13.5 10 13.5" />
      <polyline points="6 13.5 2.5 13.5 2.5 10" />
    </svg>
  )
}

export function IconExitFullscreen(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="6 2.5 6 6 2.5 6" />
      <polyline points="13.5 6 10 6 10 2.5" />
      <polyline points="10 13.5 10 10 13.5 10" />
      <polyline points="2.5 10 6 10 6 13.5" />
    </svg>
  )
}

export function IconLink(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.75 9.25 9.25 6.75" />
      <path d="M9.6 8.6 11.4 6.8a2.3 2.3 0 0 0-3.25-3.25L6.35 5.35" />
      <path d="M6.4 7.4 4.6 9.2a2.3 2.3 0 0 0 3.25 3.25l1.8-1.8" />
    </svg>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="3.25 8.5 6.5 11.75 12.75 4.75" />
    </svg>
  )
}

export function IconCheckCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="1.75 8.5 4.75 11.5 10.25 4.75" />
      <polyline points="6.75 10.25 8 11.5 14.25 4.75" />
    </svg>
  )
}

export function IconDownload(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="8" y1="2.5" x2="8" y2="10.25" />
      <polyline points="4.75 7.25 8 10.5 11.25 7.25" />
      <path d="M2.5 12.25v.5A1.25 1.25 0 0 0 3.75 14h8.5a1.25 1.25 0 0 0 1.25-1.25v-.5" />
    </svg>
  )
}

export function IconCopy(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.25" />
      <path d="M10.5 5.5V3.75A1.25 1.25 0 0 0 9.25 2.5H3.75A1.25 1.25 0 0 0 2.5 3.75v5.5a1.25 1.25 0 0 0 1.25 1.25H5.5" />
    </svg>
  )
}

export function IconEdit(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.8 2.75 13.25 5.2 6.2 12.25H3.75V9.8L10.8 2.75Z" />
      <line x1="2.5" y1="14" x2="13.5" y2="14" />
    </svg>
  )
}

export function IconInfo(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="5.5" />
      <line x1="8" y1="7.25" x2="8" y2="11" />
      <circle cx="8" cy="5.1" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconEye(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 8s2.25-4 6-4 6 4 6 4-2.25 4-6 4-6-4-6-4Z" />
      <circle cx="8" cy="8" r="1.75" />
    </svg>
  )
}

export function IconEyeOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 8s2.25-4 6-4 6 4 6 4-2.25 4-6 4-6-4-6-4Z" />
      <line x1="2.5" y1="2.5" x2="13.5" y2="13.5" />
    </svg>
  )
}

export function IconChevronDown(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="4 6.25 8 10.25 12 6.25" />
    </svg>
  )
}

export function IconChevronUp(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="4 9.75 8 5.75 12 9.75" />
    </svg>
  )
}

export function IconChevronLeft(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="9.75 4 5.75 8 9.75 12" />
    </svg>
  )
}

export function IconChevronRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="6.25 4 10.25 8 6.25 12" />
    </svg>
  )
}

export function IconZoomIn(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="7" cy="7" r="4.25" />
      <line x1="10.2" y1="10.2" x2="13.5" y2="13.5" />
      <line x1="7" y1="5" x2="7" y2="9" />
      <line x1="5" y1="7" x2="9" y2="7" />
    </svg>
  )
}

export function IconZoomOut(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="7" cy="7" r="4.25" />
      <line x1="10.2" y1="10.2" x2="13.5" y2="13.5" />
      <line x1="5" y1="7" x2="9" y2="7" />
    </svg>
  )
}

export function IconLogOut(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.25 2.75H3.75A1.25 1.25 0 0 0 2.5 4v8a1.25 1.25 0 0 0 1.25 1.25h2.5" />
      <polyline points="10.25 5 13.25 8 10.25 11" />
      <line x1="6.25" y1="8" x2="13.25" y2="8" />
    </svg>
  )
}

export function IconSquarePen(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7.5 2.75H3.75A1.25 1.25 0 0 0 2.5 4v8.25A1.25 1.25 0 0 0 3.75 13.5H12a1.25 1.25 0 0 0 1.25-1.25V8.5" />
      <path d="M11.6 2.35a1.2 1.2 0 0 1 1.7 1.7L8 9.35 6 9.85l.5-2 5.1-5.5Z" />
    </svg>
  )
}

export function IconVoteUp(props: IconProps & { filled?: boolean }) {
  const { filled, ...rest } = props
  return (
    <svg {...base({ ...rest, fill: filled ? 'currentColor' : 'none' })}>
      <path d="M8 2.4 13.4 8h-3.15v5.25a.75.75 0 0 1-.75.75h-3a.75.75 0 0 1-.75-.75V8H2.6L8 2.4Z" />
    </svg>
  )
}

export function IconVoteDown(props: IconProps & { filled?: boolean }) {
  const { filled, ...rest } = props
  return (
    <svg {...base({ ...rest, fill: filled ? 'currentColor' : 'none' })}>
      <path d="M8 13.6 2.6 8h3.15V2.75A.75.75 0 0 1 6.5 2h3a.75.75 0 0 1 .75.75V8h3.15L8 13.6Z" />
    </svg>
  )
}

export function IconReply(props: IconProps) {
  return (
    <svg {...base(props)}>
      <polyline points="6.25 4.25 2.75 7.5 6.25 10.75" />
      <path d="M13.25 12.25v-1.5a3.25 3.25 0 0 0-3.25-3.25H3" />
    </svg>
  )
}

export function IconQuote(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.75 7.75H4a1.25 1.25 0 0 1-1.25-1.25V5A1.25 1.25 0 0 1 4 3.75h1.5A1.25 1.25 0 0 1 6.75 5v3.5c0 1.85-.85 3.15-2.5 3.75" />
      <path d="M13.25 7.75H10.5A1.25 1.25 0 0 1 9.25 6.5V5A1.25 1.25 0 0 1 10.5 3.75H12A1.25 1.25 0 0 1 13.25 5v3.5c0 1.85-.85 3.15-2.5 3.75" />
    </svg>
  )
}

export function IconFolder(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 4.5A1.25 1.25 0 0 1 3.25 3.25h3l1.4 1.6h5.1A1.25 1.25 0 0 1 14 6.1v5.65A1.25 1.25 0 0 1 12.75 13h-9.5A1.25 1.25 0 0 1 2 11.75Z" />
    </svg>
  )
}

export function IconTranslate(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.25 4.25h6.5" />
      <path d="M5.5 2.5v1.75" />
      <path d="M7.25 4.25c-.55 2.35-2.1 4.4-4.25 5.65" />
      <path d="M3.75 6.2c.9 1.25 2.05 2.3 3.4 3.1" />
      <path d="M8.75 13.5 11.4 6.75l2.65 6.75" />
      <path d="M9.65 11.25h3.5" />
    </svg>
  )
}
