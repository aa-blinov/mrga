import { describe, expect, it } from 'vitest'
import { resolveShortcutKey } from '@core/keyboard-layout'

describe('resolveShortcutKey', () => {
  it('maps physical event.code with Cyrillic event.key to QWERTY letters', () => {
    expect(resolveShortcutKey({ code: 'KeyK', key: 'л', shiftKey: false })).toBe('k')
    expect(resolveShortcutKey({ code: 'KeyR', key: 'к', shiftKey: false })).toBe('r')
    expect(resolveShortcutKey({ code: 'KeyF', key: 'а', shiftKey: false })).toBe('f')
    expect(resolveShortcutKey({ code: 'KeyB', key: 'и', shiftKey: false })).toBe('b')
    expect(resolveShortcutKey({ code: 'KeyJ', key: 'о', shiftKey: false })).toBe('j')
    expect(resolveShortcutKey({ code: 'KeyN', key: 'т', shiftKey: false })).toBe('n')
    expect(resolveShortcutKey({ code: 'KeyP', key: 'з', shiftKey: false })).toBe('p')
    expect(resolveShortcutKey({ code: 'KeyH', key: 'р', shiftKey: false })).toBe('h')
    expect(resolveShortcutKey({ code: 'KeyU', key: 'г', shiftKey: false })).toBe('u')
    expect(resolveShortcutKey({ code: 'KeyD', key: 'в', shiftKey: false })).toBe('d')
    expect(resolveShortcutKey({ code: 'KeyS', key: 'ы', shiftKey: false })).toBe('s')
    expect(resolveShortcutKey({ code: 'KeyO', key: 'щ', shiftKey: false })).toBe('o')
    expect(resolveShortcutKey({ code: 'KeyM', key: 'ь', shiftKey: false })).toBe('m')
    expect(resolveShortcutKey({ code: 'Backslash', key: 'ё', shiftKey: false })).toBe('\\')
    expect(resolveShortcutKey({ code: 'BracketLeft', key: 'х', shiftKey: false })).toBe('[')
    expect(resolveShortcutKey({ code: 'Slash', key: '.', shiftKey: false })).toBe('/')
    expect(resolveShortcutKey({ code: 'Slash', key: ',', shiftKey: true })).toBe('?')
  })

  it('preserves Russian Mac Shift+7 question mark and standard special keys', () => {
    expect(resolveShortcutKey({ code: 'Digit7', key: '?', shiftKey: true })).toBe('?')
    expect(resolveShortcutKey({ code: 'Escape', key: 'Escape', shiftKey: false })).toBe('Escape')
    expect(resolveShortcutKey({ code: 'Enter', key: 'Enter', shiftKey: false })).toBe('Enter')
    expect(resolveShortcutKey({ code: 'ArrowLeft', key: 'ArrowLeft', shiftKey: false })).toBe(
      'ArrowLeft'
    )
    expect(resolveShortcutKey({ code: 'ArrowRight', key: 'ArrowRight', shiftKey: false })).toBe(
      'ArrowRight'
    )
    expect(resolveShortcutKey({ code: 'Space', key: ' ', shiftKey: false })).toBe(' ')
    expect(resolveShortcutKey({ code: 'Equal', key: '+', shiftKey: true })).toBe('+')
    expect(resolveShortcutKey({ code: 'Minus', key: '-', shiftKey: false })).toBe('-')
    expect(resolveShortcutKey({ code: 'Digit0', key: '0', shiftKey: false })).toBe('0')
  })

  it('falls back to Cyrillic character mapping when event.code is empty', () => {
    expect(resolveShortcutKey({ code: '', key: 'к', shiftKey: false })).toBe('r')
    expect(resolveShortcutKey({ code: '', key: 'о', shiftKey: false })).toBe('j')
    expect(resolveShortcutKey({ code: '', key: 'л', shiftKey: false })).toBe('k')
    expect(resolveShortcutKey({ code: '', key: 'а', shiftKey: false })).toBe('f')
    expect(resolveShortcutKey({ code: '', key: 'ь', shiftKey: false })).toBe('m')
    expect(resolveShortcutKey({ code: '', key: 'х', shiftKey: false })).toBe('[')
    expect(resolveShortcutKey({ code: '', key: 'О', shiftKey: true })).toBe('j')
  })
})
