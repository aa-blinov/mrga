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
})
