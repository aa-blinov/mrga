import { describe, expect, it } from 'vitest'
import {
  formatCompactScore,
  formatRelativeTime,
  parseFeedListing,
  parseInboxListing,
  parseThreadResponse
} from '@core/reddit-parser'

describe('reddit-parser', () => {
  describe('parseFeedListing', () => {
    it('parses link posts, skips promoted ads, and strips sentinel thumbnails', () => {
      const raw = {
        data: {
          after: 't3_next',
          children: [
            {
              kind: 't3',
              data: {
                id: 'ad1',
                name: 't3_ad1',
                title: 'Buy stuff',
                promoted: true
              }
            },
            {
              kind: 't3',
              data: {
                id: 'abc',
                name: 't3_abc',
                title: 'Duet on CarPlay',
                author: 'alice',
                subreddit: 'ClaudeDuet',
                domain: 'i.redd.it',
                permalink: '/r/ClaudeDuet/comments/abc/duet/',
                url: 'https://i.redd.it/pic.jpg',
                score: 194,
                likes: true,
                num_comments: 24,
                created_utc: 1700000000,
                thumbnail: 'https://b.thumbs.redditmedia.com/pic.jpg',
                link_flair_text: 'Showcase',
                is_self: false,
                selftext: 'Body text here',
                saved: true,
                stickied: false,
                over_18: false,
                preview: {
                  images: [{ source: { url: 'https://i.redd.it/pic.jpg', width: 1200, height: 800 } }]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'self1',
                name: 't3_self1',
                title: 'Text discussion',
                author: 'bob',
                subreddit: 'programming',
                domain: 'self.programming',
                permalink: '/r/programming/comments/self1/text/',
                url: 'https://www.reddit.com/r/programming/comments/self1/text/',
                score: 42,
                likes: null,
                num_comments: 7,
                created_utc: 1700000100,
                thumbnail: 'self',
                is_self: true,
                selftext: 'Hello world'
              }
            }
          ]
        }
      }

      const result = parseFeedListing(raw, 'Home')
      expect(result.sourceTitle).toBe('Home')
      expect(result.after).toBe('t3_next')
      expect(result.items).toHaveLength(2)

      expect(result.items[0]).toMatchObject({
        id: 'abc',
        fullname: 't3_abc',
        title: 'Duet on CarPlay',
        subreddit: 'ClaudeDuet',
        likes: true,
        saved: true,
        flairText: 'Showcase',
        thumbnailUrl: 'https://b.thumbs.redditmedia.com/pic.jpg',
        media: { kind: 'image', url: 'https://i.redd.it/pic.jpg', width: 1200, height: 800 }
      })

      expect(result.items[1]).toMatchObject({
        id: 'self1',
        thumbnailUrl: null,
        isSelf: true,
        media: { kind: 'none' }
      })
    })

    it('resolves gallery and reddit video media items', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'gal1',
                name: 't3_gal1',
                title: 'Photo gallery',
                author: 'cam',
                subreddit: 'design',
                permalink: '/r/design/comments/gal1/gallery/',
                url: 'https://www.reddit.com/gallery/gal1',
                gallery_data: {
                  items: [{ media_id: 'm1', caption: 'Slide 1' }, { media_id: 'm2' }]
                },
                media_metadata: {
                  m1: { s: { u: 'https://preview.redd.it/1.jpg' } },
                  m2: { s: { u: 'https://preview.redd.it/2.jpg' } }
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'vid1',
                name: 't3_vid1',
                title: 'Demo clip',
                author: 'dev',
                subreddit: 'rust',
                permalink: '/r/rust/comments/vid1/clip/',
                url: 'https://v.redd.it/clip',
                secure_media: {
                  reddit_video: {
                    fallback_url: 'https://v.redd.it/clip/DASH_720.mp4'
                  }
                },
                preview: {
                  images: [{ source: { url: 'https://preview.redd.it/poster.jpg' } }]
                }
              }
            }
          ]
        }
      }

      const result = parseFeedListing(raw, 'r/design')
      expect(result.items[0].media).toEqual({
        kind: 'gallery',
        items: [
          { url: 'https://preview.redd.it/1.jpg', caption: 'Slide 1' },
          { url: 'https://preview.redd.it/2.jpg', caption: undefined }
        ]
      })
      expect(result.items[1].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/clip/DASH_720.mp4',
        posterUrl: 'https://preview.redd.it/poster.jpg'
      })
    })

    it('normalizes protocol-relative thumbnails and upgrades reddit CDN http URLs to https', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'proto1',
                name: 't3_proto1',
                title: 'Protocol relative',
                author: 'a',
                subreddit: 'pics',
                permalink: '/r/pics/comments/proto1/a/',
                url: '//i.redd.it/full.jpg',
                thumbnail: '//b.thumbs.redditmedia.com/thumb.jpg?a=1&amp;b=2'
              }
            },
            {
              kind: 't3',
              data: {
                id: 'http1',
                name: 't3_http1',
                title: 'HTTP reddit CDN',
                author: 'b',
                subreddit: 'pics',
                permalink: '/r/pics/comments/http1/b/',
                url: 'http://i.redd.it/pic.png',
                thumbnail: 'http://b.thumbs.redditmedia.com/pic.jpg'
              }
            }
          ]
        }
      }

      const result = parseFeedListing(raw, 'r/pics')
      expect(result.items[0].thumbnailUrl).toBe('https://b.thumbs.redditmedia.com/thumb.jpg?a=1&b=2')
      expect(result.items[0].media).toEqual({
        kind: 'image',
        url: 'https://i.redd.it/full.jpg',
        width: undefined,
        height: undefined
      })
      expect(result.items[1].thumbnailUrl).toBe('https://b.thumbs.redditmedia.com/pic.jpg')
      expect(result.items[1].media).toEqual({
        kind: 'image',
        url: 'https://i.redd.it/pic.png',
        width: undefined,
        height: undefined
      })
    })

    it('falls back to preview resolution for default/image thumbnails unless nsfw or spoiler', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'def1',
                name: 't3_def1',
                title: 'Default thumb with preview',
                author: 'a',
                subreddit: 'art',
                permalink: '/r/art/comments/def1/a/',
                url: 'https://i.redd.it/art.jpg',
                thumbnail: 'default',
                over_18: false,
                spoiler: false,
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/full.jpg?s=1', width: 1200, height: 900 },
                      resolutions: [
                        { url: 'https://preview.redd.it/tiny.jpg?s=1&amp;w=80', width: 80, height: 60 },
                        { url: 'https://preview.redd.it/small.jpg?s=1&amp;w=108', width: 108, height: 81 },
                        { url: 'https://preview.redd.it/med.jpg?s=1&amp;w=216', width: 216, height: 162 }
                      ]
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'img1',
                name: 't3_img1',
                title: 'Image sentinel fallback to source',
                author: 'b',
                subreddit: 'art',
                permalink: '/r/art/comments/img1/b/',
                url: 'https://i.redd.it/art2.jpg',
                thumbnail: 'image',
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/src2.jpg?a=1&amp;b=2', width: 800, height: 600 }
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'nsfw1',
                name: 't3_nsfw1',
                title: 'NSFW post',
                author: 'c',
                subreddit: 'art',
                permalink: '/r/art/comments/nsfw1/c/',
                url: 'https://i.redd.it/nsfw.jpg',
                thumbnail: 'nsfw',
                over_18: true,
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/nsfw.jpg', width: 800, height: 600 }
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'sp1',
                name: 't3_sp1',
                title: 'Spoiler post',
                author: 'd',
                subreddit: 'art',
                permalink: '/r/art/comments/sp1/d/',
                url: 'https://i.redd.it/sp.jpg',
                thumbnail: 'spoiler',
                spoiler: true,
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/sp.jpg', width: 800, height: 600 }
                    }
                  ]
                }
              }
            }
          ]
        }
      }

      const result = parseFeedListing(raw, 'r/art')
      expect(result.items[0].thumbnailUrl).toBe('https://preview.redd.it/small.jpg?s=1&w=108')
      expect(result.items[1].thumbnailUrl).toBe('https://preview.redd.it/src2.jpg?a=1&b=2')
      expect(result.items[2].thumbnailUrl).toBeNull()
      expect(result.items[3].thumbnailUrl).toBeNull()
    })
  })

  describe('parseInboxListing', () => {
    it('parses inbox messages and comment replies cleanly', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't1',
              data: {
                id: 'c1',
                name: 't1_c1',
                subject: 'comment reply',
                author: 'reviewer',
                body: 'Great writeup',
                subreddit: 'programming',
                context: '/r/programming/comments/abc/title/c1/?context=3',
                created_utc: 1700001000,
                new: true,
                was_comment: true
              }
            }
          ]
        }
      }

      const res = parseInboxListing(raw)
      expect(res.sourceTitle).toBe('Inbox')
      expect(res.inboxItems).toEqual([
        {
          id: 'c1',
          fullname: 't1_c1',
          subject: 'comment reply',
          author: 'reviewer',
          body: 'Great writeup',
          subreddit: 'programming',
          contextUrl: '/r/programming/comments/abc/title/c1/?context=3',
          createdUtc: 1700001000,
          isNew: true,
          wasComment: true
        }
      ])
    })
  })

  describe('parseThreadResponse', () => {
    it('parses post and nested comments while ignoring more stubs', () => {
      const raw = [
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'p1',
                  name: 't3_p1',
                  title: 'Thread title',
                  author: 'op',
                  subreddit: 'rust',
                  permalink: '/r/rust/comments/p1/thread/',
                  url: 'https://www.reddit.com/r/rust/comments/p1/thread/',
                  is_self: true,
                  selftext: 'Post body',
                  score: 100,
                  num_comments: 2,
                  created_utc: 1700000000
                }
              }
            ]
          }
        },
        {
          data: {
            children: [
              {
                kind: 't1',
                data: {
                  id: 'c1',
                  name: 't1_c1',
                  author: 'alice',
                  body: 'Top comment',
                  score: 50,
                  created_utc: 1700000100,
                  is_submitter: false,
                  depth: 0,
                  permalink: '/r/rust/comments/p1/thread/c1/',
                  replies: {
                    data: {
                      children: [
                        {
                          kind: 't1',
                          data: {
                            id: 'c2',
                            name: 't1_c2',
                            author: 'op',
                            body: 'OP reply',
                            score: 20,
                            created_utc: 1700000200,
                            is_submitter: true,
                            depth: 1,
                            permalink: '/r/rust/comments/p1/thread/c2/',
                            replies: ''
                          }
                        },
                        { kind: 'more', data: { id: 'm1', children: ['x'] } }
                      ]
                    }
                  }
                }
              },
              { kind: 'more', data: { id: 'm2', children: ['y'] } }
            ]
          }
        }
      ]

      const thread = parseThreadResponse(raw, 'top')
      expect(thread.sort).toBe('top')
      expect(thread.post.title).toBe('Thread title')
      expect(thread.comments).toHaveLength(1)
      expect(thread.comments[0].replies).toHaveLength(1)
      expect(thread.comments[0].replies[0].isSubmitter).toBe(true)
    })
  })

  describe('format helpers', () => {
    it('formats relative time concisely', () => {
      const now = 1700100000
      expect(formatRelativeTime(now - 20, now)).toBe('just now')
      expect(formatRelativeTime(now - 300, now)).toBe('5m ago')
      expect(formatRelativeTime(now - 10800, now)).toBe('3h ago')
      expect(formatRelativeTime(now - 172800, now)).toBe('2d ago')
    })

    it('formats compact scores with k suffix above 1000', () => {
      expect(formatCompactScore(942)).toBe('942')
      expect(formatCompactScore(2450)).toBe('2.5k')
      expect(formatCompactScore(12000)).toBe('12k')
      expect(formatCompactScore(-14)).toBe('-14')
    })
  })
})
