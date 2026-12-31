export type FeedSort = 'best' | 'hot' | 'new' | 'top' | 'rising'
export type CommentSort = 'confidence' | 'top' | 'new' | 'controversial'
export type InboxFilter = 'all' | 'unread'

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
  | { kind: 'link'; url: string; domain: string }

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
  authRequired?: boolean
}
