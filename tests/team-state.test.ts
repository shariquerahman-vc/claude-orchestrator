import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import type { TeamPhase, TeamRun } from '../types'
import {
  currentPhaseOf,
  isRunActive,
  orderedAgents,
  phaseStatesOf,
  roleOf,
  startRun,
  statusLineOf,
  isNeeding,
  isPlanDone,
  isReopenedBy,
  isWorking,
  limitOf,
  tokensOf,
  upcomingOf,
  withEnd,
  withNeeds,
  withoutNeeds,
  withReopen,
  withReport,
  withSnapshot,
  withSpawn,
} from '../hooks/team-state'

const PHASES: readonly TeamPhase[] = [
  { title: 'Product', roles: ['product-expert'] },
  { title: 'Architect', roles: ['solutions-architect'] },
  { title: 'CTO review', roles: ['cto'] },
  { title: 'Implement', roles: ['frontend-engineer', 'backend-engineer'] },
  { title: 'QA', roles: ['qa-engineer'] },
  { title: 'Sign-off', roles: ['cto'] },
]
const ESTIMATE = { total: 289_000, low: 173_000, high: 520_000 }

const fresh = (): TeamRun => startRun(1_000, PHASES, ESTIMATE)

function spawn(run: TeamRun, id: string, role: string, now = 2_000): TeamRun {
  return withSpawn(run, { id, type: `orchestrator:${role}`, model: 'sonnet', brief: `brief ${id}`, now })
}

function done(run: TeamRun, id: string, text = 'ok'): TeamRun {
  return withReport(run, { id, status: 'completed', text, now: 9_000 })
}

describe('roleOf', () => {
  test('reads the role of a team agent type only', () => {
    expect(roleOf('orchestrator:cto')).toBe('cto')
    expect(roleOf('general-purpose')).toBeUndefined()
  })
})

describe('withSpawn', () => {
  test('puts each role in its phase, the CTO first in the review', () => {
    let run = fresh()
    run = spawn(run, 'a', 'product-expert')
    run = spawn(run, 'b', 'solutions-architect')
    run = spawn(run, 'c', 'cto')
    run = spawn(run, 'd', 'frontend-engineer')
    run = spawn(run, 'e', 'backend-engineer')
    run = spawn(run, 'f', 'qa-engineer')
    run = spawn(run, 'g', 'cto')

    expect(run.agents.map(agent => agent.phase)).toEqual([0, 1, 2, 3, 3, 4, 5])
  })

  test('keeps a retry in its phase and a second review in the review', () => {
    let run = fresh()
    run = spawn(run, 'a', 'solutions-architect')
    run = spawn(run, 'b', 'cto')
    run = spawn(run, 'c', 'solutions-architect')
    run = spawn(run, 'd', 'cto')

    expect(run.agents.map(agent => agent.phase)).toEqual([1, 2, 1, 2])
  })

  test('ignores agents that are not the team and agents already seen', () => {
    const run = spawn(fresh(), 'a', 'cto')

    expect(withSpawn(run, { id: 'x', type: 'Explore', model: 'haiku', brief: '', now: 1 })).toBe(run)
    expect(spawn(run, 'a', 'cto')).toBe(run)
  })

  test('keeps a cut brief and does not change the run it was given', () => {
    const before = fresh()
    const after = withSpawn(before, {
      id: 'a',
      type: 'orchestrator:cto',
      model: 'opus',
      brief: 'x'.repeat(10_000),
      now: 5,
    })

    expect(before.agents).toEqual([])
    expect(after.agents[0]?.brief.length).toBe(4_000)
    expect(after.agents[0]?.status).toBe('running')
  })

  test('puts a role the phases leave out in the phase the run has reached', () => {
    const run = spawn(spawn(fresh(), 'a', 'product-expert'), 'b', 'security-guru')

    expect(run.agents[1]?.phase).toBe(0)
  })
})

describe('withReport', () => {
  test('sets the status, the end and the cut report of one agent', () => {
    const run = spawn(spawn(fresh(), 'a', 'cto'), 'b', 'qa-engineer')
    const after = withReport(run, { id: 'a', status: 'failed', text: 'y'.repeat(9_000), now: 7_000 })

    expect(after.agents[0]).toMatchObject({ status: 'failed', endedAt: 7_000 })
    expect(after.agents[0]?.report?.length).toBe(8_000)
    expect(after.agents[1]?.status).toBe('running')
    expect(run.agents[0]?.report).toBeUndefined()
  })

  test('reads stopped as killed and leaves an unknown agent alone', () => {
    const run = spawn(fresh(), 'a', 'cto')

    expect(withReport(run, { id: 'a', status: 'stopped', text: '', now: 1 }).agents[0]?.status).toBe('killed')
    expect(withReport(run, { id: 'zzz', status: 'completed', text: '', now: 1 }).agents).toEqual(run.agents)
  })
})

describe('withSnapshot', () => {
  test('takes status, label and tokens from the list, and stamps an agent that ended', () => {
    const run = spawn(spawn(fresh(), 'a', 'cto'), 'b', 'qa-engineer')
    const after = withSnapshot(
      run,
      [
        { id: 'a', status: 'completed', label: 'reviewed', tokenCount: 900, tokenSamples: [0, 500, 900] },
        { id: 'b', status: 'running', tokenCount: 10 },
      ],
      4_000,
    )

    expect(after.agents[0]).toMatchObject({
      status: 'completed',
      label: 'reviewed',
      tokens: 900,
      samples: [0, 500, 900],
      endedAt: 4_000,
    })
    expect(after.agents[1]).toMatchObject({ status: 'running', tokens: 10, endedAt: undefined })
  })

  test('does not undo a report with a list read before it', () => {
    const run = done(spawn(fresh(), 'a', 'cto'), 'a')
    const after = withSnapshot(run, [{ id: 'a', status: 'running', tokenCount: 70 }], 20_000)

    expect(after.agents[0]).toMatchObject({ status: 'completed', endedAt: 9_000, tokens: 70 })
  })

  test('counts an agent\'s usage, as the actuals line does, over the engine\'s context count', () => {
    const usage = [
      { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 300, cache_creation_input_tokens: 80 },
      { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    ]
    const run = withSnapshot(
      spawn(fresh(), 'a', 'cto'),
      [{ id: 'a', status: 'running', tokenCount: 90, usage }],
      3_000,
    )

    expect(run.agents[0]?.tokens).toBe(515)
  })

  test('keeps an ended agent\'s reported status when the list says idle, and clears the end when it works again', () => {
    const failed = withReport(spawn(fresh(), 'a', 'cto'), { id: 'a', status: 'failed', text: '', now: 5_000 })
    expect(withSnapshot(failed, [{ id: 'a', status: 'idle' }], 6_000).agents[0]).toMatchObject({
      status: 'failed',
      endedAt: 5_000,
    })

    const idle = withSnapshot(spawn(fresh(), 'b', 'cto'), [{ id: 'b', status: 'idle' }], 6_000)
    expect(idle.agents[0]?.endedAt).toBeUndefined()

    const again = withSnapshot(
      { ...idle, agents: idle.agents.map(agent => ({ ...agent, endedAt: 6_000 })) },
      [{ id: 'b', status: 'running' }],
      7_000,
    )
    expect(again.agents[0]?.endedAt).toBeUndefined()
  })

  test('does not change the run it was given', () => {
    const run = Object.freeze({
      ...spawn(fresh(), 'a', 'cto'),
      agents: Object.freeze(spawn(fresh(), 'a', 'cto').agents.map(agent => Object.freeze(agent))),
    }) as TeamRun

    expect(() => withReport(run, { id: 'a', status: 'completed', text: 't', now: 1 })).not.toThrow()
    expect(() => withSnapshot(run, [{ id: 'a', status: 'running', tokenCount: 5 }], 1)).not.toThrow()
    expect(() => withEnd(run, 1)).not.toThrow()
  })

  test('keeps what was last seen of an agent that left the list', () => {
    const run = withSnapshot(
      spawn(fresh(), 'a', 'cto'),
      [{ id: 'a', status: 'running', tokenCount: 50, label: 'thinking' }],
      3_000,
    )

    expect(withSnapshot(run, [], 6_000).agents).toEqual(run.agents)
  })
})

describe('withEnd', () => {
  test('ends the run and shows an agent never seen to finish as stopped', () => {
    const run = done(spawn(spawn(fresh(), 'a', 'cto'), 'b', 'qa-engineer'), 'a')
    const after = withEnd(run, 10_000)

    expect(after.endedAt).toBe(10_000)
    expect(after.agents.map(agent => agent.status)).toEqual(['completed', 'killed'])
    expect(isRunActive(after)).toBe(false)
    expect(isRunActive(run)).toBe(true)
    expect(isRunActive(null)).toBe(false)
  })
})

describe('phases', () => {
  test('reads pending, active, done and failed', () => {
    let run = fresh()
    run = done(spawn(run, 'a', 'product-expert'), 'a')
    run = withReport(spawn(run, 'b', 'solutions-architect'), { id: 'b', status: 'failed', text: '', now: 1 })
    run = spawn(run, 'c', 'cto')

    expect(phaseStatesOf(run)).toEqual(['done', 'failed', 'active', 'pending', 'pending', 'pending'])
    expect(currentPhaseOf(run)).toBe(2)
  })

  test('is not done while a parallel role has not started, until the run ends', () => {
    const run = done(spawn(fresh(), 'a', 'frontend-engineer'), 'a')

    expect(phaseStatesOf(run)[3]).toBe('active')
    expect(phaseStatesOf(withEnd(run, 1))[3]).toBe('done')
  })

  test('is done again when a retry succeeds after a failure', () => {
    let run = withReport(spawn(fresh(), 'a', 'product-expert'), { id: 'a', status: 'failed', text: '', now: 1 })
    expect(phaseStatesOf(run)[0]).toBe('failed')

    run = done(spawn(run, 'b', 'product-expert'), 'b')
    expect(phaseStatesOf(run)[0]).toBe('done')
  })

  test('has the first phase current before any agent, and the last after all', () => {
    expect(currentPhaseOf(fresh())).toBe(0)

    const all = PHASES.flatMap(phase => phase.roles).reduce(
      (run, role, index) => done(spawn(run, `id${index}`, role), `id${index}`),
      fresh(),
    )

    expect(currentPhaseOf(withEnd(all, 1))).toBe(5)
  })

  test('lists agents by phase, then by start', () => {
    let run = fresh()
    run = spawn(run, 'late', 'backend-engineer', 5_000)
    run = spawn(run, 'early', 'frontend-engineer', 3_000)
    run = spawn(run, 'first', 'product-expert', 9_000)

    expect(orderedAgents(run).map(agent => agent.id)).toEqual(['first', 'early', 'late'])
  })
})

describe('statusLineOf', () => {
  test('shows the phase, who runs and the spend while the run goes', () => {
    let run = fresh()
    run = done(spawn(run, 'a', 'product-expert'), 'a')
    run = spawn(spawn(run, 'b', 'frontend-engineer'), 'c', 'backend-engineer')
    run = withSnapshot(run, [{ id: 'b', status: 'running', tokenCount: 90_000 }, { id: 'c', status: 'running', tokenCount: 53_000 }], 1)

    expect(tokensOf(run)).toBe(143_000)
    expect(statusLineOf(run)).toBe('Orchestrator · phase 4/6 · 2 running · 143k tok')
  })

  test('shows the totals and failures once the run ended', () => {
    let run = withReport(spawn(fresh(), 'a', 'product-expert'), { id: 'a', status: 'failed', text: '', now: 1 })
    run = withEnd(run, 2)

    expect(statusLineOf(run)).toBe('Orchestrator · done · 1 agent · 1 phase failed · 0 tok')
  })
})

describe('needs you', () => {
  test('marks and clears an agent waiting for the person', () => {
    const run = withNeeds(spawn(fresh(), 'a', 'cto'), 'a', 'Bash')

    expect(isNeeding(run, 'a')).toBe(true)
    expect(statusLineOf(run)).toBe('Orchestrator · phase 3/6 · 1 running · 1 needs you · 0 tok')
    expect(isNeeding(withoutNeeds(run, 'a'), 'a')).toBe(false)
    expect('needs' in (withoutNeeds(run, 'a').agents[0] ?? {})).toBe(false)
  })

  test('a report or the end of the run clears the wait', () => {
    const run = withNeeds(spawn(fresh(), 'a', 'cto'), 'a', 'Bash')

    expect(isNeeding(done(run, 'a'), 'a')).toBe(false)
    expect(isNeeding(withEnd(run, 1), 'a')).toBe(false)
    expect(isNeeding(null, 'a')).toBe(false)
  })
})

describe('upcomingOf', () => {
  test('lists the roles still to run, from the phase the run is in', () => {
    let run = done(spawn(fresh(), 'a', 'product-expert'), 'a')
    run = spawn(run, 'b', 'frontend-engineer')

    expect(upcomingOf(run)).toEqual([
      { role: 'backend-engineer', phase: 3 },
      { role: 'qa-engineer', phase: 4 },
      { role: 'cto', phase: 5 },
    ])
  })

  test('lists none once the run has ended', () => {
    expect(upcomingOf(withEnd(fresh(), 1))).toEqual([])
  })
})

describe('needs you after the agent stops', () => {
  test('an agent the list shows ended or idle waits for nobody', () => {
    const run = withNeeds(spawn(fresh(), 'a', 'cto'), 'a', 'Bash')

    expect(isNeeding(withSnapshot(run, [{ id: 'a', status: 'killed' }], 5), 'a')).toBe(false)
    expect(isNeeding(withSnapshot(run, [{ id: 'a', status: 'idle' }], 5), 'a')).toBe(false)
    expect(isNeeding(withSnapshot(run, [{ id: 'a', status: 'running' }], 5), 'a')).toBe(true)
  })
})

describe('isPlanDone', () => {
  test('is done once the final phase has an agent and nothing still works', () => {
    const roles = PHASES.flatMap(phase => phase.roles)
    const all = roles.reduce((run, role, index) => done(spawn(run, `id${index}`, role), `id${index}`), fresh())

    expect(isPlanDone(all)).toBe(true)
  })

  test('is not done between phases, nor while the sign-off works', () => {
    const early = done(spawn(fresh(), 'a', 'product-expert'), 'a')
    let late = PHASES.flatMap(phase => phase.roles).reduce(
      (run, role, index) => spawn(run, `id${index}`, role),
      fresh(),
    )

    expect(isPlanDone(early)).toBe(false)
    expect(isPlanDone(late)).toBe(false)
    late = withEnd(late, 1)
    expect(isPlanDone(late)).toBe(true)
  })
})

const LIMIT_TEXT =
  "Agent terminated early due to an API error: You've hit your weekly limit · resets Dec 12 at 10:30pm (Asia/Calcutta) (error type rate_limit, HTTP 429)"

describe('usage limits', () => {
  test('reads a usage or rate limit, and when it resets, from the error', () => {
    expect(limitOf(LIMIT_TEXT)).toBe('usage limit · resets Dec 12 at 10:30pm')
    expect(limitOf('API Error: 429 rate_limit_error')).toBe('usage limit')
    expect(limitOf('TypeError: x is undefined')).toBeUndefined()
  })

  test('pauses an agent that stopped on a limit, instead of failing it', () => {
    const run = withReport(spawn(fresh(), 'a', 'cto'), { id: 'a', status: 'failed', text: LIMIT_TEXT, now: 5 })

    expect(run.agents[0]).toMatchObject({ status: 'paused', pause: 'usage limit · resets Dec 12 at 10:30pm' })
    expect(run.agents[0]?.endedAt).toBeUndefined()
    expect(phaseStatesOf(run)[2]).toBe('paused')
    expect(currentPhaseOf(run)).toBe(2)
    expect(statusLineOf(run)).toBe('Orchestrator · phase 3/6 · paused, resets Dec 12 at 10:30pm · 0 tok')
  })

  test('keeps it paused while the list says failed, and resumes it once it runs', () => {
    const paused = withReport(spawn(fresh(), 'a', 'cto'), { id: 'a', status: 'failed', text: LIMIT_TEXT, now: 5 })

    expect(withSnapshot(paused, [{ id: 'a', status: 'failed' }], 6).agents[0]?.status).toBe('paused')

    const resumed = withSnapshot(paused, [{ id: 'a', status: 'running' }], 7).agents[0]
    expect(resumed?.status).toBe('running')
    expect(resumed?.pause).toBeUndefined()
  })

  test('a paused agent keeps the run from ending, even with the sign-off done', () => {
    const roles = PHASES.flatMap(phase => phase.roles)
    let run = roles.reduce((current, role, index) => done(spawn(current, `id${index}`, role), `id${index}`), fresh())
    expect(isPlanDone(run)).toBe(true)

    run = withReport(spawn(run, 'late', 'qa-engineer'), { id: 'late', status: 'failed', text: LIMIT_TEXT, now: 9 })
    expect(isPlanDone(run)).toBe(false)
  })
})

describe('limits and the end of the plan: edge cases', () => {
  test('does not read a failure that only mentions a rate limit as a limit', () => {
    expect(limitOf('The rate limit tests failed: 3 of 12 assertions')).toBeUndefined()
    expect(limitOf('Added rate limiting middleware; quota checks still fail')).toBeUndefined()
    expect(limitOf('API Error: 429 Too Many Requests')).toBe('usage limit')
    expect(limitOf('You have hit your usage limit · resets 9pm')).toBe('usage limit · resets 9pm')
  })

  test('is not over until every role of the final phase has an agent', () => {
    const run = startRun(1_000, [{ title: 'Implement', roles: ['frontend-engineer', 'backend-engineer'] }], ESTIMATE)
    const one = done(spawn(run, 'a', 'frontend-engineer'), 'a')

    expect(isPlanDone(one)).toBe(false)
    expect(isPlanDone(done(spawn(one, 'b', 'backend-engineer'), 'b'))).toBe(true)
  })
})

describe('limitOf: the wording real errors use', () => {
  test('reads each form of a limit error', () => {
    for (const text of [
      'Claude usage limit reached|1700000000',
      'API Error: 429 {"type":"error","error":{"type":"rate_limit_error"}}',
      'API Error: Request rejected (429)',
      'Request failed with status code 429',
      'anthropic.RateLimitError: Error code: 429',
      'HTTP 429',
      'Rate limit reached for requests',
      'rate limit exceeded',
      'You have hit your limit',
      'You exceeded your current quota',
      'Quota exceeded',
      'Your credit balance is too low',
      'insufficient credits',
    ]) {
      expect(limitOf(text)).toBeDefined()
    }
  })

  test('does not read a number or a topic as a limit', () => {
    for (const text of [
      'See line 429 of server.ts',
      'The rate limit tests failed',
      'Implemented rate limiting; the quota checks still fail',
      'Port 4290 is busy',
    ]) {
      expect(limitOf(text)).toBeUndefined()
    }
  })
})

describe('review fixes: limits, retries and reopening', () => {
  const paused = (run: TeamRun, id: string) =>
    withReport(run, { id, status: 'failed', text: LIMIT_TEXT, now: 5 })

  test('a failure that only mentions a limit stays a failure', () => {
    for (const text of [
      'Review blocked: the diff adds a rate limit exceeded handler; build failed',
      'The usage limit tests failed: expected 3, got 4',
      'Fixed the weekly limit setting but the build failed',
      'Tests failed: the quota exceeded handler returns 500 instead of 429.',
      'FAIL src/limits.test.ts returns (429) when over the limit',
      'Status 429 returned by the mock; assertion failed',
      'Failed: the billing test "out of credits" case throws.',
      '3 tests failing: insufficient credits path',
      'The daily limit reached banner is not shown',
      'Test failed: status code 429 expected',
      'Done. Failed to run: error: rate limit exceeded is now handled',
      'Error: 429 lines changed',
    ]) {
      expect(limitOf(text)).toBeUndefined()
    }

    expect(limitOf('Error: rate limit exceeded')).toBe('usage limit')
    expect(limitOf(LIMIT_TEXT)).toBe('usage limit · resets Dec 12 at 10:30pm')
    expect(limitOf('You have reached your specified API usage limits.')).toBe('usage limit')
    expect(limitOf('Out of extra usage · resets 4pm')).toBe('usage limit · resets 4pm')
    expect(limitOf('usage limit reached ∙ resets 3am ∙ x')).toBe('usage limit · resets 3am')
    expect(limitOf('{"status":429,"error":"rate_limit_error"}')).toBe('usage limit')
  })

  test('keeps what it keeps of a reset time short, and free of control characters', () => {
    const text = `You have hit your usage limit · resets ${'x'.repeat(500)}`
    const evil = limitOf('usage limit reached, resets \x1b]0;pwned\x07 9pm')

    expect(limitOf(text)?.length).toBeLessThanOrEqual('usage limit · resets '.length + 60)
    expect(evil ?? '').not.toContain('\x1b')
  })

  test('reads a long report in bounded time', () => {
    const started = Date.now()

    limitOf(`usage limit resets ${' '.repeat(200_000)}x`)
    limitOf('hit your '.repeat(100_000))

    expect(Date.now() - started).toBeLessThan(500)
  })

  test('reads a limit from the start of a report, not from a mention far down', () => {
    expect(limitOf(`${'x'.repeat(3_000)} usage limit reached`)).toBeUndefined()
    expect(limitOf(`usage limit reached ${'x'.repeat(3_000)}`)).toBe('usage limit')
  })

  test('a paused agent that a retry has replaced waits for nobody', () => {
    let run = paused(spawn(fresh(), 'a1', 'frontend-engineer'), 'a1')
    expect(isWorking(run)).toBe(true)

    run = done(spawn(run, 'a3', 'frontend-engineer'), 'a3')
    expect(isWorking(run)).toBe(false)
  })

  test('a paused agent of another role still holds the run', () => {
    let run = paused(spawn(fresh(), 'a1', 'frontend-engineer'), 'a1')
    run = done(spawn(run, 'a2', 'backend-engineer'), 'a2')

    expect(isWorking(run)).toBe(true)
  })

  test('strips terminal escapes from a label, a brief and a report when they are recorded', () => {
    const run = withSpawn(fresh(), {
      id: 'a',
      type: 'orchestrator:cto',
      model: 'opus',
      brief: 'brief\x1b[2Jx',
      now: 1,
    })
    const listed = withSnapshot(run, [{ id: 'a', status: 'running', label: 'Review\x1b]0;pwned\x07 it' }], 2)
    const reported = withReport(listed, { id: 'a', status: 'completed', text: 'ok\x1b[31m red', now: 3 })

    expect(reported.agents[0]).toMatchObject({ brief: 'briefx', label: 'Review it', report: 'ok red' })
  })

  test('a run that ended with a phase unrun is reopened by a role of that phase, soon after, and by no other', () => {
    const roles = ['product-expert', 'solutions-architect', 'cto', 'frontend-engineer', 'qa-engineer']
    const run = withEnd(roles.reduce((r, role, i) => done(spawn(r, `x${i}`, role), `x${i}`), fresh()), 9_999)

    expect(isReopenedBy(run, 'cto', 10_000)).toBe(true)
    expect(isReopenedBy(run, 'backend-engineer', 10_000)).toBe(true)
    expect(isReopenedBy(run, 'product-expert', 10_000)).toBe(false)
    expect(isReopenedBy(run, 'general-purpose', 10_000)).toBe(false)
    expect(isReopenedBy(null, 'cto', 10_000)).toBe(false)
    expect(isReopenedBy(run, 'cto', 9_999 + 31 * 60_000)).toBe(false)
    expect(isRunActive(withReopen(run))).toBe(true)
  })
})

describe('withNeeds: what it keeps of a tool name', () => {
  test('strips escapes and collapses whitespace in what an agent waits for', () => {
    const run = withNeeds(spawn(fresh(), 'a', 'cto'), 'a', 'Bash\x1b[2J\nrm\u202e  -rf')

    expect(run.agents[0]?.needs).toBe('Bash rm -rf')
  })
})
