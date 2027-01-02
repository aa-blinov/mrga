import type { RedditCustomFeed } from './reddit-types'
import { normalizeSubredditName } from './settings-store'
import { classifyUrl, toOldRedditUrl } from './url-router'

import { resolveShortcutKey } from './keyboard-layout'

export interface AccountSnapshot {
  loggedIn: boolean
  username: string | null
  unreadCount: number
  subreddits: string[]
  customFeeds?: RedditCustomFeed[]
}

export interface FeedInteractionCallbacks {
  onOpenThread: (url: string, title: string) => void
  onOpenExternal: (url: string) => void
}

export interface KeyboardCallbacks {
  onOpenThread: (url: string, title: string) => void
  onOpenQuickSwitcher: () => void
  onOpenShortcuts: () => void
  onCloseOrBack: () => void
}

const EXCLUDED_SUBS = new Set(['popular', 'all', 'home', 'random', 'friends', 'mod', 'dashboard'])

const REMOVE_SELECTORS = [
  '.promoted',
  '.promotedlink',
  '.premium-banner',
  '.infobar.newsletterbar',
  '.footer-parent',
  '.debuginfo',
  '.redesign-beta-optin',
  '.ad-container',
  '.native-ad-container',
  '.dfp-ad',
  'shreddit-ad-post',
  'shreddit-comments-page-ad',
  'shreddit-dynamic-ad-link',
  'shreddit-feed-ad',
  'shreddit-post[promoted]'
]

const SHREDDIT_HIDE_SELECTORS = [
  'reddit-header-large',
  '#left-sidebar-container',
  '#right-sidebar-container',
  'aside[aria-label*="Related"]',
  'pdp-right-rail'
]

export function shouldEnhanceUrl(rawUrl: string): boolean {
  const kind = classifyUrl(rawUrl)
  return kind === 'feed' || kind === 'thread'
}

function resolveShredditPermalink(post: Element): string | null {
  const permalink = post.getAttribute('permalink')
  if (!permalink) return null
  if (permalink.startsWith('http://') || permalink.startsWith('https://')) {
    return permalink
  }
  return `https://www.reddit.com${permalink.startsWith('/') ? '' : '/'}${permalink}`
}

function resolveShredditTitle(post: Element): string {
  const attrTitle = post.getAttribute('post-title')?.trim()
  if (attrTitle) return attrTitle
  const titleSlot = post.querySelector('[slot="title"]')
  return titleSlot?.textContent?.trim() || 'Reddit Thread'
}

function resolvePermalink(thing: Element): string | null {
  const permalink = thing.getAttribute('data-permalink')
  if (permalink) {
    if (permalink.startsWith('http://') || permalink.startsWith('https://')) {
      return toOldRedditUrl(permalink) ?? permalink
    }
    return `https://old.reddit.com${permalink.startsWith('/') ? '' : '/'}${permalink}`
  }

  const commentsLink = thing.querySelector<HTMLAnchorElement>('a.comments')
  const href = commentsLink?.getAttribute('href')
  if (!href) return null
  if (href.startsWith('http://') || href.startsWith('https://')) {
    return toOldRedditUrl(href) ?? href
  }
  return `https://old.reddit.com${href.startsWith('/') ? '' : '/'}${href}`
}

function resolvePostTitle(thing: Element): string {
  const titleLink = thing.querySelector('a.title')
  return titleLink?.textContent?.trim() || 'Reddit Thread'
}

export function extractAccountState(doc: Document): AccountSnapshot {
  const userLink = doc.querySelector<HTMLAnchorElement>('#header-bottom-right .user a[href*="/user/"]')
  const rawUser = userLink?.textContent?.trim() || null
  const loginPrompt = doc.querySelector('#header-bottom-right .user .login-required')
  const loggedIn = Boolean(rawUser && !loginPrompt)
  const username = loggedIn ? rawUser : null

  let unreadCount = 0
  const countEl = doc.querySelector('#header-bottom-right .message-count')
  if (countEl?.textContent) {
    const parsed = Number.parseInt(countEl.textContent.trim(), 10)
    if (Number.isFinite(parsed) && parsed > 0) {
      unreadCount = parsed
    }
  }

  const subSet = new Set<string>()
  const subLinks = doc.querySelectorAll<HTMLAnchorElement>(
    '.sr-bar a.choice, #sr-header-area a.choice, .drop-choices.srdrop a.choice'
  )
  for (const link of subLinks) {
    const href = link.getAttribute('href') || ''
    if (!href.includes('/r/')) continue
    const match = href.match(/\/r\/([^/?#]+)/i)
    const rawName = match?.[1] || link.textContent || ''
    const normalized = normalizeSubredditName(rawName)
    if (!normalized || EXCLUDED_SUBS.has(normalized)) continue
    subSet.add(normalized)
  }

  return {
    loggedIn,
    username,
    unreadCount,
    subreddits: Array.from(subSet).sort((a, b) => a.localeCompare(b))
  }
}

export function cleanupRedditDom(doc: Document, pane: 'feed' | 'thread'): void {
  for (const selector of REMOVE_SELECTORS) {
    for (const node of doc.querySelectorAll(selector)) {
      node.remove()
    }
  }

  if (pane === 'feed') {
    const header = doc.querySelector('#header')
    if (header) header.setAttribute('data-mrga-hidden', 'true')
    const side = doc.querySelector('.side')
    if (side) side.setAttribute('data-mrga-hidden', 'true')
  }

  for (const selector of SHREDDIT_HIDE_SELECTORS) {
    for (const node of doc.querySelectorAll(selector)) {
      node.setAttribute('data-mrga-hidden', 'true')
    }
  }
}

export function wireFeedInteractions(
  doc: Document,
  callbacks: FeedInteractionCallbacks
): () => void {
  const resolveExternalHref = (href: string, baseOrigin: string): string | null => {
    const trimmed = href.trim()
    if (!trimmed || trimmed.startsWith('#')) return null
    try {
      const resolved = new URL(trimmed, baseOrigin)
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:' && resolved.protocol !== 'mailto:') {
        return null
      }
      return resolved.href
    } catch {
      return null
    }
  }

  const onClick = (event: MouseEvent): void => {
    const target = event.target as Element | null
    if (!target) return

    const shredditPost = target.closest('shreddit-post')
    if (shredditPost) {
      if (target.closest('button, [role="button"], [slot="credit-bar"]')) return
      const anchor = target.closest<HTMLAnchorElement>('a[href]')
      if (event.metaKey || event.ctrlKey) {
        if (!anchor) return
        const abs = resolveExternalHref(anchor.getAttribute('href') || '', 'https://www.reddit.com')
        if (!abs) return
        event.preventDefault()
        callbacks.onOpenExternal(abs)
        return
      }
      const isPostTarget =
        Boolean(anchor?.matches('a[slot="title"], a[slot="full-post-link"], a[href*="/comments/"]')) ||
        Boolean(target.closest('[slot="title"], [slot="full-post-link"]'))
      if (!isPostTarget) return

      const permalink = resolveShredditPermalink(shredditPost)
      if (!permalink) return

      event.preventDefault()
      for (const prev of doc.querySelectorAll('.mrga-active-post')) {
        prev.classList.remove('mrga-active-post')
      }
      shredditPost.classList.add('mrga-active-post')
      callbacks.onOpenThread(permalink, resolveShredditTitle(shredditPost))
      return
    }

    const anchor = target.closest<HTMLAnchorElement>('a[href]')
    if (!anchor) return

    const href = anchor.getAttribute('href') || ''
    const absoluteHref = resolveExternalHref(href, 'https://old.reddit.com')

    if (event.metaKey || event.ctrlKey) {
      if (!absoluteHref) return
      event.preventDefault()
      callbacks.onOpenExternal(absoluteHref)
      return
    }

    const thing = anchor.closest('.thing.link')
    if (!thing) return

    const isTitleOrComments = anchor.matches('a.title, a.comments, a.bylink')
    if (!isTitleOrComments) return

    const permalink = resolvePermalink(thing)
    if (!permalink) return

    event.preventDefault()
    for (const prev of doc.querySelectorAll('.mrga-active-post')) {
      prev.classList.remove('mrga-active-post')
    }
    thing.classList.add('mrga-active-post')
    callbacks.onOpenThread(permalink, resolvePostTitle(thing))
  }

  doc.addEventListener('click', onClick, true)
  return () => doc.removeEventListener('click', onClick, true)
}

export function enhanceCommentTree(doc: Document): void {
  for (const opLink of doc.querySelectorAll('.submitter')) {
    opLink.setAttribute('data-mrga-op', 'true')
  }

  for (const comment of doc.querySelectorAll<HTMLElement>('.comment')) {
    if (comment.querySelector(':scope > button.mrga-thread-rail')) continue

    const rail = doc.createElement('button')
    rail.type = 'button'
    rail.className = 'mrga-thread-rail'
    const initiallyCollapsed = comment.classList.contains('collapsed')
    rail.setAttribute('aria-expanded', String(!initiallyCollapsed))
    rail.setAttribute('aria-label', initiallyCollapsed ? 'Expand thread' : 'Collapse thread')

    rail.addEventListener('click', (event) => {
      event.stopPropagation()
      const collapsed = comment.classList.toggle('collapsed')
      comment.classList.toggle('noncollapsed', !collapsed)
      rail.setAttribute('aria-expanded', String(!collapsed))
      rail.setAttribute('aria-label', collapsed ? 'Expand thread' : 'Collapse thread')
    })

    comment.prepend(rail)
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const tag = target.tagName.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if ((target as HTMLElement).isContentEditable) return true
  return target.closest('[contenteditable="true"]') !== null
}

function getFeedItems(doc: Document): Element[] {
  const oldItems = Array.from(doc.querySelectorAll('#siteTable > .thing.link'))
  if (oldItems.length > 0) return oldItems
  return Array.from(doc.querySelectorAll('shreddit-post'))
}

function moveSelection(doc: Document, delta: 1 | -1): Element | null {
  const posts = getFeedItems(doc)
  if (posts.length === 0) return null

  const currentIndex = posts.findIndex((el) => el.classList.contains('mrga-kb-selected'))
  let nextIndex = 0
  if (currentIndex >= 0) {
    nextIndex = Math.min(posts.length - 1, Math.max(0, currentIndex + delta))
  } else if (delta === -1) {
    nextIndex = posts.length - 1
  }

  for (const el of posts) {
    el.classList.remove('mrga-kb-selected')
  }
  const next = posts[nextIndex]
  next.classList.add('mrga-kb-selected')
  next.scrollIntoView?.({ block: 'nearest' })
  return next
}

export function handleRedditKeydown(
  event: KeyboardEvent,
  doc: Document,
  pane: 'feed' | 'thread',
  callbacks: KeyboardCallbacks
): boolean {
  const key = resolveShortcutKey(event)

  if ((event.metaKey || event.ctrlKey) && key === 'k') {
    event.preventDefault()
    callbacks.onOpenQuickSwitcher()
    return true
  }

  if (key === 'Escape') {
    callbacks.onCloseOrBack()
    return true
  }

  if (isEditableTarget(event.target)) return false
  if (event.metaKey || event.ctrlKey || event.altKey) return false

  if (key === '/') {
    event.preventDefault()
    callbacks.onOpenQuickSwitcher()
    return true
  }

  if (key === '?') {
    event.preventDefault()
    callbacks.onOpenShortcuts()
    return true
  }

  if (pane !== 'feed') return false

  if (key === 'j') {
    event.preventDefault()
    moveSelection(doc, 1)
    return true
  }

  if (key === 'k') {
    event.preventDefault()
    moveSelection(doc, -1)
    return true
  }

  const selected =
    doc.querySelector('#siteTable > .thing.link.mrga-kb-selected') ||
    doc.querySelector('#siteTable > .thing.link.mrga-active-post') ||
    doc.querySelector('shreddit-post.mrga-kb-selected') ||
    doc.querySelector('shreddit-post.mrga-active-post')

  if (!selected) return false

  if (key === 'Enter' || key === 'o') {
    const isShreddit = selected.tagName.toLowerCase() === 'shreddit-post'
    const permalink = isShreddit ? resolveShredditPermalink(selected) : resolvePermalink(selected)
    if (!permalink) return false
    const title = isShreddit ? resolveShredditTitle(selected) : resolvePostTitle(selected)
    event.preventDefault()
    for (const prev of doc.querySelectorAll('.mrga-active-post')) {
      prev.classList.remove('mrga-active-post')
    }
    selected.classList.add('mrga-active-post')
    callbacks.onOpenThread(permalink, title)
    return true
  }

  if (key === 'u') {
    selected.querySelector<HTMLElement>('.arrow.up, .arrow.upmod')?.click()
    return true
  }

  if (key === 'd') {
    selected.querySelector<HTMLElement>('.arrow.down, .arrow.downmod')?.click()
    return true
  }

  if (key === 's') {
    selected.querySelector<HTMLElement>('.link-save-button a, .link-unsave-button a')?.click()
    return true
  }

  if (key === 'x') {
    selected.querySelector<HTMLElement>('.expando-button')?.click()
    return true
  }

  return false
}
