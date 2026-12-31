const CYRILLIC_TO_QWERTY: Record<string, string> = {
  й: 'q',
  ц: 'w',
  у: 'e',
  к: 'r',
  е: 't',
  н: 'y',
  г: 'u',
  ш: 'i',
  щ: 'o',
  з: 'p',
  х: '[',
  ъ: ']',
  ф: 'a',
  ы: 's',
  в: 'd',
  а: 'f',
  п: 'g',
  р: 'h',
  о: 'j',
  л: 'k',
  д: 'l',
  ж: ';',
  э: "'",
  я: 'z',
  ч: 'x',
  с: 'c',
  м: 'v',
  и: 'b',
  т: 'n',
  ь: 'm',
  б: ',',
  ю: '.',
  ё: '`'
}

const PRESERVED_SPECIAL_KEYS = new Set([
  'Escape',
  'Enter',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Tab'
])

/**
 * Normalizes a KeyboardEvent key to its QWERTY equivalent so shortcuts work
 * identically in English and Russian keyboard layouts.
 */
export function resolveShortcutKey(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>
): string {
  const { key, code, shiftKey } = event

  // Check literal question mark / slash first so Russian Mac Shift+7 -> '?' works.
  if (key === '?' || key === '/') return key
  if (PRESERVED_SPECIAL_KEYS.has(key)) return key
  if (key === '+') return '+'

  if (code) {
    if (code.length === 4 && code.startsWith('Key')) {
      return code[3].toLowerCase()
    }
    if (code.length === 6 && code.startsWith('Digit')) {
      return code[5]
    }
    if (code === 'Slash') return shiftKey ? '?' : '/'
    if (code === 'Backslash') return '\\'
    if (code === 'BracketLeft') return '['
    if (code === 'BracketRight') return ']'
    if (code === 'Equal') return shiftKey ? '+' : '='
    if (code === 'NumpadAdd') return '+'
    if (code === 'Minus' || code === 'NumpadSubtract') return '-'
    if (code === 'Numpad0') return '0'
    if (code === 'Space') return ' '
  }

  const lower = key.toLowerCase()
  if (Object.prototype.hasOwnProperty.call(CYRILLIC_TO_QWERTY, lower)) {
    return CYRILLIC_TO_QWERTY[lower]
  }
  return lower
}
