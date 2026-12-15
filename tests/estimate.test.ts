import { describe, expect, test, tier } from 'claude-code/testing'

import { estimate, tokensOfText } from '../hooks/estimate'
import { ROLES } from '../hooks/roles'

tier('user')

const MODELS = new Map(ROLES.map(role => [role.key as string, role.defaultModel]))

describe('estimate', () => {
  test('a medium full team costs about 340k tokens', () => {
    const result = estimate(ROLES, MODELS, 'medium', 0)

    expect(result.total).toBe(336_500)
    expect(result.rows).toHaveLength(7)
  })

  test('size scales every role', () => {
    const small = estimate(ROLES, MODELS, 'small', 0)
    const large = estimate(ROLES, MODELS, 'large', 0)

    expect(small.total).toBeLessThan(estimate(ROLES, MODELS, 'medium', 0).total)
    expect(large.total).toBeGreaterThan(750_000)
    expect(large.total).toBeLessThan(900_000)
  })

  test('the prompt is added to every role\'s input', () => {
    const base = estimate(ROLES, MODELS, 'medium', 0)
    const heavier = estimate(ROLES, MODELS, 'medium', 1_000)

    expect(heavier.total - base.total).toBe(7_000)
  })

  test('a team without one engineer costs less', () => {
    const noFrontend = ROLES.filter(role => role.area !== 'frontend')

    expect(estimate(noFrontend, MODELS, 'medium', 0).total).toBeLessThan(
      estimate(ROLES, MODELS, 'medium', 0).total,
    )
  })

  test('gives a range around the figure', () => {
    const { total, low, high } = estimate(ROLES, MODELS, 'medium', 0)

    expect(low).toBe(Math.round(total * 0.6))
    expect(high).toBe(Math.round(total * 1.8))
  })

  test('reports each role\'s model', () => {
    const rows = estimate(ROLES, MODELS, 'medium', 0).rows

    expect(rows.find(row => row.role.key === 'cto')?.model).toBe('opus')
    expect(rows.find(row => row.role.key === 'qa-engineer')?.model).toBe('sonnet')
  })

  test('counts a prompt as one token per four characters, rounded up', () => {
    expect(tokensOfText('abcde')).toBe(2)
    expect(tokensOfText('')).toBe(0)
  })
})

describe('estimate: the CTO\'s passes', () => {
  test('charges the CTO one pass, not two, when there is no design to review', () => {
    const models = new Map(ROLES.map(role => [role.key as string, role.defaultModel]))
    const cto = (roles: typeof ROLES) =>
      estimate(roles, models, 'medium', 0).rows.find(row => row.role.key === 'cto')?.totalTokens ?? 0
    const withDesign = cto(ROLES)
    const withoutDesign = cto(ROLES.filter(role => role.key !== 'solutions-architect'))

    expect(withDesign).toBe(34_000)
    expect(withoutDesign).toBe(17_000)
  })

  test('leaves every other role alone', () => {
    const models = new Map(ROLES.map(role => [role.key as string, role.defaultModel]))
    const qa = (roles: typeof ROLES) =>
      estimate(roles, models, 'medium', 0).rows.find(row => row.role.key === 'qa-engineer')?.totalTokens

    expect(qa(ROLES.filter(role => role.key !== 'solutions-architect'))).toBe(qa(ROLES))
  })
})
