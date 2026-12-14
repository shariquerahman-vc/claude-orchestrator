import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { DEFAULT_LOOK, isAsciiOf, isColorlessOf, paletteFor, schemeOf } from '../hooks/palette'

describe('paletteFor', () => {
  test('paints states with theme keys and roles with the dark set', () => {
    const palette = paletteFor(DEFAULT_LOOK)

    expect(palette.done).toBe('success')
    expect(palette.needs).toBe('permission')
    expect(palette.roles['backend-engineer']).toBe('#FF9B6A')
    expect(palette.maestro).toBe('#FF7AC6')
  })

  test('takes the deep shades on a light terminal', () => {
    const palette = paletteFor({ ...DEFAULT_LOOK, scheme: 'light' })

    expect(palette.roles['backend-engineer']).toBe('#B44A12')
    expect(palette.maestro).toBe('#B3227A')
  })

  test('paints nothing under NO_COLOR', () => {
    const palette = paletteFor({ ...DEFAULT_LOOK, isColorless: true })

    expect(palette.done).toBeUndefined()
    expect(palette.maestro).toBeUndefined()
    expect(palette.roles['cto']).toBeUndefined()
  })
})

describe('schemeOf', () => {
  test('follows a theme setting that names light or dark', () => {
    expect(schemeOf('light-daltonized', undefined)).toBe('light')
    expect(schemeOf('dark', '0;15')).toBe('dark')
  })

  test('reads COLORFGBG when the setting names neither', () => {
    expect(schemeOf(undefined, '0;15')).toBe('light')
    expect(schemeOf(undefined, '0;default;7')).toBe('light')
    expect(schemeOf(undefined, '15;0')).toBe('dark')
  })

  test('is dark when nothing says otherwise', () => {
    expect(schemeOf(undefined, undefined)).toBe('dark')
    expect(schemeOf(42, '')).toBe('dark')
  })
})

describe('environment', () => {
  test('NO_COLOR counts only when set to something', () => {
    expect(isColorlessOf('1')).toBe(true)
    expect(isColorlessOf('')).toBe(false)
    expect(isColorlessOf(undefined)).toBe(false)
  })

  test('a locale that is not UTF-8 asks for ASCII, an unknown one does not', () => {
    expect(isAsciiOf('C')).toBe(true)
    expect(isAsciiOf('en_US.ISO-8859-1')).toBe(true)
    expect(isAsciiOf('en_US.UTF-8')).toBe(false)
    expect(isAsciiOf('en_US.utf8')).toBe(false)
    expect(isAsciiOf(undefined)).toBe(false)
  })
})
