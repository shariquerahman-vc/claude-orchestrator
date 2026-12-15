import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { asciiOf, durationOf, fit, plainOf, widthOf } from '../hooks/format'

describe('durationOf', () => {
  test('writes seconds, minutes and hours', () => {
    expect(durationOf(0)).toBe('0s')
    expect(durationOf(48_000)).toBe('48s')
    expect(durationOf(72_000)).toBe('1m12s')
    expect(durationOf(3_720_000)).toBe('1h02m')
  })

  test('never goes below zero, and reads a missing time as zero', () => {
    expect(durationOf(-5_000)).toBe('0s')
    expect(durationOf(Number.NaN)).toBe('0s')
  })
})

describe('fit', () => {
  test('pads a short text and cuts a long one with an ellipsis', () => {
    expect(fit('ab', 4)).toBe('ab  ')
    expect(fit('abcdef', 4)).toBe('abc…')
    expect(fit('abcd', 4)).toBe('abcd')
  })

  test('gives nothing for no room', () => {
    expect(fit('abc', 0)).toBe('')
  })
})

describe('fit by terminal cells', () => {
  test('knows how many cells a character takes, by hard-coded cases', () => {
    for (const wide of ['设', '👍', '🚀', '✅', '❌', '⚡', '🪄', 'ａ']) {
      expect(widthOf(wide)).toBe(2)
    }
    for (const narrow of ['a', 'é', 'e\u0301', '✓', '…']) {
      expect(widthOf(narrow)).toBe(1)
    }
    expect(widthOf('\u200b')).toBe(0)
    expect(widthOf('设a')).toBe(3)
  })

  test('cuts wide text at a known place', () => {
    expect(fit('设设设', 5)).toBe('设设…')
    expect(fit('设设设', 4)).toBe('设… ')
    expect(fit('设设设', 6)).toBe('设设设')
  })

  test('counts a wide character as two cells and never splits one', () => {
    const cut = fit('设'.repeat(30), 21)

    expect(widthOf(cut)).toBe(21)
    expect(cut).toContain('…')
    expect(widthOf(fit('日本語のテキスト', 9))).toBe(9)
  })

  test('does not split an emoji surrogate pair', () => {
    for (const width of [6, 7, 8]) {
      const cut = fit('👍'.repeat(10), width)

      expect(cut).not.toMatch(/\p{Cs}/u)
      expect(widthOf(cut)).toBe(width)
    }
  })

  test('pads and cuts ASCII as before', () => {
    expect(fit('abc', 5)).toBe('abc  ')
    expect(fit('abcdef', 4)).toBe('abc…')
  })

  test('gives each symbol an ASCII stand-in', () => {
    expect(asciiOf('✓ Product › ● ○ ✗ ‖ ◆ ─ █░ ▁▄█ — …')).toBe('+ Product > * o x = # - #- _-# - .')
    expect(asciiOf('plain text')).toBe('plain text')
  })
})

describe('widthOf and fit: emoji and escapes', () => {
  test('counts the emoji a terminal draws two cells wide', () => {
    for (const emoji of ['✨', '❗', '⬛', '🀄', '❤️', '👍🏽', '👨‍👩‍👧']) {
      expect(widthOf(emoji)).toBe(2)
    }
  })

  test('never cuts an emoji sequence in the middle', () => {
    const cut = fit('👨‍👩‍👧 x', 3)

    expect(cut).not.toContain('\u200d…')
    expect(widthOf(cut)).toBe(3)
  })

  test('removes escape sequences and control characters, not text', () => {
    expect(plainOf('a\x1b[2Jb\x1b]0;pwned\x07c\rd\x00e\nf\tg')).toBe('abcde\nf\tg')
    expect(plainOf('plain ✓ text')).toBe('plain ✓ text')
  })
})

describe('widthOf, fit and plainOf: second review fixes', () => {
  test('counts a flag as two cells, however many', () => {
    expect(widthOf('🇺🇸')).toBe(2)
    expect(widthOf('🇺🇸🇬🇧🇫🇷')).toBe(6)
  })

  test('a variation selector widens a symbol, not a letter or a digit', () => {
    expect(widthOf('a\ufe0f')).toBe(1)
    expect(widthOf('1\ufe0f')).toBe(1)
    expect(widthOf('❤\ufe0f')).toBe(2)
  })

  test('does not let an unterminated OSC swallow the text after it', () => {
    const text = `\x1b]0;title ${'x'.repeat(5_000)}`

    expect(plainOf(text).length).toBeGreaterThan(4_000)
    expect(plainOf('\x1b]0;a title\x07kept')).toBe('kept')
  })

  test('removes bidi overrides and line separators, and keeps newlines', () => {
    expect(plainOf('a\u202eb\u2066c\u2028d\ne')).toBe('abcd\ne')
  })
})
