import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SubredditInfoModal } from '../../src/renderer/src/components/SubredditInfoModal'

describe('SubredditInfoModal', () => {
  it('loads subreddit info, rules, and lets users filter by flair', async () => {
    const onFetchAbout = vi.fn().mockResolvedValue({
      name: 'rust',
      title: 'The Rust Language',
      description: 'Systems programming.',
      subscribers: 320000,
      activeUsers: 450,
      over18: false,
      rules: [{ shortName: 'Stay polite', description: 'Be constructive.', kind: 'all' }],
      flairs: [{ id: 'f1', text: 'News' }]
    })
    const onSelectFlair = vi.fn()
    const onClose = vi.fn()

    render(
      <SubredditInfoModal
        open
        subreddit="rust"
        onFetchAbout={onFetchAbout}
        onSelectFlair={onSelectFlair}
        onOpenLink={vi.fn()}
        onClose={onClose}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Stay polite')).toBeTruthy()
    })
    fireEvent.click(screen.getByText('News'))
    expect(onSelectFlair).toHaveBeenCalledWith('News')
    expect(onClose).toHaveBeenCalled()
  })
})
