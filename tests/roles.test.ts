import { describe, expect, test, tier } from 'claude-code/testing'

import { ROLES, agentTypeOf, modelOf } from '../hooks/roles'

tier('user')

const role = (key: string) => {
  const found = ROLES.find(one => one.key === key)
  if (found === undefined) throw new Error(`no role ${key}`)
  return found
}

describe('roles', () => {
  test('defaults the architect to Sonnet and Product and CTO to Opus', () => {
    const options = { frontendModel: 'opus' }

    expect(modelOf(role('solutions-architect'), options)).toBe('sonnet')
    expect(modelOf(role('product-expert'), options)).toBe('opus')
    expect(modelOf(role('cto'), options)).toBe('opus')
  })

  test('lets the planning roles take another model', () => {
    const options = { productModel: 'sonnet', architectModel: 'opus', ctoModel: 'haiku' }

    expect(modelOf(role('product-expert'), options)).toBe('sonnet')
    expect(modelOf(role('solutions-architect'), options)).toBe('opus')
    expect(modelOf(role('cto'), options)).toBe('haiku')
  })

  test('falls back to a planning role\'s own default for a malformed model', () => {
    expect(modelOf(role('cto'), { ctoModel: 'bad model' })).toBe('opus')
    expect(modelOf(role('solutions-architect'), { architectModel: '' })).toBe('sonnet')
  })

  test('gives every role its own model option', () => {
    const options = ROLES.map(one => one.modelOption)

    expect(options.every(option => option !== undefined)).toBe(true)
    expect(new Set(options).size).toBe(ROLES.length)
  })

  test('lets the engineers take another Claude model, by alias or id', () => {
    const options = { frontendModel: 'opus', backendModel: 'claude-sonnet-5-5', qaModel: 'Haiku' }

    expect(modelOf(role('frontend-engineer'), options)).toBe('opus')
    expect(modelOf(role('backend-engineer'), options)).toBe('claude-sonnet-5-5')
    expect(modelOf(role('qa-engineer'), options)).toBe('Haiku')
  })

  test('falls back to the role\'s default for a model that is not Claude\'s', () => {
    const options = { frontendModel: 'glm-4.6', backendModel: 'kimi-k2', ctoModel: 'nvidia/nemotron-3-ultra-550b-a55b' }

    expect(modelOf(role('frontend-engineer'), options)).toBe('sonnet')
    expect(modelOf(role('backend-engineer'), options)).toBe('sonnet')
    expect(modelOf(role('cto'), options)).toBe('opus')
  })

  test('lets the code reviewer take another model, and gives it the tools to fix', () => {
    const reviewer = role('code-reviewer')

    expect(modelOf(reviewer, {})).toBe('sonnet')
    expect(modelOf(reviewer, { reviewerModel: 'opus' })).toBe('opus')
    expect(reviewer.tools).toContain('Edit')
    expect(reviewer.tools).toContain('Bash')
    expect(reviewer.area).toBeUndefined()
  })

  test('falls back to Sonnet for a malformed or missing model', () => {
    expect(modelOf(role('frontend-engineer'), {})).toBe('sonnet')
    expect(modelOf(role('frontend-engineer'), { frontendModel: 'bad model; rm -rf' })).toBe('sonnet')
    expect(modelOf(role('frontend-engineer'), { frontendModel: '' })).toBe('sonnet')
    expect(modelOf(role('frontend-engineer'), { frontendModel: 42 })).toBe('sonnet')
  })

  test('names agents <plugin>:<role>', () => {
    expect(agentTypeOf(role('cto'))).toBe('orchestrator:cto')
  })

  test('keeps the planning and review roles read-only', () => {
    for (const key of ['product-expert', 'solutions-architect', 'cto']) {
      expect(role(key).tools).not.toContain('Write')
      expect(role(key).tools).not.toContain('Bash')
    }
  })
})
