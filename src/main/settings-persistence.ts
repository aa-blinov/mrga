import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { mkdir, rename, rm, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { app } from 'electron'
import { DEFAULT_SETTINGS, sanitizeSettings, type MrgaSettings } from '../core/settings-store'

let writeChain: Promise<void> = Promise.resolve()
let generation = 0
let tmpSeq = 0

function getSettingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function getSettingsBackupPath(): string {
  return join(app.getPath('userData'), 'settings.backup.json')
}

export function backupPersistedSettings(): void {
  try {
    const filePath = getSettingsPath()
    if (!existsSync(filePath)) return
    const backupPath = getSettingsBackupPath()
    mkdirSync(dirname(backupPath), { recursive: true })
    copyFileSync(filePath, backupPath)
  } catch {
    // Ignore backup errors in restricted environments
  }
}

export function loadPersistedSettings(): MrgaSettings {
  try {
    const filePath = getSettingsPath()
    if (!existsSync(filePath)) return { ...DEFAULT_SETTINGS, favorites: [], recentSubreddits: [] }
    const raw = JSON.parse(readFileSync(filePath, 'utf-8'))
    return sanitizeSettings(raw)
  } catch {
    return { ...DEFAULT_SETTINGS, favorites: [], recentSubreddits: [] }
  }
}

export function savePersistedSettings(settings: MrgaSettings): void {
  generation += 1
  try {
    const filePath = getSettingsPath()
    const tmpPath = `${filePath}.tmp`
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(tmpPath, JSON.stringify(sanitizeSettings(settings), null, 2), 'utf-8')
    renameSync(tmpPath, filePath)
  } catch {
    // Ignore persistence write errors in restricted environments
  }
}

export function savePersistedSettingsAsync(settings: MrgaSettings): Promise<void> {
  const payload = JSON.stringify(sanitizeSettings(settings), null, 2)
  const myGen = generation
  writeChain = writeChain.then(async () => {
    if (myGen !== generation) return
    try {
      const filePath = getSettingsPath()
      const tmpPath = `${filePath}.${++tmpSeq}.async.tmp`
      await mkdir(dirname(filePath), { recursive: true })
      if (myGen !== generation) return
      await writeFile(tmpPath, payload, 'utf-8')
      if (myGen !== generation) {
        await rm(tmpPath, { force: true }).catch(() => undefined)
        return
      }
      await rename(tmpPath, filePath)
    } catch {
      // Ignore persistence write errors in restricted environments
    }
  })
  return writeChain
}
