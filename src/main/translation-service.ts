import { Worker } from 'worker_threads'
import {
  joinTranslatedSegments,
  resolveTranslationPair,
  splitMarkdownForTranslation,
  type TranslationPair,
  type TranslationTargetLang
} from '../core/translation'
import type {
  TranslateTextResult,
  TranslationCacheInfo,
  TranslationProgressEvent
} from '../shared/ipc'
import {
  clearTranslationCacheFiles,
  ensureModelFiles,
  getTranslationCacheInfo,
  type LocalModelPaths
} from './translation-models'

const MAX_LRU_ENTRIES = 200
const DEFAULT_IDLE_TIMEOUT_MS = 3 * 60 * 1000

type WorkerReply =
  | { id: number; ok: true; translatedChunks?: string[] }
  | { id: number; ok: false; error?: string }

interface PendingCall {
  resolve: (value: WorkerReply) => void
  reject: (err: Error) => void
}

export interface TranslationServiceOptions {
  modelsDir: string
  bundledModelsDir?: string
  workerPath: string
  fetchFn?: typeof fetch
  onProgress?: (event: TranslationProgressEvent) => void
  idleTimeoutMs?: number
  inactivityTimeoutMs?: number
}

export class TranslationService {
  private readonly modelsDir: string
  private readonly bundledModelsDir?: string
  private readonly workerPath: string
  private readonly fetchFn: typeof fetch
  private readonly onProgress?: (event: TranslationProgressEvent) => void
  private readonly idleTimeoutMs: number
  private readonly inactivityTimeoutMs?: number
  private worker: Worker | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private nextId = 1
  private readonly pending = new Map<number, PendingCall>()
  private readonly downloadPromises = new Map<TranslationPair, Promise<LocalModelPaths>>()
  private readonly downloadControllers = new Map<TranslationPair, AbortController>()
  private readonly lru = new Map<string, string>()
  private clearingPromise: Promise<void> | null = null

  constructor(options: TranslationServiceOptions) {
    this.modelsDir = options.modelsDir
    this.bundledModelsDir = options.bundledModelsDir
    this.workerPath = options.workerPath
    this.fetchFn = options.fetchFn ?? fetch
    this.onProgress = options.onProgress
    this.idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS
    this.inactivityTimeoutMs = options.inactivityTimeoutMs
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer()
    if (this.disposed || !this.worker || this.pending.size > 0 || this.idleTimeoutMs <= 0) {
      return
    }
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.pending.size === 0 && this.worker) {
        this.terminateWorker()
      }
    }, this.idleTimeoutMs)
    this.idleTimer.unref?.()
  }

  private terminateWorker(reason?: Error): void {
    this.clearIdleTimer()
    const worker = this.worker
    this.worker = null
    if (reason) {
      this.rejectAllPending(reason)
    }
    if (worker) {
      void worker.terminate()
    }
  }

  private rejectAllPending(reason: Error): void {
    for (const call of this.pending.values()) {
      call.reject(reason)
    }
    this.pending.clear()
  }

  private ensureWorker(): Worker {
    if (this.disposed) {
      throw new Error('Translation service disposed.')
    }
    if (this.worker) return this.worker
    const worker = new Worker(this.workerPath)
    worker.on('message', (reply: WorkerReply) => {
      if (this.worker !== worker) return
      const entry = this.pending.get(reply.id)
      if (!entry) return
      this.pending.delete(reply.id)
      entry.resolve(reply)
      if (this.pending.size === 0) {
        this.scheduleIdleShutdown()
      }
    })
    worker.on('error', (err) => {
      if (this.worker !== worker) return
      this.clearIdleTimer()
      this.worker = null
      this.rejectAllPending(err instanceof Error ? err : new Error('Translation worker error.'))
    })
    worker.on('exit', (code) => {
      if (this.worker !== worker) return
      this.clearIdleTimer()
      this.worker = null
      if (this.pending.size > 0) {
        this.rejectAllPending(new Error(`Translation worker exited (${code}).`))
      }
    })
    this.worker = worker
    return worker
  }

  private sendWorker(payload: Record<string, unknown>): Promise<WorkerReply> {
    if (this.disposed) {
      return Promise.reject(new Error('Translation service disposed.'))
    }
    this.clearIdleTimer()
    const id = this.nextId++
    const worker = this.ensureWorker()
    return new Promise<WorkerReply>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        worker.postMessage({ ...payload, id })
      } catch (err) {
        this.pending.delete(id)
        reject(err instanceof Error ? err : new Error('Could not send message to translation worker.'))
      }
    })
  }

  private abortAllDownloads(): void {
    for (const controller of this.downloadControllers.values()) {
      controller.abort()
    }
    this.downloadControllers.clear()
  }

  private getModelPaths(pair: TranslationPair): Promise<LocalModelPaths> {
    const existing = this.downloadPromises.get(pair)
    if (existing) return existing
    const controller = new AbortController()
    this.downloadControllers.set(pair, controller)
    const p = ensureModelFiles(
      this.modelsDir,
      pair,
      this.fetchFn,
      this.onProgress,
      undefined,
      this.bundledModelsDir,
      {
        signal: controller.signal,
        inactivityTimeoutMs: this.inactivityTimeoutMs
      }
    ).finally(() => {
      if (this.downloadControllers.get(pair) === controller) {
        this.downloadControllers.delete(pair)
      }
      this.downloadPromises.delete(pair)
    })
    this.downloadPromises.set(pair, p)
    return p
  }

  private getCached(key: string): string | undefined {
    const value = this.lru.get(key)
    if (value !== undefined) {
      this.lru.delete(key)
      this.lru.set(key, value)
    }
    return value
  }

  private setCached(key: string, value: string): void {
    if (this.lru.has(key)) this.lru.delete(key)
    this.lru.set(key, value)
    if (this.lru.size > MAX_LRU_ENTRIES) {
      const oldest = this.lru.keys().next().value
      if (oldest !== undefined) this.lru.delete(oldest)
    }
  }

  public async translate(
    text: string,
    target: TranslationTargetLang = 'auto'
  ): Promise<TranslateTextResult> {
    if (this.disposed) {
      return { ok: false, error: 'Translation service disposed.' }
    }
    const trimmed = text.trim()
    if (!trimmed) {
      return { ok: false, error: 'Nothing to translate.' }
    }

    const { from, to, pair, unchanged } = resolveTranslationPair(text, target)
    if (unchanged || !pair) {
      return { ok: true, translatedText: text, from, to, unchanged: true }
    }

    if (this.clearingPromise) {
      await this.clearingPromise
      if (this.disposed) {
        return { ok: false, error: 'Translation service disposed.' }
      }
    }

    const cacheKey = `${pair}:${text}`
    const cached = this.getCached(cacheKey)
    if (cached !== undefined) {
      return { ok: true, translatedText: cached, from, to }
    }

    try {
      const modelPaths = await this.getModelPaths(pair)
      if (this.clearingPromise) {
        await this.clearingPromise
      }
      if (this.disposed) {
        return { ok: false, error: 'Translation service disposed.' }
      }
      this.onProgress?.({ pair, phase: 'loading', percent: 100 })

      const segments = splitMarkdownForTranslation(text)
      const textChunks = segments.filter((s) => s.kind === 'text').map((s) => s.value)
      if (textChunks.length === 0) {
        this.onProgress?.({ pair, phase: 'ready', percent: 100 })
        return { ok: true, translatedText: text, from, to }
      }

      const reply = await this.sendWorker({
        type: 'translate',
        pair,
        modelPath: modelPaths.modelPath,
        lexPath: modelPaths.lexPath,
        vocabPath: modelPaths.vocabPath,
        chunks: textChunks
      })

      if (!reply.ok) {
        return { ok: false, error: reply.error || 'Local translation failed.' }
      }

      const translatedText = joinTranslatedSegments(segments, reply.translatedChunks ?? [])
      this.setCached(cacheKey, translatedText)
      this.onProgress?.({ pair, phase: 'ready', percent: 100 })
      return { ok: true, translatedText, from, to }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not translate text.'
      }
    }
  }

  public getCacheInfo(): TranslationCacheInfo {
    return getTranslationCacheInfo(this.modelsDir, undefined, this.bundledModelsDir)
  }

  public async clearCache(): Promise<{ ok: boolean; error?: string }> {
    if (this.clearingPromise) {
      await this.clearingPromise
      return { ok: true }
    }
    let finishClear!: () => void
    this.clearingPromise = new Promise<void>((resolve) => {
      finishClear = resolve
    })
    try {
      this.abortAllDownloads()
      const activeDownloads = Array.from(this.downloadPromises.values())
      if (activeDownloads.length > 0) {
        await Promise.allSettled(activeDownloads)
      }
      this.terminateWorker(new Error('Translation cache cleared.'))
      this.lru.clear()
      clearTranslationCacheFiles(this.modelsDir)
      return { ok: true }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not clear translation cache.'
      }
    } finally {
      this.clearingPromise = null
      finishClear()
    }
  }

  public dispose(): void {
    this.disposed = true
    this.abortAllDownloads()
    this.terminateWorker(new Error('Translation service disposed.'))
  }
}
