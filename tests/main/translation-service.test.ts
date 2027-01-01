import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void

  class FakeWorker {
    private readonly listeners = new Map<string, Set<Listener>>()
    public postMessage = vi.fn((msg: { id: number; type: string; chunks?: string[] }) => {
      this.lastMessage = msg
    })
    public terminate = vi.fn(async () => 0)
    public lastMessage: { id: number; type: string; chunks?: string[] } | null = null

    constructor() {
      workerInstances.push(this)
    }

    on(event: string, listener: Listener): this {
      let set = this.listeners.get(event)
      if (!set) {
        set = new Set()
        this.listeners.set(event, set)
      }
      set.add(listener)
      return this
    }

    emit(event: string, ...args: unknown[]): boolean {
      const set = this.listeners.get(event)
      if (!set || set.size === 0) return false
      for (const listener of set) {
        listener(...args)
      }
      return true
    }
  }

  const workerInstances: FakeWorker[] = []
  const mockEnsureModelFiles = vi.fn(
    async (
      _dir?: unknown,
      _pair?: unknown,
      _fetch?: unknown,
      _onProg?: unknown,
      _manifest?: unknown,
      _bundled?: unknown,
      _opts?: { signal?: AbortSignal; inactivityTimeoutMs?: number }
    ) => ({
      modelPath: '/tmp/model.bin',
      lexPath: '/tmp/lex.bin',
      vocabPath: '/tmp/vocab.spm'
    })
  )

  return { FakeWorker, workerInstances, mockEnsureModelFiles }
})

vi.mock('worker_threads', () => ({
  Worker: hoisted.FakeWorker,
  default: { Worker: hoisted.FakeWorker }
}))

vi.mock('../../src/main/translation-models', () => ({
  ensureModelFiles: hoisted.mockEnsureModelFiles,
  getTranslationCacheInfo: vi.fn(() => ({ bundledPairs: [], downloadedPairs: [], totalBytes: 0 })),
  clearTranslationCacheFiles: vi.fn()
}))

import { TranslationService } from '../../src/main/translation-service'

describe('TranslationService lifecycle', () => {
  let modelsDir: string

  beforeEach(() => {
    vi.useFakeTimers()
    hoisted.workerInstances.length = 0
    hoisted.mockEnsureModelFiles.mockClear()
    modelsDir = mkdtempSync(join(tmpdir(), 'mrga-tsvc-'))
    const enRu = join(modelsDir, 'en-ru')
    mkdirSync(enRu, { recursive: true })
    const dummy = Buffer.from('ok')
    writeFileSync(join(enRu, 'dummy'), createHash('sha256').update(dummy).digest('hex'))
  })

  afterEach(() => {
    vi.useRealTimers()
    rmSync(modelsDir, { recursive: true, force: true })
  })

  it('short-circuits unchanged target language without downloading models or spawning worker', async () => {
    const svc = new TranslationService({
      modelsDir,
      workerPath: '/tmp/fake-worker.js'
    })

    const ruRes = await svc.translate('Привет мир', 'ru')
    expect(ruRes).toEqual({
      ok: true,
      translatedText: 'Привет мир',
      from: 'ru',
      to: 'ru',
      unchanged: true
    })

    const enRes = await svc.translate('Hello world', 'en')
    expect(enRes).toEqual({
      ok: true,
      translatedText: 'Hello world',
      from: 'en',
      to: 'en',
      unchanged: true
    })

    expect(hoisted.mockEnsureModelFiles).not.toHaveBeenCalled()
    expect(hoisted.workerInstances).toHaveLength(0)
    svc.dispose()
  })

  it('terminates idle worker after timeout and terminates directly on clearCache', async () => {
    const svc = new TranslationService({
      modelsDir,
      workerPath: '/tmp/fake-worker.js',
      idleTimeoutMs: 5000
    })

    const p1 = svc.translate('Hello world', 'auto')
    await vi.advanceTimersByTimeAsync(0)
    expect(hoisted.workerInstances).toHaveLength(1)
    const w1 = hoisted.workerInstances[0]
    w1.emit('message', { id: w1.lastMessage!.id, ok: true, translatedChunks: ['Привет мир'] })
    expect(await p1).toEqual({
      ok: true,
      translatedText: 'Привет мир',
      from: 'en',
      to: 'ru'
    })

    await vi.advanceTimersByTimeAsync(5000)
    expect(w1.terminate).toHaveBeenCalledTimes(1)

    const p2 = svc.translate('Second line', 'auto')
    await vi.advanceTimersByTimeAsync(0)
    expect(hoisted.workerInstances).toHaveLength(2)
    const w2 = hoisted.workerInstances[1]
    w2.emit('message', { id: w2.lastMessage!.id, ok: true, translatedChunks: ['Вторая строка'] })
    await p2

    await svc.clearCache()
    expect(w2.terminate).toHaveBeenCalledTimes(1)
    svc.dispose()
  })

  it('ignores stale exit events from replaced workers and prevents spawning after dispose', async () => {
    const svc = new TranslationService({
      modelsDir,
      workerPath: '/tmp/fake-worker.js'
    })

    const p1 = svc.translate('First message', 'auto')
    await vi.advanceTimersByTimeAsync(0)
    const w1 = hoisted.workerInstances[0]
    w1.emit('error', new Error('boom'))
    expect((await p1).ok).toBe(false)

    const p2 = svc.translate('Second message', 'auto')
    await vi.advanceTimersByTimeAsync(0)
    const w2 = hoisted.workerInstances[1]
    // Late exit from w1 must not clear w2
    w1.emit('exit', 1)
    w2.emit('message', { id: w2.lastMessage!.id, ok: true, translatedChunks: ['Второе'] })
    expect(await p2).toEqual({
      ok: true,
      translatedText: 'Второе',
      from: 'en',
      to: 'ru'
    })

    // In-flight download during dispose must not spawn an orphan worker
    let resolveDownload!: (v: { modelPath: string; lexPath: string; vocabPath: string }) => void
    hoisted.mockEnsureModelFiles.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDownload = resolve
        })
    )
    const p3 = svc.translate('Third message', 'auto')
    svc.dispose()
    resolveDownload({ modelPath: '/m', lexPath: '/l', vocabPath: '/v' })
    const r3 = await p3
    expect(r3.ok).toBe(false)
    expect(hoisted.workerInstances).toHaveLength(2)
  })

  it('aborts and awaits active downloads before clearing cache', async () => {
    const svc = new TranslationService({
      modelsDir,
      workerPath: '/tmp/fake-worker.js'
    })

    let aborted = false
    let clearedOrder: string[] = []
    hoisted.mockEnsureModelFiles.mockImplementationOnce(
      (_dir: unknown, _pair: unknown, _fetch: unknown, _onProg: unknown, _manifest: unknown, _bundled: unknown, opts?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener('abort', () => {
            aborted = true
            clearedOrder.push('download-aborted')
            reject(new Error('Translation model download canceled.'))
          })
        })
    )

    const p = svc.translate('Hello world', 'auto')
    const clearRes = await svc.clearCache()
    expect(aborted).toBe(true)
    expect(clearRes.ok).toBe(true)
    expect(clearedOrder).toEqual(['download-aborted'])
    const trRes = await p
    expect(trRes.ok).toBe(false)
    svc.dispose()
  })
})
