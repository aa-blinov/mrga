import { readFileSync } from 'fs'
import { join } from 'path'
import { parentPort } from 'worker_threads'
// @anylang/bergamot-wasm: zero-dependency MPL-2.0 WebAssembly Marian/Bergamot engine
// chosen for fast offline EN<->RU translation without native C++ addons.
import createBergamotModule from '@anylang/bergamot-wasm'

type BergamotModule = Awaited<ReturnType<typeof createBergamotModule>>
type TranslationModelInstance = InstanceType<BergamotModule['TranslationModel']>
type BlockingServiceInstance = InstanceType<BergamotModule['BlockingService']>

const MODEL_CONFIG_YAML = `beam-size: 1
normalize: 1.0
word-penalty: 0
cpu-threads: 0
gemm-precision: int8shiftAlphaAll
skip-cost: true
alignment: soft
quiet: true
quiet-translation: true
max-length-break: 128
mini-batch-words: 1024
workspace: 128
max-length-factor: 2.0
`

type WorkerRequest =
  | {
      id: number
      type: 'translate'
      pair: string
      modelPath: string
      lexPath: string
      vocabPath: string
      chunks: string[]
    }
  | {
      id: number
      type: 'unload'
    }

let bergamotPromise: Promise<BergamotModule> | null = null
let service: BlockingServiceInstance | null = null
const models = new Map<string, TranslationModelInstance>()

async function getBergamot(): Promise<BergamotModule> {
  if (!bergamotPromise) {
    const wasmPath = join(__dirname, 'bergamot-translator-worker.wasm')
    const wasmBinary = readFileSync(wasmPath)
    bergamotPromise = createBergamotModule({ wasmBinary }).catch((err) => {
      bergamotPromise = null
      throw err
    })
  }
  return bergamotPromise
}

function loadAligned(bergamot: BergamotModule, filePath: string, alignment: number) {
  const bytes = readFileSync(filePath)
  const mem = new bergamot.AlignedMemory(bytes.byteLength, alignment)
  mem.getByteArrayView().set(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength))
  return mem
}

async function ensureModel(
  pair: string,
  modelPath: string,
  lexPath: string,
  vocabPath: string
): Promise<{ bergamot: BergamotModule; service: BlockingServiceInstance; model: TranslationModelInstance }> {
  const bergamot = await getBergamot()
  if (!service) {
    service = new bergamot.BlockingService({ cacheSize: 2048 })
  }
  let model = models.get(pair)
  if (!model) {
    let modelMem: ReturnType<typeof loadAligned> | null = null
    let lexMem: ReturnType<typeof loadAligned> | null = null
    let vocabMem: ReturnType<typeof loadAligned> | null = null
    let vocabs: InstanceType<BergamotModule['AlignedMemoryList']> | null = null
    try {
      modelMem = loadAligned(bergamot, modelPath, 256)
      lexMem = loadAligned(bergamot, lexPath, 64)
      vocabMem = loadAligned(bergamot, vocabPath, 64)
      vocabs = new bergamot.AlignedMemoryList()
      vocabs.push_back(vocabMem)
      model = new bergamot.TranslationModel(MODEL_CONFIG_YAML, modelMem, lexMem, vocabs, null)
      models.set(pair, model)
    } catch (err) {
      try { vocabs?.delete() } catch { /* ignore */ }
      try { vocabMem?.delete() } catch { /* ignore */ }
      try { lexMem?.delete() } catch { /* ignore */ }
      try { modelMem?.delete() } catch { /* ignore */ }
      throw err
    }
  }
  return { bergamot, service, model }
}

function unloadAll(): void {
  for (const model of models.values()) {
    try {
      model.delete()
    } catch {
      // Ignore cleanup error during unload
    }
  }
  models.clear()
  if (service) {
    try {
      service.delete()
    } catch {
      // Ignore cleanup error during unload
    }
    service = null
  }
}

if (parentPort) {
  const port = parentPort
  port.on('message', async (msg: WorkerRequest) => {
    try {
      if (msg.type === 'unload') {
        unloadAll()
        port.postMessage({ id: msg.id, ok: true })
        return
      }

      if (msg.chunks.length === 0) {
        port.postMessage({ id: msg.id, ok: true, translatedChunks: [] })
        return
      }

      const { bergamot, service: svc, model } = await ensureModel(
        msg.pair,
        msg.modelPath,
        msg.lexPath,
        msg.vocabPath
      )

      const input = new bergamot.VectorString()
      const options = new bergamot.VectorResponseOptions()
      for (const chunk of msg.chunks) {
        input.push_back(chunk)
        options.push_back({ alignment: false, html: false, qualityScores: false })
      }

      const response = svc.translate(model, input, options)
      const translatedChunks: string[] = []
      try {
        for (let i = 0; i < msg.chunks.length; i += 1) {
          translatedChunks.push(response.get(i).getTranslatedText())
        }
      } finally {
        response.delete()
        input.delete()
        options.delete()
      }

      port.postMessage({ id: msg.id, ok: true, translatedChunks })
    } catch (err) {
      port.postMessage({
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : 'Local translation failed.'
      })
    }
  })
}
