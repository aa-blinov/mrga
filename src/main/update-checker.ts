import type { UpdateCheckResult } from '../core/reddit-types'
import { isNewerVersion, normalizeVersionString } from '../core/version-check'

const LATEST_RELEASE_API = 'https://api.github.com/repos/aa-blinov/mrga/releases/latest'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

let cachedAt = 0
let cachedResult: UpdateCheckResult | null = null
let inFlightCheck: Promise<UpdateCheckResult | null> | null = null

export async function checkLatestRelease(
  currentVersion: string,
  force = false
): Promise<UpdateCheckResult | null> {
  const now = Date.now()
  if (!force && cachedResult && now - cachedAt < CACHE_TTL_MS) {
    return cachedResult
  }
  if (inFlightCheck) return inFlightCheck

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  const promise = (async (): Promise<UpdateCheckResult | null> => {
    try {
      const res = await fetch(LATEST_RELEASE_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `MRGA/${currentVersion}`
        },
        signal: controller.signal
      })
      if (!res.ok) return null
      const data = (await res.json()) as { tag_name?: string; html_url?: string }
      const tag = typeof data.tag_name === 'string' ? data.tag_name.trim() : ''
      if (!tag) return null
      const releaseUrl =
        typeof data.html_url === 'string' && data.html_url.startsWith('https://')
          ? data.html_url
          : `https://github.com/aa-blinov/mrga/releases/tag/${encodeURIComponent(tag)}`
      const result: UpdateCheckResult = {
        hasUpdate: isNewerVersion(tag, currentVersion),
        currentVersion: normalizeVersionString(currentVersion),
        latestVersion: normalizeVersionString(tag),
        releaseUrl
      }
      cachedAt = Date.now()
      cachedResult = result
      return result
    } catch {
      return null
    } finally {
      clearTimeout(timer)
      inFlightCheck = null
    }
  })()
  inFlightCheck = promise
  return promise
}
