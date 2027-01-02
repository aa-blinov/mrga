import { deriveRedditVideoAudioUrls } from './reddit-parser'
import { extractRedgifsSlug, isRedgifsDomain } from './redgifs-parser'
import type { FeedPageResult, RedditMedia, RedditPost } from './reddit-types'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|gif|webp)(?:$|\?)/i
const VREDDIT_POST_RE = /^https?:\/\/v\.redd\.it\/([a-z0-9]+)(?:\/|$|\?)/i
const VREDDIT_MP4_RE = /https?:\/\/v\.redd\.it\/[a-z0-9]+\/(?:CMAF|DASH)_(\d+)\.mp4(?:\?[^"'\s<>]*)?/gi

function decodeEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsaquo;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m
    })
    .replace(/&#(\d+);/g, (m, codeStr) => {
      const code = Number.parseInt(codeStr, 10)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m
    })
    .replace(/&amp;/g, '&')
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}="([^"]*)"`, 'i')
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
      try {
        return decodeURIComponent(afterMatch[1])
      } catch {
        return afterMatch[1]
      }
    }
  }
  return null
}

function resolveHtmlMedia(
  url: string,
  domain: string,
  isSelf: boolean,
  chunk = '',
  thumbnailUrl: string | null = null
): RedditMedia {
  if (isSelf || !url) return { kind: 'none' }

  if (isRedgifsDomain(domain) || isRedgifsDomain(url)) {
    const slug = extractRedgifsSlug(url)
    if (slug) {
      return {
        kind: 'video',
        url: '',
        redgifsSlug: slug,
        ...(thumbnailUrl ? { posterUrl: thumbnailUrl } : {})
      }
    }
  }

  const vredditMatch = url.match(VREDDIT_POST_RE)
  if (vredditMatch) {
    let bestMp4: string | null = null
    let bestHeight = -1
    for (const match of chunk.matchAll(VREDDIT_MP4_RE)) {
      const h = Number.parseInt(match[1], 10) || 0
      // Skip 96p seek previews so HTML fallback prefers a playable stream
      if (h >= 240 && h > bestHeight) {
        bestHeight = h
        bestMp4 = match[0]
      }
    }
    const videoUrl = bestMp4 ? decodeEntities(bestMp4) : `https://v.redd.it/${vredditMatch[1]}/CMAF_360.mp4`
    const audioUrls = deriveRedditVideoAudioUrls(videoUrl)
    return {
      kind: 'video',
      url: videoUrl,
      hasAudio: true,
      ...(audioUrls.length > 0 ? { audioUrls } : {}),
      ...(thumbnailUrl ? { posterUrl: thumbnailUrl } : {})
    }
  }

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
      /<a\b[^>]*class="[^"]*\bthumbnail\b[^"]*"[^>]*>(?:(?!<\/a>)[\s\S])*?<img\b[^>]*src="([^"]+)"/i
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
      media: resolveHtmlMedia(rawUrl, domain, isSelf, chunk, thumbnailUrl)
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
      /<a\b[^>]*\bclass="[^"]*\bthumbnail\b[^"]*"[^>]*>(?:(?!<\/a>)[\s\S])*?<img\b[^>]*src="([^"]+)"/i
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
