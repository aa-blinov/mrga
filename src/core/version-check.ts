function parseSemverParts(raw: string): [number, number, number] | null {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0].split('+')[0]
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!match) return null
  return [
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10),
    Number.parseInt(match[3], 10)
  ]
}

export function normalizeVersionString(raw: string): string {
  return raw.trim().replace(/^v/i, '')
}

export function isNewerVersion(latestTag: string, currentVersion: string): boolean {
  const latest = parseSemverParts(latestTag)
  const current = parseSemverParts(currentVersion)
  if (!latest || !current) return false

  for (let i = 0; i < 3; i += 1) {
    if (latest[i] > current[i]) return true
    if (latest[i] < current[i]) return false
  }
  return false
}
