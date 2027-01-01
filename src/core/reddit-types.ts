export type FeedSort = 'best' | 'hot' | 'new' | 'top' | 'rising'
export type FeedTimeRange = 'hour' | 'day' | 'week' | 'month' | 'year' | 'all'
export type CommentSort = 'confidence' | 'top' | 'new' | 'controversial'
export type InboxFilter = 'all' | 'unread'
export type UserProfileTab = 'overview' | 'submitted' | 'comments'
export type VideoAutoplayMode = 'autoplay-muted' | 'click-to-play'

export type RedditMedia =
  | { kind: 'none' }
  | { kind: 'image'; url: string; fullUrl?: string; width?: number; height?: number }
  | {
      kind: 'gallery'
      items: Array<{ url: string; fullUrl?: string; caption?: string; width?: number; height?: number }>
    }
  | {
      kind: 'video'
      url: string
      posterUrl?: string
      width?: number
      height?: number
      redgifsSlug?: string
      fallbackUrl?: string
      fallbackGifUrl?: string
      hasAudio?: boolean
      audioUrls?: string[]
    }
  | { kind: 'link'; url: string; domain: string; previewUrl?: string; width?: number; height?: number }

export interface RedgifsResolveResult {
  ok: boolean
  hdUrl?: string
  sdUrl?: string
  posterUrl?: string
  hasAudio?: boolean
}

export interface RedditPost {
  id: string
  fullname: string
  title: string
  author: string
  subreddit: string
  domain: string
  permalink: string
  url: string
  score: number
  likes: true | false | null
  numComments: number
  createdUtc: number
  thumbnailUrl: string | null
  flairText: string | null
  isSelf: boolean
  selftext: string
  saved: boolean
  stickied: boolean
  over18: boolean
  spoiler: boolean
  media: RedditMedia
}

export interface RedditCommentMedia {
  id: string
  kind: 'image' | 'gif'
  url: string
  fullUrl?: string
  width?: number
  height?: number
}

export interface RedditMoreComments {
  count: number
  children: string[]
  parentFullname: string
  depth: number
}

export interface RedditComment {
  id: string
  fullname: string
  author: string
  body: string
  score: number
  likes: true | false | null
  createdUtc: number
  isSubmitter: boolean
  distinguished: string | null
  depth: number
  permalink: string
  media?: RedditCommentMedia[]
  replies: RedditComment[]
  moreChildren?: RedditMoreComments
}

export interface RedditInboxItem {
  id: string
  fullname: string
  subject: string
  author: string
  body: string
  subreddit: string | null
  contextUrl: string | null
  createdUtc: number
  isNew: boolean
  wasComment: boolean
}

export interface RedditCustomFeed {
  name: string
  displayName: string
  path: string
  subreddits: string[]
}

export interface SubredditSuggestion {
  name: string
  title: string
  subscribers: number
}

export interface SubredditRule {
  shortName: string
  description: string
  kind: string
}

export interface SubredditFlair {
  id: string
  text: string
  textColor?: string
  backgroundColor?: string
}

export interface SubredditAbout {
  name: string
  title: string
  description: string
  subscribers: number
  activeUsers: number
  over18: boolean
  rules: SubredditRule[]
  flairs: SubredditFlair[]
}

export interface RedditUserComment {
  id: string
  fullname: string
  author: string
  body: string
  score: number
  createdUtc: number
  subreddit: string
  linkTitle: string
  linkPermalink: string
  permalink: string
}

export type UserProfileEntry =
  | { kind: 'post'; post: RedditPost }
  | { kind: 'comment'; comment: RedditUserComment }

export interface UserProfileResult {
  username: string
  tab: UserProfileTab
  linkKarma: number
  commentKarma: number
  createdUtc: number
  items: UserProfileEntry[]
  after: string | null
}

export interface SubmitPostParams {
  subreddit: string
  kind: 'self' | 'link'
  title: string
  text?: string
  url?: string
  flairId?: string
  flairText?: string
  nsfw?: boolean
  spoiler?: boolean
}

export interface SubmitPostResult {
  ok: boolean
  permalink?: string
  url?: string
  error?: string
}

export interface SaveMediaParams {
  url: string
  kind: 'image' | 'video' | 'gif'
  suggestedName?: string
  audioUrls?: string[]
}

export interface SaveMediaResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  withAudio?: boolean
  error?: string
}

export interface UpdateCheckResult {
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  releaseUrl: string
}

export interface FeedPageResult {
  items: RedditPost[]
  inboxItems?: RedditInboxItem[]
  after: string | null
  sourceTitle: string
  authRequired?: boolean
}

export interface ThreadResult {
  post: RedditPost
  comments: RedditComment[]
  sort: CommentSort
  moreComments?: RedditMoreComments
  authRequired?: boolean
}
