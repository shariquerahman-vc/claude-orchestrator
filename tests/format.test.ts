import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { durationOf, fit } from '../hooks/format'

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
