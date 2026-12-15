import { describe, expect, test, tier } from 'claude-code/testing'

import { isClaudeModel, routerWarningOf, unroutedModels } from '../hooks/routing'
import { modelsOf } from '../hooks/submit'

tier('user')

describe('isClaudeModel', () => {
  test('knows the aliases, Claude ids and cloud ids, with or without a context suffix', () => {
    for (const model of ['opus', 'Sonnet', 'haiku', 'fable', 'opus[1m]', 'claude-opus-5-5', 'us.anthropic.claude-sonnet-5-5', 'anthropic.claude-haiku-5-5']) {
      expect(isClaudeModel(model)).toBe(true)
    }
  })

  test('treats any other id as a third-party model', () => {
    for (const model of ['glm-5.4', 'kimi-k3', 'deepseek-v4-pro', 'MiniMax-M3', 'gpt-claude-ish']) {
      expect(isClaudeModel(model)).toBe(false)
    }
  })
})

describe('unroutedModels', () => {
  const models = modelsOf({ reviewerModel: 'glm-5.4', qaModel: 'glm-5.4', backendModel: 'kimi-k3' })

  test('groups the roles of each third-party model when no router is in front', () => {
    expect(unroutedModels(models, undefined)).toEqual([
      { model: 'kimi-k3', roles: ['Backend Engineer'] },
      { model: 'glm-5.4', roles: ['QA Engineer', 'Code Reviewer'] },
    ])
  })

  test('is empty when ANTHROPIC_BASE_URL is set, or every model is Claude', () => {
    expect(unroutedModels(models, 'http://127.0.0.1:8790')).toEqual([])
    expect(unroutedModels(modelsOf({}), undefined)).toEqual([])
    expect(unroutedModels(models, '  ')).toHaveLength(2)
  })

  test('counts only the roles a run uses, when given', () => {
    expect(unroutedModels(models, undefined, new Set(['backend-engineer', 'solutions-architect']))).toEqual([
      { model: 'kimi-k3', roles: ['Backend Engineer'] },
    ])
  })
})

describe('routerWarningOf', () => {
  test('names each model and role, and how to fix it', () => {
    const text = routerWarningOf([{ model: 'glm-5.4', roles: ['Code Reviewer'] }]) ?? ''

    expect(text).toContain('glm-5.4 (Code Reviewer) is a third-party model')
    expect(text).toContain('claude-models')
    expect(text).toContain('model-router setup')
    expect(text).toContain('that role fails and is run again on sonnet')
  })

  test('speaks of several models in the plural, and says nothing when there are none', () => {
    expect(routerWarningOf([
      { model: 'a-1', roles: ['QA Engineer'] },
      { model: 'b-2', roles: ['Backend Engineer'] },
    ])).toContain('are third-party models')
    expect(routerWarningOf([])).toBeUndefined()
  })
})
