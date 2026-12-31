import type { FeedPageResult, RedditMedia, RedditPost } from './reddit-types'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|gif|webp)(?:$|\?)/i

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsaquo;/g, '>')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number.parseInt(code, 10)))
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}="([^"]*)"`, 'i')
  const match = tag.match(re)
  return match ? decodeEntities(match[1]) : null
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
}

function extractNextAfter(html: string): string | null {
  const anchorRe = /<a\b([^>]*)>/gi
  let match: RegExpExecArray | null
  while ((match = anchorRe.exec(html)) !== null) {
    const attrs = match[1]
    const rel = getAttr(attrs, 'rel')
    if (!rel || !/\bnext\b/i.test(rel)) continue
    const href = getAttr(attrs, 'href')
    if (!href) continue
    const afterMatch = href.match(/[?&]after=([^&#]+)/)
    if (afterMatch) {
      return decodeURIComponent(afterMatch[1])
    }
  }
  return null
}

function resolveHtmlMedia(url: string, domain: string, isSelf: boolean): RedditMedia {
  if (isSelf || !url) return { kind: 'none' }
  if (IMAGE_EXT_RE.test(url) || /^https?:\/\/i\.redd\.it\//i.test(url)) {
    return { kind: 'image', url }
  }
  if (/^https?:\/\//i.test(url)) {
    return { kind: 'link', url, domain }
  }
  return { kind: 'none' }
}

function parseSiteTablePosts(html: string): RedditPost[] {
  const items: RedditPost[] = []
  const chunks = html.split(/(?=<div\b[^>]*\bclass="[^"]*\bthing\b[^"]*\blink\b)/i)

  for (const chunk of chunks) {
    const openTagMatch = chunk.match(/^<div\b([^>]*)>/i)
    if (!openTagMatch) continue
    const openTag = openTagMatch[1]
    const classAttr = getAttr(openTag, 'class') || ''
    if (!/\bthing\b/.test(classAttr) || !/\blink\b/.test(classAttr)) continue
    if (/\bpromoted\b|\bpromotedlink\b/.test(classAttr)) continue

    const fullname = getAttr(openTag, 'data-fullname') || ''
    if (!fullname.startsWith('t3_')) continue
    const id = fullname.slice(3)
    const subreddit = getAttr(openTag, 'data-subreddit') || ''
    const author = getAttr(openTag, 'data-author') || '[deleted]'
    const domain = getAttr(openTag, 'data-domain') || ''
    const permalink = getAttr(openTag, 'data-permalink') || ''
    const rawUrl = getAttr(openTag, 'data-url') || permalink
    const score = Number.parseInt(getAttr(openTag, 'data-score') || '0', 10) || 0
    const numComments = Number.parseInt(getAttr(openTag, 'data-comments-count') || '0', 10) || 0
    const timestampMs = Number.parseInt(getAttr(openTag, 'data-timestamp') || '0', 10) || 0
    const isSelf = /\bself\b/.test(classAttr) || domain.startsWith('self.')

    const titleMatch = chunk.match(/<a\b[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    const title = titleMatch ? stripTags(titleMatch[1]) : 'Untitled post'

    const thumbMatch = chunk.match(
      /<a\b[^>]*class="[^"]*\bthumbnail\b[^"]*"[^>]*>[\s\S]*?<img\b[^>]*src="([^"]+)"/i
    )
    const rawThumb = thumbMatch ? decodeEntities(thumbMatch[1]) : null
    const thumbnailUrl =
      rawThumb && (rawThumb.startsWith('http://') || rawThumb.startsWith('https://'))
        ? rawThumb
        : rawThumb?.startsWith('//')
          ? `https:${rawThumb}`
          : null

    const flairMatch = chunk.match(/<span\b[^>]*class="[^"]*\blinkflairlabel\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
    const flairText = flairMatch ? stripTags(flairMatch[1]) || null : null

    items.push({
      id,
      fullname,
      title,
      author,
      subreddit,
      domain,
      permalink,
      url: rawUrl,
      score,
      likes: null,
      numComments,
      createdUtc: timestampMs > 0 ? Math.floor(timestampMs / 1000) : 0,
      thumbnailUrl,
      flairText,
      isSelf,
      selftext: '',
      saved: false,
      stickied: /\bstickied\b/.test(classAttr),
      over18: /\bover18\b/.test(classAttr),
      spoiler: /\bspoiler\b/.test(classAttr),
      media: resolveHtmlMedia(rawUrl, domain, isSelf)
    })
  }

  return items
}

function parseSearchResultPosts(html: string): RedditPost[] {
  const items: RedditPost[] = []
  const chunks = html.split(/(?=<div\b[^>]*\bclass="[^"]*\bsearch-result-link\b)/i)

  for (const chunk of chunks) {
    const openTagMatch = chunk.match(/^<div\b([^>]*)>/i)
    if (!openTagMatch) continue
    const openTag = openTagMatch[1]
    const classAttr = getAttr(openTag, 'class') || ''
    if (!/\bsearch-result-link\b/.test(classAttr)) continue

    const fullname = getAttr(openTag, 'data-fullname') || ''
    if (!fullname.startsWith('t3_')) continue
    const id = fullname.slice(3)

    const titleMatch = chunk.match(
      /<a\b([^>]*\bclass="[^"]*\bsearch-title\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/i
    )
    const rawHref = titleMatch ? getAttr(titleMatch[1], 'href') || '' : ''
    const title = titleMatch ? stripTags(titleMatch[2]) : 'Untitled post'
    const permalinkMatch = rawHref.match(/https?:\/\/[^/]+(\/r\/[^?#]+)/i)
    const permalink = permalinkMatch ? permalinkMatch[1] : rawHref

    const thumbMatch = chunk.match(
      /<a\b[^>]*\bclass="[^"]*\bthumbnail\b[^"]*"[^>]*>[\s\S]*?<img\b[^>]*src="([^"]+)"/i
    )
    const rawThumb = thumbMatch ? decodeEntities(thumbMatch[1]) : null
    const thumbnailUrl =
      rawThumb && (rawThumb.startsWith('http://') || rawThumb.startsWith('https://'))
        ? rawThumb
        : rawThumb?.startsWith('//')
          ? `https:${rawThumb}`
          : null

    const timeMatch = chunk.match(/<time\b[^>]*\bdatetime="([^"]+)"/i)
    const parsedTimeMs = timeMatch ? Date.parse(decodeEntities(timeMatch[1])) : Number.NaN
    const createdUtc = Number.isFinite(parsedTimeMs) && parsedTimeMs > 0 ? Math.floor(parsedTimeMs / 1000) : 0

    const subMatch = chunk.match(
      /<a\b[^>]*class="[^"]*\bsearch-subreddit-link\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i
    )
    const subreddit = subMatch ? stripTags(subMatch[1]).replace(/^r\//i, '') : ''

    const authorMatch = chunk.match(/<a\b[^>]*class="[^"]*\bauthor\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    const author = authorMatch ? stripTags(authorMatch[1]) : '[deleted]'

    const scoreMatch = chunk.match(/<span\b[^>]*class="[^"]*\bsearch-score\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)
    const score = scoreMatch ? Number.parseInt(stripTags(scoreMatch[1]).replace(/,/g, ''), 10) || 0 : 0

    const commentsMatch = chunk.match(
      /<a\b[^>]*class="[^"]*\bsearch-comments\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i
    )
    const numComments = commentsMatch
      ? Number.parseInt(stripTags(commentsMatch[1]).replace(/,/g, ''), 10) || 0
      : 0

    items.push({
      id,
      fullname,
      title,
      author,
      subreddit,
      domain: '',
      permalink,
      url: rawHref,
      score,
      likes: null,
      numComments,
      createdUtc,
      thumbnailUrl,
      flairText: null,
      isSelf: false,
      selftext: '',
      saved: false,
      stickied: false,
      over18: false,
      spoiler: false,
      media: { kind: 'none' }
    })
  }

  return items
}

export function parseOldRedditHtmlFeed(html: string, sourceTitle: string): FeedPageResult {
  const siteTableItems = parseSiteTablePosts(html)
  const items = siteTableItems.length > 0 ? siteTableItems : parseSearchResultPosts(html)
  return {
    items,
    after: extractNextAfter(html),
    sourceTitle
  }
}
