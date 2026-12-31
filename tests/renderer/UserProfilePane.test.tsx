import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UserProfilePane } from '../../src/renderer/src/components/UserProfilePane'

describe('UserProfilePane', () => {
  it('renders user karma, posts, comments, and handles tab switches', () => {
    const onChangeTab = vi.fn()
    const onOpenThreadByPermalink = vi.fn()

    render(
      <UserProfilePane
        username="alice"
        tab="overview"
        density="compact"
        loading={false}
        loadingMore={false}
        error={null}
        activePostId={null}
        profile={{
          username: 'alice',
          tab: 'overview',
          linkKarma: 1500,
          commentKarma: 2500,
          createdUtc: 1600000000,
          after: null,
          items: [
            {
              kind: 'comment',
              comment: {
                id: 'c1',
                fullname: 't1_c1',
                author: 'alice',
                body: 'Nice writeup',
                score: 42,
                createdUtc: 1700000000,
                subreddit: 'rust',
                linkTitle: 'Async tips',
                linkPermalink: '/r/rust/comments/p1/',
                permalink: '/r/rust/comments/p1/c1/'
              }
            }
          ]
        }}
        onChangeTab={onChangeTab}
        onSelectPost={vi.fn()}
        onSelectSubreddit={vi.fn()}
        onOpenThreadByPermalink={onOpenThreadByPermalink}
        onOpenLink={vi.fn()}
        onLoadMore={vi.fn()}
        onRetry={vi.fn()}
      />
    )

    expect(screen.getByText('u/alice')).toBeTruthy()
    expect(screen.getByText('1.5k')).toBeTruthy()
    expect(screen.getByText('2.5k')).toBeTruthy()

    fireEvent.click(screen.getByText('Async tips'))
    expect(onOpenThreadByPermalink).toHaveBeenCalledWith('/r/rust/comments/p1/', 'Async tips')

    fireEvent.click(screen.getByRole('button', { name: 'Comments' }))
    expect(onChangeTab).toHaveBeenCalledWith('comments')
  })
})
