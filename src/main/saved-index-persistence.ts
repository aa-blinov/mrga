import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { mkdir, rename, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { app } from 'electron'
import {
  emptySavedIndexState,
  sanitizeSavedIndexState,
  type SavedIndexState
} from '../core/saved-index'

let writeChain: Promise<void> = Promise.resolve()

function getSavedIndexPath(userDataDir?: string): string {
  const base = userDataDir ?? app.getPath('userData')
  return join(base, 'saved-index.json')
}

export function loadSavedIndexState(
  username: string | null,
  userDataDir?: string
): SavedIndexState {
  try {
    const filePath = getSavedIndexPath(userDataDir)
    if (!existsSync(filePath)) return emptySavedIndexState(username)
    const raw = JSON.parse(readFileSync(filePath, 'utf-8'))
    return sanitizeSavedIndexState(raw, username)
  } catch {
    return emptySavedIndexState(username)
  }
}

export function saveSavedIndexStateAsync(
  state: SavedIndexState,
  userDataDir?: string
): Promise<void> {
  const clean = sanitizeSavedIndexState(state, state.username)
  const payload = JSON.stringify(clean)
  const filePath = getSavedIndexPath(userDataDir)
  writeChain = writeChain.then(async () => {
    try {
      const tmpPath = `${filePath}.tmp`
      await mkdir(dirname(filePath), { recursive: true })
      await writeFile(tmpPath, payload, 'utf-8')
      await rename(tmpPath, filePath)
    } catch {
      // Ignore persistence write errors in restricted environments
    }
  })
  return writeChain
}

export function saveSavedIndexStateSync(
  state: SavedIndexState,
  userDataDir?: string
): void {
  try {
    const clean = sanitizeSavedIndexState(state, state.username)
    const filePath = getSavedIndexPath(userDataDir)
    const tmpPath = `${filePath}.tmp`
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(tmpPath, JSON.stringify(clean), 'utf-8')
    renameSync(tmpPath, filePath)
  } catch {
    // Ignore persistence write errors in restricted environments
  }
}

export function clearSavedIndexFile(userDataDir?: string): void {
  try {
    const filePath = getSavedIndexPath(userDataDir)
    rmSync(filePath, { force: true })
    rmSync(`${filePath}.tmp`, { force: true })
  } catch {
    // Ignore cleanup errors in restricted environments
  }
}
