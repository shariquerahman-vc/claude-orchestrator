import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { MAX_ADDED_MODELS } from '../hooks/limits'
import {
  addedModelsOf,
  checkAdd,
  choicesFor,
  handTypedRefusal,
  optionKeyOf,
  optionsWithRows,
  roleOfOptionKey,
  rolesUsing,
  withoutModel,
} from '../hooks/models'
import { ROLES } from '../hooks/roles'

const FRONTEND = ROLES.find(role => role.key === 'frontend-engineer')!

describe('addedModelsOf: what the store holds', () => {
  test('keeps well-formed third-party ids, in order, once each', () => {
    expect(addedModelsOf(['glm-5.4', ' kimi-k3 ', 'glm-5.4'])).toEqual(['glm-5.4', 'kimi-k3'])
  })

  test('drops Claude models, malformed ids and values that are not strings', () => {
    expect(addedModelsOf(['opus', 'claude-sonnet-5-5', 'has space', 7, null, 'deepseek-v4'])).toEqual([
      'deepseek-v4',
    ])
  })

  test('is empty for anything that is not a list', () => {
    expect(addedModelsOf(undefined)).toEqual([])
    expect(addedModelsOf('glm-5.4')).toEqual([])
    expect(addedModelsOf({ 0: 'glm-5.4' })).toEqual([])
  })

  test('keeps no more than the cap', () => {
    const many = Array.from({ length: MAX_ADDED_MODELS + 5 }, (_, index) => `model-${index}`)

    expect(addedModelsOf(many)).toHaveLength(MAX_ADDED_MODELS)
  })
})

describe('checkAdd: a model id typed into the form', () => {
  test('adds a new third-party id, trimmed, at the end', () => {
    expect(checkAdd('  glm-5.4 ', ['kimi-k3'])).toEqual({ isValid: true, model: 'glm-5.4', added: ['kimi-k3', 'glm-5.4'] })
  })

  test('refuses an empty field', () => {
    expect(checkAdd('   ', [])).toEqual({ isValid: false, reason: 'Type a model id first.' })
  })

  test('refuses an id with characters a model id has not', () => {
    const check = checkAdd('glm 5.4', [])

    expect(check.isValid).toBe(false)
    expect(check.isValid ? '' : check.reason).toContain('is not a model id')
  })

  test('refuses a Claude model: it is picked from a role\'s list', () => {
    const check = checkAdd('Sonnet', [])

    expect(check.isValid ? '' : check.reason).toContain('is a Claude model')
  })

  test('refuses an id already added, whatever its case', () => {
    expect(checkAdd('GLM-5.4', ['glm-5.4'])).toEqual({ isValid: false, reason: 'glm-5.4 is already added.' })
  })

  test('refuses past the cap', () => {
    const full = Array.from({ length: MAX_ADDED_MODELS }, (_, index) => `model-${index}`)
    const check = checkAdd('glm-5.4', full)

    expect(check.isValid ? '' : check.reason).toContain('remove one first')
  })

  test('quotes a refused id without its control characters', () => {
    const check = checkAdd('glm\u001b[31m 5', [])

    expect(check.isValid ? '' : check.reason).not.toContain('\u001b')
  })

  test('cuts an over-long id in the reason it gives', () => {
    const check = checkAdd(`x${'y'.repeat(300)} z`, [])

    expect(check.isValid ? 0 : check.reason.length).toBeLessThan(160)
  })
})

describe('the role models the picker offers', () => {
  test('a role is offered the Claude models, then every added model', () => {
    expect(choicesFor('sonnet', ['glm-5.4']).map(option => option.value)).toEqual([
      'opus',
      'sonnet',
      'haiku',
      'glm-5.4',
    ])
  })

  test('a third-party option says so in its label', () => {
    expect(choicesFor('sonnet', ['glm-5.4']).find(option => option.value === 'glm-5.4')?.label).toBe(
      'glm-5.4 (third-party)',
    )
  })

  test('a role on a model not in the list keeps it as an option', () => {
    expect(choicesFor('kimi-k3', []).map(option => option.value)).toEqual(['opus', 'sonnet', 'haiku', 'kimi-k3'])
  })

  test('rolesUsing names the roles on a model', () => {
    const models = new Map([
      ['frontend-engineer', 'glm-5.4'],
      ['qa-engineer', 'glm-5.4'],
      ['cto', 'opus'],
    ])

    expect(rolesUsing('glm-5.4', models)).toEqual(['Frontend Engineer', 'QA Engineer'])
    expect(rolesUsing('kimi-k3', models)).toEqual([])
    expect(rolesUsing('GLM-5.4', models)).toEqual(['Frontend Engineer', 'QA Engineer'])
  })

  test('withoutModel takes one model out and keeps the rest in order', () => {
    expect(withoutModel(['a-1', 'b-2', 'c-3'], 'b-2')).toEqual(['a-1', 'c-3'])
  })
})

describe('a role\'s settings row', () => {
  test('is named <plugin>.<option>, and read back to its role', () => {
    expect(optionKeyOf(FRONTEND)).toBe('orchestrator.frontendModel')
    expect(roleOfOptionKey('orchestrator.frontendModel')?.key).toBe('frontend-engineer')
  })

  test('a row that is not a role model, or another plugin\'s, has no role', () => {
    expect(roleOfOptionKey('orchestrator.mode')).toBeUndefined()
    expect(roleOfOptionKey('other.frontendModel')).toBeUndefined()
  })

  test('optionsWithRows lays the settings rows over the options the module loaded with', () => {
    const rows = [
      { key: 'orchestrator.frontendModel', value: 'glm-5.4' },
      { key: 'theme', value: 'dark' },
      { key: 'other.qaModel', value: 'kimi-k3' },
    ]

    expect(optionsWithRows({ mode: 'auto', frontendModel: 'sonnet', qaModel: 'sonnet' }, rows)).toEqual({
      mode: 'auto',
      frontendModel: 'glm-5.4',
      qaModel: 'sonnet',
    })
  })
})

describe('handTypedRefusal: a role model typed into /config', () => {
  test('lets a Claude model through', () => {
    expect(handTypedRefusal('opus', [])).toBeUndefined()
    expect(handTypedRefusal('claude-opus-5-5', [])).toBeUndefined()
  })

  test('lets a third-party model that was added through the picker through', () => {
    expect(handTypedRefusal('glm-5.4', ['glm-5.4'])).toBeUndefined()
  })

  test('refuses a third-party model nobody added, and names the picker', () => {
    const refusal = handTypedRefusal('glm-5.4', [])

    expect(refusal).toContain('glm-5.4')
    expect(refusal).toContain('/orchestrate models')
  })

  test('leaves a malformed value to the default it falls back to', () => {
    expect(handTypedRefusal('', [])).toBeUndefined()
  })
})
