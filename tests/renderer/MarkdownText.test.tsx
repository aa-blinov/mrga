import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MarkdownText } from '@renderer/components/MarkdownText'

describe('MarkdownText', () => {
  it('renders bold, italic, inline code, and code blocks without consuming bold as italic', () => {
    const text = 'Use **bold**, *italic*, and `wal`.\n\n```ts\nconst x = 1\n```'
    const { container } = render(<MarkdownText text={text} onOpenExternal={vi.fn()} />)

    expect(container.querySelector('strong')).toHaveTextContent('bold')
    expect(container.querySelector('em')).toHaveTextContent('italic')
    expect(container.querySelector('code.mrga-inline-code')).toHaveTextContent('wal')
    expect(container.querySelector('pre.mrga-code-block code')).toHaveTextContent('const x = 1')
  })

  it('opens absolute links and resolves relative Reddit links to old.reddit.com', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const text =
      'Read [docs](https://example.com/docs) or [contact the moderators](/message/compose/?to=/r/ChatGPTCoding) or visit [r/rust](/r/rust).'

    render(<MarkdownText text={text} onOpenExternal={onOpenExternal} />)

    await user.click(screen.getByRole('link', { name: 'docs' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/docs')

    await user.click(screen.getByRole('link', { name: 'contact the moderators' }))
    expect(onOpenExternal).toHaveBeenCalledWith(
      'https://old.reddit.com/message/compose/?to=/r/ChatGPTCoding'
    )

    await user.click(screen.getByRole('link', { name: 'r/rust' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://old.reddit.com/r/rust')
  })

  it('supports italic text containing a relative Reddit markdown link', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const text =
      '*I am a bot. Please [contact the moderators](/message/compose/?to=/r/ChatGPTCoding) if you have questions.*'

    const { container } = render(<MarkdownText text={text} onOpenExternal={onOpenExternal} />)

    expect(container.querySelector('em')).not.toBeNull()
    await user.click(screen.getByRole('link', { name: 'contact the moderators' }))
    expect(onOpenExternal).toHaveBeenCalledWith(
      'https://old.reddit.com/message/compose/?to=/r/ChatGPTCoding'
    )
  })

  it('strips trailing punctuation from bare URLs, decodes &amp;, and supports autolinks and www URLs', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const text =
      'Check https://example.com/docs. Also (https://example.com/page), https://example.com/a?x=1&amp;y=2, <https://example.com/auto>, and www.example.com/path.'

    render(<MarkdownText text={text} onOpenExternal={onOpenExternal} />)

    const docsLink = screen.getByRole('link', { name: 'https://example.com/docs' })
    expect(docsLink).toHaveAttribute('target', '_blank')
    expect(docsLink).toHaveAttribute('rel', 'noopener noreferrer')
    await user.click(docsLink)
    expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/docs')

    await user.click(screen.getByRole('link', { name: 'https://example.com/page' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/page')

    await user.click(screen.getByRole('link', { name: 'https://example.com/a?x=1&y=2' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/a?x=1&y=2')

    await user.click(screen.getByRole('link', { name: 'https://example.com/auto' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/auto')

    await user.click(screen.getByRole('link', { name: 'www.example.com/path' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://www.example.com/path')
  })

  it('supports markdown links with balanced parentheses in the URL', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const text = 'See [SQLite](https://en.wikipedia.org/wiki/SQLite_(software)) for details.'

    render(<MarkdownText text={text} onOpenExternal={onOpenExternal} />)

    const link = screen.getByRole('link', { name: 'SQLite' })
    expect(link).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/SQLite_(software)')
    expect(link).toHaveAttribute('target', '_blank')
    await user.click(link)
    expect(onOpenExternal).toHaveBeenCalledWith('https://en.wikipedia.org/wiki/SQLite_(software)')
  })
})
