import { describe, expect, it } from 'vitest'
import { inferMediaExtension, sanitizeFilename } from '../../src/main/media-actions'

describe('media-actions helpers', () => {
  it('infers file extensions safely from URLs with kind fallbacks', () => {
    expect(inferMediaExtension('https://i.redd.it/photo.jpeg?width=1080', 'image')).toBe('.jpg')
    expect(inferMediaExtension('https://preview.redd.it/pic.png?s=abc', 'image')).toBe('.png')
    expect(inferMediaExtension('https://v.redd.it/xyz/CMAF_720.mp4', 'video')).toBe('.mp4')
    expect(inferMediaExtension('https://example.com/noext', 'gif')).toBe('.gif')
    expect(inferMediaExtension('not-a-url', 'video')).toBe('.mp4')
  })

  it('sanitizes suggested filenames and appends missing extension', () => {
    expect(sanitizeFilename('Cool post: 2026! / test', '.jpg')).toBe('Cool-post-2026-test.jpg')
    expect(sanitizeFilename('already.png', '.png')).toBe('already.png')
    expect(sanitizeFilename('   ', '.mp4')).toBe('mrga-media.mp4')
  })
})
