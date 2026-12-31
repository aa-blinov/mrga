'use strict'

const { execFileSync } = require('child_process')
const { existsSync } = require('fs')
const { join, resolve } = require('path')

function setAtsDisabled(plistPath) {
  try {
    execFileSync('/usr/libexec/PlistBuddy', [
      '-c',
      'Set :NSAppTransportSecurity:NSAllowsArbitraryLoads false',
      plistPath
    ])
  } catch {
    try {
      execFileSync('/usr/libexec/PlistBuddy', [
        '-c',
        'Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool false',
        plistPath
      ])
    } catch {
      execFileSync('/usr/libexec/PlistBuddy', [
        '-c',
        'Add :NSAppTransportSecurity dict',
        plistPath
      ])
      execFileSync('/usr/libexec/PlistBuddy', [
        '-c',
        'Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool false',
        plistPath
      ])
    }
  }
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return

  const productName = context.packager.appInfo.productFilename
  const appPath = join(context.appOutDir, `${productName}.app`)
  const plistPath = join(appPath, 'Contents', 'Info.plist')
  if (!existsSync(plistPath)) return

  // Electron's base Info.plist sets NSAllowsArbitraryLoads=true and electron-builder
  // preserves it during merge, so force it false explicitly before signing.
  setAtsDisabled(plistPath)

  // Unsigned open-source builds skip developer signing, leaving Electron's
  // linker-signed Mach-O with a broken resource seal after Info.plist/asar edits.
  // Ad-hoc re-signing seals Info.plist and resources cleanly on Apple Silicon.
  if (!process.env.CSC_LINK) {
    const entitlementsPath = resolve(__dirname, '..', 'build', 'entitlements.mac.plist')
    const args = ['--force', '--deep', '--sign', '-']
    if (existsSync(entitlementsPath)) {
      args.push('--entitlements', entitlementsPath)
    }
    args.push(appPath)
    execFileSync('codesign', args, { stdio: 'inherit' })
  }
}
