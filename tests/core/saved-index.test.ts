import { describe, expect, it } from 'vitest'
import type { RedditPost } from '@core/reddit-types'
import {
  emptySavedIndexState,
  isValidThreadPermalink,
  mergeSavedIndex,
  mergeSavedIndexPage,
  removeSavedIndexPost,
  removeSavedIndexState,
  sanitizeSavedIndex,
  sanitizeSavedIndexState,
  sanitizeSavedPost,
  upsertSavedIndexPost,
  upsertSavedIndexState
} from '@core/saved-index'

function makePost(id: string, title = `Post ${id}`, saved = true): RedditPost {
  return {
    id,
    fullname: `t3_${id}`,
    title,
    author: 'alice',
    subreddit: 'rust',
    domain: 'self.rust',
    permalink: `/r/rust/comments/${id}/test/`,
    url: `https://old.reddit.com/r/rust/comments/${id}/test/`,
    score: 10,
    likes: null,
    numComments: 0,
    createdUtc: 1700000000,
    thumbnailUrl: null,
    flairText: null,
    isSelf: true,
    selftext: '',
    saved,
    stickied: false,
    over18: false,
    spoiler: false,
    media: { kind: 'none' }
  }
}

describe('saved-index', () => {
  it('validates thread permalinks and strictly sanitizes post fields and media', () => {
    expect(isValidThreadPermalink('/r/rust/comments/abc/title/')).toBe(true)
    expect(isValidThreadPermalink('/user/alice/comments/abc/title/')).toBe(true)
    expect(isValidThreadPermalink('//evil.example/r/rust/comments/abc/')).toBe(false)
    expect(isValidThreadPermalink('/r/rust/')).toBe(false)
    expect(isValidThreadPermalink('https://reddit.com/r/rust/comments/abc/')).toBe(false)

    // Drops saved: false when not forcing saved
    expect(sanitizeSavedPost(makePost('p1', 'Unsaved', false), false)).toBeNull()
    expect(sanitizeSavedPost(makePost('p1', 'Forced', false), true)?.saved).toBe(true)

    // Malformed media falls back cleanly to { kind: 'none' } instead of throwing
    const badMedia = sanitizeSavedPost({
      ...makePost('p2', 'Bad media'),
      media: { kind: 'image', url: 'javascript:alert(1)' },
      extraUntrustedField: 'dropped'
    })
    expect(badMedia?.media).toEqual({ kind: 'none' })
    expect(badMedia && 'extraUntrustedField' in badMedia).toBe(false)

    const out = sanitizeSavedIndex(
      [
        null,
        { id: 'bad' },
        makePost('p1', 'First', true),
        makePost('p1', 'Duplicate', true),
        makePost('p2', 'Second', false),
        makePost('p3', 'Third', true),
        makePost('p4', 'Fourth', true)
      ],
      2
    )
    expect(out.map((p) => p.id)).toEqual(['p1', 'p3'])
  })

  it('supports overlap tailCursor resume, full page1 replacement, append capping, and username isolation', () => {
    const empty = emptySavedIndexState('Alice')
    expect(empty.username).toBe('alice')

    // Initial page 1 with cursor c1
    const r1 = mergeSavedIndexPage(empty, [makePost('p1'), makePost('p2')], 'c1', 'page1')
    expect(r1.resumeAfter).toBe('c1')
    expect(r1.state.tailCursor).toBe('c1')
    expect(r1.state.complete).toBe(false)

    // Append page 2 with cursor c2
    const r2 = mergeSavedIndexPage(r1.state, [makePost('p3'), makePost('p4')], 'c2', 'append')
    expect(r2.state.posts.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(r2.state.tailCursor).toBe('c2')
    expect(r2.resumeAfter).toBe('c2')

    // Overlapping page 1 with a brand new post p0 resumes from tailCursor c2 (does not re-walk page 2)
    const r3 = mergeSavedIndexPage(r2.state, [makePost('p0'), makePost('p1')], 'c1', 'page1')
    expect(r3.state.posts.map((p) => p.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4'])
    expect(r3.resumeAfter).toBe('c2')
    expect(r3.state.tailCursor).toBe('c2')

    // Full page 1 (after === null) replaces the index so posts unsaved elsewhere disappear
    const r4 = mergeSavedIndexPage(r3.state, [makePost('p0')], null, 'page1')
    expect(r4.state.posts.map((p) => p.id)).toEqual(['p0'])
    expect(r4.state.complete).toBe(true)
    expect(r4.resumeAfter).toBeNull()

    // Username mismatch resets index cleanly
    const otherUser = sanitizeSavedIndexState(r4.state, 'bob')
    expect(otherUser.username).toBe('bob')
    expect(otherUser.posts).toEqual([])

    // Upsert / remove state helpers
    const up = upsertSavedIndexState(r4.state, makePost('p9', 'Saved 9', false))
    expect(up.posts.map((p) => p.id)).toEqual(['p9', 'p0'])
    expect(removeSavedIndexState(up, 'p0').posts.map((p) => p.id)).toEqual(['p9'])
  })

  it('merges legacy prepend/append helpers cleanly', () => {
    const oldList = [makePost('p2', 'Old 2'), makePost('p3', 'Old 3')]
    const prepended = mergeSavedIndex(oldList, [makePost('p1', 'New 1'), makePost('p2', 'Fresh 2')], 'prepend')
    expect(prepended.map((p) => `${p.id}:${p.title}`)).toEqual([
      'p1:New 1',
      'p2:Fresh 2',
      'p3:Old 3'
    ])

    const appended = mergeSavedIndex(oldList, [makePost('p3', 'Updated 3'), makePost('p4', 'New 4')], 'append')
    expect(appended.map((p) => `${p.id}:${p.title}`)).toEqual([
      'p2:Old 2',
      'p3:Updated 3',
      'p4:New 4'
    ])

    const upserted = upsertSavedIndexPost(appended, makePost('p5', 'Saved 5', false))
    expect(upserted[0].id).toBe('p5')
    expect(upserted[0].saved).toBe(true)

    const removed = removeSavedIndexPost(upserted, 'p3')
    expect(removed.map((p) => p.id)).toEqual(['p5', 'p2', 'p4'])
  })

  it('preserves RedGIFs video with empty url, accepts short permalinks, and dedupes prepend duplicates', () => {
    expect(isValidThreadPermalink('/comments/abc123/')).toBe(true)

    const rgPost = sanitizeSavedPost({
      ...makePost('rg1', 'Redgifs'),
      media: { kind: 'video', url: '', redgifsSlug: 'CalmGreenWolf' }
    })
    expect(rgPost?.media).toEqual({ kind: 'video', url: '', redgifsSlug: 'CalmGreenWolf' })

    const noSlug = sanitizeSavedPost({
      ...makePost('rg2', 'Broken video'),
      media: { kind: 'video', url: '' }
    })
    expect(noSlug?.media).toEqual({ kind: 'none' })

    const deduped = mergeSavedIndex(
      [makePost('p3', 'Old 3')],
      [makePost('p1', 'First'), makePost('p1', 'Duplicate')],
      'prepend'
    )
    expect(deduped.map((p) => `${p.id}:${p.title}`)).toEqual(['p1:First', 'p3:Old 3'])
  })
})
