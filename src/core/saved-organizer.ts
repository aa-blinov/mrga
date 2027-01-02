import type { RedditPost } from './reddit-types'

export const UNTAGGED_SAVED_FOLDER = '__untagged__'
export const MAX_SAVED_FOLDERS = 40

const RESERVED_FOLDER_NAMES = new Set([
  UNTAGGED_SAVED_FOLDER,
  '__proto__',
  'constructor',
  'prototype'
])

function getItemFolders(assignments: Record<string, string[]>, postId: string): string[] {
  return Object.prototype.hasOwnProperty.call(assignments, postId) ? assignments[postId] ?? [] : []
}

export function normalizeSavedFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 32)
  if (!cleaned || RESERVED_FOLDER_NAMES.has(cleaned.toLowerCase())) return ''
  return cleaned
}

export function validateSavedFolderName(
  folders: string[],
  raw: string
): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 32)
  if (!trimmed) {
    return { ok: false, error: 'Enter a folder name.' }
  }
  if (RESERVED_FOLDER_NAMES.has(trimmed.toLowerCase())) {
    return { ok: false, error: 'This folder name is reserved.' }
  }
  const key = trimmed.toLowerCase()
  if (folders.some((f) => f.toLowerCase() === key)) {
    return { ok: false, error: 'A folder with this name already exists.' }
  }
  if (folders.length >= MAX_SAVED_FOLDERS) {
    return { ok: false, error: `Maximum of ${MAX_SAVED_FOLDERS} folders reached.` }
  }
  return { ok: true, name: trimmed }
}

export function sanitizeSavedFolders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const clean = normalizeSavedFolderName(item)
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(clean)
    if (result.length >= MAX_SAVED_FOLDERS) break
  }
  return result
}

export function sanitizeSavedItemFolders(
  raw: unknown,
  allowedFolders?: string[]
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const canonical = new Map<string, string>()
  if (allowedFolders) {
    for (const folder of allowedFolders) {
      canonical.set(folder.toLowerCase(), folder)
    }
  }

  const out: Record<string, string[]> = {}
  for (const [postIdRaw, listRaw] of Object.entries(raw as Record<string, unknown>)) {
    const postId = postIdRaw.trim()
    if (
      !postId ||
      postId === '__proto__' ||
      postId === 'constructor' ||
      postId === 'prototype' ||
      !Array.isArray(listRaw)
    ) {
      continue
    }
    const seen = new Set<string>()
    const list: string[] = []
    for (const item of listRaw) {
      if (typeof item !== 'string') continue
      const clean = normalizeSavedFolderName(item)
      if (!clean) continue
      const key = clean.toLowerCase()
      if (allowedFolders && !canonical.has(key)) continue
      if (seen.has(key)) continue
      seen.add(key)
      list.push(canonical.get(key) ?? clean)
    }
    if (list.length > 0) {
      out[postId] = list
    }
  }
  return out
}

export function addSavedFolder(folders: string[], name: string): string[] {
  const clean = normalizeSavedFolderName(name)
  if (!clean) return folders
  const key = clean.toLowerCase()
  if (folders.some((f) => f.toLowerCase() === key)) return folders
  if (folders.length >= MAX_SAVED_FOLDERS) return folders
  return [...folders, clean]
}

export function deleteSavedFolder(
  folders: string[],
  assignments: Record<string, string[]>,
  folderName: string
): { savedFolders: string[]; savedItemFolders: Record<string, string[]> } {
  const targetKey = normalizeSavedFolderName(folderName).toLowerCase()
  if (!targetKey) return { savedFolders: folders, savedItemFolders: assignments }

  const savedFolders = folders.filter((f) => f.toLowerCase() !== targetKey)
  const savedItemFolders: Record<string, string[]> = {}
  for (const [postId, list] of Object.entries(assignments)) {
    const next = list.filter((f) => f.toLowerCase() !== targetKey)
    if (next.length > 0) {
      savedItemFolders[postId] = next
    }
  }
  return { savedFolders, savedItemFolders }
}

export function toggleSavedItemFolder(
  folders: string[],
  assignments: Record<string, string[]>,
  postId: string,
  folderName: string
): { savedFolders: string[]; savedItemFolders: Record<string, string[]> } {
  const cleanPostId = postId.trim()
  const cleanFolder = normalizeSavedFolderName(folderName)
  if (
    !cleanPostId ||
    cleanPostId === '__proto__' ||
    cleanPostId === 'constructor' ||
    cleanPostId === 'prototype' ||
    !cleanFolder
  ) {
    return { savedFolders: folders, savedItemFolders: assignments }
  }

  const key = cleanFolder.toLowerCase()
  const existingFolder = folders.find((f) => f.toLowerCase() === key)
  const canonicalName = existingFolder ?? cleanFolder
  const savedFolders = existingFolder ? folders : addSavedFolder(folders, cleanFolder)
  if (!existingFolder && savedFolders === folders) {
    return { savedFolders: folders, savedItemFolders: assignments }
  }

  const currentList = getItemFolders(assignments, cleanPostId)
  const hasFolder = currentList.some((f) => f.toLowerCase() === key)
  const nextList = hasFolder
    ? currentList.filter((f) => f.toLowerCase() !== key)
    : [...currentList, canonicalName]

  const savedItemFolders = { ...assignments }
  if (nextList.length > 0) {
    savedItemFolders[cleanPostId] = nextList
  } else {
    delete savedItemFolders[cleanPostId]
  }
  return { savedFolders, savedItemFolders }
}

export function filterSavedPosts(
  posts: RedditPost[],
  options: {
    query: string
    folder: string | null
    assignments: Record<string, string[]>
  }
): RedditPost[] {
  const { query, folder, assignments } = options
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const folderKey = folder ? folder.toLowerCase() : null

  return posts.filter((post) => {
    const postFolders = getItemFolders(assignments, post.id)
    if (folderKey === UNTAGGED_SAVED_FOLDER) {
      if (postFolders.length > 0) return false
    } else if (folderKey) {
      if (!postFolders.some((f) => f.toLowerCase() === folderKey)) return false
    }

    if (tokens.length === 0) return true
    const haystack = [
      post.title,
      post.subreddit,
      post.author,
      post.selftext,
      post.domain,
      post.flairText ?? '',
      postFolders.join(' ')
    ]
      .join(' ')
      .toLowerCase()

    return tokens.every((tok) => haystack.includes(tok))
  })
}

export function countSavedFolders(
  posts: RedditPost[],
  folders: string[],
  assignments: Record<string, string[]>
): { total: number; untagged: number; byFolder: Record<string, number> } {
  const byFolder: Record<string, number> = Object.create(null) as Record<string, number>
  const keyToName = new Map<string, string>()
  for (const f of folders) {
    byFolder[f] = 0
    keyToName.set(f.toLowerCase(), f)
  }

  let untagged = 0
  for (const post of posts) {
    const list = getItemFolders(assignments, post.id)
    const matchedKeys = new Set<string>()
    for (const item of list) {
      const key = item.toLowerCase()
      const canonical = keyToName.get(key)
      if (canonical && !matchedKeys.has(key)) {
        matchedKeys.add(key)
        byFolder[canonical] = (byFolder[canonical] ?? 0) + 1
      }
    }
    if (matchedKeys.size === 0) {
      untagged += 1
    }
  }

  return { total: posts.length, untagged, byFolder }
}
