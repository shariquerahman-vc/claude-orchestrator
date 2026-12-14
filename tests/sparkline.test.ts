import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { sparkOf } from '../hooks/sparkline'

describe('sparkOf', () => {
  test('has no cells before two readings', () => {
    expect(sparkOf([], 8)).toBe('')
    expect(sparkOf([100], 8)).toBe('')
  })

  test('shows a steady spend as one level', () => {
    expect(sparkOf([0, 10, 20, 30], 8)).toBe('█'.repeat(3))
  })

  test('shows no growth as the lowest level', () => {
    expect(sparkOf([50, 50, 50], 8)).toBe('▁▁')
  })

  test('rises with the spend', () => {
    expect(sparkOf([0, 10, 30, 70, 150], 8)).toBe('▂▃▅█')
  })

  test('keeps the last cells that fit, scaled against those', () => {
    expect(sparkOf([0, 100, 101, 102, 105], 2)).toBe('▃█')
  })

  test('has no cells for no width', () => {
    expect(sparkOf([0, 10, 20], 0)).toBe('')
  })

  test('reads a reading that went down as no growth', () => {
    expect(sparkOf([100, 40, 90], 8)).toBe('▁█')
  })
})
