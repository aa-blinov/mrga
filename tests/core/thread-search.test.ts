import { describe, expect, it } from 'vitest'
import {
  collectAncestorIds,
  findMatchingCommentIds,
  formatBlockquote,
  isAutoModeratorComment
} from '@core/thread-search'
import type { RedditComment } from '@core/reddit-types'

function makeComment(
  id: string,
  author: string,
  body: string,
  replies: RedditComment[] = []
): RedditComment {
  return {
    id,
    fullname: `t1_${id}`,
    author,
    body,
    score: 1,
    likes: null,
    createdUtc: 1700000000,
    isSubmitter: false,
    distinguished: null,
    depth: 0,
    permalink: '',
    replies
  }
}

describe('thread-search', () => {
  const tree: RedditComment[] = [
    makeComment('c1', 'alice', 'First top comment', [
      makeComment('c2', 'bob', 'Mentions SQLite here', [
        makeComment('c3', 'charlie', 'Deep nested reply')
      ])
    ]),
    makeComment('c4', 'sqlite_fan', 'Author match comment')
  ]

  it('finds matching comments by body and author case-insensitively', () => {
    expect(findMatchingCommentIds(tree, '')).toEqual([])
    expect(findMatchingCommentIds(tree, '   ')).toEqual([])
    expect(findMatchingCommentIds(tree, 'sqlite')).toEqual(['c2', 'c4'])
    expect(findMatchingCommentIds(tree, 'deep nested')).toEqual(['c3'])
  })

  it('collects ancestor IDs needed to reveal collapsed matches', () => {
    const ancestors = collectAncestorIds(tree, new Set(['c3']))
    expect(Array.from(ancestors).sort()).toEqual(['c1', 'c2'])
    expect(Array.from(collectAncestorIds(tree, new Set(['c4'])))).toEqual([])
  })

  it('formats selected text into markdown blockquote', () => {
    expect(formatBlockquote('')).toBe('')
    expect(formatBlockquote('Line one\n\nLine two')).toBe('> Line one\n>\n> Line two\n\n')
  })

  it('detects AutoModerator comments case-insensitively', () => {
    expect(isAutoModeratorComment({ author: 'AutoModerator' })).toBe(true)
    expect(isAutoModeratorComment({ author: ' automoderator ' })).toBe(true)
    expect(isAutoModeratorComment({ author: 'someone_else' })).toBe(false)
  })
})
