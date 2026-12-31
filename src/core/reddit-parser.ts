import { extractRedgifsSlug, isRedgifsDomain } from './redgifs-parser'
import type {
  CommentSort,
  FeedPageResult,
  RedditComment,
  RedditCommentMedia,
  RedditCustomFeed,
  RedditInboxItem,
  RedditMedia,
  RedditPost,
  SubredditSuggestion,
  ThreadResult
} from './reddit-types'

const SENTINEL_THUMBNAILS = new Set(['', 'self', 'default', 'nsfw', 'spoiler', 'image'])
const PREVIEW_FALLBACK_THUMBNAILS = new Set(['', 'default', 'image'])
const IMAGE_EXT_RE = /\.(?:jpe?g|png|gif|webp)(?:$|\?)/i
const REDDIT_CDN_HOST_RE = /^(?:[a-z0-9-]+\.)*(?:redditmedia\.com|redd\.it)$/i
const COMMENT_IMAGE_HOST_RE = /^(?:i\.redd\.it|preview\.redd\.it|i\.imgur\.com|i\.giphy\.com|media\d*\.giphy\.com)$/i
const COMMENT_EMBED_RE = /!\[(img|gif)\]\(([^)\s]+)\)/gi
const MD_LINK_RE = /\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/gi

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

function pickSizedResolution(
  candidates: unknown[],
  minWidth: number,
  maxWidth: number
): { url: string; width: number; height?: number } | null {
  let best: { url: string; width: number; height?: number } | null = null
  for (const item of candidates) {
    if (!isRecord(item)) continue
    const rawUrl =
      typeof item.url === 'string'
        ? item.url
        : typeof item.u === 'string'
          ? item.u
          : null
    const width =
      typeof item.width === 'number'
        ? item.width
        : typeof item.x === 'number'
          ? item.x
          : 0
    const height =
      typeof item.height === 'number' && item.height > 0
        ? item.height
        : typeof item.y === 'number' && item.y > 0
          ? item.y
          : undefined
    if (!rawUrl || width < minWidth || width > maxWidth) continue
    const normalized = normalizeExternalUrl(rawUrl)
    if (!normalized) continue
    if (!best || width > best.width) {
      best = { url: normalized, width, height }
    }
  }
  return best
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

export function deriveRedditVideoAudioUrls(videoUrl: string): string[] {
  const match = videoUrl.match(/^https:\/\/v\.redd\.it\/([^/?#]+)\/([^/?#]+)/i)
  if (!match) return []
  const videoId = match[1]
  const fileName = match[2]
  const base = `https://v.redd.it/${videoId}/`
  if (/^CMAF_/i.test(fileName)) {
    return [
      `${base}CMAF_AUDIO_128.mp4`,
      `${base}CMAF_AUDIO_64.mp4`,
      `${base}DASH_AUDIO_128.mp4`,
      `${base}DASH_audio.mp4`
    ]
  }
  return [
    `${base}DASH_AUDIO_128.mp4`,
    `${base}DASH_AUDIO_64.mp4`,
    `${base}DASH_audio.mp4`,
    `${base}CMAF_AUDIO_128.mp4`
  ]
}

function resolveMedia(data: Record<string, unknown>, allowCrosspost = true): RedditMedia {
  const galleryData = isRecord(data.gallery_data) ? data.gallery_data : null
  const mediaMetadata = isRecord(data.media_metadata) ? data.media_metadata : null
  if (galleryData && mediaMetadata && Array.isArray(galleryData.items)) {
    const items: Array<{
      url: string
      fullUrl?: string
      caption?: string
      width?: number
      height?: number
    }> = []
    for (const entry of galleryData.items) {
      if (!isRecord(entry) || typeof entry.media_id !== 'string') continue
      const meta = mediaMetadata[entry.media_id]
      if (!isRecord(meta) || !isRecord(meta.s)) continue
      const rawUrl = typeof meta.s.u === 'string' ? meta.s.u : typeof meta.s.gif === 'string' ? meta.s.gif : null
      if (!rawUrl) continue
      const normalized = normalizeExternalUrl(rawUrl)
      if (!normalized) continue
      const isAnimated = typeof meta.s.gif === 'string' || /\.gif(?:$|\?)/i.test(normalized)
      const pList = !isAnimated && Array.isArray(meta.p) ? meta.p : []
      const sized = pList.length > 0 ? pickSizedResolution(pList, 640, 1080) : null
      const useSized = sized && sized.url !== normalized
      const width = typeof meta.s.x === 'number' && meta.s.x > 0 ? meta.s.x : undefined
      const height = typeof meta.s.y === 'number' && meta.s.y > 0 ? meta.s.y : undefined
      items.push({
        url: useSized ? sized.url : normalized,
        ...(useSized ? { fullUrl: normalized } : {}),
        caption: typeof entry.caption === 'string' ? entry.caption : undefined,
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {})
      })
    }
    if (items.length > 0) return { kind: 'gallery', items }
  }

  const secureMedia = isRecord(data.secure_media) ? data.secure_media : null
  const mediaObj = isRecord(data.media) ? data.media : null
  const oembed =
    secureMedia && isRecord(secureMedia.oembed)
      ? secureMedia.oembed
      : mediaObj && isRecord(mediaObj.oembed)
        ? mediaObj.oembed
        : null

  const preview = isRecord(data.preview) ? data.preview : null
  const previewImages = preview && Array.isArray(preview.images) ? preview.images : []
  const firstPreviewImage = isRecord(previewImages[0]) ? previewImages[0] : null
  const previewSource =
    firstPreviewImage && isRecord(firstPreviewImage.source) ? firstPreviewImage.source : null
  const previewResolutions =
    firstPreviewImage && Array.isArray(firstPreviewImage.resolutions)
      ? firstPreviewImage.resolutions
      : []
  const previewVariants =
    firstPreviewImage && isRecord(firstPreviewImage.variants) ? firstPreviewImage.variants : null
  const mp4VariantSource =
    previewVariants && isRecord(previewVariants.mp4) && isRecord(previewVariants.mp4.source)
      ? previewVariants.mp4.source
      : null
  const gifVariantSource =
    previewVariants && isRecord(previewVariants.gif) && isRecord(previewVariants.gif.source)
      ? previewVariants.gif.source
      : null
  const redditVideoPreview =
    preview && isRecord(preview.reddit_video_preview) ? preview.reddit_video_preview : null

  const previewVideoUrl =
    (redditVideoPreview && typeof redditVideoPreview.fallback_url === 'string'
      ? normalizeExternalUrl(redditVideoPreview.fallback_url)
      : null) ??
    (mp4VariantSource && typeof mp4VariantSource.url === 'string'
      ? normalizeExternalUrl(mp4VariantSource.url)
      : null) ??
    undefined
  const previewGifUrl =
    (gifVariantSource && typeof gifVariantSource.url === 'string'
      ? normalizeExternalUrl(gifVariantSource.url)
      : null) ?? undefined
  const oembedThumbUrl =
    (oembed && typeof oembed.thumbnail_url === 'string'
      ? normalizeExternalUrl(oembed.thumbnail_url)
      : null) ?? undefined
  const posterSized =
    previewResolutions.length > 0 ? pickSizedResolution(previewResolutions, 480, 960) : null
  const posterUrl =
    posterSized?.url ??
    (previewSource && typeof previewSource.url === 'string'
      ? normalizeExternalUrl(previewSource.url)
      : null) ??
    oembedThumbUrl

  const redditVideo =
    (secureMedia && isRecord(secureMedia.reddit_video) ? secureMedia.reddit_video : null) ??
    (mediaObj && isRecord(mediaObj.reddit_video) ? mediaObj.reddit_video : null)
  const pickPositive = (...vals: unknown[]): number | undefined => {
    for (const v of vals) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
    }
    return undefined
  }
  const previewW = pickPositive(previewSource?.width, oembed?.thumbnail_width, oembed?.width)
  const previewH = pickPositive(previewSource?.height, oembed?.thumbnail_height, oembed?.height)

  if (redditVideo && typeof redditVideo.fallback_url === 'string') {
    const videoUrl = unescapeUrl(redditVideo.fallback_url)
    const width = pickPositive(redditVideo.width, previewW)
    const height = pickPositive(redditVideo.height, previewH)
    const hasAudio = redditVideo.has_audio !== false && !Boolean(redditVideo.is_gif)
    const audioUrls = hasAudio ? deriveRedditVideoAudioUrls(videoUrl) : []
    return {
      kind: 'video',
      url: videoUrl,
      posterUrl,
      hasAudio,
      ...(audioUrls.length > 0 ? { audioUrls } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {})
    }
  }

  if (
    allowCrosspost &&
    Array.isArray(data.crosspost_parent_list) &&
    isRecord(data.crosspost_parent_list[0])
  ) {
    const parentMedia = resolveMedia(data.crosspost_parent_list[0], false)
    if (parentMedia.kind !== 'none' && parentMedia.kind !== 'link') {
      return parentMedia
    }
  }

  const rawUrl = typeof data.url === 'string' ? unescapeUrl(data.url) : ''
  const domain = typeof data.domain === 'string' ? data.domain : ''
  const isSelf = Boolean(data.is_self)
  const oembedProviderUrl = oembed && typeof oembed.provider_url === 'string' ? oembed.provider_url : ''
  const oembedThumbRaw = oembed && typeof oembed.thumbnail_url === 'string' ? oembed.thumbnail_url : ''
  const rawThumb = typeof data.thumbnail === 'string' ? data.thumbnail : ''

  if (
    !isSelf &&
    (isRedgifsDomain(domain) ||
      isRedgifsDomain(rawUrl) ||
      isRedgifsDomain(oembedProviderUrl) ||
      isRedgifsDomain(oembedThumbRaw))
  ) {
    const slug =
      extractRedgifsSlug(rawUrl) ||
      extractRedgifsSlug(oembedThumbRaw) ||
      extractRedgifsSlug(rawThumb)
    if (slug) {
      const width = pickPositive(redditVideoPreview?.width, mp4VariantSource?.width, previewW)
      const height = pickPositive(redditVideoPreview?.height, mp4VariantSource?.height, previewH)
      return {
        kind: 'video',
        url: previewVideoUrl || previewGifUrl || '',
        posterUrl,
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        redgifsSlug: slug,
        fallbackUrl: previewVideoUrl,
        fallbackGifUrl: previewGifUrl
      }
    }
  }

  if (!isSelf && previewVideoUrl) {
    const width = pickPositive(redditVideoPreview?.width, mp4VariantSource?.width, previewW)
    const height = pickPositive(redditVideoPreview?.height, mp4VariantSource?.height, previewH)
    return {
      kind: 'video',
      url: previewVideoUrl,
      posterUrl,
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      fallbackGifUrl: previewGifUrl
    }
  }

  const normalizedImageUrl = normalizeExternalUrl(rawUrl)
  if (
    !isSelf &&
    normalizedImageUrl &&
    (IMAGE_EXT_RE.test(normalizedImageUrl) || /^https:\/\/i\.redd\.it\//i.test(normalizedImageUrl))
  ) {
    const width = previewSource && typeof previewSource.width === 'number' ? previewSource.width : undefined
    const height = previewSource && typeof previewSource.height === 'number' ? previewSource.height : undefined
    const isAnimatedGif = /\.gif(?:$|\?)/i.test(normalizedImageUrl)
    const sized =
      !isAnimatedGif && previewResolutions.length > 0
        ? pickSizedResolution(previewResolutions, 640, 1080)
        : null
    if (sized && sized.url !== normalizedImageUrl) {
      return { kind: 'image', url: sized.url, fullUrl: normalizedImageUrl, width, height }
    }
    return { kind: 'image', url: normalizedImageUrl, width, height }
  }

  if (!isSelf && previewSource && typeof previewSource.url === 'string') {
    const normalizedPreview = normalizeExternalUrl(previewSource.url)
    if (normalizedPreview) {
      const isAnimatedGif = /\.gif(?:$|\?)/i.test(normalizedPreview)
      const sized =
        !isAnimatedGif && previewResolutions.length > 0
          ? pickSizedResolution(previewResolutions, 640, 1080)
          : null
      const useSized = sized && sized.url !== normalizedPreview
      return {
        kind: 'image',
        url: useSized ? sized.url : normalizedPreview,
        ...(useSized ? { fullUrl: normalizedPreview } : {}),
        width: typeof previewSource.width === 'number' ? previewSource.width : undefined,
        height: typeof previewSource.height === 'number' ? previewSource.height : undefined
      }
    }
  }

  if (Array.isArray(data.crosspost_parent_list) && isRecord(data.crosspost_parent_list[0])) {
    return resolveMedia(data.crosspost_parent_list[0])
  }

  if (!isSelf && rawUrl && /^https?:\/\//i.test(rawUrl)) {
    return {
      kind: 'link',
      url: rawUrl,
      domain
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

function isCommentImageUrl(url: string): boolean {
  if (IMAGE_EXT_RE.test(url)) return true
  try {
    const parsed = new URL(url)
    return COMMENT_IMAGE_HOST_RE.test(parsed.hostname)
  } catch {
    return false
  }
}

function parseCommentMedia(
  data: Record<string, unknown>,
  rawBody: string
): { body: string; media: RedditCommentMedia[] } {
  const metadataMap = new Map<string, RedditCommentMedia>()
  const mediaMetadata = isRecord(data.media_metadata) ? data.media_metadata : null

  if (mediaMetadata) {
    for (const [key, entry] of Object.entries(mediaMetadata)) {
      if (!isRecord(entry)) continue
      const source = isRecord(entry.s) ? entry.s : null
      const rawUrl =
        source && typeof source.gif === 'string'
          ? source.gif
          : source && typeof source.u === 'string'
            ? source.u
            : typeof entry.ext === 'string'
              ? entry.ext
              : null
      if (!rawUrl) continue
      const url = normalizeExternalUrl(rawUrl)
      if (!url) continue

      const isGif =
        entry.e === 'AnimatedImage' ||
        Boolean(source && typeof source.gif === 'string') ||
        /\.gif(?:$|\?)/i.test(url) ||
        key.toLowerCase().startsWith('giphy|')

      const pList = !isGif && Array.isArray(entry.p) ? entry.p : []
      const sized = pList.length > 0 ? pickSizedResolution(pList, 320, 640) : null
      const useSized = sized && sized.url !== url

      const item: RedditCommentMedia = {
        id: key,
        kind: isGif ? 'gif' : 'image',
        url: useSized ? sized.url : url,
        ...(useSized ? { fullUrl: url } : {})
      }
      if (source && typeof source.x === 'number') item.width = source.x
      if (source && typeof source.y === 'number') item.height = source.y
      metadataMap.set(key, item)
    }
  }

  const media: RedditCommentMedia[] = []
  const seenUrls = new Set<string>()
  const addMedia = (item: RedditCommentMedia) => {
    if (seenUrls.has(item.url)) return
    seenUrls.add(item.url)
    media.push(item)
  }

  const cleanedBody = rawBody.replace(COMMENT_EMBED_RE, (_full, kind: string, target: string) => {
    const trimmedTarget = target.trim()
    const parts = trimmedTarget.split('|')
    const baseKey = parts.length >= 2 && parts[0].toLowerCase() === 'giphy' ? `${parts[0]}|${parts[1]}` : trimmedTarget
    const metaItem = metadataMap.get(trimmedTarget) || metadataMap.get(baseKey)

    if (metaItem) {
      addMedia(metaItem)
      return ''
    }

    if (parts.length >= 2 && parts[0].toLowerCase() === 'giphy' && parts[1]) {
      const giphyId = parts[1]
      addMedia({
        id: `giphy|${giphyId}`,
        kind: 'gif',
        url: `https://media.giphy.com/media/${encodeURIComponent(giphyId)}/giphy.gif`
      })
      return ''
    }

    const normalized = normalizeExternalUrl(trimmedTarget)
    if (normalized && isCommentImageUrl(normalized)) {
      addMedia({
        id: `embed-${media.length}`,
        kind: kind.toLowerCase() === 'gif' || /\.gif(?:$|\?)/i.test(normalized) ? 'gif' : 'image',
        url: normalized
      })
      return ''
    }

    return _full
  })

  for (const metaItem of metadataMap.values()) {
    addMedia(metaItem)
  }

  let inlineIdx = 0
  const keptLines: string[] = []
  for (const line of cleanedBody.split('\n')) {
    const trimmed = line.trim()
    if (/^(?:https?:)?\/\//i.test(trimmed) && !/\s/.test(trimmed)) {
      const normalized = normalizeExternalUrl(trimmed)
      if (normalized && isCommentImageUrl(normalized)) {
        addMedia({
          id: `inline-${inlineIdx++}`,
          kind: /\.gif(?:$|\?)/i.test(normalized) ? 'gif' : 'image',
          url: normalized
        })
        continue
      }
    }

    let match: RegExpExecArray | null
    MD_LINK_RE.lastIndex = 0
    while ((match = MD_LINK_RE.exec(line)) !== null) {
      const normalized = normalizeExternalUrl(match[1])
      if (normalized && isCommentImageUrl(normalized)) {
        addMedia({
          id: `inline-${inlineIdx++}`,
          kind: /\.gif(?:$|\?)/i.test(normalized) ? 'gif' : 'image',
          url: normalized
        })
      }
    }

    keptLines.push(line)
  }

  const body = keptLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { body, media }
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
    const rawBody = typeof data.body === 'string' ? data.body : ''
    const parsedMedia = parseCommentMedia(data, rawBody)

    comments.push({
      id,
      fullname: typeof data.name === 'string' ? data.name : `t1_${id}`,
      author: typeof data.author === 'string' ? data.author : '[deleted]',
      body: parsedMedia.body,
      score: typeof data.score === 'number' ? data.score : 0,
      likes,
      createdUtc: typeof data.created_utc === 'number' ? data.created_utc : 0,
      isSubmitter: Boolean(data.is_submitter),
      distinguished: typeof data.distinguished === 'string' ? data.distinguished : null,
      depth,
      permalink: typeof data.permalink === 'string' ? data.permalink : '',
      ...(parsedMedia.media.length > 0 ? { media: parsedMedia.media } : {}),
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

export function parseCustomFeeds(raw: unknown): RedditCustomFeed[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const feeds: RedditCustomFeed[] = []

  for (const item of raw) {
    if (!isRecord(item) || item.kind !== 'LabeledMulti' || !isRecord(item.data)) continue
    const data = item.data
    const rawPath = typeof data.path === 'string' ? data.path.trim() : ''
    if (!rawPath) continue
    const normalizedPath = `/${rawPath.replace(/^\/+|\/+$/g, '')}/`
    const dedupeKey = normalizedPath.toLowerCase()
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    const name = typeof data.name === 'string' ? data.name.trim() : ''
    const displayName =
      typeof data.display_name === 'string' && data.display_name.trim()
        ? data.display_name.trim()
        : name || normalizedPath
    const subSet = new Set<string>()
    if (Array.isArray(data.subreddits)) {
      for (const entry of data.subreddits) {
        if (!isRecord(entry) || typeof entry.name !== 'string') continue
        const subName = entry.name.trim().toLowerCase()
        if (subName) subSet.add(subName)
      }
    }

    feeds.push({
      name: name || displayName,
      displayName,
      path: normalizedPath,
      subreddits: Array.from(subSet).sort((a, b) => a.localeCompare(b))
    })
  }

  return feeds.sort((a, b) => a.displayName.localeCompare(b.displayName))
}

const INTERNAL_DOMAIN_RE = /^(?:(?:old|www|new|np|m)\.)?reddit\.com$/i

export function isExternalDomain(domain: string): boolean {
  const clean = domain.trim().toLowerCase()
  if (!clean) return false
  if (clean.startsWith('self.')) return false
  if (INTERNAL_DOMAIN_RE.test(clean)) return false
  if (clean === 'redd.it' || clean.endsWith('.redd.it')) return false
  return true
}

export function buildCustomFeedSlug(displayName: string): string {
  const trimmed = displayName.trim()
  const latin = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
  if (latin) return latin

  let hash = 2166136261
  for (let i = 0; i < trimmed.length; i += 1) {
    hash ^= trimmed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const suffix = (hash >>> 0).toString(36)
  return `feed_${suffix}`.slice(0, 50)
}

export function parseSubredditSearch(raw: unknown): SubredditSuggestion[] {
  if (!isRecord(raw) || !isRecord(raw.data) || !Array.isArray(raw.data.children)) {
    return []
  }

  const seen = new Set<string>()
  const results: SubredditSuggestion[] = []
  for (const child of raw.data.children) {
    if (!isRecord(child) || child.kind !== 't5' || !isRecord(child.data)) continue
    const data = child.data
    const displayName = typeof data.display_name === 'string' ? data.display_name.trim() : ''
    if (!displayName) continue
    const lower = displayName.toLowerCase()
    if (lower.startsWith('u_')) continue
    if (seen.has(lower)) continue
    seen.add(lower)

    results.push({
      name: lower,
      title: typeof data.title === 'string' ? data.title.trim() : '',
      subscribers: typeof data.subscribers === 'number' ? data.subscribers : 0
    })
  }
  return results
}

export function computeMediaAspectRatio(
  width?: number,
  height?: number,
  fallback = 16 / 9
): number {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return fallback
  }
  const ratio = width / height
  return Math.min(2.4, Math.max(0.55, ratio))
}

export function computeFittedBox(
  width: number,
  height: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const scale = Math.min(1, maxW / width, maxH / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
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

export const MAX_FEED_POSTS = 250

export function mergeFeedPosts(
  prev: RedditPost[],
  next: RedditPost[],
  maxItems = MAX_FEED_POSTS
): RedditPost[] {
  const seen = new Set(prev.map((p) => p.id))
  const merged = [...prev, ...next.filter((p) => !seen.has(p.id))]
  if (merged.length <= maxItems) return merged
  return merged.slice(merged.length - maxItems)
}

export function formatCompactScore(score: number): string {
  const abs = Math.abs(score)
  if (abs < 1000) return String(score)
  const k = score / 1000
  if (abs >= 10000) return `${Math.round(k)}k`
  const rounded = Math.round(k * 10) / 10
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`
}
