export type TranslationTargetLang = 'auto' | 'ru' | 'en'
export type TranslationPair = 'en-ru' | 'ru-en'

export interface TranslationPlaceholder {
  token: string
  original: string
}

export interface TranslationSegment {
  kind: 'text' | 'raw'
  value: string
  placeholders?: TranslationPlaceholder[]
  originalValue?: string
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const LINE_PREFIX_RE = /^((?:\s*>\s*)+|\s*#{1,6}\s+|\s*(?:[-*+]|\d+[.)])\s+)/
const INDENTED_CODE_RE = /^(?: {4}|\t)/
const TABLE_SEPARATOR_RE = /^\s*\|?(?:[\s:]*-{2,}[\s:]*\|)+[\s:]*-{2,}[\s:]*\|?\s*$/
const LETTER_RE = /[A-Za-z\u0400-\u04FF]/

function stripFencedCodeBlocks(text: string): string {
  const lines = text.split(/\r?\n/)
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const fence = FENCE_OPEN_RE.exec(lines[i])
    if (fence) {
      const markerChar = fence[1][0]
      const markerLen = fence[1].length
      const closeRe = new RegExp(`^ {0,3}${markerChar}{${markerLen},}\\s*$`)
      i += 1
      while (i < lines.length && !closeRe.test(lines[i])) {
        i += 1
      }
      if (i < lines.length) i += 1
      out.push(' ')
      continue
    }
    out.push(lines[i])
    i += 1
  }
  return out.join('\n')
}

export function detectScriptLanguage(text: string): 'ru' | 'en' {
  const stripped = stripFencedCodeBlocks(text)
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
  const cyrillic = (stripped.match(/[\u0400-\u04FF]/g) ?? []).length
  const latin = (stripped.match(/[A-Za-z]/g) ?? []).length
  if (cyrillic === 0) return 'en'
  const total = cyrillic + latin
  return cyrillic / total >= 0.25 ? 'ru' : 'en'
}

export function resolveTranslationPair(
  text: string,
  targetPref: TranslationTargetLang
): { from: 'en' | 'ru'; to: 'en' | 'ru'; pair: TranslationPair | null; unchanged?: boolean } {
  const detected = detectScriptLanguage(text)
  if (targetPref === 'ru') {
    if (detected === 'ru') {
      return { from: 'ru', to: 'ru', pair: null, unchanged: true }
    }
    return { from: 'en', to: 'ru', pair: 'en-ru' }
  }
  if (targetPref === 'en') {
    if (detected === 'en') {
      return { from: 'en', to: 'en', pair: null, unchanged: true }
    }
    return { from: 'ru', to: 'en', pair: 'ru-en' }
  }
  return detected === 'ru'
    ? { from: 'ru', to: 'en', pair: 'ru-en' }
    : { from: 'en', to: 'ru', pair: 'en-ru' }
}

function choosePlaceholderPrefix(text: string): string {
  let prefix = 'MTK'
  while (new RegExp(`${prefix}\\d+`).test(text)) {
    prefix = `Q${prefix}`
  }
  return prefix
}

function readBalancedParenDestination(input: string, openParenIdx: number): number {
  let depth = 0
  for (let i = openParenIdx; i < input.length; i += 1) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length) {
      i += 1
      continue
    }
    if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      depth -= 1
      if (depth === 0) {
        return i
      }
    } else if (ch === '\n' || ch === '\r') {
      return -1
    }
  }
  return -1
}

function findBracketClose(input: string, openBracketIdx: number): number {
  let depth = 0
  for (let i = openBracketIdx; i < input.length; i += 1) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length) {
      i += 1
      continue
    }
    if (ch === '[') depth += 1
    else if (ch === ']') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function readBalancedBareUrlEnd(input: string, startIdx: number): number {
  let depth = 0
  let i = startIdx
  while (i < input.length) {
    const ch = input[i]
    if (/\s|[<>"]/.test(ch)) break
    if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      if (depth === 0) break
      depth -= 1
    }
    i += 1
  }
  let end = i
  while (end > startIdx && /[.,;:!?]/.test(input[end - 1])) {
    end -= 1
  }
  if (end <= startIdx + 'https://'.length) {
    return i
  }
  return end
}

function countTokenOccurrences(text: string, token: string): number {
  const re = new RegExp(`\\b${token}\\b`, 'g')
  return (text.match(re) ?? []).length
}

function restorePlaceholdersInText(
  text: string,
  placeholders: TranslationPlaceholder[] | undefined
): string {
  if (!placeholders || placeholders.length === 0) return text
  let out = text
  for (const ph of placeholders) {
    out = out.replace(new RegExp(`\\b${ph.token}\\b`), () => ph.original)
  }
  return out
}

function stripPlaceholdersForLetterCheck(
  text: string,
  placeholders: TranslationPlaceholder[]
): string {
  let out = text
  for (const ph of placeholders) {
    out = out.replace(new RegExp(`\\b${ph.token}\\b`, 'g'), () => '')
  }
  return out
}

function maskInlineProtected(
  line: string,
  prefix: string,
  nextId: { value: number }
): { masked: string; placeholders: TranslationPlaceholder[] } {
  const placeholders: TranslationPlaceholder[] = []
  const register = (original: string): string => {
    const token = `${prefix}${nextId.value}`
    nextId.value += 1
    placeholders.push({ token, original })
    return token
  }

  const out: string[] = []
  let i = 0
  while (i < line.length) {
    const ch = line[i]

    // Inline code span (supports multi-backtick fences)
    if (ch === '`') {
      let run = 1
      while (i + run < line.length && line[i + run] === '`') run += 1
      const fence = '`'.repeat(run)
      let searchFrom = i + run
      let end = -1
      while (searchFrom < line.length) {
        const candidate = line.indexOf(fence, searchFrom)
        if (candidate === -1) break
        const prevIsTick = candidate > 0 && line[candidate - 1] === '`'
        const nextIsTick = candidate + run < line.length && line[candidate + run] === '`'
        if (!prevIsTick && !nextIsTick) {
          end = candidate
          break
        }
        searchFrom = candidate + 1
      }
      if (end > i) {
        out.push(register(line.slice(i, end + run)))
        i = end + run
        continue
      }
    }

    // Markdown image: ![alt](destination)
    if (ch === '!' && line[i + 1] === '[') {
      const closeBracket = findBracketClose(line, i + 1)
      if (closeBracket > i + 1 && line[closeBracket + 1] === '(') {
        const closeParen = readBalancedParenDestination(line, closeBracket + 1)
        if (closeParen > closeBracket + 1) {
          out.push(register(line.slice(i, closeParen + 1)))
          i = closeParen + 1
          continue
        }
      }
    }

    // Markdown link: [label](destination)
    if (ch === '[') {
      const closeBracket = findBracketClose(line, i)
      if (closeBracket > i && line[closeBracket + 1] === '(') {
        const closeParen = readBalancedParenDestination(line, closeBracket + 1)
        if (closeParen > closeBracket + 1) {
          const labelInner = line.slice(i + 1, closeBracket)
          const destination = line.slice(closeBracket + 1, closeParen + 1)
          const maskedLabel = maskInlineProtected(labelInner, prefix, nextId)
          const labelCheck = stripPlaceholdersForLetterCheck(
            maskedLabel.masked,
            maskedLabel.placeholders
          )
          if (!LETTER_RE.test(labelCheck)) {
            // Rewind nothing; register full link if label has no translatable letters.
            out.push(register(line.slice(i, closeParen + 1)))
          } else {
            for (const ph of maskedLabel.placeholders) {
              placeholders.push(ph)
            }
            out.push(`[${maskedLabel.masked}]${register(destination)}`)
          }
          i = closeParen + 1
          continue
        }
      }
    }

    // Bare URL (http:// or https://) with balanced parentheses
    if (
      (ch === 'h' || ch === 'H') &&
      /^https?:\/\//i.test(line.slice(i, i + 8))
    ) {
      const end = readBalancedBareUrlEnd(line, i)
      if (end > i + 7) {
        out.push(register(line.slice(i, end)))
        i = end
        continue
      }
    }

    // Reddit subreddit or user mention: r/name, /r/name, u/name, /u/name
    if (ch === '/' || ch === 'r' || ch === 'R' || ch === 'u' || ch === 'U') {
      const prev = i > 0 ? line[i - 1] : ''
      if (!prev || !/[\w/]/.test(prev)) {
        const mentionMatch = /^\/?[ru]\/[A-Za-z0-9_-]+/i.exec(line.slice(i))
        if (mentionMatch) {
          out.push(register(mentionMatch[0]))
          i += mentionMatch[0].length
          continue
        }
      }
    }

    out.push(ch)
    i += 1
  }

  return { masked: out.join(''), placeholders }
}

function makeTextOrRawSegment(
  maskedChunk: string,
  allPlaceholders: TranslationPlaceholder[]
): TranslationSegment {
  const chunkPlaceholders = allPlaceholders.filter(
    (ph) => countTokenOccurrences(maskedChunk, ph.token) > 0
  )
  const originalValue = restorePlaceholdersInText(maskedChunk, chunkPlaceholders)
  const remaining = stripPlaceholdersForLetterCheck(maskedChunk, chunkPlaceholders)
  if (!LETTER_RE.test(remaining)) {
    return { kind: 'raw', value: originalValue }
  }
  return {
    kind: 'text',
    value: maskedChunk,
    placeholders: chunkPlaceholders.length > 0 ? chunkPlaceholders : undefined,
    originalValue
  }
}

function splitLongProseWithPlaceholders(
  line: string,
  placeholders: TranslationPlaceholder[],
  maxChunkChars: number
): TranslationSegment[] {
  if (!line.trim()) return [{ kind: 'raw', value: line }]
  if (line.length <= maxChunkChars) {
    return [makeTextOrRawSegment(line, placeholders)]
  }

  const sentences = line.split(/(?<=[.!?])\s+/)
  if (sentences.length <= 1) {
    const out: TranslationSegment[] = []
    let cursor = 0
    while (cursor < line.length) {
      let end = Math.min(line.length, cursor + maxChunkChars)
      if (end < line.length) {
        const lastSpace = line.lastIndexOf(' ', end)
        if (lastSpace > cursor + Math.floor(maxChunkChars * 0.4)) {
          end = lastSpace
        }
      }
      const chunk = line.slice(cursor, end)
      if (chunk.trim()) out.push(makeTextOrRawSegment(chunk, placeholders))
      else out.push({ kind: 'raw', value: chunk })
      if (end < line.length && line[end] === ' ') {
        out.push({ kind: 'raw', value: ' ' })
        cursor = end + 1
      } else {
        cursor = end
      }
    }
    return out
  }

  const segments: TranslationSegment[] = []
  let buffer = ''
  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i]
    const next = buffer ? `${buffer} ${s}` : s
    if (buffer && next.length > maxChunkChars) {
      segments.push(makeTextOrRawSegment(buffer, placeholders))
      segments.push({ kind: 'raw', value: ' ' })
      buffer = s
    } else {
      buffer = next
    }
  }
  if (buffer) {
    segments.push(makeTextOrRawSegment(buffer, placeholders))
  }
  return segments
}

function splitMarkdownLine(
  line: string,
  maxChunkChars: number,
  prefix: string,
  nextId: { value: number }
): TranslationSegment[] {
  if (!line.trim()) {
    return [{ kind: 'raw', value: line }]
  }
  if (INDENTED_CODE_RE.test(line) || TABLE_SEPARATOR_RE.test(line)) {
    return [{ kind: 'raw', value: line }]
  }

  const segments: TranslationSegment[] = []
  let rest = line
  const prefixMatch = line.match(LINE_PREFIX_RE)
  if (prefixMatch) {
    segments.push({ kind: 'raw', value: prefixMatch[1] })
    rest = line.slice(prefixMatch[1].length)
  }

  if (!rest.trim()) {
    if (rest) segments.push({ kind: 'raw', value: rest })
    return segments
  }

  const { masked, placeholders } = maskInlineProtected(rest, prefix, nextId)
  segments.push(...splitLongProseWithPlaceholders(masked, placeholders, maxChunkChars))
  return segments
}

export function splitMarkdownForTranslation(
  text: string,
  maxChunkChars = 420
): TranslationSegment[] {
  if (!text) return []
  const segments: TranslationSegment[] = []
  const prefix = choosePlaceholderPrefix(text)
  const nextId = { value: 0 }

  // Split preserving exact line endings (\r\n or \n)
  const tokens = text.split(/(\r?\n)/)
  const lineCount = Math.ceil(tokens.length / 2)
  let lineIdx = 0

  while (lineIdx < lineCount) {
    const line = tokens[lineIdx * 2] ?? ''
    const eol = tokens[lineIdx * 2 + 1] ?? ''
    const fence = FENCE_OPEN_RE.exec(line)

    if (fence) {
      const markerChar = fence[1][0]
      const markerLen = fence[1].length
      const closeRe = new RegExp(`^ {0,3}${markerChar}{${markerLen},}\\s*$`)
      let block = line + eol
      lineIdx += 1
      while (lineIdx < lineCount) {
        const curLine = tokens[lineIdx * 2] ?? ''
        const curEol = tokens[lineIdx * 2 + 1] ?? ''
        block += curLine + curEol
        lineIdx += 1
        if (closeRe.test(curLine)) break
      }
      segments.push({ kind: 'raw', value: block })
      continue
    }

    segments.push(...splitMarkdownLine(line, maxChunkChars, prefix, nextId))
    if (eol) {
      segments.push({ kind: 'raw', value: eol })
    }
    lineIdx += 1
  }

  return segments
}

export function joinTranslatedSegments(
  segments: TranslationSegment[],
  translatedTextChunks: string[]
): string {
  let chunkIdx = 0
  return segments
    .map((seg) => {
      if (seg.kind === 'raw') return seg.value
      const rawTranslated = translatedTextChunks[chunkIdx]
      chunkIdx += 1
      if (typeof rawTranslated !== 'string') {
        return seg.originalValue ?? seg.value
      }
      const placeholders = seg.placeholders
      if (!placeholders || placeholders.length === 0) {
        return rawTranslated
      }
      for (const ph of placeholders) {
        // Every placeholder must appear exactly once; otherwise fall back to original.
        if (countTokenOccurrences(rawTranslated, ph.token) !== 1) {
          return seg.originalValue ?? seg.value
        }
      }
      return restorePlaceholdersInText(rawTranslated, placeholders)
    })
    .join('')
}
