import type { RedditComment } from './reddit-types'

export function findMatchingCommentIds(comments: RedditComment[], rawQuery: string): string[] {
  const query = rawQuery.trim().toLowerCase()
  if (!query) return []

  const matches: string[] = []
  const visit = (nodes: RedditComment[]) => {
    for (const node of nodes) {
      if (
        node.body.toLowerCase().includes(query) ||
        node.author.toLowerCase().includes(query)
      ) {
        matches.push(node.id)
      }
      if (node.replies.length > 0) {
        visit(node.replies)
      }
    }
  }
  visit(comments)
  return matches
}

export function collectAncestorIds(comments: RedditComment[], targetIds: Set<string>): Set<string> {
  const ancestors = new Set<string>()
  if (targetIds.size === 0) return ancestors

  const visit = (node: RedditComment, chain: string[]): void => {
    if (targetIds.has(node.id)) {
      for (const ancestorId of chain) {
        ancestors.add(ancestorId)
      }
    }
    if (node.replies.length > 0) {
      chain.push(node.id)
      for (const child of node.replies) {
        visit(child, chain)
      }
      chain.pop()
    }
  }

  for (const root of comments) {
    visit(root, [])
  }
  return ancestors
}

export function isAutoModeratorComment(comment: Pick<RedditComment, 'author'>): boolean {
  return comment.author.trim().toLowerCase() === 'automoderator'
}

export function formatBlockquote(selectedText: string): string {
  const trimmed = selectedText.trim()
  if (!trimmed) return ''
  const lines = trimmed.split(/\r?\n/)
  return lines.map((line) => (line.trim() ? `> ${line.trim()}` : '>')).join('\n') + '\n\n'
}
