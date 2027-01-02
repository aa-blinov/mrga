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
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/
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
    if (ch === '\\' && i + 1 < end && backticks === 0) {
      const next = raw[i + 1]
      if (next === '\\' || next === '|' || next === '`') {
        current += next
        i += 2
        continue
      }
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

const REDDIT_IMAGE_HOSTS = new Set([
  'preview.redd.it',
  'external-preview.redd.it',
  'i.redd.it'
])
const IMAGE_FILE_EXT_RE = /\.(?:png|jpe?g|webp|gif)$/i
const INLINE_PREVIEW_IMAGE_MD_RE = /!\[([^\]]*)\]\((<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?)\)/gi
const INLINE_PREVIEW_AUTOLINK_RE = /<(https?:\/\/[^>\s]+)>/gi
const INLINE_PREVIEW_BARE_URL_RE = /(?<![a-z0-9/])(https?:\/\/[^\s<>"]+)/gi

function decodeAmpEntities(url: string): string {
  return url.replace(/&amp;/g, '&')
}

export function isRedditPreviewImageUrl(rawUrl: string): boolean {
  const cleaned = decodeAmpEntities(rawUrl.trim())
  if (!cleaned) return false
  let parsed: URL
  try {
    parsed = new URL(cleaned)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  const host = parsed.hostname.toLowerCase()
  if (!REDDIT_IMAGE_HOSTS.has(host)) return false
  const format = (parsed.searchParams.get('format') || '').toLowerCase()
  if (format === 'mp4' || /\.mp4$/i.test(parsed.pathname)) return false
  if (host === 'i.redd.it') {
    return IMAGE_FILE_EXT_RE.test(parsed.pathname)
  }
  return parsed.pathname.length > 1
}

export function extractStandalonePreviewImage(
  line: string,
  includeCaptionLinks = false
): { url: string; caption?: string } | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  const mdImg = /^!\[([^\]]*)\]\(<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\)$/i.exec(trimmed)
  if (mdImg) {
    const url = decodeAmpEntities(mdImg[2])
    if (isRedditPreviewImageUrl(url)) {
      const alt = mdImg[1].trim()
      return alt ? { url, caption: alt } : { url }
    }
  }

  const auto = /^<(https?:\/\/[^>\s]+)>$/i.exec(trimmed)
  if (auto) {
    const url = decodeAmpEntities(auto[1])
    if (isRedditPreviewImageUrl(url)) return { url }
  }

  const bare = /^(https?:\/\/[^\s<>"]+)$/i.exec(trimmed)
  if (bare) {
    const url = decodeAmpEntities(bare[1])
    if (isRedditPreviewImageUrl(url)) return { url }
  }

  if (includeCaptionLinks) {
    const mdLink = /^\[([^\]]+)\]\(<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\)$/i.exec(
      trimmed
    )
    if (mdLink) {
      const url = decodeAmpEntities(mdLink[2])
      if (isRedditPreviewImageUrl(url)) {
        const caption = mdLink[1].trim()
        return caption && caption !== url ? { url, caption } : { url }
      }
    }
  }

  return null
}

function findFirstPreviewImageInText(line: string): string | null {
  const standalone = extractStandalonePreviewImage(line, true)
  if (standalone) return standalone.url

  INLINE_PREVIEW_IMAGE_MD_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = INLINE_PREVIEW_IMAGE_MD_RE.exec(line)) !== null) {
    const url = decodeAmpEntities(match[3])
    if (isRedditPreviewImageUrl(url)) return url
  }

  const linkRe = /\[([^\]]+)\]\(<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\)/gi
  while ((match = linkRe.exec(line)) !== null) {
    const url = decodeAmpEntities(match[2])
    if (isRedditPreviewImageUrl(url)) return url
  }

  INLINE_PREVIEW_AUTOLINK_RE.lastIndex = 0
  while ((match = INLINE_PREVIEW_AUTOLINK_RE.exec(line)) !== null) {
    const url = decodeAmpEntities(match[1])
    if (isRedditPreviewImageUrl(url)) return url
  }

  INLINE_PREVIEW_BARE_URL_RE.lastIndex = 0
  while ((match = INLINE_PREVIEW_BARE_URL_RE.exec(line)) !== null) {
    const url = decodeAmpEntities(match[1])
    if (isRedditPreviewImageUrl(url)) return url
  }

  return null
}

function findFirstPreviewImageInBlocks(blocks: MarkdownBlock[]): string | null {
  for (const block of blocks) {
    switch (block.type) {
      case 'code':
      case 'hr':
        break
      case 'heading': {
        const found = findFirstPreviewImageInText(block.text)
        if (found) return found
        break
      }
      case 'paragraph':
        for (const line of block.lines) {
          const found = findFirstPreviewImageInText(line)
          if (found) return found
        }
        break
      case 'blockquote': {
        const found = findFirstPreviewImageInBlocks(block.blocks)
        if (found) return found
        break
      }
      case 'list':
        for (const item of block.items) {
          const found = findFirstPreviewImageInText(item.text)
          if (found) return found
          if (item.children) {
            const nested = findFirstPreviewImageInBlocks(item.children)
            if (nested) return nested
          }
        }
        break
      case 'table':
        for (const header of block.headers) {
          const found = findFirstPreviewImageInText(header)
          if (found) return found
        }
        for (const row of block.rows) {
          for (const cell of row) {
            const found = findFirstPreviewImageInText(cell)
            if (found) return found
          }
        }
        break
    }
  }
  return null
}

export function extractFirstMarkdownPreviewImage(text: string): string | null {
  if (!text || !text.trim()) return null
  const blocks = parseMarkdownBlocks(text.replace(/&nbsp;/gi, ' ').replace(/\u200b/g, ''))
  return findFirstPreviewImageInBlocks(blocks)
}

function stripInlinePreviewImages(line: string): string {
  return line
    .replace(INLINE_PREVIEW_IMAGE_MD_RE, (full, alt: string, _dest: string, rawUrl: string) => {
      if (!isRedditPreviewImageUrl(rawUrl)) return full
      return alt.trim()
    })
    .replace(INLINE_PREVIEW_AUTOLINK_RE, (full, rawUrl: string) => {
      return isRedditPreviewImageUrl(rawUrl) ? '' : full
    })
    .replace(INLINE_PREVIEW_BARE_URL_RE, (full, rawUrl: string) => {
      return isRedditPreviewImageUrl(rawUrl) ? '' : full
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function collectExcerptParts(blocks: MarkdownBlock[], out: string[]): void {
  for (const block of blocks) {
    switch (block.type) {
      case 'hr':
        break
      case 'heading':
        out.push(block.text)
        break
      case 'paragraph': {
        for (const line of block.lines) {
          if (extractStandalonePreviewImage(line, true)) continue
          const cleaned = stripInlinePreviewImages(line)
          if (cleaned) out.push(cleaned)
        }
        break
      }
      case 'blockquote':
        collectExcerptParts(block.blocks, out)
        break
      case 'list':
        for (const item of block.items) {
          out.push(item.text.replace(/\n+/g, ' '))
          if (item.children) {
            collectExcerptParts(item.children, out)
          }
        }
        break
      case 'table':
        out.push(block.headers.join(' | '))
        for (const row of block.rows) {
          out.push(row.join(' | '))
        }
        break
      case 'code': {
        const snippet = block.content.replace(/\s+/g, ' ').trim()
        if (snippet) out.push(`\`${snippet}\``)
        break
      }
    }
  }
}

export function extractMarkdownExcerpt(text: string, maxChars = 480): string {
  if (!text || !text.trim()) return ''
  const normalized = text.replace(/&nbsp;/gi, ' ').replace(/\u200b/g, '')
  const blocks = parseMarkdownBlocks(normalized)
  if (blocks.length === 0) return ''
  const parts: string[] = []
  collectExcerptParts(blocks, parts)
  const joined = parts.join(' ').replace(/\s+/g, ' ').trim()
  if (joined.length <= maxChars) return joined
  const slice = joined.slice(0, maxChars)
  // Avoid cutting inside a [label](url) link token at the cap boundary
  const lastOpenBracket = slice.lastIndexOf('[')
  const lastCloseParen = slice.lastIndexOf(')')
  if (
    lastOpenBracket > lastCloseParen &&
    lastOpenBracket > 0 &&
    /^\[[^\]]*(?:\]\([^)]*)?$/.test(slice.slice(lastOpenBracket))
  ) {
    return slice.slice(0, lastOpenBracket).trimEnd()
  }
  const lastSpace = slice.lastIndexOf(' ')
  return lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd()
}
