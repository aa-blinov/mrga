import type {
  CommentSort,
  FeedPageResult,
  RedditComment,
  RedditInboxItem,
  RedditMedia,
  RedditPost,
  ThreadResult
} from './reddit-types'

const SENTINEL_THUMBNAILS = new Set(['', 'self', 'default', 'nsfw', 'spoiler', 'image'])
const PREVIEW_FALLBACK_THUMBNAILS = new Set(['', 'default', 'image'])
const IMAGE_EXT_RE = /\.(?:jpe?g|png|gif|webp)(?:$|\?)/i
const REDDIT_CDN_HOST_RE = /^(?:[a-z0-9-]+\.)*(?:redditmedia\.com|redd\.it)$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function unescapeUrl(raw: string): string {
  return raw.replace(/&amp;/g, '&')
}

function normalizeExternalUrl(raw: string): string | null {
  let cleaned = unescapeUrl(raw.trim())
  if (!cleaned) return null
  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`
  }
  let parsed: URL
  try {
    parsed = new URL(cleaned)
  } catch {
    return null
  }
  if (parsed.protocol === 'http:' && REDDIT_CDN_HOST_RE.test(parsed.hostname)) {
    parsed.protocol = 'https:'
    return parsed.toString()
  }
  if (parsed.protocol !== 'https:') return null
  return cleaned
}

function pickPreviewThumbnail(data: Record<string, unknown>): string | null {
  const preview = isRecord(data.preview) ? data.preview : null
  const images = preview && Array.isArray(preview.images) ? preview.images : []
  const first = isRecord(images[0]) ? images[0] : null
  if (!first) return null

  const resolutions = Array.isArray(first.resolutions) ? first.resolutions : []
  const validRes: Array<{ url: string; width: number }> = []
  for (const item of resolutions) {
    if (!isRecord(item) || typeof item.url !== 'string') continue
    const normalized = normalizeExternalUrl(item.url)
    if (!normalized) continue
    validRes.push({ url: normalized, width: typeof item.width === 'number' ? item.width : 0 })
  }
  if (validRes.length > 0) {
    const sized = validRes.filter((r) => r.width >= 108).sort((a, b) => a.width - b.width)
    return (sized[0] || validRes[0]).url
  }

  const source = isRecord(first.source) ? first.source : null
  if (source && typeof source.url === 'string') {
    return normalizeExternalUrl(source.url)
  }
  return null
}

function parseThumbnail(data: Record<string, unknown>): string | null {
  const raw = data.thumbnail
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  const lower = trimmed.toLowerCase()

  if (!SENTINEL_THUMBNAILS.has(lower)) {
    return normalizeExternalUrl(trimmed)
  }
  if (lower === 'nsfw' || lower === 'spoiler' || Boolean(data.over_18) || Boolean(data.spoiler)) {
    return null
  }
  if (PREVIEW_FALLBACK_THUMBNAILS.has(lower)) {
    return pickPreviewThumbnail(data)
  }
  return null
}

function resolveMedia(data: Record<string, unknown>): RedditMedia {
  const galleryData = isRecord(data.gallery_data) ? data.gallery_data : null
  const mediaMetadata = isRecord(data.media_metadata) ? data.media_metadata : null
  if (galleryData && mediaMetadata && Array.isArray(galleryData.items)) {
    const items: Array<{ url: string; caption?: string }> = []
    for (const entry of galleryData.items) {
      if (!isRecord(entry) || typeof entry.media_id !== 'string') continue
      const meta = mediaMetadata[entry.media_id]
      if (!isRecord(meta) || !isRecord(meta.s)) continue
      const rawUrl = typeof meta.s.u === 'string' ? meta.s.u : typeof meta.s.gif === 'string' ? meta.s.gif : null
      if (!rawUrl) continue
      const normalized = normalizeExternalUrl(rawUrl)
      if (!normalized) continue
      items.push({
        url: normalized,
        caption: typeof entry.caption === 'string' ? entry.caption : undefined
      })
    }
    if (items.length > 0) return { kind: 'gallery', items }
  }

  const secureMedia = isRecord(data.secure_media) ? data.secure_media : null
  const redditVideo = secureMedia && isRecord(secureMedia.reddit_video) ? secureMedia.reddit_video : null
  if (redditVideo && typeof redditVideo.fallback_url === 'string') {
    const preview = isRecord(data.preview) ? data.preview : null
    const images = preview && Array.isArray(preview.images) ? preview.images : []
    const firstImg = isRecord(images[0]) && isRecord(images[0].source) ? images[0].source : null
    const posterUrl =
      firstImg && typeof firstImg.url === 'string'
        ? normalizeExternalUrl(firstImg.url) ?? undefined
        : undefined
    return { kind: 'video', url: unescapeUrl(redditVideo.fallback_url), posterUrl }
  }

  const rawUrl = typeof data.url === 'string' ? unescapeUrl(data.url) : ''
  const isSelf = Boolean(data.is_self)
  const preview = isRecord(data.preview) ? data.preview : null
  const previewImages = preview && Array.isArray(preview.images) ? preview.images : []
  const previewSource =
    isRecord(previewImages[0]) && isRecord(previewImages[0].source) ? previewImages[0].source : null

  const normalizedImageUrl = normalizeExternalUrl(rawUrl)
  if (
    !isSelf &&
    normalizedImageUrl &&
    (IMAGE_EXT_RE.test(normalizedImageUrl) || /^https:\/\/i\.redd\.it\//i.test(normalizedImageUrl))
  ) {
    const width = previewSource && typeof previewSource.width === 'number' ? previewSource.width : undefined
    const height = previewSource && typeof previewSource.height === 'number' ? previewSource.height : undefined
    return { kind: 'image', url: normalizedImageUrl, width, height }
  }

  if (!isSelf && previewSource && typeof previewSource.url === 'string') {
    const normalizedPreview = normalizeExternalUrl(previewSource.url)
    if (normalizedPreview) {
      return {
        kind: 'image',
        url: normalizedPreview,
        width: typeof previewSource.width === 'number' ? previewSource.width : undefined,
        height: typeof previewSource.height === 'number' ? previewSource.height : undefined
      }
    }
  }

  if (!isSelf && rawUrl && /^https?:\/\//i.test(rawUrl)) {
    return {
      kind: 'link',
      url: rawUrl,
      domain: typeof data.domain === 'string' ? data.domain : ''
    }
  }

  return { kind: 'none' }
}

export function parsePostData(data: Record<string, unknown>): RedditPost {
  const id = typeof data.id === 'string' ? data.id : ''
  const fullname = typeof data.name === 'string' ? data.name : `t3_${id}`
  const permalink = typeof data.permalink === 'string' ? data.permalink : ''
  const url = typeof data.url === 'string' ? unescapeUrl(data.url) : permalink
  const likes = data.likes === true ? true : data.likes === false ? false : null
  const flairRaw = typeof data.link_flair_text === 'string' ? data.link_flair_text.trim() : ''

  return {
    id,
    fullname,
    title: typeof data.title === 'string' ? data.title : 'Untitled post',
    author: typeof data.author === 'string' ? data.author : '[deleted]',
    subreddit: typeof data.subreddit === 'string' ? data.subreddit : '',
    domain: typeof data.domain === 'string' ? data.domain : '',
    permalink,
    url,
    score: typeof data.score === 'number' ? data.score : 0,
    likes,
    numComments: typeof data.num_comments === 'number' ? data.num_comments : 0,
    createdUtc: typeof data.created_utc === 'number' ? data.created_utc : 0,
    thumbnailUrl: parseThumbnail(data),
    flairText: flairRaw || null,
    isSelf: Boolean(data.is_self),
    selftext: typeof data.selftext === 'string' ? data.selftext : '',
    saved: Boolean(data.saved),
    stickied: Boolean(data.stickied),
    over18: Boolean(data.over_18),
    media: resolveMedia(data)
  }
}

function parseCommentsListing(listing: unknown, fallbackDepth = 0): RedditComment[] {
  if (!isRecord(listing) || !isRecord(listing.data) || !Array.isArray(listing.data.children)) {
    return []
  }

  const comments: RedditComment[] = []
  for (const child of listing.data.children) {
    if (!isRecord(child) || child.kind !== 't1' || !isRecord(child.data)) continue
    const data = child.data
    const id = typeof data.id === 'string' ? data.id : ''
    const depth = typeof data.depth === 'number' ? data.depth : fallbackDepth
    const likes = data.likes === true ? true : data.likes === false ? false : null
    comments.push({
      id,
      fullname: typeof data.name === 'string' ? data.name : `t1_${id}`,
      author: typeof data.author === 'string' ? data.author : '[deleted]',
      body: typeof data.body === 'string' ? data.body : '',
      score: typeof data.score === 'number' ? data.score : 0,
      likes,
      createdUtc: typeof data.created_utc === 'number' ? data.created_utc : 0,
      isSubmitter: Boolean(data.is_submitter),
      distinguished: typeof data.distinguished === 'string' ? data.distinguished : null,
      depth,
      permalink: typeof data.permalink === 'string' ? data.permalink : '',
      replies: parseCommentsListing(data.replies, depth + 1)
    })
  }
  return comments
}

export function parseFeedListing(raw: unknown, sourceTitle: string): FeedPageResult {
  if (!isRecord(raw) || !isRecord(raw.data) || !Array.isArray(raw.data.children)) {
    return { items: [], after: null, sourceTitle }
  }

  const items: RedditPost[] = []
  for (const child of raw.data.children) {
    if (!isRecord(child) || child.kind !== 't3' || !isRecord(child.data)) continue
    if (child.data.promoted || child.data.is_ad) continue
    items.push(parsePostData(child.data))
  }

  const after = typeof raw.data.after === 'string' ? raw.data.after : null
  return { items, after, sourceTitle }
}

export function parseInboxListing(raw: unknown): FeedPageResult {
  if (!isRecord(raw) || !isRecord(raw.data) || !Array.isArray(raw.data.children)) {
    return { items: [], inboxItems: [], after: null, sourceTitle: 'Inbox' }
  }

  const inboxItems: RedditInboxItem[] = []
  for (const child of raw.data.children) {
    if (!isRecord(child) || !isRecord(child.data)) continue
    const data = child.data
    const id = typeof data.id === 'string' ? data.id : ''
    inboxItems.push({
      id,
      fullname: typeof data.name === 'string' ? data.name : `${String(child.kind || 't4')}_${id}`,
      subject: typeof data.subject === 'string' ? data.subject : 'Message',
      author: typeof data.author === 'string' ? data.author : '[deleted]',
      body: typeof data.body === 'string' ? data.body : '',
      subreddit: typeof data.subreddit === 'string' ? data.subreddit : null,
      contextUrl: typeof data.context === 'string' && data.context ? data.context : null,
      createdUtc: typeof data.created_utc === 'number' ? data.created_utc : 0,
      isNew: Boolean(data.new),
      wasComment: Boolean(data.was_comment)
    })
  }

  const after = typeof raw.data.after === 'string' ? raw.data.after : null
  return { items: [], inboxItems, after, sourceTitle: 'Inbox' }
}

export function parseThreadResponse(raw: unknown, sort: CommentSort): ThreadResult {
  if (!Array.isArray(raw) || raw.length < 1) {
    throw new Error('Unexpected thread response format.')
  }
  const postListing = raw[0]
  const firstChild =
    isRecord(postListing) &&
    isRecord(postListing.data) &&
    Array.isArray(postListing.data.children) &&
    isRecord(postListing.data.children[0])
      ? postListing.data.children[0].data
      : null

  if (!isRecord(firstChild)) {
    throw new Error('Thread post data is missing.')
  }

  return {
    post: parsePostData(firstChild),
    comments: raw.length > 1 ? parseCommentsListing(raw[1], 0) : [],
    sort
  }
}

export function formatRelativeTime(createdUtc: number, nowSec = Math.floor(Date.now() / 1000)): string {
  if (!createdUtc || !Number.isFinite(createdUtc)) return ''
  const diff = Math.max(0, Math.floor(nowSec - createdUtc))
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`
  if (diff < 31536000) return `${Math.floor(diff / 2592000)}mo ago`
  return `${Math.floor(diff / 31536000)}y ago`
}

export function formatCompactScore(score: number): string {
  const abs = Math.abs(score)
  if (abs < 1000) return String(score)
  const k = score / 1000
  if (abs >= 10000) return `${Math.round(k)}k`
  const rounded = Math.round(k * 10) / 10
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`
}
