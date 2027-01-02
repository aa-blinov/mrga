export interface RedgifsGifInfo {
  hdUrl?: string
  sdUrl?: string
  posterUrl?: string
  hasAudio: boolean
}

const SUFFIXES_TO_STRIP = [
  '.mp4',
  '.gif',
  '.webm',
  '.jpg',
  '.jpeg',
  '-mobile',
  '-silent',
  '-poster',
  '-large',
  '-small',
  '-size_restricted',
  '-sd',
  '-hd'
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  let cleaned = raw.trim().replace(/&amp;/g, '&')
  if (!cleaned) return undefined
  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`
  }
  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:'
      return parsed.toString()
    }
    if (parsed.protocol !== 'https:') return undefined
    return cleaned
  } catch {
    return undefined
  }
}

function normalizeSlug(candidate: string): string | null {
  const lower = candidate.toLowerCase()
  if (lower.length < 3 || lower.length > 80) return null
  if (!/^[a-z0-9]+$/.test(lower)) return null
  const hasLetter = /[a-z]/.test(lower)
  return hasLetter || (lower.length >= 6 && lower.length <= 24) ? lower : null
}

export function isRedgifsDomain(value: string | null | undefined): boolean {
  if (!value) return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('//')) {
    try {
      const parsed = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed)
      return /(?:^|\.)redgifs\.com$/i.test(parsed.hostname)
    } catch {
      return false
    }
  }
  if (trimmed.startsWith('/')) return false
  const host = trimmed.split('/')[0].split(':')[0].toLowerCase()
  return /(?:^|\.)redgifs\.com$/i.test(host)
}

export function extractRedgifsSlug(raw: string | null | undefined): string | null {
  if (!raw) return null
  let cleaned = raw.trim()
  if (!cleaned) return null

  const qIdx = cleaned.indexOf('?')
  if (qIdx >= 0) cleaned = cleaned.slice(0, qIdx)
  const hIdx = cleaned.indexOf('#')
  if (hIdx >= 0) cleaned = cleaned.slice(0, hIdx)
  cleaned = cleaned.replace(/\/+$/, '')

  const lastSlash = cleaned.lastIndexOf('/')
  let segment = (lastSlash >= 0 ? cleaned.slice(lastSlash + 1) : cleaned).toLowerCase()

  let changed = true
  while (changed) {
    changed = false
    for (const suffix of SUFFIXES_TO_STRIP) {
      if (segment.endsWith(suffix)) {
        segment = segment.slice(0, -suffix.length)
        changed = true
      }
    }
  }

  return normalizeSlug(segment)
}

export function parseRedgifsTempToken(raw: unknown): string | null {
  if (!isRecord(raw) || typeof raw.token !== 'string') return null
  const token = raw.token.trim()
  return token.length > 0 ? token : null
}

export function parseRedgifsGifResponse(raw: unknown): RedgifsGifInfo | null {
  if (!isRecord(raw) || !isRecord(raw.gif) || !isRecord(raw.gif.urls)) return null
  const urls = raw.gif.urls
  const hdUrl = normalizeHttpsUrl(urls.hd)
  const sdUrl = normalizeHttpsUrl(urls.sd)
  if (!hdUrl && !sdUrl) return null

  const posterUrl = normalizeHttpsUrl(urls.poster)
  const hasAudio = typeof raw.gif.hasAudio === 'boolean' ? raw.gif.hasAudio : true
  return { hdUrl, sdUrl, posterUrl, hasAudio }
}
