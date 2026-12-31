import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { app } from 'electron'
import { DEFAULT_SETTINGS, sanitizeSettings, type MrgaSettings } from '../core/settings-store'

function getSettingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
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
