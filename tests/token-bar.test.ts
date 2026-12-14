import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { spendByRole, tokenBarOf } from '../hooks/token-bar'
import { sampleRun } from './fixtures/sample-run'

describe('spendByRole', () => {
  test('adds each role\'s agents up, in the order the board lists them', () => {
    expect(spendByRole(sampleRun).map(one => one.role)).toEqual([
      'product-expert', 'solutions-architect', 'cto', 'frontend-engineer', 'backend-engineer',
    ])
    expect(spendByRole(sampleRun)[1]?.tokens).toBe(41_000)
  })
})

describe('tokenBarOf', () => {
  test('sets the spend against the estimate, role by role', () => {
    const bar = tokenBarOf(sampleRun, 40)
    const filled = bar.segments.reduce((sum, one) => sum + one.cells, 0)

    expect(filled + bar.empty).toBe(40)
    expect(filled).toBe(20)
    expect(bar.segments[0]).toEqual({ role: 'product-expert', cells: 2 })
  })

  test('fills the bar, never past it, once the spend passes the estimate', () => {
    const over = { ...sampleRun, estimate: { total: 50_000, low: 30_000, high: 90_000 } }
    const bar = tokenBarOf(over, 20)

    expect(bar.segments.reduce((sum, one) => sum + one.cells, 0)).toBe(20)
    expect(bar.empty).toBe(0)
  })

  test('is all empty before any spend', () => {
    expect(tokenBarOf({ ...sampleRun, agents: [] }, 10)).toEqual({ segments: [], empty: 10 })
  })
})
