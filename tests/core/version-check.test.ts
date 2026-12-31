import { describe, expect, it } from 'vitest'
import { isNewerVersion, normalizeVersionString } from '@core/version-check'

describe('version-check', () => {
  it('strips leading v prefix', () => {
    expect(normalizeVersionString('v1.1.0')).toBe('1.1.0')
    expect(normalizeVersionString('1.0.3')).toBe('1.0.3')
  })

  it('compares semantic versions numerically', () => {
    expect(isNewerVersion('v1.1.0', '1.0.3')).toBe(true)
    expect(isNewerVersion('v1.0.10', '1.0.9')).toBe(true)
    expect(isNewerVersion('v2.0.0', '1.9.9')).toBe(true)
    expect(isNewerVersion('v1.0.3', '1.0.3')).toBe(false)
    expect(isNewerVersion('v1.0.2', '1.0.3')).toBe(false)
    expect(isNewerVersion('invalid', '1.0.3')).toBe(false)
    expect(isNewerVersion('v1.1.0', 'bad')).toBe(false)
  })
})
