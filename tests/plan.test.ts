import { describe, expect, test, tier } from 'claude-code/testing'

import { actualsLine, teamStateOf, withTeam } from '../hooks/actuals'
import { classify } from '../hooks/classify'
import { estimate } from '../hooks/estimate'
import {
  PHASES,
  PHASE_NOTES,
  PHASE_TITLES,
  formatTokens,
  instructionsOf,
  phasesOf,
  summaryOf,
  tableOf,
} from '../hooks/plan'
import { ROLES } from '../hooks/roles'

tier('user')

const MODELS = new Map(ROLES.map(role => [role.key as string, role.defaultModel]))
const TASK = 'Build a login page with a JWT auth API and a users database table'

describe('plan', () => {
  test('formats tokens in thousands', () => {
    expect(formatTokens(800)).toBe('800')
    expect(formatTokens(12_400)).toBe('12k')
  })

  test('keeps counts under 1k exact and rounds from 1k to the nearest thousand', () => {
    expect(formatTokens(999)).toBe('999')
    expect(formatTokens(1_000)).toBe('1k')
    expect(formatTokens(1_499)).toBe('1k')
    expect(formatTokens(1_500)).toBe('2k')
  })

  test('summarises the team and the range on one line', () => {
    const line = summaryOf(estimate(ROLES, MODELS, 'medium', 0))

    expect(line).toBe('Orchestrator: 7 agents · ~337k tokens (202k–606k)')
  })

  test('tables every role and the total', () => {
    const table = tableOf(estimate(ROLES, MODELS, 'medium', 0))

    expect(table).toContain('| Solutions Architect | sonnet |')
    expect(table).toContain('| CTO | opus |')
    expect(table).toContain('| Code Reviewer | sonnet |')
    expect(table).toContain('**~337k**')
  })

  test('orders the phases and runs the engineers together', () => {
    const text = instructionsOf(classify(TASK), estimate(ROLES, MODELS, 'medium', 0))

    expect(text).toContain('1. orchestrator:product-expert')
    expect(text).toContain('4. orchestrator:frontend-engineer + orchestrator:backend-engineer')
    expect(text).toContain('6. orchestrator:code-reviewer')
    expect(text).toContain('7. orchestrator:cto')
    expect(text.indexOf('orchestrator:solutions-architect')).toBeLessThan(
      text.indexOf('orchestrator:qa-engineer'),
    )
  })

  test('tells the coordinator to pause the team on a usage limit', () => {
    const text = instructionsOf(classify(TASK), estimate(ROLES, MODELS, 'medium', 0))

    expect(text).toContain('usage or rate limit, the team is paused')
    expect(text).toContain('resume each paused agent')
  })

  test('leaves a missing engineer out of the phases', () => {
    const roles = ROLES.filter(role => role.area !== 'frontend')
    const text = instructionsOf(classify(TASK), estimate(roles, MODELS, 'medium', 0))

    expect(text).not.toContain('frontend-engineer')
    expect(text).toContain('4. orchestrator:backend-engineer')
  })

  test('never copies the prompt into the instructions', () => {
    const text = instructionsOf(classify(TASK), estimate(ROLES, MODELS, 'medium', 0))

    expect(text).not.toContain('JWT')
  })

  test('sums actual usage of this plugin\'s agents by role', () => {
    const usage = (input: number, output: number) => [
      { input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    ]
    const line = actualsLine([
      { id: 'a1', type: 'orchestrator:cto', usage: usage(20_000, 2_000) },
      { id: 'a2', type: 'orchestrator:cto', usage: usage(10_000, 1_000) },
      { id: 'a3', type: 'orchestrator:qa-engineer', usage: usage(40_000, 5_000) },
      { id: 'a4', type: 'Explore', usage: usage(99_000, 1_000) },
    ])

    expect(line).toBe('Orchestrator actual: ~78k tokens (cto 33k, qa-engineer 45k)')
  })

  test('has no actuals line when no team agent ran', () => {
    expect(actualsLine([{ id: 'a5', type: 'Explore' }])).toBeUndefined()
    expect(actualsLine([])).toBeUndefined()
  })

  test('the team is busy while any of its agents runs or waits', () => {
    expect(teamStateOf([])).toBe('none')
    expect(teamStateOf([{ id: 'a6', type: 'Explore', status: 'running' }])).toBe('none')
    expect(
      teamStateOf([
        { id: 'a7', type: 'orchestrator:cto', status: 'completed' },
        { id: 'a8', type: 'orchestrator:qa-engineer', status: 'running' },
      ]),
    ).toBe('busy')
    expect(teamStateOf([{ id: 'a9', type: 'orchestrator:cto', status: 'waiting' }])).toBe('busy')
  })

  test('the team is done once every agent has ended', () => {
    expect(
      teamStateOf([
        { id: 'a10', type: 'orchestrator:cto', status: 'completed' },
        { id: 'a11', type: 'orchestrator:qa-engineer', status: 'failed' },
        { id: 'a12', type: 'orchestrator:product-expert', status: 'killed' },
      ]),
    ).toBe('done')
  })

  test('keeps an agent\'s usage after it leaves the list', () => {
    const usage = [
      { input_tokens: 9_000, output_tokens: 1_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    ]
    const seen = withTeam(new Map(), [
      { id: 'p1', type: 'orchestrator:product-expert', status: 'completed', usage },
      { id: 'x1', type: 'Explore', usage },
    ])
    const later = withTeam(seen, [
      { id: 'a1', type: 'orchestrator:solutions-architect', status: 'completed', usage },
    ])

    expect([...later.keys()]).toEqual(['p1', 'a1'])
    expect(actualsLine([...later.values()])).toBe(
      'Orchestrator actual: ~20k tokens (product-expert 10k, solutions-architect 10k)',
    )
  })

  test('a later reading of the same agent replaces the earlier one', () => {
    const one = (output: number) => [
      { input_tokens: 0, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    ]
    const first = withTeam(new Map(), [{ id: 'p1', type: 'orchestrator:cto', usage: one(1_000) }])
    const second = withTeam(first, [{ id: 'p1', type: 'orchestrator:cto', usage: one(5_000) }])

    expect(actualsLine([...second.values()])).toBe('Orchestrator actual: ~5k tokens (cto 5k)')
    expect(first.get('p1')?.usage?.[0]?.output_tokens).toBe(1_000)
  })

  test('leaves an earlier run\'s agents out of the ledger', () => {
    const usage = [
      { input_tokens: 5_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    ]
    const ledger = withTeam(
      new Map(),
      [
        { id: 'old', type: 'orchestrator:cto', status: 'completed', usage },
        { id: 'new', type: 'orchestrator:qa-engineer', status: 'completed', usage },
      ],
      new Set(['old']),
    )

    expect([...ledger.keys()]).toEqual(['new'])
  })
})

describe('phasesOf', () => {
  test('has a title and a note for each of the seven phases', () => {
    expect(PHASE_TITLES).toHaveLength(PHASES.length)
    expect(PHASE_NOTES).toHaveLength(PHASES.length)
  })

  test('lists all seven phases for the full team, the code review before the sign-off', () => {
    const phases = phasesOf(estimate(ROLES, MODELS, 'medium', 0))

    expect(phases.map(phase => phase.number)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(phases.map(phase => phase.title)).toEqual([
      'Product', 'Architect', 'CTO review', 'Implement', 'QA', 'Code review', 'Sign-off',
    ])
    expect(phases[5]?.roles).toEqual(['code-reviewer'])
    expect(phases[3]?.roles).toEqual(['frontend-engineer', 'backend-engineer'])
  })

  test('drops the engineer a one-sided task does not need, and keeps the phase', () => {
    const phases = phasesOf(estimate(ROLES.filter(role => role.area !== 'frontend'), MODELS, 'medium', 0))

    expect(phases[3]?.roles).toEqual(['backend-engineer'])
  })

  test('skips the CTO design review when there is no architect, and numbers the rest in order', () => {
    const roles = ROLES.filter(role => role.key !== 'solutions-architect')
    const planned = estimate(roles, MODELS, 'medium', 0)

    expect(phasesOf(planned).map(phase => phase.title)).toEqual([
      'Product', 'Implement', 'QA', 'Code review', 'Sign-off',
    ])
    expect(instructionsOf(classify(TASK), planned)).toContain('2. orchestrator:frontend-engineer')
  })

  test('names the roles left out so the coordinator does not add them back', () => {
    const roles = ROLES.filter(role => role.key !== 'product-expert')
    const text = instructionsOf(classify(TASK), estimate(roles, MODELS, 'medium', 0), {
      skipped: [{ role: ROLES[0]!, reason: 'the behaviour is already specified' }],
    })

    expect(text).toContain('do not run them: orchestrator:product-expert (the behaviour is already specified)')
  })
})

describe('plan: left-out phases', () => {
  test('writes millions, not four- or five-digit counts of thousands', () => {
    expect(formatTokens(999_499)).toBe('999k')
    expect(formatTokens(999_500)).toBe('1.0M')
    expect(formatTokens(999_999)).toBe('1.0M')
    expect(formatTokens(1_250_000)).toBe('1.3M')
    expect(formatTokens(10_000_000)).toBe('10.0M')
  })

  test('words the QA, implement and sign-off phases for a team with no Product Expert or Architect', () => {
    const roles = ROLES.filter(role => role.key !== 'product-expert' && role.key !== 'solutions-architect')
    const text = instructionsOf(classify(TASK), estimate(roles, MODELS, 'medium', 0))

    expect(text).toContain('implement what the person asked for')
    expect(text).toContain('state the acceptance criteria in the brief')
    expect(text).toContain("sign off the finished work against the person's request")
    expect(text).not.toContain('against the contracts')
  })
})

describe('summaryOf: what was left out', () => {
  test('names the roles it left out, and nothing when none', () => {
    const rows = estimate(ROLES, MODELS, 'medium', 0)
    const skipped = [{ role: ROLES[0]!, reason: 'no' }]

    expect(summaryOf(rows, skipped)).toContain(`left out: ${ROLES[0]!.title}`)
    expect(summaryOf(rows)).not.toContain('left out')
  })
})

describe('summaryOf: wording', () => {
  test('says "1 agent", and counts the roles left out past three', () => {
    const one = estimate([ROLES[3]!], MODELS, 'small', 0)
    const six = ROLES.slice(0, 6).map(role => ({ role, reason: 'no' }))

    expect(summaryOf(one)).toMatch(/^Orchestrator: 1 agent · /)
    expect(summaryOf(one, six)).toContain('left out: 6 roles')
    expect(summaryOf(one, six).length).toBeLessThan(90)
  })
})
