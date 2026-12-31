export type TableAlign = 'left' | 'center' | 'right'

export interface MarkdownListItem {
  text: string
  children?: MarkdownBlock[]
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'code'; lang: string; content: string }
  | { type: 'blockquote'; blocks: MarkdownBlock[] }
  | { type: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { type: 'table'; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { type: 'hr' }

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const HR_RE = /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/
const BLOCKQUOTE_RE = /^ {0,3}> ?(.*)$/
const UNORDERED_ITEM_RE = /^(\s*)([-*+])\s+(.*)$/
const ORDERED_ITEM_RE = /^(\s*)(\d+)[.)]\s+(.*)$/
const ALIGN_CELL_RE = /^:?-{1,}:?$/
const INDENTED_CODE_RE = /^(?: {4}|\t)(.*)$/

function expandLeadingIndent(line: string): number {
  let width = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === ' ') width += 1
    else if (ch === '\t') width += 4 - (width % 4)
    else break
  }
  return width
}

function stripIndent(line: string, count: number): string {
  let removed = 0
  let idx = 0
  while (idx < line.length && removed < count) {
    const ch = line[idx]
    if (ch === ' ') {
      removed += 1
      idx += 1
    } else if (ch === '\t') {
      removed += 4 - (removed % 4)
      idx += 1
    } else {
      break
    }
  }
  return line.slice(idx)
}

function matchListMarker(
  line: string
): { indent: number; ordered: boolean; start: number; text: string } | null {
  const ul = UNORDERED_ITEM_RE.exec(line)
  if (ul) {
    return {
      indent: expandLeadingIndent(ul[1]),
      ordered: false,
      start: 1,
      text: ul[3]
    }
  }
  const ol = ORDERED_ITEM_RE.exec(line)
  if (ol) {
    return {
      indent: expandLeadingIndent(ol[1]),
      ordered: true,
      start: Number.parseInt(ol[2], 10) || 1,
      text: ol[3]
    }
  }
  return null
}

/**
 * Splits a Markdown table row on unescaped pipes outside inline code spans.
 */
export function splitTableRow(line: string): string[] {
  const raw = line.trim()
  const cells: string[] = []
  let current = ''
  let backticks = 0

  let i = 0
  // Strip one optional outer leading pipe.
  if (raw.startsWith('|')) {
    i = 1
  }

  // Detect optional outer trailing unescaped pipe.
  let end = raw.length
  if (end > i && raw[end - 1] === '|') {
    let slashes = 0
    for (let j = end - 2; j >= i && raw[j] === '\\'; j--) {
      slashes += 1
    }
    if (slashes % 2 === 0) {
      end -= 1
    }
  }

  while (i < end) {
    const ch = raw[i]
    if (ch === '\\' && i + 1 < end && raw[i + 1] === '|' && backticks === 0) {
      current += '|'
      i += 2
      continue
    }
    if (ch === '`') {
      let run = 1
      while (i + run < end && raw[i + run] === '`') run += 1
      if (backticks === 0) backticks = run
      else if (backticks === run) backticks = 0
      current += raw.slice(i, i + run)
      i += run
      continue
    }
    if (ch === '|' && backticks === 0) {
      cells.push(current.trim())
      current = ''
      i += 1
      continue
    }
    current += ch
    i += 1
  }
  cells.push(current.trim())
  return cells
}

export function parseTableAlignments(line: string): TableAlign[] | null {
  if (!line.includes('|')) return null
  const trimmed = line.trim()
  if (!trimmed) return null
  const cells = splitTableRow(trimmed)
  if (cells.length === 0) return null
  const alignments: TableAlign[] = []
  for (const cell of cells) {
    const compact = cell.replace(/\s+/g, '')
    if (!ALIGN_CELL_RE.test(compact)) return null
    const left = compact.startsWith(':')
    const right = compact.endsWith(':')
    if (left && right) alignments.push('center')
    else if (right) alignments.push('right')
    else alignments.push('left')
  }
  return alignments
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false
  const headerLine = lines[index]
  const delimiterLine = lines[index + 1]
  if (!headerLine.includes('|') || !delimiterLine.includes('|')) return false
  const alignments = parseTableAlignments(delimiterLine)
  if (!alignments) return false
  const headers = splitTableRow(headerLine)
  return headers.length > 0 && headers.length === alignments.length
}

function normalizeTableRow(cells: string[], colCount: number): string[] {
  if (cells.length === colCount) return cells
  if (cells.length > colCount) return cells.slice(0, colCount)
  return [...cells, ...new Array<string>(colCount - cells.length).fill('')]
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index]
  if (!line.trim()) return true
  if (FENCE_OPEN_RE.test(line)) return true
  if (INDENTED_CODE_RE.test(line)) return true
  if (HR_RE.test(line)) return true
  if (HEADING_RE.test(line)) return true
  if (BLOCKQUOTE_RE.test(line)) return true
  if (matchListMarker(line)) return true
  if (isTableStart(lines, index)) return true
  return false
}

export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  if (!input || !input.trim()) return []
  const lines = input.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (!line.trim()) {
      i += 1
      continue
    }

    // Fenced code block (``` or ~~~)
    const fence = FENCE_OPEN_RE.exec(line)
    if (fence) {
      const markerChar = fence[1][0]
      const markerLen = fence[1].length
      const lang = fence[2].trim().split(/\s+/)[0] || ''
      const closeRe = new RegExp(`^ {0,3}${markerChar}{${markerLen},}\\s*$`)
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') })
      continue
    }

    // Indented code block (4 spaces or tab)
    if (INDENTED_CODE_RE.test(line)) {
      const codeLines: string[] = []
      while (i < lines.length) {
        const cur = lines[i]
        const ind = INDENTED_CODE_RE.exec(cur)
        if (ind) {
          codeLines.push(ind[1])
          i += 1
          continue
        }
        if (!cur.trim()) {
          // Include blank lines only if another indented line follows.
          let lookahead = i
          while (lookahead < lines.length && !lines[lookahead].trim()) lookahead += 1
          if (lookahead < lines.length && INDENTED_CODE_RE.test(lines[lookahead])) {
            codeLines.push('')
            i += 1
            continue
          }
        }
        break
      }
      blocks.push({ type: 'code', lang: '', content: codeLines.join('\n') })
      continue
    }

    // Horizontal rule (must run before list marker check so `---` is not a list)
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    // ATX heading (h1-h6)
    const heading = HEADING_RE.exec(line)
    if (heading) {
      const level = Math.min(6, Math.max(1, heading[1].length)) as 1 | 2 | 3 | 4 | 5 | 6
      blocks.push({ type: 'heading', level, text: heading[2].trim() })
      i += 1
      continue
    }

    // GFM / Reddit table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i])
      const alignments = parseTableAlignments(lines[i + 1])!
      const colCount = alignments.length
      const rows: string[][] = []
      i += 2
      while (i < lines.length) {
        const rowLine = lines[i]
        if (!rowLine.trim() || !rowLine.includes('|')) break
        if (
          FENCE_OPEN_RE.test(rowLine) ||
          HR_RE.test(rowLine) ||
          HEADING_RE.test(rowLine) ||
          BLOCKQUOTE_RE.test(rowLine)
        ) {
          break
        }
        rows.push(normalizeTableRow(splitTableRow(rowLine), colCount))
        i += 1
      }
      blocks.push({
        type: 'table',
        headers: normalizeTableRow(headers, colCount),
        alignments,
        rows
      })
      continue
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length) {
        const bq = BLOCKQUOTE_RE.exec(lines[i])
        if (!bq) break
        quoteLines.push(bq[1])
        i += 1
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdownBlocks(quoteLines.join('\n'))
      })
      continue
    }

    // Ordered / unordered list (supports nested sub-lists and continuations)
    const firstList = matchListMarker(line)
    if (firstList) {
      const baseIndent = firstList.indent
      const ordered = firstList.ordered
      const start = firstList.start
      const items: MarkdownListItem[] = []

      while (i < lines.length) {
        const cur = lines[i]
        if (!cur.trim()) {
          // Consume a blank line only if another list item at the same level follows.
          let lookahead = i
          while (lookahead < lines.length && !lines[lookahead].trim()) lookahead += 1
          const next = lookahead < lines.length ? matchListMarker(lines[lookahead]) : null
          if (next && next.indent === baseIndent && next.ordered === ordered) {
            i = lookahead
            continue
          }
          break
        }

        if (HR_RE.test(cur)) break

        const item = matchListMarker(cur)
        if (!item || item.indent !== baseIndent || item.ordered !== ordered) {
          break
        }

        let itemText = item.text
        const subLines: string[] = []
        i += 1

        while (i < lines.length) {
          const nextLine = lines[i]
          if (!nextLine.trim()) {
            let lookahead = i
            while (lookahead < lines.length && !lines[lookahead].trim()) lookahead += 1
            if (lookahead >= lines.length) break
            const afterBlankLine = lines[lookahead]
            const afterBlankIndent = expandLeadingIndent(afterBlankLine)
            const afterBlankMarker = matchListMarker(afterBlankLine)
            if (afterBlankMarker && afterBlankIndent > baseIndent) {
              subLines.push('')
              i += 1
              continue
            }
            break
          }
          if (HR_RE.test(nextLine)) break
          const nextMarker = matchListMarker(nextLine)
          if (nextMarker && nextMarker.indent <= baseIndent) break
          const nextIndent = expandLeadingIndent(nextLine)
          if (nextIndent > baseIndent) {
            const stripped = stripIndent(nextLine, Math.min(nextIndent, baseIndent + 2))
            if (subLines.length === 0 && !matchListMarker(nextLine)) {
              itemText += `\n${nextLine.trim()}`
            } else {
              subLines.push(stripped)
            }
            i += 1
            continue
          }
          break
        }

        const listItem: MarkdownListItem = { text: itemText }
        if (subLines.length > 0) {
          const children = parseMarkdownBlocks(subLines.join('\n'))
          if (children.length > 0) {
            listItem.children = children
          }
        }
        items.push(listItem)
      }

      blocks.push({ type: 'list', ordered, start, items })
      continue
    }

    // Paragraph (stops before blank line or any block starter)
    const paraLines: string[] = [line]
    i += 1
    while (i < lines.length && !isBlockStart(lines, i)) {
      paraLines.push(lines[i])
      i += 1
    }
    blocks.push({ type: 'paragraph', lines: paraLines })
  }

  return blocks
}
