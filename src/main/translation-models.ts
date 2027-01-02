import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, rmSync, statSync } from 'fs'
import { mkdir, rename, rm, stat } from 'fs/promises'
import { join, sep } from 'path'
import type { TranslationPair } from '../core/translation'
import type { TranslationCacheInfo, TranslationProgressEvent } from '../shared/ipc'

export interface ModelAssetSpec {
  role: 'model' | 'lex' | 'vocab'
  filename: string
  location: string
  size: number
  sha256: string
}

export const MOZILLA_ATTACHMENTS_BASE_URL =
  'https://firefox-settings-attachments.cdn.mozilla.net/'

export const TRANSLATION_MODEL_MANIFEST: Record<TranslationPair, ModelAssetSpec[]> = {
  'en-ru': [
    {
      role: 'model',
      filename: 'model.enru.intgemm.alphas.bin',
      location: 'main-workspace/translations-models/db6b48bb-b563-4ea1-bbf4-b033fa9cc482.bin',
      size: 31561787,
      sha256: '184cb5cda528eeefc0f75f5d0035d787b71d74af135e3c5608d01ae02ecfb920'
    },
    {
      role: 'lex',
      filename: 'lex.50.50.enru.s2t.bin',
      location: 'main-workspace/translations-models/e88cc45c-0e0b-45d3-a957-8d1ba3a9b5aa.bin',
      size: 2774540,
      sha256: '4d91839726b960e70b6d05c53d0cffd16262832b1c0e1ea99d66f412dcc6a239'
    },
    {
      role: 'vocab',
      filename: 'vocab.enru.spm',
      location: 'main-workspace/translations-models/568807dd-9620-4c4d-a0b5-d651d64c0ab0.spm',
      size: 904455,
      sha256: '56ee63e14e8cb926c394242adc3ed7cc602644c3d33058cff2ce2959d52a6258'
    }
  ],
  'ru-en': [
    {
      role: 'model',
      filename: 'model.ruen.intgemm.alphas.bin',
      location:
        'main-workspace/translations-models/20260901210056--9781ee2a-d15e-4fe8-893d-687193373fff--37b65106-c6cd-4ed2-a28e-3acd72725429.bin',
      size: 31561787,
      sha256: 'aa0efa194b3dbd2da129ba0b8db8ef139126cb0914e57072f62061294746f1e2'
    },
    {
      role: 'lex',
      filename: 'lex.50.50.ruen.s2t.bin',
      location:
        'main-workspace/translations-models/20260901210100--fd808a7b-0081-427d-83a5-7043bdd97a87--215ca362-0436-495d-b89d-542187b696cb.bin',
      size: 4397908,
      sha256: 'c944e753f298bbdf6506388de7257fb48cbd12c83e2807e2c284fc323771895b'
    },
    {
      role: 'vocab',
      filename: 'vocab.ruen.spm',
      location:
        'main-workspace/translations-models/20260901210058--222363ca-4a98-48a9-9162-65acdffc2572--ba370dc8-709d-42cd-b68c-83b912bd3e38.spm',
      size: 952371,
      sha256: 'de8af5f87e231ee4016cec4bb482e6b584cb1ca34dcb624fc7b8398f25bb35df'
    }
  ]
}

export interface LocalModelPaths {
  modelPath: string
  lexPath: string
  vocabPath: string
}

const verifiedPaths = new Set<string>()

function verifiedCacheKey(filePath: string, asset: ModelAssetSpec): string {
  return `${filePath}:${asset.size}:${asset.sha256}`
}

function isAssetPresent(filePath: string, expectedSize: number): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).size === expectedSize
  } catch {
    return false
  }
}

function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

async function isAssetVerified(filePath: string, asset: ModelAssetSpec): Promise<boolean> {
  try {
    const info = await stat(filePath)
    if (info.size !== asset.size) return false
  } catch {
    return false
  }
  const key = verifiedCacheKey(filePath, asset)
  if (verifiedPaths.has(key)) return true
  try {
    const digest = await hashFileSha256(filePath)
    if (digest === asset.sha256) {
      verifiedPaths.add(key)
      return true
    }
  } catch {
    return false
  }
  return false
}

const DEFAULT_DOWNLOAD_INACTIVITY_TIMEOUT_MS = 30_000

export async function ensureModelFiles(
  modelsDir: string,
  pair: TranslationPair,
  fetchFn: typeof fetch = fetch,
  onProgress?: (event: TranslationProgressEvent) => void,
  manifest: Record<TranslationPair, ModelAssetSpec[]> = TRANSLATION_MODEL_MANIFEST,
  bundledModelsDir?: string,
  options?: { signal?: AbortSignal; inactivityTimeoutMs?: number }
): Promise<LocalModelPaths> {
  const externalSignal = options?.signal
  const inactivityTimeoutMs = options?.inactivityTimeoutMs ?? DEFAULT_DOWNLOAD_INACTIVITY_TIMEOUT_MS
  if (externalSignal?.aborted) {
    throw new Error('Translation model download canceled.')
  }

  const assets = manifest[pair]
  if (bundledModelsDir) {
    const bundledPairDir = join(bundledModelsDir, pair)
    const bundledChecks = await Promise.all(
      assets.map((asset) => isAssetVerified(join(bundledPairDir, asset.filename), asset))
    )
    if (bundledChecks.every(Boolean)) {
      const byRole = Object.fromEntries(
        assets.map((a) => [a.role, join(bundledPairDir, a.filename)])
      ) as Record<ModelAssetSpec['role'], string>
      return {
        modelPath: byRole.model,
        lexPath: byRole.lex,
        vocabPath: byRole.vocab
      }
    }
  }

  const pairDir = join(modelsDir, pair)
  await mkdir(pairDir, { recursive: true })

  const totalBytes = assets.reduce((sum, item) => sum + item.size, 0)
  const verifiedSet = new Set<string>()
  let baseReceived = 0
  const cachedChecks = await Promise.all(
    assets.map(async (asset) => ({
      asset,
      destPath: join(pairDir, asset.filename),
      ok: await isAssetVerified(join(pairDir, asset.filename), asset)
    }))
  )
  for (const item of cachedChecks) {
    if (item.ok) {
      verifiedSet.add(item.destPath)
      baseReceived += item.asset.size
    }
  }

  let receivedBytes = baseReceived
  let lastEmitAt = 0

  const emitProgress = (force = false) => {
    if (!onProgress) return
    const now = Date.now()
    if (!force && now - lastEmitAt < 120) return
    lastEmitAt = now
    const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 100
    onProgress({
      pair,
      phase: 'downloading',
      percent,
      receivedBytes,
      totalBytes
    })
  }

  for (const asset of assets) {
    const destPath = join(pairDir, asset.filename)
    if (verifiedSet.has(destPath)) continue

    const partPath = `${destPath}.part`
    const url = `${MOZILLA_ATTACHMENTS_BASE_URL}${asset.location}`
    const controller = new AbortController()
    let timedOut = false
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null

    const clearInactivity = () => {
      if (inactivityTimer !== null) {
        clearTimeout(inactivityTimer)
        inactivityTimer = null
      }
    }
    const resetInactivity = () => {
      clearInactivity()
      if (inactivityTimeoutMs > 0) {
        inactivityTimer = setTimeout(() => {
          timedOut = true
          controller.abort()
        }, inactivityTimeoutMs)
        inactivityTimer.unref?.()
      }
    }
    const onExternalAbort = () => {
      controller.abort()
    }
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new Error('Translation model download canceled.')
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }

    try {
      emitProgress(true)
      resetInactivity()
      const res = await fetchFn(url, { signal: controller.signal })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} downloading ${asset.filename}.`)
      }

      const hash = createHash('sha256')
      const outStream = createWriteStream(partPath)
      let streamErr: Error | null = null
      outStream.once('error', (err) => {
        streamErr = err
      })
      const writeChunk = (buf: Buffer): Promise<void> =>
        new Promise((resolve, reject) => {
          if (streamErr) {
            reject(streamErr)
            return
          }
          outStream.write(buf, (err) => (err ? reject(err) : resolve()))
        })
      let fileReceived = 0
      try {
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader()
          while (true) {
            resetInactivity()
            const { done, value } = await reader.read()
            if (done) break
            const buf = Buffer.from(value)
            fileReceived += buf.byteLength
            if (fileReceived > asset.size) {
              await reader.cancel().catch(() => undefined)
              throw new Error(`Size limit exceeded downloading ${asset.filename}.`)
            }
            hash.update(buf)
            await writeChunk(buf)
            receivedBytes += buf.byteLength
            emitProgress(false)
          }
        } else {
          resetInactivity()
          const buf = Buffer.from(await res.arrayBuffer())
          fileReceived = buf.byteLength
          if (fileReceived > asset.size) {
            throw new Error(`Size limit exceeded downloading ${asset.filename}.`)
          }
          hash.update(buf)
          await writeChunk(buf)
          receivedBytes += buf.byteLength
          emitProgress(false)
        }
        await new Promise<void>((resolve, reject) => {
          if (streamErr) {
            reject(streamErr)
            return
          }
          outStream.end((err?: Error | null) => {
            if (err || streamErr) reject(err ?? streamErr)
            else resolve()
          })
        })
      } catch (writeErr) {
        if (!outStream.closed) {
          await new Promise<void>((resolve) => {
            outStream.once('close', () => resolve())
            outStream.destroy()
          })
        }
        throw writeErr
      }

      clearInactivity()
      if (controller.signal.aborted) {
        throw new Error(
          timedOut
            ? `Timed out downloading ${asset.filename}.`
            : 'Translation model download canceled.'
        )
      }

      if (fileReceived !== asset.size) {
        throw new Error(`Size mismatch for ${asset.filename}.`)
      }

      const digest = hash.digest('hex')
      if (digest !== asset.sha256) {
        throw new Error(`Checksum mismatch for ${asset.filename}.`)
      }

      await rename(partPath, destPath)
      verifiedPaths.add(verifiedCacheKey(destPath, asset))
      emitProgress(true)
    } catch (err) {
      await rm(partPath, { force: true }).catch(() => undefined)
      if (timedOut) {
        throw new Error(`Timed out downloading ${asset.filename}.`)
      }
      if (externalSignal?.aborted) {
        throw new Error('Translation model download canceled.')
      }
      throw err
    } finally {
      clearInactivity()
      externalSignal?.removeEventListener('abort', onExternalAbort)
    }
  }

  const byRole = Object.fromEntries(assets.map((a) => [a.role, join(pairDir, a.filename)])) as Record<
    ModelAssetSpec['role'],
    string
  >
  return {
    modelPath: byRole.model,
    lexPath: byRole.lex,
    vocabPath: byRole.vocab
  }
}

export function getTranslationCacheInfo(
  modelsDir: string,
  manifest: Record<TranslationPair, ModelAssetSpec[]> = TRANSLATION_MODEL_MANIFEST,
  bundledModelsDir?: string
): TranslationCacheInfo {
  const bundledPairs: TranslationPair[] = []
  const downloadedPairs: TranslationPair[] = []
  let totalBytes = 0

  for (const pair of Object.keys(manifest) as TranslationPair[]) {
    const assets = manifest[pair]
    const isBundled = Boolean(
      bundledModelsDir &&
        assets.every((asset) => isAssetPresent(join(bundledModelsDir, pair, asset.filename), asset.size))
    )
    if (isBundled) {
      bundledPairs.push(pair)
    }

    const pairDir = join(modelsDir, pair)
    let allPresent = true
    let pairBytes = 0
    for (const asset of assets) {
      const p = join(pairDir, asset.filename)
      if (isAssetPresent(p, asset.size)) {
        pairBytes += asset.size
      } else {
        allPresent = false
      }
    }
    if (allPresent && !isBundled) {
      downloadedPairs.push(pair)
    }
    totalBytes += pairBytes
  }

  return { bundledPairs, downloadedPairs, totalBytes }
}

export function clearTranslationCacheFiles(modelsDir: string): void {
  for (const pair of ['en-ru', 'ru-en'] as const) {
    const pairDir = join(modelsDir, pair)
    rmSync(pairDir, { recursive: true, force: true })
    const prefix = `${pairDir}${sep}`
    for (const key of Array.from(verifiedPaths)) {
      if (key.startsWith(prefix)) {
        verifiedPaths.delete(key)
      }
    }
  }
}
