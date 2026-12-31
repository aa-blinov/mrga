import type { ReactNode } from 'react'

export interface MarkdownTextProps {
  text: string
  onOpenExternal: (url: string) => void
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

function renderInline(
  line: string,
  onOpenExternal: (url: string) => void,
  keyPrefix: string
): ReactNode[] {
  const tokens: ReactNode[] = []
  const re =
    /(`[^`]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/)|www\.)(?:[^()\s]|\([^()\s]*\))+)\)|<(https?:\/\/[^>\s]+)>|(https?:\/\/[^\s<>"]+|www\.[a-z0-9.-]+\.[a-z]{2,}[^\s<>"]*))/gi
  let lastIndex = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = re.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${keyPrefix}-${idx++}`
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code key={key} className="mrga-inline-code">
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      tokens.push(
        <strong key={key}>
          {renderInline(token.slice(2, -2), onOpenExternal, `${key}-b`)}
        </strong>
      )
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      tokens.push(
        <em key={key}>
          {renderInline(token.slice(1, -1), onOpenExternal, `${key}-i`)}
        </em>
      )
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const href = resolveMarkdownHref(match[3])
      tokens.push(renderLink(key, href, match[2], onOpenExternal))
    } else if (match[4] !== undefined) {
      const href = resolveMarkdownHref(match[4])
      tokens.push(renderLink(key, href, href, onOpenExternal))
    } else if (match[5] !== undefined) {
      const { url: rawUrl, trailing } = splitTrailingPunctuation(match[5])
      if (rawUrl) {
        const display = decodeHtmlAmp(rawUrl)
        const href = resolveMarkdownHref(rawUrl)
        tokens.push(renderLink(key, href, display, onOpenExternal))
      }
      if (trailing) {
        tokens.push(trailing)
      }
    } else {
      tokens.push(token)
    }
    lastIndex = re.lastIndex
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex))
  }
  return tokens
}

export function MarkdownText({ text, onOpenExternal }: MarkdownTextProps) {
  if (!text || !text.trim()) return null

  const blocks: ReactNode[] = []
  const parts = text.split(/(```[\s\S]*?```)/g)
  let blockKey = 0

  for (const part of parts) {
    if (!part) continue
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3).replace(/^[a-z0-9_-]*\n/i, '')
      blocks.push(
        <pre key={`b-${blockKey++}`} className="mrga-code-block">
          <code>{inner}</code>
        </pre>
      )
      continue
    }

    const paragraphs = part.split(/\n{2,}/)
    for (const para of paragraphs) {
      const trimmed = para.trim()
      if (!trimmed) continue
      const lines = trimmed.split('\n')

      if (lines.every((l) => l.trimStart().startsWith('>'))) {
        blocks.push(
          <blockquote key={`b-${blockKey++}`} className="mrga-md-quote">
            {lines.map((l, i) => (
              <p key={i}>
                {renderInline(l.trimStart().slice(1).trim(), onOpenExternal, `q-${blockKey}-${i}`)}
              </p>
            ))}
          </blockquote>
        )
        continue
      }

      if (lines.every((l) => /^[-*]\s+/.test(l.trimStart()))) {
        blocks.push(
          <ul key={`b-${blockKey++}`} className="mrga-md-list">
            {lines.map((l, i) => (
              <li key={i}>
                {renderInline(
                  l.trimStart().replace(/^[-*]\s+/, ''),
                  onOpenExternal,
                  `l-${blockKey}-${i}`
                )}
              </li>
            ))}
          </ul>
        )
        continue
      }

      if (lines.length === 1 && /^#{1,3}\s+/.test(trimmed)) {
        blocks.push(
          <p key={`b-${blockKey++}`} className="mrga-md-heading">
            {renderInline(trimmed.replace(/^#{1,3}\s+/, ''), onOpenExternal, `h-${blockKey}`)}
          </p>
        )
        continue
      }

      blocks.push(
        <p key={`b-${blockKey++}`} className="mrga-md-p">
          {lines.map((l, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {renderInline(l, onOpenExternal, `p-${blockKey}-${i}`)}
            </span>
          ))}
        </p>
      )
    }
  }

  return <div className="mrga-markdown">{blocks}</div>
}
