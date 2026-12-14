import { describe, expect, test, tier } from 'claude-code/testing'

import { ROLES, agentTypeOf, modelOf, rolesFor } from '../hooks/roles'

tier('user')

const role = (key: string) => {
  const found = ROLES.find(one => one.key === key)
  if (found === undefined) throw new Error(`no role ${key}`)
  return found
}

describe('roles', () => {
  test('defaults the architect to Sonnet and Product and CTO to Opus', () => {
    const options = { frontendModel: 'glm-4.6' }

    expect(modelOf(role('solutions-architect'), options)).toBe('sonnet')
    expect(modelOf(role('product-expert'), options)).toBe('opus')
    expect(modelOf(role('cto'), options)).toBe('opus')
  })

  test('lets the planning roles take another model', () => {
    const options = { productModel: 'sonnet', architectModel: 'opus', ctoModel: 'glm-4.6' }

    expect(modelOf(role('product-expert'), options)).toBe('sonnet')
    expect(modelOf(role('solutions-architect'), options)).toBe('opus')
    expect(modelOf(role('cto'), options)).toBe('glm-4.6')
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

  test('lets the engineers take a third-party model', () => {
    const options = { frontendModel: 'glm-4.6', backendModel: 'kimi-k2', qaModel: 'qwen3-coder' }

    expect(modelOf(role('frontend-engineer'), options)).toBe('glm-4.6')
    expect(modelOf(role('backend-engineer'), options)).toBe('kimi-k2')
    expect(modelOf(role('qa-engineer'), options)).toBe('qwen3-coder')
  })

  test('lets the code reviewer take an outside model, and gives it the tools to fix', () => {
    const reviewer = role('code-reviewer')

    expect(modelOf(reviewer, {})).toBe('sonnet')
    expect(modelOf(reviewer, { reviewerModel: 'glm-4.6' })).toBe('glm-4.6')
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

  test('drops the engineer a one-sided task does not need', () => {
    expect(rolesFor(['frontend']).map(one => one.key)).not.toContain('backend-engineer')
    expect(rolesFor(['backend']).map(one => one.key)).not.toContain('frontend-engineer')
    expect(rolesFor(['frontend', 'backend'])).toHaveLength(7)
    expect(rolesFor(['frontend']).map(one => one.key)).toContain('code-reviewer')
  })

  test('keeps the planning and review roles read-only', () => {
    for (const key of ['product-expert', 'solutions-architect', 'cto']) {
      expect(role(key).tools).not.toContain('Write')
      expect(role(key).tools).not.toContain('Bash')
    }
  })
})
