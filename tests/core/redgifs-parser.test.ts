import { describe, expect, it } from 'vitest'
import {
  extractRedgifsSlug,
  isRedgifsDomain,
  parseRedgifsGifResponse,
  parseRedgifsTempToken
} from '@core/redgifs-parser'

describe('redgifs-parser', () => {
  describe('isRedgifsDomain', () => {
    it('detects redgifs hostnames and URLs', () => {
      expect(isRedgifsDomain('redgifs.com')).toBe(true)
      expect(isRedgifsDomain('www.RedGifs.com')).toBe(true)
      expect(isRedgifsDomain('v3.redgifs.com')).toBe(true)
      expect(isRedgifsDomain('https://media.redgifs.com/ShinyBlueFox.mp4')).toBe(true)
      expect(isRedgifsDomain('v.redd.it')).toBe(false)
      expect(isRedgifsDomain('imgur.com')).toBe(false)
      expect(isRedgifsDomain('/r/gifs/comments/rg1/redgifs/')).toBe(false)
      expect(isRedgifsDomain('https://old.reddit.com/r/gifs/comments/rg1/redgifs/')).toBe(false)
      expect(isRedgifsDomain('')).toBe(false)
      expect(isRedgifsDomain(null)).toBe(false)
    })
  })

  describe('extractRedgifsSlug', () => {
    it('extracts normalized lowercase slugs from watch, iframe, and CDN URLs', () => {
      expect(extractRedgifsSlug('/watch/ShinyBlueFox')).toBe('shinybluefox')
      expect(extractRedgifsSlug('/ifr/shinybluefox?autoplay=1#top')).toBe('shinybluefox')
      expect(extractRedgifsSlug('https://www.redgifs.com/watch/ShinyBlueFox/')).toBe('shinybluefox')
      expect(extractRedgifsSlug('https://thumbs4.redgifs.com/ShinyBlueFox-mobile.mp4')).toBe(
        'shinybluefox'
      )
      expect(
        extractRedgifsSlug('https://media.redgifs.com/ShinyBlueFox-silent.mp4?expires=123')
      ).toBe('shinybluefox')
      expect(extractRedgifsSlug('https://media.redgifs.com/ShinyBlueFox-hd.webm')).toBe(
        'shinybluefox'
      )
      expect(extractRedgifsSlug('https://thumbs4.redgifs.com/ShinyBlueFox-poster.jpg')).toBe(
        'shinybluefox'
      )
      expect(extractRedgifsSlug('/watch/925766104934621658')).toBe('925766104934621658')
      expect(extractRedgifsSlug('')).toBeNull()
      expect(extractRedgifsSlug('/a')).toBeNull()
      expect(extractRedgifsSlug('/watch/12345')).toBeNull()
    })
  })

  describe('parseRedgifsTempToken', () => {
    it('extracts valid token string and rejects invalid payloads', () => {
      expect(parseRedgifsTempToken({ token: 'abc.def.ghi', addr: '1.2.3.4' })).toBe('abc.def.ghi')
      expect(parseRedgifsTempToken({ token: '   ' })).toBeNull()
      expect(parseRedgifsTempToken({})).toBeNull()
      expect(parseRedgifsTempToken(null)).toBeNull()
    })
  })

  describe('parseRedgifsGifResponse', () => {
    it('parses hd, sd, poster URLs and hasAudio flag', () => {
      const info = parseRedgifsGifResponse({
        gif: {
          id: 'shinybluefox',
          hasAudio: true,
          urls: {
            hd: 'https://media.redgifs.com/ShinyBlueFox.mp4?a=1&amp;b=2',
            sd: '//media.redgifs.com/ShinyBlueFox-mobile.mp4',
            poster: 'https://media.redgifs.com/ShinyBlueFox-poster.jpg'
          }
        }
      })

      expect(info).toEqual({
        hdUrl: 'https://media.redgifs.com/ShinyBlueFox.mp4?a=1&b=2',
        sdUrl: 'https://media.redgifs.com/ShinyBlueFox-mobile.mp4',
        posterUrl: 'https://media.redgifs.com/ShinyBlueFox-poster.jpg',
        hasAudio: true
      })
    })

    it('defaults hasAudio to true when omitted and returns null when urls are missing', () => {
      expect(
        parseRedgifsGifResponse({
          gif: {
            urls: {
              sd: 'https://media.redgifs.com/Clip-mobile.mp4'
            }
          }
        })
      ).toEqual({
        hdUrl: undefined,
        sdUrl: 'https://media.redgifs.com/Clip-mobile.mp4',
        posterUrl: undefined,
        hasAudio: true
      })

      expect(
        parseRedgifsGifResponse({
          gif: {
            hasAudio: false,
            urls: {
              hd: 'https://media.redgifs.com/Muted.mp4'
            }
          }
        })?.hasAudio
      ).toBe(false)

      expect(parseRedgifsGifResponse({ gif: { urls: {} } })).toBeNull()
      expect(parseRedgifsGifResponse(null)).toBeNull()
    })
  })

  describe('isRedgifsDomain', () => {
    it('matches only exact redgifs.com domains and rejects lookalike hosts', () => {
      expect(isRedgifsDomain('redgifs.com')).toBe(true)
      expect(isRedgifsDomain('https://www.redgifs.com/watch/shinybluefox')).toBe(true)
      expect(isRedgifsDomain('https://evilredgifs.com/watch/shinybluefox')).toBe(false)
      expect(isRedgifsDomain('notredgifs.org')).toBe(false)
      expect(isRedgifsDomain('https://redgifs.attacker.com/watch/abc')).toBe(false)
    })
  })
})
