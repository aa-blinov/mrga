import { execFile } from 'child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { extname, join } from 'path'
import { clipboard, dialog, nativeImage, type BrowserWindow, type Session } from 'electron'
import type { SaveMediaParams, SaveMediaResult } from '../core/reddit-types'

export function inferMediaExtension(url: string, kind: SaveMediaParams['kind']): string {
  try {
    const ext = extname(new URL(url).pathname).toLowerCase()
    if (ext && /^\.(?:jpe?g|png|webp|gif|mp4|webm|mov)$/.test(ext)) {
      return ext === '.jpeg' ? '.jpg' : ext
    }
  } catch {
    // Fall back to kind default
  }
  if (kind === 'video') return '.mp4'
  if (kind === 'gif') return '.gif'
  return '.jpg'
}

export function sanitizeFilename(raw: string, ext: string): string {
  const stem = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  const base = stem || 'mrga-media'
  return base.toLowerCase().endsWith(ext.toLowerCase()) ? base : `${base}${ext}`
}

function buildMediaHeaders(url: string, userAgent: string): Record<string, string> {
  const headers: Record<string, string> = { 'User-Agent': userAgent }
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host.endsWith('redgifs.com')) {
      headers.Referer = 'https://www.redgifs.com/'
      headers.Origin = 'https://www.redgifs.com'
    }
  } catch {
    // Ignore malformed URLs
  }
  return headers
}

function muxWithFfmpeg(videoPath: string, audioPath: string, outPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      'ffmpeg',
      [
        '-y',
        '-i',
        videoPath,
        '-i',
        audioPath,
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-shortest',
        outPath
      ],
      { timeout: 60_000 },
      (err) => {
        resolve(!err)
      }
    )
  })
}

const MAX_CLIPBOARD_IMAGE_BYTES = 25 * 1024 * 1024
const MAX_SAVE_MEDIA_BYTES = 250 * 1024 * 1024
const MEDIA_FETCH_TIMEOUT_MS = 30_000

function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export async function copyImageToClipboard(
  ses: Session,
  userAgent: string,
  url: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isHttpUrl(url)) {
    return { ok: false, error: 'Unsupported image URL protocol.' }
  }
  try {
    const res = await ses.fetch(url, {
      headers: buildMediaHeaders(url, userAgent),
      signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS)
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status} fetching image.` }
    const contentLength = Number.parseInt(res.headers.get('content-length') || '', 10)
    if (Number.isFinite(contentLength) && contentLength > MAX_CLIPBOARD_IMAGE_BYTES) {
      return { ok: false, error: 'Image is too large to copy to clipboard.' }
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.byteLength > MAX_CLIPBOARD_IMAGE_BYTES) {
      return { ok: false, error: 'Image is too large to copy to clipboard.' }
    }
    const image = nativeImage.createFromBuffer(buffer)
    if (image.isEmpty()) {
      return { ok: false, error: 'Unsupported image format for clipboard.' }
    }
    clipboard.writeImage(image)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not copy image.' }
  }
}

export async function saveMediaToDisk(
  win: BrowserWindow,
  ses: Session,
  userAgent: string,
  params: SaveMediaParams
): Promise<SaveMediaResult> {
  const ext = inferMediaExtension(params.url, params.kind)
  const defaultPath = sanitizeFilename(params.suggestedName || `mrga-${params.kind}`, ext)
  const filters =
    params.kind === 'video'
      ? [{ name: 'Video', extensions: ['mp4', 'webm', 'mov'] }]
      : params.kind === 'gif'
        ? [{ name: 'GIF', extensions: ['gif', 'mp4'] }]
        : [{ name: 'Image', extensions: ['jpg', 'png', 'webp', 'gif'] }]

  if (!isHttpUrl(params.url)) {
    return { ok: false, error: 'Unsupported media URL protocol.' }
  }
  if (win.isDestroyed()) {
    return { ok: false, canceled: true }
  }
  const pick = await dialog.showSaveDialog(win, {
    defaultPath,
    filters
  })
  if (pick.canceled || !pick.filePath) {
    return { ok: false, canceled: true }
  }

  const dest = pick.filePath
  let tmpDir: string | null = null
  try {
    const videoRes = await ses.fetch(params.url, {
      headers: buildMediaHeaders(params.url, userAgent),
      signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS)
    })
    if (!videoRes.ok) {
      return { ok: false, error: `HTTP ${videoRes.status} downloading media.` }
    }
    const contentLength = Number.parseInt(videoRes.headers.get('content-length') || '', 10)
    if (Number.isFinite(contentLength) && contentLength > MAX_SAVE_MEDIA_BYTES) {
      return { ok: false, error: 'Media file exceeds the maximum allowed download size.' }
    }
    const videoBuffer = Buffer.from(await videoRes.arrayBuffer())
    if (videoBuffer.byteLength > MAX_SAVE_MEDIA_BYTES) {
      return { ok: false, error: 'Media file exceeds the maximum allowed download size.' }
    }

    if (params.kind === 'video' && params.audioUrls && params.audioUrls.length > 0) {
      let audioBuffer: Buffer | null = null
      for (const audioUrl of params.audioUrls) {
        if (!isHttpUrl(audioUrl)) continue
        try {
          const aRes = await ses.fetch(audioUrl, {
            headers: buildMediaHeaders(audioUrl, userAgent),
            signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS)
          })
          if (aRes.ok) {
            const aLen = Number.parseInt(aRes.headers.get('content-length') || '', 10)
            if (Number.isFinite(aLen) && aLen > MAX_SAVE_MEDIA_BYTES) continue
            const buf = Buffer.from(await aRes.arrayBuffer())
            if (buf.length > 0 && buf.byteLength <= MAX_SAVE_MEDIA_BYTES) {
              audioBuffer = buf
              break
            }
          }
        } catch {
          // Try next audio candidate
        }
      }

      if (audioBuffer) {
        tmpDir = mkdtempSync(join(tmpdir(), 'mrga-mux-'))
        const vPath = join(tmpDir, 'video.mp4')
        const aPath = join(tmpDir, 'audio.mp4')
        writeFileSync(vPath, videoBuffer)
        writeFileSync(aPath, audioBuffer)
        const muxed = await muxWithFfmpeg(vPath, aPath, dest)
        if (muxed) {
          return { ok: true, filePath: dest, withAudio: true }
        }
      }
    }

    writeFileSync(dest, videoBuffer)
    return { ok: true, filePath: dest, withAudio: false }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not save media.' }
  } finally {
    if (tmpDir) {
      try {
        rmSync(tmpDir, { recursive: true, force: true })
      } catch {
        // Best-effort temp cleanup
      }
    }
  }
}
