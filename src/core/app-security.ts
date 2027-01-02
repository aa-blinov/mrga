const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write'])

export function isAllowedPermission(permission: string): boolean {
  return ALLOWED_PERMISSIONS.has(permission)
}

export function isSafeAppNavigation(
  targetUrl: string,
  rendererDevOrigin: string | null,
  allowedFileUrl?: string | null
): boolean {
  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return false
  }
  if (parsed.protocol === 'file:') {
    if (!allowedFileUrl) return true
    try {
      const allowed = new URL(allowedFileUrl)
      return parsed.protocol === 'file:' && parsed.pathname === allowed.pathname
    } catch {
      return false
    }
  }
  if (rendererDevOrigin) {
    try {
      const allowedOrigin = new URL(rendererDevOrigin).origin
      return parsed.origin === allowedOrigin
    } catch {
      return false
    }
  }
  return false
}
