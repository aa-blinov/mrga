import { fireEvent, render, screen } from '@testing-library/react'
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

  it('renders Reddit Markdown tables with inline code and alignment styles', () => {
    const md = [
      'After 1.2ish Billion tokens consumed',
      '|Session / Window|Context|Median TTFT|Pure Decode|Effective tok/s|',
      '|:-|:-:|-:|:-|:-|',
      '|Running session (`12-30 08:00` baseline)|`129k`|`3.28s`|`61.3 tok/s`|`24.9`|',
      '|Running session (`12-31 02:00`, now)|`640k`|`18.93s`|`32.5 tok/s`|`15.3`|',
      '|Fresh test session (just now)|`15.4k`|`8.72s`|`30.0 tok/s`|`27.9`|'
    ].join('\n')

    const { container } = render(<MarkdownText text={md} onOpenExternal={vi.fn()} />)
    const table = container.querySelector('table.mrga-md-table')
    expect(table).not.toBeNull()
    const headers = Array.from(table!.querySelectorAll('thead th'))
    expect(headers.map((th) => th.textContent)).toEqual([
      'Session / Window',
      'Context',
      'Median TTFT',
      'Pure Decode',
      'Effective tok/s'
    ])
    expect(headers[1]).toHaveStyle({ textAlign: 'center' })
    expect(headers[2]).toHaveStyle({ textAlign: 'right' })
    const rows = Array.from(table!.querySelectorAll('tbody tr'))
    expect(rows).toHaveLength(3)
    expect(rows[0].querySelectorAll('code.mrga-inline-code')).toHaveLength(5)
    expect(rows[2].querySelectorAll('td')[4]).toHaveTextContent('27.9')
  })

  it('renders ordered lists, nested lists, headings h1-h6, hr, and indented code blocks', () => {
    const md = [
      '# Title',
      '#### Subheading',
      '---',
      '2. Second',
      '3. Third',
      '  - Nested item',
      '',
      '    indented_code()'
    ].join('\n')

    const { container } = render(<MarkdownText text={md} onOpenExternal={vi.fn()} />)
    expect(container.querySelector('h1.mrga-md-h1')).toHaveTextContent('Title')
    expect(container.querySelector('h4.mrga-md-h4')).toHaveTextContent('Subheading')
    expect(container.querySelector('hr.mrga-md-hr')).not.toBeNull()
    const ol = container.querySelector('ol.mrga-md-ol')
    expect(ol).toHaveAttribute('start', '2')
    expect(ol?.querySelector('ul.mrga-md-list li')).toHaveTextContent('Nested item')
    expect(container.querySelector('pre.mrga-code-block code')).toHaveTextContent(
      'indented_code()'
    )
  })

  it('supports strikethrough, superscript, interactive spoilers, snake_case safety, and r/ u/ auto-links', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const md =
      'Use ~~old~~, ^(super script), ^fast, snake_case_name, >!hidden text!<, r/LocalLLaMA, and u/alice.'

    const { container } = render(<MarkdownText text={md} onOpenExternal={onOpenExternal} />)

    expect(container.querySelector('del.mrga-md-del')).toHaveTextContent('old')
    const sups = Array.from(container.querySelectorAll('sup.mrga-md-sup')).map((s) => s.textContent)
    expect(sups).toEqual(['super script', 'fast'])
    expect(container.querySelector('em')).toBeNull()
    expect(container.textContent).toContain('snake_case_name')

    const spoiler = screen.getByRole('button', { name: /reveal spoiler/i })
    expect(spoiler).toHaveAttribute('aria-expanded', 'false')
    await user.click(spoiler)
    expect(spoiler).toHaveAttribute('aria-expanded', 'true')
    expect(spoiler).toHaveClass('is-revealed')

    await user.click(screen.getByRole('link', { name: 'r/LocalLLaMA' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://old.reddit.com/r/LocalLLaMA')
    await user.click(screen.getByRole('link', { name: 'u/alice' }))
    expect(onOpenExternal).toHaveBeenCalledWith('https://old.reddit.com/user/alice')
  })

  it('neutralizes unsafe javascript links instead of rendering clickable anchors', () => {
    render(
      <MarkdownText text="Click [bad](javascript:alert(1)) now." onOpenExternal={vi.fn()} />
    )
    expect(screen.queryByRole('link', { name: 'bad' })).not.toBeInTheDocument()
    expect(screen.getByText('bad')).toBeInTheDocument()
  })

  it('renders Reddit preview URLs as clickable images, falls back to links on error, and embeds caption links when enabled', async () => {
    const user = userEvent.setup()
    const onOpenExternal = vi.fn()
    const onOpenImage = vi.fn()
    const previewUrl =
      'https://preview.redd.it/8d42exzi3zai1.png?width=1125&format=png&auto=webp&s=a37a4caf'
    const md = [
      previewUrl,
      '![alt text](https://i.redd.it/pic.jpg)',
      '[Benchmark chart](https://preview.redd.it/chart.png?width=800&amp;s=1)',
      'Visit https://example.com/page.png for external.'
    ].join('\n\n')

    const { container } = render(
      <MarkdownText
        text={md}
        onOpenExternal={onOpenExternal}
        onOpenImage={onOpenImage}
        embedCaptionLinks
      />
    )

    const figures = container.querySelectorAll('figure.mrga-md-image-figure')
    expect(figures).toHaveLength(3)
    expect(figures[0].closest('p')).toBeNull()
    expect(figures[2].querySelector('figcaption')).toHaveTextContent('Benchmark chart')

    const imgs = container.querySelectorAll('img.mrga-md-image')
    expect(imgs).toHaveLength(3)
    expect(imgs[0]).toHaveAttribute('src', previewUrl)
    expect(imgs[1]).toHaveAttribute('src', 'https://i.redd.it/pic.jpg')
    expect(imgs[2]).toHaveAttribute('src', 'https://preview.redd.it/chart.png?width=800&s=1')

    await user.click(imgs[0].closest('button')!)
    expect(onOpenImage).toHaveBeenCalledWith(previewUrl, undefined)

    await user.click(imgs[2].closest('button')!)
    expect(onOpenImage).toHaveBeenCalledWith(
      'https://preview.redd.it/chart.png?width=800&s=1',
      'Benchmark chart'
    )

    // Non-Reddit URL remains a normal link
    expect(screen.getByRole('link', { name: 'https://example.com/page.png' })).toBeInTheDocument()

    // Broken image falls back to a clickable external link
    fireEvent.error(imgs[0])
    expect(await screen.findByRole('link', { name: previewUrl })).toBeInTheDocument()
  })

  it('updates rendered output cleanly when memoized MarkdownText and MarkdownExcerpt props change', () => {
    const onOpenExternal = vi.fn()
    const { rerender } = render(<MarkdownText text="**First**" onOpenExternal={onOpenExternal} />)
    expect(screen.getByText('First').tagName).toBe('STRONG')

    rerender(<MarkdownText text="*Second*" onOpenExternal={onOpenExternal} />)
    expect(screen.getByText('Second').tagName).toBe('EM')

    rerender(<MarkdownText text="   " onOpenExternal={onOpenExternal} />)
    expect(screen.queryByText('Second')).toBeNull()
  })
})
