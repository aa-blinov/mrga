import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { mkdir, rename, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { app } from 'electron'
import { DEFAULT_SETTINGS, sanitizeSettings, type MrgaSettings } from '../core/settings-store'

let writeChain: Promise<void> = Promise.resolve()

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
  try {
    const filePath = getSettingsPath()
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, JSON.stringify(sanitizeSettings(settings), null, 2), 'utf-8')
  } catch {
    // Ignore persistence write errors in restricted environments
  }
}

export function savePersistedSettingsAsync(settings: MrgaSettings): Promise<void> {
  const payload = JSON.stringify(sanitizeSettings(settings), null, 2)
  writeChain = writeChain.then(async () => {
    try {
      const filePath = getSettingsPath()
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
