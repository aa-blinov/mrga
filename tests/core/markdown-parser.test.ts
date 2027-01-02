import { describe, expect, it } from 'vitest'
import {
  extractFirstMarkdownPreviewImage,
  extractMarkdownExcerpt,
  isRedditPreviewImageUrl,
  parseMarkdownBlocks,
  parseTableAlignments,
  splitTableRow
} from '@core/markdown-parser'

describe('markdown-parser', () => {
  it('parses the exact compact Reddit benchmark table with inline code cells', () => {
    const md = [
      'After 1.2ish Billion tokens consumed',
      '|Session / Window|Context|Median TTFT|Pure Decode|Effective tok/s|',
      '|:-|:-|:-|:-|:-|',
      '|Running session (`12-30 08:00` baseline)|`129k`|`3.28s`|`61.3 tok/s`|`24.9`|',
      '|Running session (`12-31 02:00`, now)|`640k`|`18.93s`|`32.5 tok/s`|`15.3`|',
      '|Fresh test session (just now)|`15.4k`|`8.72s`|`30.0 tok/s`|`27.9`|'
    ].join('\n')

    const blocks = parseMarkdownBlocks(md)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toEqual({
      type: 'paragraph',
      lines: ['After 1.2ish Billion tokens consumed']
    })
    expect(blocks[1]).toEqual({
      type: 'table',
      headers: [
        'Session / Window',
        'Context',
        'Median TTFT',
        'Pure Decode',
        'Effective tok/s'
      ],
      alignments: ['left', 'left', 'left', 'left', 'left'],
      rows: [
        ['Running session (`12-30 08:00` baseline)', '`129k`', '`3.28s`', '`61.3 tok/s`', '`24.9`'],
        ['Running session (`12-31 02:00`, now)', '`640k`', '`18.93s`', '`32.5 tok/s`', '`15.3`'],
        ['Fresh test session (just now)', '`15.4k`', '`8.72s`', '`30.0 tok/s`', '`27.9`']
      ]
    })
  })

  it('handles table alignment, missing outer pipes, escaped pipes, and pipes inside code', () => {
    expect(parseTableAlignments('|:--|:-:|--:|---')).toEqual([
      'left',
      'center',
      'right',
      'left'
    ])
    expect(splitTableRow('A \\| B | `x|y` | C')).toEqual(['A | B', '`x|y`', 'C'])

    const md = ['Col 1 | Col 2 | Col 3', ':--- | :---: | ---:', 'a | `b|c` | 42'].join('\n')
    const blocks = parseMarkdownBlocks(md)
    expect(blocks).toEqual([
      {
        type: 'table',
        headers: ['Col 1', 'Col 2', 'Col 3'],
        alignments: ['left', 'center', 'right'],
        rows: [['a', '`b|c`', '42']]
      }
    ])
  })

  it('parses headings h1-h6, horizontal rules, fenced and indented code blocks', () => {
    const md = [
      '# H1',
      '###### H6',
      '---',
      '```ts',
      'const a = 1',
      '```',
      '~~~',
      'tilde block',
      '~~~',
      '',
      '    indented line 1',
      '',
      '    indented line 2',
      '***'
    ].join('\n')

    const blocks = parseMarkdownBlocks(md)
    expect(blocks).toEqual([
      { type: 'heading', level: 1, text: 'H1' },
      { type: 'heading', level: 6, text: 'H6' },
      { type: 'hr' },
      { type: 'code', lang: 'ts', content: 'const a = 1' },
      { type: 'code', lang: '', content: 'tilde block' },
      { type: 'code', lang: '', content: 'indented line 1\n\nindented line 2' },
      { type: 'hr' }
    ])
  })

  it('parses ordered, unordered, and nested lists plus blockquotes with nested blocks', () => {
    const md = [
      '3. Third item',
      '4. Fourth item',
      '  - Nested bullet A',
      '  - Nested bullet B',
      '',
      '> Quoted intro',
      '>',
      '> - Quote bullet',
      '> |K|V|',
      '> |:-|:-|',
      '> |x|1|'
    ].join('\n')

    const blocks = parseMarkdownBlocks(md)
    expect(blocks).toEqual([
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [
          { text: 'Third item' },
          {
            text: 'Fourth item',
            children: [
              {
                type: 'list',
                ordered: false,
                start: 1,
                items: [{ text: 'Nested bullet A' }, { text: 'Nested bullet B' }]
              }
            ]
          }
        ]
      },
      {
        type: 'blockquote',
        blocks: [
          { type: 'paragraph', lines: ['Quoted intro'] },
          {
            type: 'list',
            ordered: false,
            start: 1,
            items: [{ text: 'Quote bullet' }]
          },
          {
            type: 'table',
            headers: ['K', 'V'],
            alignments: ['left', 'left'],
            rows: [['x', '1']]
          }
        ]
      }
    ])
  })

  it('separates paragraphs from adjacent headings and lists without blank lines', () => {
    const md = ['Intro line', '## Section', '- Item one', '- Item two'].join('\n')
    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'paragraph', lines: ['Intro line'] },
      { type: 'heading', level: 2, text: 'Section' },
      {
        type: 'list',
        ordered: false,
        start: 1,
        items: [{ text: 'Item one' }, { text: 'Item two' }]
      }
    ])
  })

  it('extracts compact inline markdown excerpt across blocks and cleans zero-width spaces', () => {
    const md = [
      '## Overview',
      'I built **Meteocam**, an [open-source](https://example.com) app.&nbsp;\u200b',
      '',
      '> Quoted line',
      '- Bullet item',
      '```',
      'docker compose up',
      '```'
    ].join('\n')

    expect(extractMarkdownExcerpt(md)).toBe(
      'Overview I built **Meteocam**, an [open-source](https://example.com) app. Quoted line Bullet item `docker compose up`'
    )
    expect(extractMarkdownExcerpt('---')).toBe('')
  })

  it('recognizes Reddit preview image URLs, extracts first embedded image, and strips them from excerpts', () => {
    const previewUrl =
      'https://preview.redd.it/8d42exzi3zai1.png?width=1125&format=png&auto=webp&s=a37a4caf'
    expect(isRedditPreviewImageUrl(previewUrl)).toBe(true)
    expect(isRedditPreviewImageUrl('https://external-preview.redd.it/abc.png?auto=webp&amp;s=1')).toBe(true)
    expect(isRedditPreviewImageUrl('https://i.redd.it/photo.webp')).toBe(true)
    expect(isRedditPreviewImageUrl('https://preview.redd.it/clip.gif?format=mp4&s=1')).toBe(false)
    expect(isRedditPreviewImageUrl('https://preview.redd.it/clip.mp4')).toBe(false)
    expect(isRedditPreviewImageUrl('https://example.com/photo.png')).toBe(false)
    expect(isRedditPreviewImageUrl('javascript:alert(1)')).toBe(false)

    const selfText = [
      previewUrl,
      '',
      'The SubQ team is absolutely cracked! 418 tok/s is insane.'
    ].join('\n')
    expect(extractFirstMarkdownPreviewImage(selfText)).toBe(previewUrl)
    expect(extractFirstMarkdownPreviewImage(`\`\`\`\n${previewUrl}\n\`\`\``)).toBeNull()
    expect(extractMarkdownExcerpt(selfText)).toBe(
      'The SubQ team is absolutely cracked! 418 tok/s is insane.'
    )

    const captionedText = '[Chart caption](https://preview.redd.it/chart.png?width=960&amp;s=1)\nNotes'
    expect(extractFirstMarkdownPreviewImage(captionedText)).toBe(
      'https://preview.redd.it/chart.png?width=960&s=1'
    )
    expect(extractMarkdownExcerpt(captionedText)).toBe('Notes')
  })

  it('preserves trailing # in headings without space, escaped backslashes in tables, and plain [ in excerpts', () => {
    const blocks = parseMarkdownBlocks('# C#')
    expect(blocks).toEqual([{ type: 'heading', level: 1, text: 'C#' }])

    expect(splitTableRow('| a\\\\|b | \\`code\\` |')).toEqual(['a\\', 'b', '`code`'])

    const text = 'Alpha [1] ' + 'word '.repeat(20)
    const excerpt = extractMarkdownExcerpt(text, 40)
    expect(excerpt.startsWith('Alpha [1]')).toBe(true)
  })

  it('extracts and strips inline preview images with angle brackets or titles', () => {
    const md = 'Intro ![shot](<https://i.redd.it/sample123.png>) text'
    expect(extractFirstMarkdownPreviewImage(md)).toBe('https://i.redd.it/sample123.png')
    expect(extractMarkdownExcerpt(md)).toBe('Intro shot text')

    const titled = 'See ![pic](https://preview.redd.it/abc.png?width=640&s=1 "cap") end'
    expect(extractFirstMarkdownPreviewImage(titled)).toBe('https://preview.redd.it/abc.png?width=640&s=1')
    expect(extractMarkdownExcerpt(titled)).toBe('See pic end')
  })
})
