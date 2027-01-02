import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { emptySavedIndexState, upsertSavedIndexState } from '../../src/core/saved-index'
import {
  clearSavedIndexFile,
  loadSavedIndexState,
  saveSavedIndexStateAsync,
  saveSavedIndexStateSync
} from '../../src/main/saved-index-persistence'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mrga-saved-index-'))
  tempDirs.push(dir)
  return dir
}

const SAMPLE_POST = {
  id: 's1',
  fullname: 't3_s1',
  title: 'Saved post',
  author: 'alice',
  subreddit: 'rust',
  domain: 'self.rust',
  permalink: '/r/rust/comments/s1/saved/',
  url: 'https://old.reddit.com/r/rust/comments/s1/saved/',
  score: 10,
  likes: null,
  numComments: 0,
  createdUtc: 1700000000,
  thumbnailUrl: null,
  flairText: null,
  isSelf: true,
  selftext: '',
  saved: true,
  stickied: false,
  over18: false,
  spoiler: false,
  media: { kind: 'none' as const }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('saved-index-persistence', () => {
  it('recovers from corrupt JSON and isolates users', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'saved-index.json'), '{not-valid-json', 'utf-8')
    expect(loadSavedIndexState('alice', dir)).toEqual(emptySavedIndexState('alice'))

    const state = upsertSavedIndexState(emptySavedIndexState('alice'), SAMPLE_POST)
    saveSavedIndexStateSync(state, dir)
    expect(loadSavedIndexState('alice', dir).posts.map((p) => p.id)).toEqual(['s1'])
    expect(loadSavedIndexState('bob', dir).posts).toEqual([])

    clearSavedIndexFile(dir)
    expect(loadSavedIndexState('alice', dir).posts).toEqual([])
  })

  it('serializes async writes in order', async () => {
    const dir = makeTempDir()
    const first = upsertSavedIndexState(emptySavedIndexState('alice'), SAMPLE_POST)
    const second = upsertSavedIndexState(first, {
      ...SAMPLE_POST,
      id: 's2',
      fullname: 't3_s2',
      permalink: '/r/rust/comments/s2/second/'
    })

    await Promise.all([
      saveSavedIndexStateAsync(first, dir),
      saveSavedIndexStateAsync(second, dir)
    ])
    expect(loadSavedIndexState('alice', dir).posts.map((p) => p.id)).toEqual(['s2', 's1'])
  })
})
