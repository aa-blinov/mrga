import { existsSync, readFileSync } from 'fs'
import { resolve } from 'path'
import { describe, expect, it } from 'vitest'
import { isAllowedPermission, isSafeAppNavigation } from '@core/app-security'

const ROOT = resolve(__dirname, '../..')

describe('app-security', () => {
  it('uses default-deny permission policy allowing only fullscreen and clipboard-sanitized-write', () => {
    expect(isAllowedPermission('fullscreen')).toBe(true)
    expect(isAllowedPermission('clipboard-sanitized-write')).toBe(true)

    for (const denied of [
      'media',
      'mediaKeySystem',
      'geolocation',
      'notifications',
      'midi',
      'midiSysex',
      'pointerLock',
      'openExternal',
      'hid',
      'serial',
      'usb',
      'bluetooth'
    ]) {
      expect(isAllowedPermission(denied)).toBe(false)
    }
  })

  it('allows only local file:// or exact dev renderer origin navigation', () => {
    expect(isSafeAppNavigation('file:///app/out/renderer/index.html', null)).toBe(true)
    expect(isSafeAppNavigation('http://localhost:5173/', 'http://localhost:5173')).toBe(true)
    expect(isSafeAppNavigation('http://localhost:5173/index.html', 'http://localhost:5173')).toBe(true)

    expect(isSafeAppNavigation('https://old.reddit.com/', 'http://localhost:5173')).toBe(false)
    expect(isSafeAppNavigation('http://localhost:5173.evil.example/', 'http://localhost:5173')).toBe(false)
    expect(isSafeAppNavigation('javascript:alert(1)', null)).toBe(false)
    expect(isSafeAppNavigation('not-a-url', null)).toBe(false)
  })

  it('keeps release metadata consistent across package.json, electron-builder.yml, and entitlements', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf-8'))
    const builderYml = readFileSync(resolve(ROOT, 'electron-builder.yml'), 'utf-8')
    const entitlementsPath = resolve(ROOT, 'build/entitlements.mac.plist')

    expect(pkg.name).toBe('mrga')
    expect(pkg.productName).toBe('MRGA')
    expect(pkg.version).toBe('1.1.15')
    expect(pkg.license).toBe('MIT')
    expect(pkg.author?.name).toBe('Alexander Blinov')
    expect(pkg.author?.email).toBe('148046819+aa-blinov@users.noreply.github.com')
    expect(pkg.homepage).toBe('https://aa-blinov.github.io/mrga/')
    expect(pkg.repository?.url).toContain('github.com/aa-blinov/mrga')
    expect(pkg.bugs?.url).toContain('github.com/aa-blinov/mrga/issues')
    expect(pkg.desktopName).toBe('mrga.desktop')
    expect(pkg.engines?.node).toBe('>=22.0.0')

    expect(builderYml).toContain('appId: app.mrga.desktop')
    expect(builderYml).toContain('productName: MRGA')
    expect(builderYml).toContain('copyright: "Copyright © 2026 Alexander Blinov"')
    expect(builderYml).toContain('NSAllowsArbitraryLoads: false')
    expect(builderYml).toContain('ITSAppUsesNonExemptEncryption: false')
    expect(builderYml).toContain('hardenedRuntime: true')
    expect(builderYml).toContain('afterPack: scripts/after-pack.cjs')
    expect(builderYml).toContain('!out/tsc-*/**')
    expect(builderYml).toContain('syncDesktopName: true')
    expect(builderYml).not.toContain('hello@mrga.app')
    expect(builderYml).not.toContain('github.com/mrga-app')

    expect(existsSync(resolve(ROOT, 'scripts/after-pack.cjs'))).toBe(true)
    expect(existsSync(entitlementsPath)).toBe(true)
    expect(existsSync(resolve(ROOT, 'LICENSE'))).toBe(true)
    expect(existsSync(resolve(ROOT, 'README.md'))).toBe(true)
    expect(existsSync(resolve(ROOT, 'CHANGELOG.md'))).toBe(true)
  })
})
