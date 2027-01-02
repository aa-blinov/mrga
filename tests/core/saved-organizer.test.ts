import { describe, expect, it } from 'vitest'
import type { RedditPost } from '@core/reddit-types'
import {
  addSavedFolder,
  countSavedFolders,
  deleteSavedFolder,
  filterSavedPosts,
  MAX_SAVED_FOLDERS,
  normalizeSavedFolderName,
  sanitizeSavedFolders,
  sanitizeSavedItemFolders,
  toggleSavedItemFolder,
  UNTAGGED_SAVED_FOLDER,
  validateSavedFolderName
} from '@core/saved-organizer'

function makePost(overrides: Partial<RedditPost> = {}): RedditPost {
  return {
    id: 'p1',
    fullname: 't3_p1',
    title: 'SQLite WAL tuning guide',
    author: 'alice',
    subreddit: 'database',
    domain: 'self.database',
    permalink: '/r/database/comments/p1/sqlite/',
    url: 'https://old.reddit.com/r/database/comments/p1/sqlite/',
    score: 10,
    likes: null,
    numComments: 2,
    createdUtc: 1700000000,
    thumbnailUrl: null,
    flairText: 'Guide',
    isSelf: true,
    selftext: 'Deep dive into write ahead logging.',
    saved: true,
    stickied: false,
    over18: false,
    spoiler: false,
    media: { kind: 'none' },
    ...overrides
  }
}

describe('saved-organizer', () => {
  it('normalizes and deduplicates saved folders and item assignments', () => {
    expect(normalizeSavedFolderName('  AI   Tools  ')).toBe('AI Tools')
    expect(normalizeSavedFolderName(UNTAGGED_SAVED_FOLDER)).toBe('')
    expect(normalizeSavedFolderName('__proto__')).toBe('')
    expect(normalizeSavedFolderName('constructor')).toBe('')
    expect(normalizeSavedFolderName('prototype')).toBe('')
    expect(normalizeSavedFolderName('   ')).toBe('')

    const folders = sanitizeSavedFolders([
      'AI Tools',
      'ai tools',
      '__proto__',
      'constructor',
      'prototype',
      'Linux',
      ''
    ])
    expect(folders).toEqual(['AI Tools', 'Linux'])

    const map = sanitizeSavedItemFolders(
      {
        p1: ['ai tools', 'AI Tools', 'Missing'],
        p2: ['linux'],
        p3: ['Missing']
      },
      folders
    )
    expect(map).toEqual({
      p1: ['AI Tools'],
      p2: ['Linux']
    })
  })

  it('adds, toggles, and deletes folders immutably', () => {
    const f1 = addSavedFolder([], 'Read Later')
    expect(f1).toEqual(['Read Later'])
    expect(addSavedFolder(f1, 'read later')).toEqual(['Read Later'])

    const toggledOn = toggleSavedItemFolder(f1, {}, 'p1', 'read later')
    expect(toggledOn.savedItemFolders).toEqual({ p1: ['Read Later'] })

    const autoCreated = toggleSavedItemFolder(
      toggledOn.savedFolders,
      toggledOn.savedItemFolders,
      'p1',
      'GPU'
    )
    expect(autoCreated.savedFolders).toEqual(['Read Later', 'GPU'])
    expect(autoCreated.savedItemFolders).toEqual({ p1: ['Read Later', 'GPU'] })

    const toggledOff = toggleSavedItemFolder(
      autoCreated.savedFolders,
      autoCreated.savedItemFolders,
      'p1',
      'Read Later'
    )
    expect(toggledOff.savedItemFolders).toEqual({ p1: ['GPU'] })

    const deleted = deleteSavedFolder(toggledOff.savedFolders, toggledOff.savedItemFolders, 'gpu')
    expect(deleted.savedFolders).toEqual(['Read Later'])
    expect(deleted.savedItemFolders).toEqual({})
  })

  it('filters saved posts by multi-token query and folder and counts folders accurately', () => {
    const p1 = makePost({ id: 'p1', title: 'SQLite WAL tuning', subreddit: 'database' })
    const p2 = makePost({
      id: 'p2',
      title: 'Local LLM setup on RTX 3060',
      subreddit: 'LocalLLaMA',
      author: 'bob',
      selftext: 'Using llama.cpp'
    })
    const p3 = makePost({
      id: 'p3',
      title: 'Minimal dotfiles',
      subreddit: 'unixporn',
      author: 'carol',
      selftext: ''
    })
    const posts = [p1, p2, p3]
    const folders = ['DB', 'AI']
    const assignments = { p1: ['DB'], p2: ['AI'] }

    expect(
      filterSavedPosts(posts, { query: 'rtx llama', folder: null, assignments }).map((p) => p.id)
    ).toEqual(['p2'])
    expect(
      filterSavedPosts(posts, { query: '', folder: 'db', assignments }).map((p) => p.id)
    ).toEqual(['p1'])
    expect(
      filterSavedPosts(posts, { query: '', folder: UNTAGGED_SAVED_FOLDER, assignments }).map(
        (p) => p.id
      )
    ).toEqual(['p3'])
    expect(
      filterSavedPosts(posts, { query: 'db sqlite', folder: null, assignments }).map((p) => p.id)
    ).toEqual(['p1'])

    const counts = countSavedFolders(posts, folders, assignments)
    expect(Object.getPrototypeOf(counts.byFolder)).toBeNull()
    expect(counts.total).toBe(3)
    expect(counts.untagged).toBe(1)
    expect({ ...counts.byFolder }).toEqual({ DB: 1, AI: 1 })
    expect(counts.byFolder['__proto__']).toBeUndefined()
    expect(counts.byFolder['constructor']).toBeUndefined()
  })

  it('validates folder names with user-facing reasons', () => {
    expect(validateSavedFolderName([], '   ')).toEqual({
      ok: false,
      error: 'Enter a folder name.'
    })
    expect(validateSavedFolderName([], '__proto__')).toEqual({
      ok: false,
      error: 'This folder name is reserved.'
    })
    expect(validateSavedFolderName(['AI'], 'ai')).toEqual({
      ok: false,
      error: 'A folder with this name already exists.'
    })
    const full = Array.from({ length: MAX_SAVED_FOLDERS }, (_, idx) => `F${idx}`)
    expect(validateSavedFolderName(full, 'Overflow')).toEqual({
      ok: false,
      error: `Maximum of ${MAX_SAVED_FOLDERS} folders reached.`
    })
    expect(validateSavedFolderName(['AI'], '  Linux  ')).toEqual({
      ok: true,
      name: 'Linux'
    })
  })

  it('rejects prototype pollution keys in savedItemFolders', () => {
    const raw = JSON.parse('{"__proto__":["Tech"],"constructor":["Bad"],"p1":["AI"]}')
    const sanitized = sanitizeSavedItemFolders(raw, ['Tech', 'AI'])
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype)
    expect(sanitized).toEqual({ p1: ['AI'] })
    const toggled = toggleSavedItemFolder(['Tech'], {}, '__proto__', 'Tech')
    expect(toggled.savedItemFolders).toEqual({})
  })
})
