import { memo, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  extractMarkdownExcerpt,
  extractStandalonePreviewImage,
  isRedditPreviewImageUrl,
  parseMarkdownBlocks,
  type MarkdownBlock
} from '@core/markdown-parser'

export interface MarkdownTextProps {
  text: string
  onOpenExternal: (url: string) => void
  onOpenImage?: (url: string, caption?: string) => void
  embedCaptionLinks?: boolean
}

function decodeHtmlAmp(raw: string): string {
  return raw.replace(/&amp;/g, '&')
}

function resolveMarkdownHref(rawHref: string): string {
  const cleaned = decodeHtmlAmp(rawHref.trim())
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) {
    return `https://old.reddit.com${cleaned}`
  }
  if (cleaned.startsWith('//')) {
    return `https:${cleaned}`
  }
  if (/^www\./i.test(cleaned)) {
    return `https://${cleaned}`
  }
  return cleaned
}

function isSafeHref(href: string): boolean {
  try {
    const parsed = new URL(href)
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    )
  } catch {
    return false
  }
}

function splitTrailingPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl
  let trailing = ''

  while (url.length > 0) {
    const ch = url[url.length - 1]
    if (/[.,;:!?]/.test(ch)) {
      trailing = ch + trailing
      url = url.slice(0, -1)
      continue
    }
    if (ch === ')') {
      const opens = (url.match(/\(/g) || []).length
      const closes = (url.match(/\)/g) || []).length
      if (closes > opens) {
        trailing = ch + trailing
        url = url.slice(0, -1)
        continue
      }
    }
    break
  }

  return { url, trailing }
}

function renderLink(
  key: string,
  href: string,
  label: ReactNode,
  onOpenExternal: (url: string) => void
): ReactNode {
  if (!isSafeHref(href)) {
    return <span key={key}>{label}</span>
  }
  return (
    <a
      key={key}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mrga-md-link"
      onClick={(event) => {
        event.preventDefault()
        onOpenExternal(href)
      }}
    >
      {label}
    </a>
  )
}

function MarkdownPreviewImage({
  src,
  caption,
  block = false,
  onOpenExternal,
  onOpenImage
}: {
  src: string
  caption?: string
  block?: boolean
  onOpenExternal: (url: string) => void
  onOpenImage?: (url: string, caption?: string) => void
}) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setFailed(false)
    setLoaded(false)
  }, [src])

  if (failed || !isSafeHref(src)) {
    return renderLink('img-fallback', src, caption || src, onOpenExternal)
  }

  const button = (
    <button
      type="button"
      className={`mrga-md-image-btn${block ? ' is-block' : ''}${loaded ? ' is-loaded' : ''}`}
      aria-label={caption ? `Open image: ${caption}` : 'Open image fullscreen'}
      onClick={() => (onOpenImage ? onOpenImage(src, caption) : onOpenExternal(src))}
    >
      <img
        src={src}
        alt={caption || 'Embedded image'}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`mrga-md-image${loaded ? ' is-loaded' : ''}`}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </button>
  )

  if (block) {
    return (
      <figure className="mrga-md-image-figure">
        {button}
        {caption && <figcaption className="mrga-md-image-caption">{caption}</figcaption>}
      </figure>
    )
  }

  return <span className="mrga-md-inline-image-wrap">{button}</span>
}

function SpoilerSpan({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false)
  const toggle = () => setRevealed((prev) => !prev)
  return (
    <span
      role="button"
      tabIndex={0}
      aria-expanded={revealed}
      aria-label={revealed ? 'Hide spoiler' : 'Reveal spoiler'}
      className={`mrga-md-spoiler${revealed ? ' is-revealed' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        toggle()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          event.stopPropagation()
          toggle()
        }
      }}
    >
      <span className="mrga-md-spoiler-inner">{children}</span>
    </span>
  )
}

function findMatchingParen(src: string, openIdx: number): number {
  let depth = 0
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) {
      i += 1
      continue
    }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function renderInline(
  line: string,
  onOpenExternal: (url: string) => void,
  keyPrefix: string,
  inLink = false,
  plainLinks = false,
  onOpenImage?: (url: string, caption?: string) => void
): ReactNode[] {
  const nodes: ReactNode[] = []
  let buf = ''
  let i = 0
  let idx = 0

  const flush = () => {
    if (buf) {
      nodes.push(buf)
      buf = ''
    }
  }

  const nextKey = () => `${keyPrefix}-${idx++}`

  while (i < line.length) {
    const ch = line[i]
    const prev = i > 0 ? line[i - 1] : ''

    // Backslash escape
    if (ch === '\\' && i + 1 < line.length && /[\\`*_{}[\]()#+\-.!|>~^]/.test(line[i + 1])) {
      buf += line[i + 1]
      i += 2
      continue
    }

    // Inline code (`...` or ``...``)
    if (ch === '`') {
      let run = 1
      while (i + run < line.length && line[i + run] === '`') run += 1
      const marker = '`'.repeat(run)
      const closeIdx = line.indexOf(marker, i + run)
      if (closeIdx !== -1) {
        flush()
        const rawCode = line.slice(i + run, closeIdx)
        const trimmedCode =
          run >= 2 && rawCode.startsWith(' ') && rawCode.endsWith(' ') && rawCode.length > 2
            ? rawCode.slice(1, -1)
            : rawCode
        nodes.push(
          <code key={nextKey()} className="mrga-inline-code">
            {trimmedCode}
          </code>
        )
        i = closeIdx + run
        continue
      }
    }

    // Reddit spoiler (>!text!<)
    if (ch === '>' && line[i + 1] === '!') {
      const closeIdx = line.indexOf('!<', i + 2)
      if (closeIdx !== -1 && closeIdx > i + 2) {
        flush()
        const key = nextKey()
        const inner = line.slice(i + 2, closeIdx)
        nodes.push(
          <SpoilerSpan key={key}>
            {renderInline(inner, onOpenExternal, `${key}-sp`, inLink, plainLinks, onOpenImage)}
          </SpoilerSpan>
        )
        i = closeIdx + 2
        continue
      }
    }

    // Markdown image ![alt](url "optional title")
    if (!inLink && ch === '!' && line[i + 1] === '[') {
      const closeBracket = findMatchingBracket(line, i + 1)
      if (closeBracket !== -1 && line[closeBracket + 1] === '(') {
        const closeParen = findMatchingParen(line, closeBracket + 1)
        if (closeParen !== -1) {
          const rawAlt = line.slice(i + 2, closeBracket).trim()
          const rawDest = line.slice(closeBracket + 2, closeParen).trim()
          const destMatch = /^<?([^\s">]+)>?(?:\s+["'][^"']*["'])?$/.exec(rawDest)
          if (destMatch) {
            const href = resolveMarkdownHref(destMatch[1])
            if (isRedditPreviewImageUrl(href)) {
              flush()
              if (plainLinks) {
                if (rawAlt) nodes.push(rawAlt)
              } else {
                nodes.push(
                  <MarkdownPreviewImage
                    key={nextKey()}
                    src={href}
                    caption={rawAlt || undefined}
                    onOpenExternal={onOpenExternal}
                    onOpenImage={onOpenImage}
                  />
                )
              }
              i = closeParen + 1
              continue
            }
          }
        }
      }
    }

    // Autolink <https://...>
    if (!inLink && ch === '<') {
      const autoMatch = /^<(https?:\/\/[^>\s]+)>/i.exec(line.slice(i))
      if (autoMatch) {
        flush()
        const href = resolveMarkdownHref(autoMatch[1])
        nodes.push(
          plainLinks ? (
            isRedditPreviewImageUrl(href) ? null : (
              <span key={nextKey()} className="mrga-md-excerpt-link">
                {href}
              </span>
            )
          ) : isRedditPreviewImageUrl(href) ? (
            <MarkdownPreviewImage
              key={nextKey()}
              src={href}
              onOpenExternal={onOpenExternal}
              onOpenImage={onOpenImage}
            />
          ) : (
            renderLink(nextKey(), href, href, onOpenExternal)
          )
        )
        i += autoMatch[0].length
        continue
      }
    }

    // Markdown link [label](url "optional title")
    if (!inLink && ch === '[') {
      const closeBracket = findMatchingBracket(line, i)
      if (closeBracket !== -1 && line[closeBracket + 1] === '(') {
        const closeParen = findMatchingParen(line, closeBracket + 1)
        if (closeParen !== -1) {
          const rawLabel = line.slice(i + 1, closeBracket)
          const rawDest = line.slice(closeBracket + 2, closeParen).trim()
          const destMatch = /^<?([^\s">]+)>?(?:\s+["'][^"']*["'])?$/.exec(rawDest)
          if (destMatch) {
            flush()
            const key = nextKey()
            const href = resolveMarkdownHref(destMatch[1])
            const labelNodes = renderInline(rawLabel, onOpenExternal, `${key}-lbl`, true, plainLinks)
            nodes.push(
              plainLinks ? (
                <span key={key} className="mrga-md-excerpt-link">
                  {labelNodes}
                </span>
              ) : (
                renderLink(key, href, labelNodes, onOpenExternal)
              )
            )
            i = closeParen + 1
            continue
          }
        }
      }
    }

    // Bare URL (https://... or www....)
    if (
      !inLink &&
      !plainLinks &&
      (ch === 'h' || ch === 'H' || ch === 'w' || ch === 'W') &&
      !/[a-z0-9/]/i.test(prev)
    ) {
      const urlMatch = /^(https?:\/\/[^\s<>"]+|www\.[a-z0-9.-]+\.[a-z]{2,}[^\s<>"]*)/i.exec(
        line.slice(i)
      )
      if (urlMatch) {
        const { url: rawUrl, trailing } = splitTrailingPunctuation(urlMatch[1])
        if (rawUrl) {
          flush()
          const display = decodeHtmlAmp(rawUrl)
          const href = resolveMarkdownHref(rawUrl)
          if (isRedditPreviewImageUrl(href)) {
            nodes.push(
              <MarkdownPreviewImage
                key={nextKey()}
                src={href}
                onOpenExternal={onOpenExternal}
                onOpenImage={onOpenImage}
              />
            )
          } else {
            nodes.push(renderLink(nextKey(), href, display, onOpenExternal))
          }
          if (trailing) buf += trailing
          i += urlMatch[0].length
          continue
        }
      }
    }

    // Subreddit / user mentions (r/name, u/name)
    if (
      !inLink &&
      !plainLinks &&
      (ch === 'r' || ch === 'R' || ch === 'u' || ch === 'U') &&
      line[i + 1] === '/'
    ) {
      if (!/[a-z0-9_/.]/i.test(prev)) {
        const subMatch = /^r\/([a-z0-9_]{2,21})(?![a-z0-9_])/i.exec(line.slice(i))
        if (subMatch) {
          flush()
          const href = `https://old.reddit.com/r/${subMatch[1]}`
          nodes.push(renderLink(nextKey(), href, subMatch[0], onOpenExternal))
          i += subMatch[0].length
          continue
        }
        const userMatch = /^u\/([a-z0-9_-]{3,20})(?![a-z0-9_-])/i.exec(line.slice(i))
        if (userMatch) {
          flush()
          const href = `https://old.reddit.com/user/${userMatch[1]}`
          nodes.push(renderLink(nextKey(), href, userMatch[0], onOpenExternal))
          i += userMatch[0].length
          continue
        }
      }
    }

    // Strikethrough (~~text~~)
    if (ch === '~' && line[i + 1] === '~') {
      const closeIdx = line.indexOf('~~', i + 2)
      if (closeIdx !== -1 && closeIdx > i + 2) {
        flush()
        const key = nextKey()
        nodes.push(
          <del key={key} className="mrga-md-del">
            {renderInline(line.slice(i + 2, closeIdx), onOpenExternal, `${key}-d`, inLink, plainLinks, onOpenImage)}
          </del>
        )
        i = closeIdx + 2
        continue
      }
    }

    // Bold + Italic (***text***)
    if (ch === '*' && line[i + 1] === '*' && line[i + 2] === '*') {
      const closeIdx = line.indexOf('***', i + 3)
      if (closeIdx !== -1 && closeIdx > i + 3) {
        flush()
        const key = nextKey()
        nodes.push(
          <strong key={key}>
            <em>
              {renderInline(
                line.slice(i + 3, closeIdx),
                onOpenExternal,
                `${key}-bi`,
                inLink,
                plainLinks,
                onOpenImage
              )}
            </em>
          </strong>
        )
        i = closeIdx + 3
        continue
      }
    }

    // Bold (**text**)
    if (ch === '*' && line[i + 1] === '*') {
      const closeIdx = line.indexOf('**', i + 2)
      if (closeIdx !== -1 && closeIdx > i + 2) {
        flush()
        const key = nextKey()
        nodes.push(
          <strong key={key}>
            {renderInline(line.slice(i + 2, closeIdx), onOpenExternal, `${key}-b`, inLink, plainLinks, onOpenImage)}
          </strong>
        )
        i = closeIdx + 2
        continue
      }
    }

    // Italic (*text*)
    if (ch === '*') {
      const closeIdx = findClosingSingleMarker(line, i + 1, '*')
      if (closeIdx !== -1 && closeIdx > i + 1) {
        flush()
        const key = nextKey()
        nodes.push(
          <em key={key}>
            {renderInline(line.slice(i + 1, closeIdx), onOpenExternal, `${key}-i`, inLink, plainLinks, onOpenImage)}
          </em>
        )
        i = closeIdx + 1
        continue
      }
    }

    // Underscore bold (__text__) outside word chars
    if (ch === '_' && line[i + 1] === '_' && !/[a-z0-9]/i.test(prev)) {
      const closeIdx = line.indexOf('__', i + 2)
      if (
        closeIdx !== -1 &&
        closeIdx > i + 2 &&
        !/[a-z0-9]/i.test(line[closeIdx + 2] || '')
      ) {
        flush()
        const key = nextKey()
        nodes.push(
          <strong key={key}>
            {renderInline(line.slice(i + 2, closeIdx), onOpenExternal, `${key}-ub`, inLink, plainLinks, onOpenImage)}
          </strong>
        )
        i = closeIdx + 2
        continue
      }
    }

    // Underscore italic (_text_) outside word chars so snake_case stays literal
    if (ch === '_' && !/[a-z0-9]/i.test(prev)) {
      const closeIdx = findClosingSingleMarker(line, i + 1, '_')
      if (
        closeIdx !== -1 &&
        closeIdx > i + 1 &&
        !/[a-z0-9]/i.test(line[closeIdx + 1] || '')
      ) {
        flush()
        const key = nextKey()
        nodes.push(
          <em key={key}>
            {renderInline(line.slice(i + 1, closeIdx), onOpenExternal, `${key}-ui`, inLink, plainLinks, onOpenImage)}
          </em>
        )
        i = closeIdx + 1
        continue
      }
    }

    // Superscript (^(text) or ^word)
    if (ch === '^' && i + 1 < line.length) {
      if (line[i + 1] === '(') {
        const closeParen = findMatchingParen(line, i + 1)
        if (closeParen !== -1 && closeParen > i + 2) {
          flush()
          const key = nextKey()
          nodes.push(
            <sup key={key} className="mrga-md-sup">
              {renderInline(
                line.slice(i + 2, closeParen),
                onOpenExternal,
                `${key}-s`,
                inLink,
                plainLinks,
                onOpenImage
              )}
            </sup>
          )
          i = closeParen + 1
          continue
        }
      } else {
        const supMatch = /^\^([^\s^().,;:!?]+)/.exec(line.slice(i))
        if (supMatch) {
          flush()
          const key = nextKey()
          nodes.push(
            <sup key={key} className="mrga-md-sup">
              {renderInline(supMatch[1], onOpenExternal, `${key}-s`, inLink, plainLinks)}
            </sup>
          )
          i += supMatch[0].length
          continue
        }
      }
    }

    buf += ch
    i += 1
  }

  flush()
  return nodes
}

function findMatchingBracket(src: string, openIdx: number): number {
  let depth = 0
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) {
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

function findClosingSingleMarker(src: string, startIdx: number, marker: '*' | '_'): number {
  for (let i = startIdx; i < src.length; i++) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) {
      i += 1
      continue
    }
    if (ch === '`') {
      const closeCode = src.indexOf('`', i + 1)
      if (closeCode !== -1) {
        i = closeCode
        continue
      }
    }
    if (ch === marker) {
      if (src[i + 1] === marker) {
        i += 1
        continue
      }
      return i
    }
  }
  return -1
}

function renderHeading(
  block: Extract<MarkdownBlock, { type: 'heading' }>,
  key: string,
  onOpenExternal: (url: string) => void,
  onOpenImage?: (url: string, caption?: string) => void
): ReactNode {
  const className = `mrga-md-heading mrga-md-h${block.level}`
  const content = renderInline(block.text, onOpenExternal, key, false, false, onOpenImage)
  switch (block.level) {
    case 1:
      return (
        <h1 key={key} className={className}>
          {content}
        </h1>
      )
    case 2:
      return (
        <h2 key={key} className={className}>
          {content}
        </h2>
      )
    case 3:
      return (
        <h3 key={key} className={className}>
          {content}
        </h3>
      )
    case 4:
      return (
        <h4 key={key} className={className}>
          {content}
        </h4>
      )
    case 5:
      return (
        <h5 key={key} className={className}>
          {content}
        </h5>
      )
    case 6:
      return (
        <h6 key={key} className={className}>
          {content}
        </h6>
      )
  }
}

function renderBlocks(
  blocks: MarkdownBlock[],
  onOpenExternal: (url: string) => void,
  keyPrefix: string,
  onOpenImage?: (url: string, caption?: string) => void,
  embedCaptionLinks = false
): ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-${idx}`
    switch (block.type) {
      case 'heading':
        return renderHeading(block, key, onOpenExternal, onOpenImage)
      case 'hr':
        return <hr key={key} className="mrga-md-hr" />
      case 'code':
        return (
          <pre key={key} className="mrga-code-block">
            <code>{block.content}</code>
          </pre>
        )
      case 'blockquote':
        return (
          <blockquote key={key} className="mrga-md-quote">
            {renderBlocks(block.blocks, onOpenExternal, `${key}-q`, onOpenImage, embedCaptionLinks)}
          </blockquote>
        )
      case 'list': {
        const items = block.items.map((item, itemIdx) => {
          const itemKey = `${key}-i${itemIdx}`
          const lines = item.text.split('\n')
          return (
            <li key={itemKey}>
              {lines.map((line, li) => (
                <span key={li}>
                  {li > 0 && <br />}
                  {renderInline(line, onOpenExternal, `${itemKey}-${li}`, false, false, onOpenImage)}
                </span>
              ))}
              {item.children &&
                renderBlocks(item.children, onOpenExternal, `${itemKey}-c`, onOpenImage, embedCaptionLinks)}
            </li>
          )
        })
        if (block.ordered) {
          return (
            <ol
              key={key}
              className="mrga-md-list mrga-md-ol"
              start={block.start !== 1 ? block.start : undefined}
            >
              {items}
            </ol>
          )
        }
        return (
          <ul key={key} className="mrga-md-list">
            {items}
          </ul>
        )
      }
      case 'table':
        return (
          <div key={key} className="mrga-md-table-wrap">
            <table className="mrga-md-table">
              <thead>
                <tr>
                  {block.headers.map((header, colIdx) => (
                    <th key={colIdx} style={{ textAlign: block.alignments[colIdx] }}>
                      {renderInline(header, onOpenExternal, `${key}-h${colIdx}`, false, false, onOpenImage)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    {row.map((cell, colIdx) => (
                      <td key={colIdx} style={{ textAlign: block.alignments[colIdx] }}>
                        {renderInline(
                          cell,
                          onOpenExternal,
                          `${key}-r${rowIdx}-c${colIdx}`,
                          false,
                          false,
                          onOpenImage
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      case 'paragraph': {
        const hasStandaloneImg = block.lines.some((line) =>
          Boolean(extractStandalonePreviewImage(line, embedCaptionLinks))
        )
        if (!hasStandaloneImg) {
          return (
            <p key={key} className="mrga-md-p">
              {block.lines.map((line, lineIdx) => (
                <span key={lineIdx}>
                  {lineIdx > 0 && <br />}
                  {renderInline(line, onOpenExternal, `${key}-l${lineIdx}`, false, false, onOpenImage)}
                </span>
              ))}
            </p>
          )
        }
        const segments: ReactNode[] = []
        let textBuf: string[] = []
        let segIdx = 0
        const flushText = () => {
          if (textBuf.length === 0) return
          const pKey = `${key}-p${segIdx++}`
          const linesCopy = textBuf
          textBuf = []
          segments.push(
            <p key={pKey} className="mrga-md-p">
              {linesCopy.map((line, lineIdx) => (
                <span key={lineIdx}>
                  {lineIdx > 0 && <br />}
                  {renderInline(line, onOpenExternal, `${pKey}-l${lineIdx}`, false, false, onOpenImage)}
                </span>
              ))}
            </p>
          )
        }
        for (const line of block.lines) {
          const img = extractStandalonePreviewImage(line, embedCaptionLinks)
          if (img) {
            flushText()
            segments.push(
              <MarkdownPreviewImage
                key={`${key}-img${segIdx++}`}
                src={img.url}
                caption={img.caption}
                block
                onOpenExternal={onOpenExternal}
                onOpenImage={onOpenImage}
              />
            )
          } else {
            textBuf.push(line)
          }
        }
        flushText()
        return segments
      }
    }
  })
}

export const MarkdownText = memo(function MarkdownText({
  text,
  onOpenExternal,
  onOpenImage,
  embedCaptionLinks = false
}: MarkdownTextProps) {
  const blocks = useMemo(
    () => (text && text.trim() ? parseMarkdownBlocks(text) : []),
    [text]
  )
  if (blocks.length === 0) return null
  return (
    <div className="mrga-markdown">
      {renderBlocks(blocks, onOpenExternal, 'b', onOpenImage, embedCaptionLinks)}
    </div>
  )
})

const noopOpenExternal = () => undefined

export const MarkdownExcerpt = memo(function MarkdownExcerpt({
  text,
  className
}: {
  text: string
  className?: string
}) {
  const excerpt = useMemo(() => extractMarkdownExcerpt(text), [text])
  if (!excerpt) return null
  return <p className={className}>{renderInline(excerpt, noopOpenExternal, 'ex', false, true)}</p>
})
