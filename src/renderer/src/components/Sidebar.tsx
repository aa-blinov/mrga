import { memo, useEffect, useMemo, useRef, type ReactElement } from 'react'
import type { AccountSnapshot } from '@core/reddit-dom'
import type { RedditCustomFeed } from '@core/reddit-types'
import type { NavSection } from '@core/url-router'
import {
  IconBookmark,
  IconEyeOff,
  IconHistory,
  IconHome,
  IconInbox,
  IconLayers,
  IconList,
  IconPin,
  IconPlus,
  IconPopular,
  IconSliders,
  IconUpvote
} from './Icons'

export interface SidebarProps {
  collapsed: boolean
  activeSection: NavSection | null
  activeSubreddit: string | null
  activeCustomFeedPath?: string | null
  favorites: string[]
  account: AccountSnapshot
  accountLoading: boolean
  onSelectSection: (section: NavSection) => void
  onSelectSubreddit: (subreddit: string) => void
  onSelectCustomFeed?: (feed: RedditCustomFeed) => void
  onCreateCustomFeed?: () => void
  onManageCustomFeed?: (feed: RedditCustomFeed) => void
  onAddSubreddit?: () => void
  onToggleFavorite: (subreddit: string) => void
  onSignIn: () => void
}

const PRIMARY_SECTIONS: Array<{ id: NavSection; label: string; icon: () => ReactElement }> = [
  { id: 'home', label: 'Home', icon: () => <IconHome width={15} height={15} /> },
  { id: 'popular', label: 'Popular', icon: () => <IconPopular width={15} height={15} /> },
  { id: 'all', label: 'All', icon: () => <IconList width={15} height={15} /> }
]

const PERSONAL_SECTIONS: Array<{ id: NavSection; label: string; icon: () => ReactElement }> = [
  { id: 'saved', label: 'Saved', icon: () => <IconBookmark width={15} height={15} /> },
  { id: 'history', label: 'History', icon: () => <IconHistory width={15} height={15} /> },
  { id: 'upvoted', label: 'Upvoted', icon: () => <IconUpvote width={15} height={15} /> },
  { id: 'hidden', label: 'Hidden', icon: () => <IconEyeOff width={15} height={15} /> },
  { id: 'inbox', label: 'Inbox', icon: () => <IconInbox width={15} height={15} /> }
]

export const Sidebar = memo(function Sidebar({
  collapsed,
  activeSection,
  activeSubreddit,
  activeCustomFeedPath = null,
  favorites,
  account,
  accountLoading,
  onSelectSection,
  onSelectSubreddit,
  onSelectCustomFeed,
  onCreateCustomFeed,
  onManageCustomFeed,
  onAddSubreddit,
  onToggleFavorite,
  onSignIn
}: SidebarProps) {
  const navRef = useRef<HTMLElement>(null)
  const unpinnedSubreddits = useMemo(() => {
    if (favorites.length === 0) return account.subreddits
    const favSet = new Set(favorites)
    return account.subreddits.filter((sub) => !favSet.has(sub))
  }, [account.subreddits, favorites])
  const customFeeds = account.customFeeds ?? []

  useEffect(() => {
    if (navRef.current) {
      navRef.current.inert = collapsed
    }
  }, [collapsed])

  const renderSection = (item: { id: NavSection; label: string; icon: () => ReactElement }) => {
    const isActive = activeSection === item.id && !activeSubreddit && !activeCustomFeedPath
    const showUnread = item.id === 'inbox' && account.unreadCount > 0
    return (
      <button
        key={item.id}
        type="button"
        className="mrga-nav-item"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => onSelectSection(item.id)}
      >
        {item.icon()}
        <span className="mrga-nav-label">{item.label}</span>
        {showUnread && <span className="mrga-badge-count">{account.unreadCount}</span>}
      </button>
    )
  }

  return (
    <nav
      ref={navRef}
      className={`mrga-sidebar${collapsed ? ' is-collapsed' : ''}`}
      aria-label="Reddit navigation"
      aria-hidden={collapsed || undefined}
    >
      <div className="mrga-sidebar-inner">
        <div className="mrga-sidebar-scroll">
          <div className="mrga-nav-group">
            <h2 className="mrga-nav-heading">Feeds</h2>
            {PRIMARY_SECTIONS.map(renderSection)}
          </div>

          <div className="mrga-nav-group">
            <h2 className="mrga-nav-heading">Library</h2>
            {PERSONAL_SECTIONS.map(renderSection)}
          </div>

          {account.loggedIn && !accountLoading && (
            <div className="mrga-nav-group">
              <div className="mrga-nav-heading-row">
                <h2 className="mrga-nav-heading">Custom Feeds</h2>
                {onCreateCustomFeed && (
                  <button
                    type="button"
                    className="mrga-heading-action-btn"
                    aria-label="Create custom feed"
                    title="Create custom feed"
                    onClick={onCreateCustomFeed}
                  >
                    <IconPlus width={13} height={13} />
                  </button>
                )}
              </div>
              {customFeeds.length === 0 ? (
                <div className="mrga-sidebar-note">
                  <p>No custom feeds yet.</p>
                </div>
              ) : (
                customFeeds.map((feed) => {
                  const isActive = activeCustomFeedPath === feed.path
                  return (
                    <div key={feed.path} className="mrga-nav-row">
                      <button
                        type="button"
                        className="mrga-nav-item"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => onSelectCustomFeed?.(feed)}
                      >
                        <IconLayers width={15} height={15} />
                        <span className="mrga-nav-label">{feed.displayName}</span>
                        {feed.subreddits.length > 0 && (
                          <span className="mrga-nav-meta">{feed.subreddits.length}</span>
                        )}
                      </button>
                      {onManageCustomFeed && (
                        <button
                          type="button"
                          className="mrga-pin-btn"
                          aria-label={`Manage ${feed.displayName}`}
                          title={`Manage ${feed.displayName}`}
                          onClick={() => onManageCustomFeed(feed)}
                        >
                          <IconSliders width={13} height={13} />
                        </button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          )}

          {favorites.length > 0 && (
            <div className="mrga-nav-group">
              <h2 className="mrga-nav-heading">Favorites</h2>
              {favorites.map((sub, idx) => {
                const isActive = activeSubreddit === sub && !activeCustomFeedPath
                const modKey =
                  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
                    ? 'Cmd'
                    : 'Ctrl'
                const shortcutHint = idx < 9 ? ` (${modKey}+${idx + 1})` : ''
                return (
                  <div key={sub} className="mrga-nav-row">
                    <button
                      type="button"
                      className="mrga-nav-item"
                      title={`r/${sub}${shortcutHint}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onSelectSubreddit(sub)}
                    >
                      <span className="mrga-nav-label">r/{sub}</span>
                    </button>
                    <button
                      type="button"
                      className="mrga-pin-btn"
                      aria-label={`Unpin r/${sub}`}
                      aria-pressed="true"
                      title={`Unpin r/${sub}`}
                      onClick={() => onToggleFavorite(sub)}
                    >
                      <IconPin width={13} height={13} filled />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {(accountLoading || account.loggedIn) && (
            <div className="mrga-nav-group">
              <div className="mrga-nav-heading-row">
                <h2 className="mrga-nav-heading">Subreddits</h2>
                {account.loggedIn && !accountLoading && onAddSubreddit && (
                  <button
                    type="button"
                    className="mrga-heading-action-btn"
                    aria-label="Add subreddit"
                    title="Add subreddit"
                    onClick={onAddSubreddit}
                  >
                    <IconPlus width={13} height={13} />
                  </button>
                )}
              </div>
              {accountLoading ? (
                <p className="mrga-sidebar-status is-loading" role="status">
                  <span className="mrga-spinner mrga-spinner-sm" aria-hidden="true" />
                  Loading subscriptions from Reddit...
                </p>
              ) : unpinnedSubreddits.length === 0 ? (
                <p className="mrga-sidebar-status">
                  {favorites.length > 0
                    ? 'All subscribed subreddits are pinned in Favorites.'
                    : 'No subscribed subreddits found yet. Refresh the feed or use Cmd+K to jump.'}
                </p>
              ) : (
                unpinnedSubreddits.map((sub) => {
                  const isActive = activeSubreddit === sub && !activeCustomFeedPath
                  return (
                    <div key={sub} className="mrga-nav-row">
                      <button
                        type="button"
                        className="mrga-nav-item"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => onSelectSubreddit(sub)}
                      >
                        <span className="mrga-nav-label">r/{sub}</span>
                      </button>
                      <button
                        type="button"
                        className="mrga-pin-btn"
                        aria-label={`Pin r/${sub}`}
                        aria-pressed="false"
                        title={`Pin r/${sub}`}
                        onClick={() => onToggleFavorite(sub)}
                      >
                        <IconPin width={13} height={13} />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>

        <div className="mrga-sidebar-footer">
          {account.loggedIn && account.username ? (
            <span className="mrga-nav-label">u/{account.username}</span>
          ) : !accountLoading ? (
            <div className="mrga-sidebar-note">
              <p>Sign in to start using the service.</p>
              <button type="button" className="mrga-btn mrga-btn-accent" onClick={onSignIn}>
                Sign in
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </nav>
  )
})
