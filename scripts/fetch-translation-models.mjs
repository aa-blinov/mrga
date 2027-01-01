import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE_URL = 'https://firefox-settings-attachments.cdn.mozilla.net/'

const EN_RU_ASSETS = [
  {
    filename: 'model.enru.intgemm.alphas.bin',
    location: 'main-workspace/translations-models/db6b48bb-b563-4ea1-bbf4-b033fa9cc482.bin',
    size: 31561787,
    sha256: '184cb5cda528eeefc0f75f5d0035d787b71d74af135e3c5608d01ae02ecfb920'
  },
  {
    filename: 'lex.50.50.enru.s2t.bin',
    location: 'main-workspace/translations-models/e88cc45c-0e0b-45d3-a957-8d1ba3a9b5aa.bin',
    size: 2774540,
    sha256: '4d91839726b960e70b6d05c53d0cffd16262832b1c0e1ea99d66f412dcc6a239'
  },
  {
    filename: 'vocab.enru.spm',
    location: 'main-workspace/translations-models/568807dd-9620-4c4d-a0b5-d651d64c0ab0.spm',
    size: 904455,
    sha256: '56ee63e14e8cb926c394242adc3ed7cc602644c3d33058cff2ce2959d52a6258'
  }
]

function verifyFile(filePath, expectedSize, expectedSha256) {
  if (!existsSync(filePath)) return false
  if (statSync(filePath).size !== expectedSize) return false
  const digest = createHash('sha256').update(readFileSync(filePath)).digest('hex')
  return digest === expectedSha256
}

async function downloadAsset(targetDir, asset) {
  const destPath = join(targetDir, asset.filename)
  if (verifyFile(destPath, asset.size, asset.sha256)) {
    console.log(`[models] ok (cached): ${asset.filename}`)
    return
  }

  const partPath = `${destPath}.part`
  const url = `${BASE_URL}${asset.location}`
  console.log(`[models] downloading: ${asset.filename} (${(asset.size / 1048576).toFixed(1)} MB)`)

  try {
    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${asset.filename}`)
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength !== asset.size) {
      throw new Error(`Size mismatch for ${asset.filename}: got ${buf.byteLength}, expected ${asset.size}`)
    }
    const digest = createHash('sha256').update(buf).digest('hex')
    if (digest !== asset.sha256) {
      throw new Error(`Checksum mismatch for ${asset.filename}`)
    }
    writeFileSync(partPath, buf)
    renameSync(partPath, destPath)
    console.log(`[models] verified: ${asset.filename}`)
  } catch (err) {
    rmSync(partPath, { force: true })
    throw err
  }
}

async function main() {
  const outDir = join(ROOT, 'build', 'translation-models', 'en-ru')
  mkdirSync(outDir, { recursive: true })
  for (const asset of EN_RU_ASSETS) {
    await downloadAsset(outDir, asset)
  }
  console.log(`[models] en-ru ready in ${outDir}`)
}

main().catch((err) => {
  console.error('[models] failed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
