import { describe, expect, it } from 'vitest'
import {
  buildSectionUrl,
  buildSubredditUrl,
  classifyUrl,
  isAuthRedirectUrl,
  isLoggedOutRedirectUrl,
  isOAuthPopupUrl,
  isSignInCompleteUrl,
  parseInternalRedditTarget,
  sanitizeUserAgent,
  toModernRedditUrl,
  toOldRedditUrl
} from '@core/url-router'

describe('url-router', () => {
  describe('classifyUrl', () => {
    it('classifies listing feeds on old and www reddit', () => {
      expect(classifyUrl('https://old.reddit.com/')).toBe('feed')
      expect(classifyUrl('https://www.reddit.com/r/programming/hot/')).toBe('feed')
      expect(classifyUrl('https://reddit.com/r/all/')).toBe('feed')
      expect(classifyUrl('https://old.reddit.com/r/popular/new')).toBe('feed')
    })

    it('classifies comment threads', () => {
      expect(
        classifyUrl('https://www.reddit.com/r/programming/comments/abc123/some_title/')
      ).toBe('thread')
      expect(
        classifyUrl('https://old.reddit.com/comments/abc123')
      ).toBe('thread')
    })

    it('classifies auth, oauth, and account routes as auth', () => {
      expect(classifyUrl('https://www.reddit.com/login/')).toBe('auth')
      expect(classifyUrl('https://www.reddit.com/register/')).toBe('auth')
      expect(classifyUrl('https://www.reddit.com/account/sso')).toBe('auth')
      expect(classifyUrl('https://old.reddit.com/prefs/')).toBe('auth')
      expect(classifyUrl('https://www.reddit.com/api/v1/authorize')).toBe('auth')
    })

    it('classifies chat, gallery, and modern-only routes as modern-only', () => {
      expect(classifyUrl('https://www.reddit.com/chat')).toBe('modern-only')
      expect(classifyUrl('https://chat.reddit.com/room/123')).toBe('modern-only')
      expect(classifyUrl('https://www.reddit.com/gallery/xyz789')).toBe('modern-only')
      expect(classifyUrl('https://www.reddit.com/settings/privacy')).toBe('modern-only')
      expect(classifyUrl('https://www.reddit.com/notifications')).toBe('modern-only')
    })

    it('classifies direct Reddit media hosts as media', () => {
      expect(classifyUrl('https://i.redd.it/abc123.jpg')).toBe('media')
      expect(classifyUrl('https://v.redd.it/abc123/DASH_720.mp4')).toBe('media')
      expect(classifyUrl('https://preview.redd.it/img.png?width=640')).toBe('media')
      expect(classifyUrl('https://www.reddit.com/media?url=https%3A%2F%2Fi.redd.it%2Fx.png')).toBe(
        'media'
      )
    })

    it('classifies non-reddit or invalid URLs as external', () => {
      expect(classifyUrl('https://arstechnica.com/article')).toBe('external')
      expect(classifyUrl('https://example.com/reddit.com')).toBe('external')
      expect(classifyUrl('not-a-url')).toBe('external')
      expect(classifyUrl('javascript:alert(1)')).toBe('external')
    })
  })

  describe('toOldRedditUrl', () => {
    it('rewrites www/new/sh reddit feed and thread URLs to old.reddit.com', () => {
      expect(toOldRedditUrl('https://www.reddit.com/r/design/top/?t=week')).toBe(
        'https://old.reddit.com/r/design/top/?t=week'
      )
      expect(toOldRedditUrl('https://reddit.com/r/rust/comments/123/hello/#top')).toBe(
        'https://old.reddit.com/r/rust/comments/123/hello/#top'
      )
      expect(toOldRedditUrl('https://new.reddit.com/r/science/')).toBe(
        'https://old.reddit.com/r/science/'
      )
      expect(toOldRedditUrl('https://sh.reddit.com/')).toBe('https://old.reddit.com/best/')
      expect(toOldRedditUrl('https://www.reddit.com/')).toBe('https://old.reddit.com/best/')
    })

    it('returns null when already on old.reddit.com', () => {
      expect(toOldRedditUrl('https://old.reddit.com/r/programming/')).toBeNull()
    })

    it('returns null for auth, modern-only, media, and external URLs', () => {
      expect(toOldRedditUrl('https://www.reddit.com/login/')).toBeNull()
      expect(toOldRedditUrl('https://www.reddit.com/chat')).toBeNull()
      expect(toOldRedditUrl('https://www.reddit.com/gallery/abc')).toBeNull()
      expect(toOldRedditUrl('https://i.redd.it/pic.jpg')).toBeNull()
      expect(toOldRedditUrl('https://github.com/')).toBeNull()
    })
  })

  describe('toModernRedditUrl', () => {
    it('rewrites old.reddit.com URLs to www.reddit.com', () => {
      expect(toModernRedditUrl('https://old.reddit.com/r/programming/comments/abc/title/')).toBe(
        'https://www.reddit.com/r/programming/comments/abc/title/'
      )
    })

    it('leaves non-old reddit URLs unchanged', () => {
      expect(toModernRedditUrl('https://www.reddit.com/chat')).toBe('https://www.reddit.com/chat')
      expect(toModernRedditUrl('https://example.com/test')).toBe('https://example.com/test')
    })
  })

  describe('buildSubredditUrl', () => {
    it('normalizes bare name, r/ prefix, and slashes', () => {
      expect(buildSubredditUrl('programming')).toBe('https://old.reddit.com/r/programming/')
      expect(buildSubredditUrl('r/Design')).toBe('https://old.reddit.com/r/design/')
      expect(buildSubredditUrl('/r/hardware/')).toBe('https://old.reddit.com/r/hardware/')
    })

    it('applies optional sort segment', () => {
      expect(buildSubredditUrl('r/rust', 'new')).toBe('https://old.reddit.com/r/rust/new/')
      expect(buildSubredditUrl('science', 'top')).toBe('https://old.reddit.com/r/science/top/')
    })

    it('falls back to Reddit search for multi-word queries', () => {
      expect(buildSubredditUrl('sqlite wal mode')).toBe(
        'https://old.reddit.com/search/?q=sqlite%20wal%20mode'
      )
    })

    it('returns home URL for empty input', () => {
      expect(buildSubredditUrl('   ')).toBe('https://old.reddit.com/best/')
      expect(buildSubredditUrl('   ', undefined, 'www.reddit.com')).toBe('https://www.reddit.com/')
    })
  })

  describe('buildSectionUrl', () => {
    it('builds global sections cleanly', () => {
      expect(buildSectionUrl('home')).toBe('https://old.reddit.com/best/')
      expect(buildSectionUrl('popular')).toBe('https://old.reddit.com/r/popular/')
      expect(buildSectionUrl('all')).toBe('https://old.reddit.com/r/all/')
      expect(buildSectionUrl('inbox')).toBe('https://old.reddit.com/message/inbox/')
    })

    it('builds user-scoped sections using username when available', () => {
      expect(buildSectionUrl('saved', 'alice')).toBe('https://old.reddit.com/user/alice/saved/')
      expect(buildSectionUrl('upvoted', 'alice')).toBe('https://old.reddit.com/user/alice/upvoted/')
      expect(buildSectionUrl('hidden', 'alice')).toBe('https://old.reddit.com/user/alice/hidden/')
      expect(buildSectionUrl('history', 'alice')).toBe('https://old.reddit.com/user/alice/overview/')
    })

    it('falls back to login or /user/me when username is missing', () => {
      expect(buildSectionUrl('saved', null)).toBe('https://old.reddit.com/user/me/saved/')
      expect(buildSectionUrl('upvoted')).toBe('https://old.reddit.com/user/me/upvoted/')
      expect(buildSectionUrl('hidden')).toBe('https://old.reddit.com/user/me/hidden/')
      expect(buildSectionUrl('history')).toBe('https://old.reddit.com/user/me/overview/')
    })

    it('supports www.reddit.com host for logged-out fallback', () => {
      expect(buildSectionUrl('home', null, 'www.reddit.com')).toBe('https://www.reddit.com/')
      expect(buildSectionUrl('popular', null, 'www.reddit.com')).toBe(
        'https://www.reddit.com/r/popular/'
      )
      expect(buildSectionUrl('saved', 'alice', 'www.reddit.com')).toBe(
        'https://www.reddit.com/user/alice/saved/'
      )
      expect(buildSubredditUrl('r/rust', 'new', 'www.reddit.com')).toBe(
        'https://www.reddit.com/r/rust/new/'
      )
      expect(buildSubredditUrl('sqlite wal', undefined, 'www.reddit.com')).toBe(
        'https://www.reddit.com/search/?q=sqlite%20wal'
      )
    })
  })

  describe('sanitizeUserAgent', () => {
    it('strips app name and Electron tokens to present a standard Chromium UA', () => {
      const raw =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) mrga/0.1.0 Chrome/134.0.6998.205 Electron/35.7.5 Safari/537.36'
      expect(sanitizeUserAgent(raw)).toBe(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.6998.205 Safari/537.36'
      )
    })
  })

  describe('isAuthRedirectUrl', () => {
    it('detects Reddit login, lor2, register, account, and sso redirects', () => {
      expect(
        isAuthRedirectUrl('https://old.reddit.com/login/?reason=lor2&dest=https%3A%2F%2Fold.reddit.com%2F')
      ).toBe(true)
      expect(isAuthRedirectUrl('https://www.reddit.com/login/')).toBe(true)
      expect(isAuthRedirectUrl('https://www.reddit.com/register/')).toBe(true)
      expect(isAuthRedirectUrl('https://old.reddit.com/account/sso')).toBe(true)
    })

    it('returns false for normal feeds, threads, and external URLs', () => {
      expect(isAuthRedirectUrl('https://www.reddit.com/')).toBe(false)
      expect(isAuthRedirectUrl('https://old.reddit.com/r/programming/')).toBe(false)
      expect(isAuthRedirectUrl('https://example.com/login')).toBe(false)
    })
  })

  describe('isOAuthPopupUrl', () => {
    it('allows Google, Apple, Reddit auth popups, and about:blank', () => {
      expect(
        isOAuthPopupUrl('https://accounts.google.com/gsi/select?client_id=705819728788')
      ).toBe(true)
      expect(isOAuthPopupUrl('https://accounts.google.com/o/oauth2/v2/auth?scope=email')).toBe(
        true
      )
      expect(isOAuthPopupUrl('https://appleid.apple.com/auth/authorize?client_id=reddit')).toBe(
        true
      )
      expect(isOAuthPopupUrl('https://www.reddit.com/login/')).toBe(true)
      expect(isOAuthPopupUrl('https://www.reddit.com/api/v1/authorize?state=abc')).toBe(true)
      expect(isOAuthPopupUrl('about:blank')).toBe(true)
    })

    it('rejects regular external sites, feeds, threads, and unsafe schemes', () => {
      expect(isOAuthPopupUrl('https://arstechnica.com/article')).toBe(false)
      expect(isOAuthPopupUrl('https://github.com/org/repo')).toBe(false)
      expect(isOAuthPopupUrl('https://www.reddit.com/')).toBe(false)
      expect(isOAuthPopupUrl('https://old.reddit.com/r/rust/comments/1/test/')).toBe(false)
      expect(isOAuthPopupUrl('javascript:alert(1)')).toBe(false)
      expect(isOAuthPopupUrl('not-a-url')).toBe(false)
    })
  })

  describe('isSignInCompleteUrl', () => {
    it('returns true for settled Reddit feed URLs', () => {
      expect(isSignInCompleteUrl('https://www.reddit.com/')).toBe(true)
      expect(isSignInCompleteUrl('https://www.reddit.com/r/programming/')).toBe(true)
    })

    it('returns false for auth, onboarding, verification, challenge, svc, and external URLs', () => {
      expect(isSignInCompleteUrl('https://www.reddit.com/login/')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/register/')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/account/sso')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/sso/callback')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/auth/google')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/oauth/authorize')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/verification/')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/onboarding/topics')).toBe(false)
      expect(isSignInCompleteUrl('https://www.reddit.com/svc/shreddit/login')).toBe(false)
      expect(
        isSignInCompleteUrl('https://www.reddit.com/?js_challenge=1&jsc_token=abc')
      ).toBe(false)
      expect(isSignInCompleteUrl('https://accounts.google.com/')).toBe(false)
    })
  })

  describe('isLoggedOutRedirectUrl', () => {
    it('returns true for lor2 and login redirects on old.reddit.com', () => {
      expect(
        isLoggedOutRedirectUrl(
          'https://old.reddit.com/login/?reason=lor2&dest=https%3A%2F%2Fold.reddit.com%2F'
        )
      ).toBe(true)
      expect(isLoggedOutRedirectUrl('https://old.reddit.com/login/')).toBe(true)
    })

    it('returns false for SSO handoff redirects and normal feeds', () => {
      expect(isLoggedOutRedirectUrl('https://old.reddit.com/account/sso')).toBe(false)
      expect(isLoggedOutRedirectUrl('https://old.reddit.com/sso/callback')).toBe(false)
      expect(isLoggedOutRedirectUrl('https://old.reddit.com/r/programming/')).toBe(false)
      expect(isLoggedOutRedirectUrl('https://www.reddit.com/')).toBe(false)
    })
  })

  describe('parseInternalRedditTarget', () => {
    it('parses full reddit thread URLs, redd.it shortlinks, subreddits, and users', () => {
      expect(
        parseInternalRedditTarget('https://www.reddit.com/r/rust/comments/abc123/my_post/?utm_source=x')
      ).toEqual({ kind: 'thread', permalink: '/r/rust/comments/abc123/my_post/' })
      expect(parseInternalRedditTarget('https://redd.it/xyz99')).toEqual({
        kind: 'thread',
        permalink: '/comments/xyz99/'
      })
      expect(parseInternalRedditTarget('/r/electronjs/')).toEqual({
        kind: 'subreddit',
        subreddit: 'electronjs'
      })
      expect(parseInternalRedditTarget('https://old.reddit.com/r/Linux/top/?t=week')).toEqual({
        kind: 'subreddit',
        subreddit: 'linux'
      })
      expect(parseInternalRedditTarget('u/spez')).toEqual({ kind: 'user', username: 'spez' })
      expect(parseInternalRedditTarget('https://www.reddit.com/user/alice/comments/')).toEqual({
        kind: 'user',
        username: 'alice'
      })
    })

    it('returns null for external, wiki, media, and settings URLs', () => {
      expect(parseInternalRedditTarget('https://github.com/aa-blinov/mrga')).toBeNull()
      expect(parseInternalRedditTarget('https://old.reddit.com/r/rust/wiki/index')).toBeNull()
      expect(parseInternalRedditTarget('https://www.reddit.com/settings/privacy')).toBeNull()
      expect(parseInternalRedditTarget('https://www.reddit.com/media?url=https://i.redd.it/a.png')).toBeNull()
      expect(parseInternalRedditTarget('just a search phrase')).toBeNull()
    })

    it('classifies and parses /user/.../comments/... thread URLs', () => {
      expect(classifyUrl('https://old.reddit.com/user/spez/comments/1abcde/title/')).toBe('thread')
      expect(parseInternalRedditTarget('https://old.reddit.com/user/spez/comments/1abcde/title/')).toEqual({
        kind: 'thread',
        permalink: '/user/spez/comments/1abcde/title/'
      })
    })
  })
})
