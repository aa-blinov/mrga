import { describe, expect, it } from 'vitest'
import {
  detectScriptLanguage,
  joinTranslatedSegments,
  resolveTranslationPair,
  splitMarkdownForTranslation
} from '@core/translation'

describe('translation core helpers', () => {
  it('detects Russian vs English script ignoring code blocks and URLs', () => {
    expect(detectScriptLanguage('Hello world, how is your RTX 3060 working?')).toBe('en')
    expect(detectScriptLanguage('Привет, тестирую RTX 3060 и Docker на сервере')).toBe('ru')
    expect(
      detectScriptLanguage('```ts\nconst привет = "мир"\n```\nSimple English explanation here.')
    ).toBe('en')
    expect(detectScriptLanguage('Check https://example.com/path Запустил вчера')).toBe('ru')
  })

  it('resolves direction based on target language preference', () => {
    expect(resolveTranslationPair('Hello world', 'auto')).toEqual({
      from: 'en',
      to: 'ru',
      pair: 'en-ru'
    })
    expect(resolveTranslationPair('Привет мир', 'auto')).toEqual({
      from: 'ru',
      to: 'en',
      pair: 'ru-en'
    })
    expect(resolveTranslationPair('Привет мир', 'ru')).toEqual({
      from: 'ru',
      to: 'ru',
      pair: null,
      unchanged: true
    })
    expect(resolveTranslationPair('Hello world', 'en')).toEqual({
      from: 'en',
      to: 'en',
      pair: null,
      unchanged: true
    })
    expect(resolveTranslationPair('Hello world', 'ru')).toEqual({
      from: 'en',
      to: 'ru',
      pair: 'en-ru'
    })
    expect(resolveTranslationPair('Привет мир', 'en')).toEqual({
      from: 'ru',
      to: 'en',
      pair: 'ru-en'
    })
  })

  it('protects inline code, quotes, table separators, mentions, URLs, and indented code', () => {
    const md = [
      '> Quoted text with `inline_code` and r/rust plus u/alice.',
      '',
      '    const indented = 1;',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      'See https://example.com/foo. Thanks!'
    ].join('\n')

    const segments = splitMarkdownForTranslation(md, 200)
    const textChunks = segments.filter((s) => s.kind === 'text').map((s) => s.value)
    const joinedText = textChunks.join('|')
    expect(joinedText).not.toContain('inline_code')
    expect(joinedText).not.toContain('r/rust')
    expect(joinedText).not.toContain('u/alice')
    expect(joinedText).not.toContain('indented')
    expect(joinedText).not.toContain('---')
    expect(joinedText).not.toContain('https://example.com/foo')
    expect(textChunks.some((c) => c.includes('Quoted text'))).toBe(true)
    expect(textChunks.some((c) => c.includes('Thanks!'))).toBe(true)

    const rejoined = joinTranslatedSegments(segments, textChunks)
    expect(rejoined).toBe(md)
  })

  it('keeps links, images, balanced parentheses, and sentences intact via placeholders with safe fallback', () => {
    const md = [
      '[my post](/r/pics/comments/1abcde/title/)',
      '[Foo](https://en.wikipedia.org/wiki/Foo_(bar))',
      '![img](https://i.redd.it/x.png)',
      'u/bob said no.'
    ].join('\n')

    const segments = splitMarkdownForTranslation(md, 200)
    const textSegs = segments.filter((s) => s.kind === 'text')
    // Image line has no prose outside the image markdown, so it stays raw
    expect(textSegs.some((s) => s.value.includes('i.redd.it'))).toBe(false)
    // Link destinations are never exposed to the model
    const allText = textSegs.map((s) => s.value).join('\n')
    expect(allText).not.toContain('/r/pics/comments/1abcde')
    expect(allText).not.toContain('wikipedia.org')
    expect(allText).not.toContain('u/bob')
    // "u/bob said no." stays one intact sentence chunk
    expect(textSegs.some((s) => /^MTK\d+ said no\.$/.test(s.value))).toBe(true)

    const restored = joinTranslatedSegments(
      segments,
      textSegs.map((s) =>
        s.value
          .replace('my post', 'мой пост')
          .replace('said no.', 'сказал нет.')
      )
    )
    expect(restored).toContain('[мой пост](/r/pics/comments/1abcde/title/)')
    expect(restored).toContain('[Foo](https://en.wikipedia.org/wiki/Foo_(bar))')
    expect(restored).toContain('![img](https://i.redd.it/x.png)')
    expect(restored).toContain('u/bob сказал нет.')

    // Dropped or duplicated placeholder falls back cleanly to the original line
    const dropped = joinTranslatedSegments(
      segments,
      textSegs.map((s, idx) => (idx === 0 ? 'потеряно' : s.value))
    )
    expect(dropped).toContain('[my post](/r/pics/comments/1abcde/title/)')

    const duplicated = joinTranslatedSegments(
      segments,
      textSegs.map((s, idx) => (idx === 0 ? `${s.value} ${s.value}` : s.value))
    )
    expect(duplicated).toContain('[my post](/r/pics/comments/1abcde/title/)')
  })

  it('protects tilde fences, unclosed fences, and skips punctuation-only chunks', () => {
    const tildeMd = ['Before.', '~~~js', 'return total;', '~~~', 'After.'].join('\n')
    expect(detectScriptLanguage(['~~~js', 'привет мир', '~~~', 'English text'].join('\n'))).toBe('en')

    const tildeSegs = splitMarkdownForTranslation(tildeMd, 200)
    const tildeText = tildeSegs.filter((s) => s.kind === 'text').map((s) => s.value)
    expect(tildeText.join('|')).not.toContain('return total')
    expect(joinTranslatedSegments(tildeSegs, tildeText)).toBe(tildeMd)

    const unclosedMd = ['Intro.', '~~~', 'return secret;', 'still code'].join('\n')
    const unclosedSegs = splitMarkdownForTranslation(unclosedMd, 200)
    const unclosedText = unclosedSegs.filter((s) => s.kind === 'text').map((s) => s.value)
    expect(unclosedText).toEqual(['Intro.'])
    expect(joinTranslatedSegments(unclosedSegs, unclosedText)).toBe(unclosedMd)

    const punctSegs = splitMarkdownForTranslation('`foo` ) , !', 200)
    expect(punctSegs.filter((s) => s.kind === 'text')).toHaveLength(0)
    expect(joinTranslatedSegments(punctSegs, [])).toBe('`foo` ) , !')
  })

  it('preserves fenced code blocks and paragraph spacing while chunking long prose', () => {
    const md = [
      'First paragraph.',
      '',
      '```js',
      'const x = 1;',
      '```',
      '',
      'Sentence one. Sentence two. Sentence three. Sentence four.'
    ].join('\n')

    const segments = splitMarkdownForTranslation(md, 28)
    const textChunks = segments.filter((s) => s.kind === 'text').map((s) => s.value)
    expect(textChunks.every((c) => !c.includes('const x = 1'))).toBe(true)
    expect(textChunks.length).toBeGreaterThan(2)

    const rejoined = joinTranslatedSegments(
      segments,
      textChunks.map((c) => `[T:${c}]`)
    )
    expect(rejoined).toContain('```js\nconst x = 1;\n```')
    expect(rejoined).toContain('[T:First paragraph.]\n\n```js')
  })

  it('preserves multi-backtick inline code spans when splitting markdown for translation', () => {
    const input = 'Use ``const a = `b` `` to format.'
    const segments = splitMarkdownForTranslation(input)
    const textOnly = segments.filter((s) => s.kind === 'text').map((s) => s.value).join('')
    expect(textOnly).not.toContain('const a')
    expect(textOnly).toContain('Use ')
  })
})
