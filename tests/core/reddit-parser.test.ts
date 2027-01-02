import { describe, expect, it } from 'vitest'
import {
  buildCustomFeedSlug,
  computeFittedBox,
  computeMediaAspectRatio,
  deriveRedditVideoAudioUrls,
  formatBridgeError,
  formatCompactScore,
  formatRelativeTime,
  isExternalDomain,
  mergeFeedPosts,
  mergeLoadedMoreComments,
  parseCustomFeeds,
  parseFeedListing,
  parseInboxListing,
  parseMoreChildrenResponse,
  parseSubredditAbout,
  parseSubredditSearch,
  parseThreadResponse,
  parseUserProfileListing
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
        posterUrl: 'https://preview.redd.it/poster.jpg',
        hasAudio: true,
        audioUrls: [
          'https://v.redd.it/clip/DASH_AUDIO_128.mp4',
          'https://v.redd.it/clip/DASH_AUDIO_64.mp4',
          'https://v.redd.it/clip/DASH_audio.mp4',
          'https://v.redd.it/clip/CMAF_AUDIO_128.mp4'
        ]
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

    it('resolves RedGIFs posts, video previews, and crossposted RedGIFs', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'rg1',
                name: 't3_rg1',
                title: 'RedGIFs with reddit_video_preview',
                author: 'alice',
                subreddit: 'gifs',
                domain: 'v3.redgifs.com',
                permalink: '/r/gifs/comments/rg1/redgifs/',
                url: 'https://www.redgifs.com/watch/ShinyBlueFox',
                preview: {
                  reddit_video_preview: {
                    fallback_url: 'https://v.redd.it/prev1/DASH_720.mp4?source=fallback'
                  },
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/rg1-poster.jpg' },
                      variants: {
                        gif: {
                          source: { url: 'https://preview.redd.it/rg1.gif?s=1' }
                        }
                      }
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'rg2',
                name: 't3_rg2',
                title: 'RedGIFs with mp4 and gif variants',
                author: 'bob',
                subreddit: 'gifs',
                domain: 'redgifs.com',
                permalink: '/r/gifs/comments/rg2/redgifs2/',
                url: 'https://redgifs.com/watch/CalmGreenWolf/',
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/rg2-poster.jpg' },
                      variants: {
                        mp4: { source: { url: 'https://preview.redd.it/rg2.mp4?s=1' } },
                        gif: { source: { url: 'https://preview.redd.it/rg2.gif?s=1' } }
                      }
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'vidprev',
                name: 't3_vidprev',
                title: 'Non-RedGIFs video preview',
                author: 'carol',
                subreddit: 'gifs',
                domain: 'imgur.com',
                permalink: '/r/gifs/comments/vidprev/imgur/',
                url: 'https://imgur.com/abc.gifv',
                preview: {
                  reddit_video_preview: {
                    fallback_url: 'https://v.redd.it/prev2/DASH_480.mp4'
                  },
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/prev2-poster.jpg' }
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'xp1',
                name: 't3_xp1',
                title: 'Crossposted RedGIFs',
                author: 'dave',
                subreddit: 'funny',
                domain: 'reddit.com',
                permalink: '/r/funny/comments/xp1/crosspost/',
                url: '/r/gifs/comments/rg1/redgifs/',
                crosspost_parent_list: [
                  {
                    domain: 'v3.redgifs.com',
                    url: 'https://www.redgifs.com/watch/CrossPostSlug',
                    preview: {
                      reddit_video_preview: {
                        fallback_url: 'https://v.redd.it/xp1/DASH_720.mp4'
                      }
                    }
                  }
                ]
              }
            }
          ]
        }
      }

      const result = parseFeedListing(raw, 'r/gifs')
      expect(result.items[0].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/prev1/DASH_720.mp4?source=fallback',
        posterUrl: 'https://preview.redd.it/rg1-poster.jpg',
        redgifsSlug: 'shinybluefox',
        fallbackUrl: 'https://v.redd.it/prev1/DASH_720.mp4?source=fallback',
        fallbackGifUrl: 'https://preview.redd.it/rg1.gif?s=1'
      })
      expect(result.items[1].media).toEqual({
        kind: 'video',
        url: 'https://preview.redd.it/rg2.mp4?s=1',
        posterUrl: 'https://preview.redd.it/rg2-poster.jpg',
        redgifsSlug: 'calmgreenwolf',
        fallbackUrl: 'https://preview.redd.it/rg2.mp4?s=1',
        fallbackGifUrl: 'https://preview.redd.it/rg2.gif?s=1'
      })
      expect(result.items[2].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/prev2/DASH_480.mp4',
        posterUrl: 'https://preview.redd.it/prev2-poster.jpg',
        fallbackGifUrl: undefined
      })
      expect(result.items[3].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/xp1/DASH_720.mp4',
        posterUrl: undefined,
        redgifsSlug: 'crosspostslug',
        fallbackUrl: 'https://v.redd.it/xp1/DASH_720.mp4',
        fallbackGifUrl: undefined
      })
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

    it('parses comment media_metadata images, giphy GIFs, standalone image URLs, and markdown image links', () => {
      const raw = [
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'p1',
                  name: 't3_p1',
                  title: 'Media thread',
                  author: 'op',
                  subreddit: 'pics',
                  permalink: '/r/pics/comments/p1/media/',
                  url: 'https://www.reddit.com/r/pics/comments/p1/media/',
                  is_self: true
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
                  id: 'c_img',
                  name: 't1_c_img',
                  author: 'alice',
                  body: 'Look at this\n\n![img](abc123)',
                  score: 12,
                  created_utc: 1700000100,
                  depth: 0,
                  permalink: '/r/pics/comments/p1/media/c_img/',
                  media_metadata: {
                    abc123: {
                      e: 'Image',
                      s: {
                        u: 'https://preview.redd.it/abc123.png?width=640&amp;format=png&amp;s=1',
                        x: 640,
                        y: 480
                      }
                    }
                  },
                  replies: ''
                }
              },
              {
                kind: 't1',
                data: {
                  id: 'c_gif',
                  name: 't1_c_gif',
                  author: 'bob',
                  body: '![gif](giphy|xyz789|downsized)',
                  score: 8,
                  created_utc: 1700000200,
                  depth: 0,
                  permalink: '/r/pics/comments/p1/media/c_gif/',
                  media_metadata: {
                    'giphy|xyz789': {
                      e: 'AnimatedImage',
                      s: {
                        gif: 'https://i.giphy.com/media/xyz789/giphy.gif',
                        x: 480,
                        y: 270
                      }
                    }
                  },
                  replies: ''
                }
              },
              {
                kind: 't1',
                data: {
                  id: 'c_gif_fallback',
                  name: 't1_c_gif_fallback',
                  author: 'carol',
                  body: '![gif](giphy|noMeta123|downsized)',
                  score: 4,
                  created_utc: 1700000300,
                  depth: 0,
                  permalink: '/r/pics/comments/p1/media/c_gif_fallback/',
                  replies: ''
                }
              },
              {
                kind: 't1',
                data: {
                  id: 'c_links',
                  name: 't1_c_links',
                  author: 'dave',
                  body: 'Check this out\nhttps://preview.redd.it/pic.png?width=640&amp;format=png\nhttps://i.redd.it/foo.jpg\n[see this](https://i.imgur.com/demo.gif)\nhttps://i.redd.it/foo.jpg',
                  score: 5,
                  created_utc: 1700000400,
                  depth: 0,
                  permalink: '/r/pics/comments/p1/media/c_links/',
                  replies: ''
                }
              }
            ]
          }
        }
      ]

      const thread = parseThreadResponse(raw, 'confidence')
      expect(thread.comments[0].body).toBe('Look at this')
      expect(thread.comments[0].media).toEqual([
        {
          id: 'abc123',
          kind: 'image',
          url: 'https://preview.redd.it/abc123.png?width=640&format=png&s=1',
          width: 640,
          height: 480
        }
      ])

      expect(thread.comments[1].body).toBe('')
      expect(thread.comments[1].media).toEqual([
        {
          id: 'giphy|xyz789',
          kind: 'gif',
          url: 'https://i.giphy.com/media/xyz789/giphy.gif',
          width: 480,
          height: 270
        }
      ])

      expect(thread.comments[2].body).toBe('')
      expect(thread.comments[2].media).toEqual([
        {
          id: 'giphy|noMeta123',
          kind: 'gif',
          url: 'https://media.giphy.com/media/noMeta123/giphy.gif'
        }
      ])

      expect(thread.comments[3].body).toBe('Check this out\n[see this](https://i.imgur.com/demo.gif)')
      expect(thread.comments[3].media).toEqual([
        {
          id: 'inline-0',
          kind: 'image',
          url: 'https://preview.redd.it/pic.png?width=640&format=png'
        },
        {
          id: 'inline-1',
          kind: 'image',
          url: 'https://i.redd.it/foo.jpg'
        },
        {
          id: 'inline-2',
          kind: 'gif',
          url: 'https://i.imgur.com/demo.gif'
        }
      ])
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

  describe('parseCustomFeeds', () => {
    it('parses, normalizes, deduplicates, and sorts LabeledMulti items', () => {
      const raw = [
        {
          kind: 'LabeledMulti',
          data: {
            name: 'tech',
            display_name: 'Tech News',
            path: 'user/alice/m/tech',
            subreddits: [{ name: 'rust' }, { name: 'programming' }, { name: 'rust' }]
          }
        },
        {
          kind: 'LabeledMulti',
          data: {
            name: 'ai',
            display_name: 'AI Research',
            path: '/user/alice/m/ai/',
            subreddits: [{ name: 'LocalLLaMA' }]
          }
        },
        {
          kind: 'LabeledMulti',
          data: {
            name: 'ai_dup',
            display_name: 'AI Duplicate',
            path: '/user/alice/m/ai',
            subreddits: []
          }
        },
        {
          kind: 'Other',
          data: { name: 'ignored', path: '/user/alice/m/ignored/' }
        },
        {
          kind: 'LabeledMulti',
          data: { name: 'missing_path' }
        }
      ]

      expect(parseCustomFeeds(raw)).toEqual([
        {
          name: 'ai',
          displayName: 'AI Research',
          path: '/user/alice/m/ai/',
          subreddits: ['localllama']
        },
        {
          name: 'tech',
          displayName: 'Tech News',
          path: '/user/alice/m/tech/',
          subreddits: ['programming', 'rust']
        }
      ])
    })

    it('returns empty array for non-array input', () => {
      expect(parseCustomFeeds(null)).toEqual([])
      expect(parseCustomFeeds({})).toEqual([])
    })
  })

  describe('isExternalDomain', () => {
    it('hides Reddit internal domains and keeps external link domains', () => {
      expect(isExternalDomain('')).toBe(false)
      expect(isExternalDomain('i.redd.it')).toBe(false)
      expect(isExternalDomain('v.redd.it')).toBe(false)
      expect(isExternalDomain('redd.it')).toBe(false)
      expect(isExternalDomain('reddit.com')).toBe(false)
      expect(isExternalDomain('old.reddit.com')).toBe(false)
      expect(isExternalDomain('www.reddit.com')).toBe(false)
      expect(isExternalDomain('self.ru_gamer')).toBe(false)
      expect(isExternalDomain('github.com')).toBe(true)
      expect(isExternalDomain('youtube.com')).toBe(true)
      expect(isExternalDomain('v3.redgifs.com')).toBe(true)
    })
  })

  describe('buildCustomFeedSlug', () => {
    it('normalizes latin names, truncates to 50 chars, and hashes non-latin names', () => {
      expect(buildCustomFeedSlug('Tech & AI')).toBe('tech_ai')
      expect(buildCustomFeedSlug('  My-Feed 2026  ')).toBe('my_feed_2026')
      expect(buildCustomFeedSlug('a'.repeat(80)).length).toBeLessThanOrEqual(50)
      const cyrillicSlug = buildCustomFeedSlug('Новости')
      expect(cyrillicSlug).toMatch(/^feed_[a-z0-9]+$/)
      expect(cyrillicSlug.length).toBeLessThanOrEqual(50)
    })
  })

  describe('parseSubredditSearch', () => {
    it('parses t5 subreddit suggestions, skips user profiles, and deduplicates', () => {
      const raw = {
        data: {
          children: [
            {
              kind: 't5',
              data: {
                display_name: 'rust',
                title: 'The Rust Programming Language',
                subscribers: 250000
              }
            },
            {
              kind: 't5',
              data: {
                display_name: 'Rust',
                title: 'Duplicate case',
                subscribers: 10
              }
            },
            {
              kind: 't5',
              data: {
                display_name: 'u_someuser',
                title: 'Profile',
                subscribers: 5
              }
            },
            {
              kind: 't5',
              data: {
                display_name: 'programming',
                title: 'Computer Programming',
                subscribers: 6000000
              }
            },
            {
              kind: 't3',
              data: { display_name: 'ignored_post' }
            }
          ]
        }
      }

      expect(parseSubredditSearch(raw)).toEqual([
        { name: 'rust', title: 'The Rust Programming Language', subscribers: 250000 },
        { name: 'programming', title: 'Computer Programming', subscribers: 6000000 }
      ])
      expect(parseSubredditSearch(null)).toEqual([])
    })
  })

  describe('media dimensions and aspect ratio helpers', () => {
    it('extracts width and height for gallery items and videos', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'galdim',
                name: 't3_galdim',
                title: 'Gallery dims',
                author: 'a',
                subreddit: 'design',
                permalink: '/r/design/comments/galdim/g/',
                url: 'https://www.reddit.com/gallery/galdim',
                gallery_data: {
                  items: [{ media_id: 'm1', caption: 'One' }]
                },
                media_metadata: {
                  m1: { s: { u: 'https://preview.redd.it/1.jpg', x: 1080, y: 1350 } }
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'viddim',
                name: 't3_viddim',
                title: 'Video dims',
                author: 'b',
                subreddit: 'videos',
                permalink: '/r/videos/comments/viddim/v/',
                url: 'https://v.redd.it/clip',
                secure_media: {
                  reddit_video: {
                    fallback_url: 'https://v.redd.it/clip/DASH_720.mp4',
                    width: 1280,
                    height: 720
                  }
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'rgdim',
                name: 't3_rgdim',
                title: 'RedGIFs dims',
                author: 'c',
                subreddit: 'gifs',
                domain: 'v3.redgifs.com',
                permalink: '/r/gifs/comments/rgdim/rg/',
                url: 'https://www.redgifs.com/watch/TallClip',
                preview: {
                  reddit_video_preview: {
                    fallback_url: 'https://v.redd.it/tall/DASH_720.mp4',
                    width: 720,
                    height: 1280
                  }
                }
              }
            }
          ]
        }
      }

      const res = parseFeedListing(raw, 'r/design')
      expect(res.items[0].media).toEqual({
        kind: 'gallery',
        items: [{ url: 'https://preview.redd.it/1.jpg', caption: 'One', width: 1080, height: 1350 }]
      })
      expect(res.items[1].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/clip/DASH_720.mp4',
        posterUrl: undefined,
        hasAudio: true,
        audioUrls: [
          'https://v.redd.it/clip/DASH_AUDIO_128.mp4',
          'https://v.redd.it/clip/DASH_AUDIO_64.mp4',
          'https://v.redd.it/clip/DASH_audio.mp4',
          'https://v.redd.it/clip/CMAF_AUDIO_128.mp4'
        ],
        width: 1280,
        height: 720
      })
      expect(res.items[2].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/tall/DASH_720.mp4',
        posterUrl: undefined,
        width: 720,
        height: 1280,
        redgifsSlug: 'tallclip',
        fallbackUrl: 'https://v.redd.it/tall/DASH_720.mp4',
        fallbackGifUrl: undefined
      })
    })

    it('clamps extreme aspect ratios and falls back safely', () => {
      expect(computeMediaAspectRatio(1600, 900)).toBeCloseTo(16 / 9, 4)
      expect(computeMediaAspectRatio(4000, 500)).toBe(2.4)
      expect(computeMediaAspectRatio(500, 4000)).toBe(0.55)
      expect(computeMediaAspectRatio(undefined, 900, 4 / 3)).toBeCloseTo(4 / 3, 4)
      expect(computeMediaAspectRatio(0, 0, 1.6)).toBe(1.6)
    })

    it('fits boxes proportionally inside max bounds without upscaling', () => {
      expect(computeFittedBox(800, 600, 340, 280)).toEqual({ width: 340, height: 255 })
      expect(computeFittedBox(600, 1200, 340, 280)).toEqual({ width: 140, height: 280 })
      expect(computeFittedBox(200, 150, 340, 280)).toEqual({ width: 200, height: 150 })
    })
  })

  describe('resolution-aware media parsing', () => {
    it('picks 1080px preview for high-res single images and keeps original in fullUrl', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'hr1',
                name: 't3_hr1',
                title: 'High res photo',
                author: 'a',
                subreddit: 'pics',
                permalink: '/r/pics/comments/hr1/photo/',
                url: 'https://i.redd.it/huge.jpg',
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/huge.jpg?s=src', width: 4000, height: 3000 },
                      resolutions: [
                        { url: 'https://preview.redd.it/320.jpg?s=1', width: 320, height: 240 },
                        { url: 'https://preview.redd.it/640.jpg?s=1', width: 640, height: 480 },
                        { url: 'https://preview.redd.it/960.jpg?s=1&amp;x=2', width: 960, height: 720 },
                        { url: 'https://preview.redd.it/1080.jpg?s=1&amp;x=3', width: 1080, height: 810 },
                        { url: 'https://preview.redd.it/2048.jpg?s=1', width: 2048, height: 1536 }
                      ]
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'sm1',
                name: 't3_sm1',
                title: 'Small photo',
                author: 'b',
                subreddit: 'pics',
                permalink: '/r/pics/comments/sm1/photo/',
                url: 'https://i.redd.it/small.jpg',
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/small.jpg', width: 500, height: 400 },
                      resolutions: [{ url: 'https://preview.redd.it/320.jpg', width: 320, height: 256 }]
                    }
                  ]
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'gif1',
                name: 't3_gif1',
                title: 'Animated GIF',
                author: 'c',
                subreddit: 'gifs',
                permalink: '/r/gifs/comments/gif1/gif/',
                url: 'https://i.redd.it/anim.gif',
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/anim.gif', width: 1200, height: 800 },
                      resolutions: [{ url: 'https://preview.redd.it/anim960.jpg', width: 960, height: 640 }]
                    }
                  ]
                }
              }
            }
          ]
        }
      }

      const res = parseFeedListing(raw, 'r/pics')
      expect(res.items[0].media).toEqual({
        kind: 'image',
        url: 'https://preview.redd.it/1080.jpg?s=1&x=3',
        fullUrl: 'https://i.redd.it/huge.jpg',
        width: 4000,
        height: 3000
      })
      expect(res.items[1].media).toEqual({
        kind: 'image',
        url: 'https://i.redd.it/small.jpg',
        width: 500,
        height: 400
      })
      expect(res.items[2].media).toEqual({
        kind: 'image',
        url: 'https://i.redd.it/anim.gif',
        width: 1200,
        height: 800
      })
    })

    it('picks <= 1080px preview for gallery slides and <= 1080px poster for videos', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'gal_hr',
                name: 't3_gal_hr',
                title: 'Gallery hi-res',
                author: 'a',
                subreddit: 'design',
                permalink: '/r/design/comments/gal_hr/g/',
                url: 'https://www.reddit.com/gallery/gal_hr',
                gallery_data: {
                  items: [{ media_id: 'm1', caption: 'Static' }, { media_id: 'm2', caption: 'Gif' }]
                },
                media_metadata: {
                  m1: {
                    s: { u: 'https://preview.redd.it/orig.jpg', x: 4000, y: 3000 },
                    p: [
                      { u: 'https://preview.redd.it/640.jpg', x: 640, y: 480 },
                      { u: 'https://preview.redd.it/960.jpg?a=1&amp;b=2', x: 960, y: 720 },
                      { u: 'https://preview.redd.it/1600.jpg', x: 1600, y: 1200 }
                    ]
                  },
                  m2: {
                    s: { gif: 'https://i.redd.it/anim.gif', x: 1200, y: 900 },
                    p: [{ u: 'https://preview.redd.it/anim640.jpg', x: 640, y: 480 }]
                  }
                }
              }
            },
            {
              kind: 't3',
              data: {
                id: 'vid_poster',
                name: 't3_vid_poster',
                title: 'Video poster',
                author: 'b',
                subreddit: 'videos',
                permalink: '/r/videos/comments/vid_poster/v/',
                url: 'https://v.redd.it/vp',
                secure_media: {
                  reddit_video: {
                    fallback_url: 'https://v.redd.it/vp/DASH_720.mp4',
                    width: 1920,
                    height: 1080
                  }
                },
                preview: {
                  images: [
                    {
                      source: { url: 'https://preview.redd.it/poster-4k.jpg', width: 3840, height: 2160 },
                      resolutions: [
                        { url: 'https://preview.redd.it/poster-320.jpg', width: 320, height: 180 },
                        { url: 'https://preview.redd.it/poster-640.jpg', width: 640, height: 360 },
                        { url: 'https://preview.redd.it/poster-960.jpg', width: 960, height: 540 },
                        { url: 'https://preview.redd.it/poster-1080.jpg', width: 1080, height: 607 }
                      ]
                    }
                  ]
                }
              }
            }
          ]
        }
      }

      const res = parseFeedListing(raw, 'r/design')
      expect(res.items[0].media).toEqual({
        kind: 'gallery',
        items: [
          {
            url: 'https://preview.redd.it/960.jpg?a=1&b=2',
            fullUrl: 'https://preview.redd.it/orig.jpg',
            caption: 'Static',
            width: 4000,
            height: 3000
          },
          {
            url: 'https://i.redd.it/anim.gif',
            caption: 'Gif',
            width: 1200,
            height: 900
          }
        ]
      })
      expect(res.items[1].media).toEqual({
        kind: 'video',
        url: 'https://v.redd.it/vp/DASH_720.mp4',
        posterUrl: 'https://preview.redd.it/poster-1080.jpg',
        hasAudio: true,
        audioUrls: [
          'https://v.redd.it/vp/DASH_AUDIO_128.mp4',
          'https://v.redd.it/vp/DASH_AUDIO_64.mp4',
          'https://v.redd.it/vp/DASH_audio.mp4',
          'https://v.redd.it/vp/CMAF_AUDIO_128.mp4'
        ],
        width: 1920,
        height: 1080
      })
    })

    it('picks <= 640px preview for static comment images and keeps fullUrl', () => {
      const threadRaw = [
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'p1',
                  name: 't3_p1',
                  title: 'Post',
                  author: 'op',
                  subreddit: 'test',
                  permalink: '/r/test/comments/p1/post/',
                  url: 'https://old.reddit.com/r/test/comments/p1/post/',
                  is_self: true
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
                  body: '![img](img1)',
                  score: 5,
                  depth: 0,
                  media_metadata: {
                    img1: {
                      e: 'Image',
                      s: { u: 'https://preview.redd.it/full-comment.jpg', x: 2400, y: 1800 },
                      p: [
                        { u: 'https://preview.redd.it/comment-320.jpg', x: 320, y: 240 },
                        { u: 'https://preview.redd.it/comment-640.jpg', x: 640, y: 480 },
                        { u: 'https://preview.redd.it/comment-1080.jpg', x: 1080, y: 810 }
                      ]
                    }
                  }
                }
              }
            ]
          }
        }
      ]

      const parsed = parseThreadResponse(threadRaw, 'confidence')
      expect(parsed.comments[0].media).toEqual([
        {
          id: 'img1',
          kind: 'image',
          url: 'https://preview.redd.it/comment-640.jpg',
          fullUrl: 'https://preview.redd.it/full-comment.jpg',
          width: 2400,
          height: 1800
        }
      ])
    })
  })

  describe('mergeFeedPosts', () => {
    const makePost = (id: string) => ({
      id,
      fullname: `t3_${id}`,
      title: `Post ${id}`,
      author: 'alice',
      subreddit: 'rust',
      domain: 'self.rust',
      permalink: `/r/rust/comments/${id}/p/`,
      url: `https://old.reddit.com/r/rust/comments/${id}/p/`,
      score: 1,
      likes: null,
      numComments: 0,
      createdUtc: 1700000000,
      thumbnailUrl: null,
      flairText: null,
      isSelf: true,
      selftext: '',
      saved: false,
      stickied: false,
      over18: false,
      spoiler: false,
      media: { kind: 'none' as const }
    })

    it('deduplicates appended posts without a default cap and still honors an explicit maxItems', () => {
      const prev = [makePost('1'), makePost('2'), makePost('3')]
      const next = [makePost('2'), makePost('4'), makePost('5')]
      const uncapped = mergeFeedPosts(prev, next)
      expect(uncapped.map((p) => p.id)).toEqual(['1', '2', '3', '4', '5'])

      const manyPrev = Array.from({ length: 600 }, (_, i) => makePost(`p${i}`))
      const manyNext = Array.from({ length: 500 }, (_, i) => makePost(`p${i + 550}`))
      expect(mergeFeedPosts(manyPrev, manyNext)).toHaveLength(1050)

      const merged = mergeFeedPosts(prev, next, 4)
      expect(merged.map((p) => p.id)).toEqual(['2', '3', '4', '5'])
    })
  })

  describe('reddit_video audio and crosspost media', () => {
    it('derives CMAF and DASH companion audio URLs for v.redd.it videos only', () => {
      expect(
        deriveRedditVideoAudioUrls('https://v.redd.it/k1vpud15vtai1/CMAF_720.mp4?source=fallback')
      ).toEqual([
        'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_128.mp4',
        'https://v.redd.it/k1vpud15vtai1/CMAF_AUDIO_64.mp4',
        'https://v.redd.it/k1vpud15vtai1/DASH_AUDIO_128.mp4',
        'https://v.redd.it/k1vpud15vtai1/DASH_audio.mp4'
      ])
      expect(
        deriveRedditVideoAudioUrls('https://v.redd.it/abc123/DASH_720.mp4?source=fallback')
      ).toEqual([
        'https://v.redd.it/abc123/DASH_AUDIO_128.mp4',
        'https://v.redd.it/abc123/DASH_AUDIO_64.mp4',
        'https://v.redd.it/abc123/DASH_audio.mp4',
        'https://v.redd.it/abc123/CMAF_AUDIO_128.mp4'
      ])
      expect(deriveRedditVideoAudioUrls('https://media.redgifs.com/Clip-hd.mp4')).toEqual([])
    })

    it('populates audioUrls on v.redd.it posts with audio, omits for silent/gif, and reads crosspost video', () => {
      const listing = parseFeedListing(
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'vid_audio',
                  name: 't3_vid_audio',
                  title: 'With audio',
                  author: 'a',
                  subreddit: 'KafkaFPS',
                  domain: 'v.redd.it',
                  permalink: '/r/KafkaFPS/comments/vid_audio/a/',
                  url: 'https://v.redd.it/vid1',
                  secure_media: {
                    reddit_video: {
                      fallback_url: 'https://v.redd.it/vid1/CMAF_720.mp4?source=fallback',
                      width: 720,
                      height: 1280,
                      has_audio: true,
                      is_gif: false
                    }
                  }
                }
              },
              {
                kind: 't3',
                data: {
                  id: 'vid_gif',
                  name: 't3_vid_gif',
                  title: 'Silent gif',
                  author: 'b',
                  subreddit: 'gifs',
                  domain: 'v.redd.it',
                  permalink: '/r/gifs/comments/vid_gif/b/',
                  url: 'https://v.redd.it/vid2',
                  media: {
                    reddit_video: {
                      fallback_url: 'https://v.redd.it/vid2/CMAF_480.mp4?source=fallback',
                      has_audio: true,
                      is_gif: true
                    }
                  }
                }
              },
              {
                kind: 't3',
                data: {
                  id: 'xpost',
                  name: 't3_xpost',
                  title: 'Crossposted video',
                  author: 'c',
                  subreddit: 'memes',
                  domain: 'v.redd.it',
                  permalink: '/r/memes/comments/xpost/c/',
                  url: 'https://v.redd.it/vid3',
                  crosspost_parent_list: [
                    {
                      secure_media: {
                        reddit_video: {
                          fallback_url: 'https://v.redd.it/vid3/DASH_720.mp4?source=fallback',
                          has_audio: true,
                          is_gif: false
                        }
                      }
                    }
                  ]
                }
              }
            ]
          }
        },
        'Test'
      )

      expect(listing.items[0].media).toMatchObject({
        kind: 'video',
        hasAudio: true,
        audioUrls: [
          'https://v.redd.it/vid1/CMAF_AUDIO_128.mp4',
          'https://v.redd.it/vid1/CMAF_AUDIO_64.mp4',
          'https://v.redd.it/vid1/DASH_AUDIO_128.mp4',
          'https://v.redd.it/vid1/DASH_audio.mp4'
        ]
      })
      expect(listing.items[1].media).toMatchObject({
        kind: 'video',
        hasAudio: false
      })
      expect(listing.items[1].media.kind === 'video' && listing.items[1].media.audioUrls).toBeUndefined()
      expect(listing.items[2].media).toMatchObject({
        kind: 'video',
        url: 'https://v.redd.it/vid3/DASH_720.mp4?source=fallback',
        hasAudio: true,
        audioUrls: [
          'https://v.redd.it/vid3/DASH_AUDIO_128.mp4',
          'https://v.redd.it/vid3/DASH_AUDIO_64.mp4',
          'https://v.redd.it/vid3/DASH_audio.mp4',
          'https://v.redd.it/vid3/CMAF_AUDIO_128.mp4'
        ]
      })
    })
  })

  describe('v1.1 parsers', () => {
    it('parses spoiler flag and more comments stubs in threads', () => {
      const raw = [
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'sp1',
                  name: 't3_sp1',
                  title: 'Spoiler thread',
                  spoiler: true,
                  permalink: '/r/movies/comments/sp1/spoiler/'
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
                  body: 'Top',
                  depth: 0,
                  replies: {
                    data: {
                      children: [
                        {
                          kind: 'more',
                          data: {
                            count: 3,
                            depth: 1,
                            parent_id: 't1_c1',
                            children: ['m1', 'm2', 'm3']
                          }
                        }
                      ]
                    }
                  }
                }
              },
              {
                kind: 'more',
                data: {
                  count: 2,
                  depth: 0,
                  parent_id: 't3_sp1',
                  children: ['r1', 'r2']
                }
              }
            ]
          }
        }
      ]

      const thread = parseThreadResponse(raw, 'confidence')
      expect(thread.post.spoiler).toBe(true)
      expect(thread.comments[0].moreChildren).toEqual({
        count: 3,
        children: ['m1', 'm2', 'm3'],
        parentFullname: 't1_c1',
        depth: 1
      })
      expect(thread.moreComments).toEqual({
        count: 2,
        children: ['r1', 'r2'],
        parentFullname: 't3_sp1',
        depth: 0
      })

      const loaded = parseMoreChildrenResponse(
        {
          json: {
            data: {
              things: [
                {
                  kind: 't1',
                  data: { id: 'm1', name: 't1_m1', parent_id: 't1_c1', author: 'bob', body: 'Loaded 1' }
                },
                {
                  kind: 't1',
                  data: { id: 'm2', name: 't1_m2', parent_id: 't1_m1', author: 'carol', body: 'Nested 2' }
                }
              ]
            }
          }
        },
        't1_c1',
        1
      )
      expect(loaded).toHaveLength(1)
      expect(loaded[0].replies[0].id).toBe('m2')

      const merged = mergeLoadedMoreComments(thread.comments, 't1_c1', loaded, ['m3'])
      expect(merged[0].replies).toHaveLength(1)
      expect(merged[0].moreChildren?.children).toEqual(['m3'])
    })

    it('parses live old.reddit.com HTML-wrapped morechildren payloads', () => {
      const loaded = parseMoreChildrenResponse(
        {
          json: {
            errors: [],
            data: {
              things: [
                {
                  kind: 't1',
                  data: {
                    id: 't1_abc123',
                    parent: 't1_root1',
                    contentText: 'First HTML-wrapped reply',
                    content: `<div class="thing id-t1_abc123 comment" data-fullname="t1_abc123" data-author="Dminik" data-permalink="/r/rust/comments/p1/title/abc123/"><div class="entry unvoted"><p class="tagline"><a class="author submitter">Dminik</a><span class="score unvoted" title="32">32 points</span><time datetime="2026-12-31T10:04:29+00:00" class="live-timestamp">1 hour ago</time></p></div></div>`
                  }
                },
                {
                  kind: 't1',
                  data: {
                    id: 't1_def456',
                    parent: 't1_abc123',
                    contentText: 'Nested HTML-wrapped reply',
                    content: `<div class="thing id-t1_def456 comment" data-fullname="t1_def456" data-author="mod_alice" data-permalink="/r/rust/comments/p1/title/def456/"><div class="entry likes"><p class="tagline"><a class="author moderator">mod_alice</a><span class="score unvoted" title="10">10 points</span><time datetime="2026-12-31T10:05:00+00:00" class="live-timestamp">1 hour ago</time></p></div></div>`
                  }
                }
              ]
            }
          }
        },
        't1_root1',
        2
      )

      expect(loaded).toHaveLength(1)
      expect(loaded[0]).toMatchObject({
        id: 'abc123',
        fullname: 't1_abc123',
        author: 'Dminik',
        body: 'First HTML-wrapped reply',
        score: 32,
        likes: null,
        isSubmitter: true,
        distinguished: null,
        depth: 2,
        permalink: '/r/rust/comments/p1/title/abc123/'
      })
      expect(loaded[0].createdUtc).toBe(Math.floor(Date.parse('2026-12-31T10:04:29+00:00') / 1000))
      expect(loaded[0].replies).toHaveLength(1)
      expect(loaded[0].replies[0]).toMatchObject({
        id: 'def456',
        fullname: 't1_def456',
        author: 'mod_alice',
        body: 'Nested HTML-wrapped reply',
        score: 11,
        likes: true,
        distinguished: 'moderator',
        depth: 3
      })
    })

    it('parses subreddit about, rules, and flairs cleanly', () => {
      const about = parseSubredditAbout(
        {
          data: {
            display_name: 'rust',
            title: 'The Rust Language',
            public_description: 'Systems programming.',
            subscribers: 320000,
            accounts_active: 420,
            over18: false
          }
        },
        {
          rules: [{ short_name: 'Be constructive', description: 'Stay polite.', kind: 'all' }]
        },
        [
          { id: 'f1', text: 'News', text_color: 'dark', background_color: '#ffd635' },
          { id: 'f2', text: 'news' }
        ],
        'fallback'
      )
      expect(about.name).toBe('rust')
      expect(about.subscribers).toBe(320000)
      expect(about.rules).toHaveLength(1)
      expect(about.flairs).toEqual([
        { id: 'f1', text: 'News', textColor: 'dark', backgroundColor: '#ffd635' }
      ])
    })

    it('parses user profile listing with mixed posts and comments', () => {
      const profile = parseUserProfileListing(
        {
          data: {
            after: 't1_next',
            children: [
              {
                kind: 't3',
                data: { id: 'p1', name: 't3_p1', title: 'My post', subreddit: 'rust', permalink: '/r/rust/comments/p1/my_post/' }
              },
              {
                kind: 't1',
                data: {
                  id: 'c1',
                  name: 't1_c1',
                  author: 'alice',
                  body: 'My comment',
                  score: 9,
                  subreddit: 'rust',
                  link_id: 't3_p9',
                  link_title: 'Parent post',
                  permalink: '/r/rust/comments/p9/parent/c1/'
                }
              }
            ]
          }
        },
        { data: { name: 'alice', link_karma: 1200, comment_karma: 3400, created_utc: 1600000000 } },
        'alice',
        'overview'
      )
      expect(profile.username).toBe('alice')
      expect(profile.linkKarma).toBe(1200)
      expect(profile.commentKarma).toBe(3400)
      expect(profile.after).toBe('t1_next')
      expect(profile.items).toHaveLength(2)
      expect(profile.items[0].kind).toBe('post')
      expect(profile.items[1].kind).toBe('comment')
      if (profile.items[1].kind === 'comment') {
        expect(profile.items[1].comment.linkPermalink).toBe('/r/rust/comments/p9/')
      }
    })
  })

  describe('formatBridgeError', () => {
    it('strips Electron IPC wrapper prefixes and falls back on empty values', () => {
      expect(
        formatBridgeError(
          new Error("Error invoking remote method 'mrga:fetch-feed': Error: Reddit returned HTTP 429 while loading Home."),
          'Failed to load feed.'
        )
      ).toBe('Reddit returned HTTP 429 while loading Home.')
      expect(formatBridgeError(new Error('Network error'), 'Failed')).toBe('Network error')
      expect(formatBridgeError('', 'Fallback message')).toBe('Fallback message')
      expect(formatBridgeError(null, 'Fallback message')).toBe('Fallback message')
    })
  })

  describe('external link posts with OpenGraph previews', () => {
    it('preserves external GitHub URL as link media with previewUrl instead of swallowing it as image', () => {
      const raw = {
        data: {
          after: null,
          children: [
            {
              kind: 't3',
              data: {
                id: 'gh1',
                name: 't3_gh1',
                title: 'I just doubled my 3060 tok/s',
                author: 'dev',
                subreddit: 'LowEndLocalAI',
                domain: 'github.com',
                post_hint: 'link',
                permalink: '/r/LowEndLocalAI/comments/gh1/muse/',
                url: 'https://github.com/org/repo',
                is_self: false,
                score: 120,
                num_comments: 18,
                created_utc: 1700000000,
                preview: {
                  images: [
                    {
                      source: {
                        url: 'https://external-preview.redd.it/gh-card.png?auto=webp&amp;s=1',
                        width: 1200,
                        height: 600
                      },
                      resolutions: [
                        {
                          url: 'https://external-preview.redd.it/gh-card-960.png?width=960&amp;s=1',
                          width: 960,
                          height: 480
                        }
                      ]
                    }
                  ]
                }
              }
            }
          ]
        }
      }

      const res = parseFeedListing(raw, 'r/LowEndLocalAI')
      expect(res.items[0].media).toEqual({
        kind: 'link',
        url: 'https://github.com/org/repo',
        domain: 'github.com',
        previewUrl: 'https://external-preview.redd.it/gh-card-960.png?width=960&s=1',
        width: 1200,
        height: 600
      })
    })

    it('stops crosspost recursion, merges duplicate more nodes, guards computeFittedBox, and dedupes mergeFeedPosts', () => {
      const selfCrosspost: Record<string, unknown> = {
        id: 'cp1',
        name: 't3_cp1',
        title: 'Nested crosspost',
        author: 'alice',
        subreddit: 'test',
        domain: 'self.test',
        permalink: '/r/test/comments/cp1/nested/',
        url: 'https://old.reddit.com/r/test/comments/cp1/nested/',
        is_self: true
      }
      selfCrosspost.crosspost_parent_list = [{ ...selfCrosspost }]
      const parsed = parseFeedListing({ data: { children: [{ kind: 't3', data: selfCrosspost }] } }, 'Home')
      expect(parsed.items[0].media).toEqual({ kind: 'none' })

      const thread = parseThreadResponse(
        [
          { data: { children: [{ kind: 't3', data: { id: 'p1', name: 't3_p1', title: 'T', permalink: '/r/test/comments/p1/t/' } }] } },
          {
            data: {
              children: [
                { kind: 'more', data: { children: ['c1', 'c2'], count: 2, parent_id: 't3_p1', depth: 0 } },
                { kind: 'more', data: { children: ['c2', 'c3'], count: 2, parent_id: 't3_p1', depth: 0 } }
              ]
            }
          }
        ],
        'top'
      )
      expect(thread.moreComments?.children).toEqual(['c1', 'c2', 'c3'])
      expect(thread.moreComments?.count).toBe(4)

      expect(computeFittedBox(0, 100, 500, 500)).toEqual({ width: 1, height: 1 })
      expect(computeFittedBox(Number.NaN, 100, 500, 500)).toEqual({ width: 1, height: 1 })

      const merged = mergeFeedPosts(
        [{ ...parsed.items[0], id: 'a' }],
        [
          { ...parsed.items[0], id: 'b' },
          { ...parsed.items[0], id: 'b' }
        ]
      )
      expect(merged.map((p) => p.id)).toEqual(['a', 'b'])

      const textCrosspost = parseFeedListing(
        {
          data: {
            children: [
              {
                kind: 't3',
                data: {
                  id: 'tcp1',
                  name: 't3_tcp1',
                  title: 'Crossposted guide',
                  author: 'bob',
                  subreddit: 'FreeAICredits',
                  domain: 'self.OtherSub',
                  permalink: '/r/FreeAICredits/comments/tcp1/crossposted_guide/',
                  url: 'https://old.reddit.com/r/OtherSub/comments/orig/guide/',
                  is_self: false,
                  selftext: '',
                  crosspost_parent_list: [
                    {
                      is_self: true,
                      selftext: 'Original post body content'
                    }
                  ]
                }
              }
            ]
          }
        },
        'Home'
      )
      expect(textCrosspost.items[0].selftext).toBe('Original post body content')
    })
  })
})
