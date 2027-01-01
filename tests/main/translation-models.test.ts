import { createHash } from 'crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import {
  clearTranslationCacheFiles,
  ensureModelFiles,
  getTranslationCacheInfo,
  type ModelAssetSpec
} from '../../src/main/translation-models'
import type { TranslationPair } from '../../src/core/translation'

function makeManifest(dataByName: Record<string, Buffer>): Record<TranslationPair, ModelAssetSpec[]> {
  const mk = (role: ModelAssetSpec['role'], filename: string): ModelAssetSpec => {
    const buf = dataByName[filename]
    return {
      role,
      filename,
      location: `test/${filename}`,
      size: buf.byteLength,
      sha256: createHash('sha256').update(buf).digest('hex')
    }
  }
  return {
    'en-ru': [
      mk('model', 'model.bin'),
      mk('lex', 'lex.bin'),
      mk('vocab', 'vocab.spm')
    ],
    'ru-en': [
      mk('model', 'model.bin'),
      mk('lex', 'lex.bin'),
      mk('vocab', 'vocab.spm')
    ]
  }
}

describe('translation-models', () => {
  it('downloads and verifies SHA-256 checksums, reuses cache, and clears cache', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mrga-tr-'))
    const blobs: Record<string, Buffer> = {
      'model.bin': Buffer.from('MODEL_BYTES'),
      'lex.bin': Buffer.from('LEX_BYTES'),
      'vocab.spm': Buffer.from('VOCAB_BYTES')
    }
    const manifest = makeManifest(blobs)
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const name = String(url).split('/').pop()!
      return new Response(new Uint8Array(blobs[name]), { status: 200 })
    }) as unknown as typeof fetch

    try {
      const progressEvents: number[] = []
      const paths = await ensureModelFiles(
        dir,
        'en-ru',
        fetchMock,
        (ev) => progressEvents.push(ev.percent),
        manifest
      )
      expect(readFileSync(paths.modelPath).toString()).toBe('MODEL_BYTES')
      expect(progressEvents.length).toBeGreaterThan(0)
      expect(progressEvents[progressEvents.length - 1]).toBe(100)
      expect(fetchMock).toHaveBeenCalledTimes(3)

      // Second call uses local cache with zero network requests
      await ensureModelFiles(dir, 'en-ru', fetchMock, undefined, manifest)
      expect(fetchMock).toHaveBeenCalledTimes(3)

      const info = getTranslationCacheInfo(dir, manifest)
      expect(info.downloadedPairs).toContain('en-ru')
      expect(info.totalBytes).toBe(
        blobs['model.bin'].byteLength + blobs['lex.bin'].byteLength + blobs['vocab.spm'].byteLength
      )

      clearTranslationCacheFiles(dir)
      expect(existsSync(paths.modelPath)).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects checksum mismatch and removes temporary .part file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mrga-tr-bad-'))
    const blobs: Record<string, Buffer> = {
      'model.bin': Buffer.from('EXPECTED'),
      'lex.bin': Buffer.from('LEX'),
      'vocab.spm': Buffer.from('VOC')
    }
    const manifest = makeManifest(blobs)
    const badFetch = vi.fn(async () => new Response(Buffer.from('CORRUPT!'), { status: 200 })) as unknown as typeof fetch

    try {
      await expect(ensureModelFiles(dir, 'en-ru', badFetch, undefined, manifest)).rejects.toThrow(
        /Checksum mismatch/i
      )
      expect(existsSync(join(dir, 'en-ru', 'model.bin'))).toBe(false)
      expect(existsSync(join(dir, 'en-ru', 'model.bin.part'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('prefers bundledModelsDir over downloading and keeps bundled files when clearing cache', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mrga-tr-user-'))
    const bundledDir = mkdtempSync(join(tmpdir(), 'mrga-tr-bundled-'))
    const blobs: Record<string, Buffer> = {
      'model.bin': Buffer.from('BUNDLED_MODEL'),
      'lex.bin': Buffer.from('BUNDLED_LEX'),
      'vocab.spm': Buffer.from('BUNDLED_VOCAB')
    }
    const manifest = makeManifest(blobs)
    const fetchMock = vi.fn(async () => new Response('unexpected', { status: 500 })) as unknown as typeof fetch

    try {
      const pairDir = join(bundledDir, 'en-ru')
      mkdirSync(pairDir, { recursive: true })
      for (const [name, buf] of Object.entries(blobs)) {
        writeFileSync(join(pairDir, name), buf)
      }

      const paths = await ensureModelFiles(dir, 'en-ru', fetchMock, undefined, manifest, bundledDir)
      expect(paths.modelPath).toBe(join(pairDir, 'model.bin'))
      expect(fetchMock).not.toHaveBeenCalled()

      const info = getTranslationCacheInfo(dir, manifest, bundledDir)
      expect(info).toEqual({
        bundledPairs: ['en-ru'],
        downloadedPairs: [],
        totalBytes: 0
      })

      clearTranslationCacheFiles(dir)
      expect(existsSync(paths.modelPath)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(bundledDir, { recursive: true, force: true })
    }
  })

  it('aborts streaming downloads exceeding expected size and rejects corrupted cached files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mrga-tr-limits-'))
    const blobs: Record<string, Buffer> = {
      'model.bin': Buffer.from('12345'),
      'lex.bin': Buffer.from('LEX'),
      'vocab.spm': Buffer.from('VOC')
    }
    const manifest = makeManifest(blobs)
    const oversizedFetch = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(Buffer.from('123456789')))
          controller.close()
        }
      })
      return new Response(stream, { status: 200 })
    }) as unknown as typeof fetch

    try {
      await expect(
        ensureModelFiles(dir, 'en-ru', oversizedFetch, undefined, manifest)
      ).rejects.toThrow(/size limit exceeded/i)
      expect(existsSync(join(dir, 'en-ru', 'model.bin.part'))).toBe(false)

      // Seed a same-size corrupted cached file and verify SHA-256 check catches it and re-downloads
      const pairDir = join(dir, 'en-ru')
      mkdirSync(pairDir, { recursive: true })
      writeFileSync(join(pairDir, 'model.bin'), Buffer.from('XXXXX'))
      writeFileSync(join(pairDir, 'lex.bin'), blobs['lex.bin'])
      writeFileSync(join(pairDir, 'vocab.spm'), blobs['vocab.spm'])

      const repairFetch = vi.fn(async (url: string | URL | Request) => {
        const name = String(url).split('/').pop()!
        return new Response(new Uint8Array(blobs[name]), { status: 200 })
      }) as unknown as typeof fetch

      const paths = await ensureModelFiles(dir, 'en-ru', repairFetch, undefined, manifest)
      expect(repairFetch).toHaveBeenCalledTimes(1)
      expect(readFileSync(paths.modelPath).toString()).toBe('12345')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('aborts downloads on external signal and inactivity timeout, removing .part files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mrga-tr-abort-'))
    const blobs: Record<string, Buffer> = {
      'model.bin': Buffer.from('12345'),
      'lex.bin': Buffer.from('LEX'),
      'vocab.spm': Buffer.from('VOC')
    }
    const manifest = makeManifest(blobs)

    const hangingFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const onAbort = () => reject(new Error('aborted'))
        if (init?.signal?.aborted) {
          onAbort()
          return
        }
        init?.signal?.addEventListener('abort', onAbort, { once: true })
      })
    }) as unknown as typeof fetch

    try {
      const controller = new AbortController()
      const pending = ensureModelFiles(dir, 'en-ru', hangingFetch, undefined, manifest, undefined, {
        signal: controller.signal,
        inactivityTimeoutMs: 1000
      })
      controller.abort()
      await expect(pending).rejects.toThrow(/canceled/i)
      expect(existsSync(join(dir, 'en-ru', 'model.bin.part'))).toBe(false)

      await expect(
        ensureModelFiles(dir, 'en-ru', hangingFetch, undefined, manifest, undefined, {
          inactivityTimeoutMs: 25
        })
      ).rejects.toThrow(/timed out/i)
      expect(existsSync(join(dir, 'en-ru', 'model.bin.part'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
