import { describe, expect, test, tier } from 'claude-code/testing'

import { teamPromptFor } from '../hooks/submit'

tier('user')

const TASK = 'Build a login page with a JWT auth API and a users database table'
const typed = (text: string, extra = {}) => ({
  text,
  originKind: 'composer',
  hasCommand: false,
  ...extra,
})

describe('teamPromptFor', () => {
  test('gives a typed heavy coding prompt the team, with its estimate', () => {
    const team = teamPromptFor(typed(TASK), {})

    expect(team?.text).toBe(TASK)
    expect(team?.summary).toMatch(/^Orchestrator: 7 agents · ~\d+k tokens/)
    expect(team?.instructions).toContain('orchestrator:solutions-architect')
  })

  test('hands the team view the phases and the estimate it is set against', () => {
    const team = teamPromptFor(typed(TASK), {})

    expect(team?.phases.map(phase => phase.title)).toContain('Implement')
    expect(team?.estimate.low).toBeLessThan(team?.estimate.total ?? 0)
    expect(team?.estimate.total).toBeLessThan(team?.estimate.high ?? 0)
  })

  test('also serves the bridge and the SDK, which are the person\'s too', () => {
    expect(teamPromptFor(typed(TASK, { originKind: 'bridge' }), {})).toBeDefined()
    expect(teamPromptFor(typed(TASK, { originKind: 'sdk' }), {})).toBeDefined()
  })

  test('leaves a question and small talk alone', () => {
    expect(teamPromptFor(typed('How does the login API work?'), {})).toBeUndefined()
    expect(teamPromptFor(typed('thanks, that looks good'), {})).toBeUndefined()
  })

  test('leaves alone what the person did not type', () => {
    for (const originKind of ['plugin', 'peer', 'task-notification', 'scheduled-trigger']) {
      expect(teamPromptFor(typed(TASK, { originKind }), {})).toBeUndefined()
    }
    expect(teamPromptFor(typed(TASK, { hasCommand: true }), {})).toBeUndefined()
    expect(teamPromptFor(typed(TASK, { isMeta: true }), {})).toBeUndefined()
  })

  test('in manual mode, only a "team:" prompt gets the team', () => {
    expect(teamPromptFor(typed(TASK), { mode: 'manual' })).toBeUndefined()

    const team = teamPromptFor(typed(`team: ${TASK}`), { mode: 'manual' })

    expect(team?.text).toBe(TASK)
  })

  test('"team:" forces the team on a prompt the classifier would pass', () => {
    const team = teamPromptFor(typed('  TEAM: tidy the code'), {})

    expect(team?.text).toBe('tidy the code')
  })

  test('puts the engineers\' configured models in the estimate', () => {
    const team = teamPromptFor(typed(TASK), { frontendModel: 'glm-4.6' })

    expect(team?.instructions).toContain('| Frontend Engineer | glm-4.6 |')
    expect(team?.instructions).toContain('| Backend Engineer | sonnet |')
  })

  test('an empty "team:" prompt is left alone, not forced on nothing', () => {
    expect(teamPromptFor(typed('team:'), {})).toBeUndefined()
    expect(teamPromptFor(typed('TEAM:   '), {})).toBeUndefined()
    expect(teamPromptFor(typed('team:'), { mode: 'manual' })).toBeUndefined()
  })

  test('an automatic team runs only the agents a small fix needs', () => {
    const task = 'Fix the wrong total returned by the invoice api endpoint on the server'
    const team = teamPromptFor(typed(task), {})

    expect(team?.summary).toMatch(/^Orchestrator: 2 agents/)
    expect(team?.instructions).toContain('Not needed for this task, so do not run them')
    expect(team?.instructions).toContain('orchestrator:product-expert (')
    expect(team?.instructions).toContain('1. orchestrator:backend-engineer')
    expect(team?.phases.map(phase => phase.title)).toEqual(['Implement', 'QA'])
  })

  test('"team:" always runs every agent, even for a task that needs few', () => {
    const task = 'Fix the wrong total returned by the invoice api endpoint on the server'
    const team = teamPromptFor(typed(`team: ${task}`), {})

    expect(team?.summary).toMatch(/^Orchestrator: 7 agents/)
    expect(team?.instructions).toContain('orchestrator:frontend-engineer + orchestrator:backend-engineer')
    expect(team?.instructions).toContain('asked for the full team')
    expect(team?.instructions).not.toContain('Not needed for this task')
  })

  test('"team:" runs every agent in manual mode too', () => {
    const team = teamPromptFor(
      typed('team: Create a responsive dashboard page component with a settings form'),
      { mode: 'manual' },
    )

    expect(team?.summary).toMatch(/^Orchestrator: 7 agents/)
  })
})

describe('teamPromptFor: what the toast says', () => {
  test('names the agents a small task leaves out', () => {
    const team = teamPromptFor(
      typed('Fix the wrong total returned by the invoice api endpoint on the server'),
      {},
    )

    expect(team?.summary).toContain('left out:')
  })

  test('says nothing is left out for a forced team', () => {
    const team = teamPromptFor(typed('team: Fix the wrong total returned by the invoice api endpoint'), {})

    expect(team?.summary).toMatch(/^Orchestrator: 7 agents/)
    expect(team?.summary).not.toContain('left out')
  })
})
