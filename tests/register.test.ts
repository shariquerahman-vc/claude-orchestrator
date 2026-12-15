import { describe, expect, mock, test, tier } from 'claude-code/testing'

tier('user')

import type { On } from 'claude-code'

import { memoryState } from './fixtures/memory-state'
import { sampleRun } from './fixtures/sample-run'

type Registered = { name: string; model?: string; tools?: readonly string[] }

/** What the plugin logged, as JSON; a test clears it with `logged.length = 0`. */
const logged: string[] = []

/**
 * Stands in for the engine beneath the plugin: a session that starts, agents
 * and commands that register (recorded), and a log (kept) and toast that go nowhere.
 */
function engine(on: On): Registered[] {
  const registered: Registered[] = []

  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('agent.register', (_$, e) => {
    registered.push(e)

    return { value: { agent: `orchestrator:${e.name}` } as never }
  })
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.log', (_$, e) => {
    logged.push(JSON.stringify(e))

    return { value: undefined }
  })
  on('ui.toast', () => ({ value: undefined }))

  return registered
}

const SESSION = { cwd: '/repo' } as never

/** The variable an `env.get` asks for, however the event spells it. */
function envName(e: unknown): string | undefined {
  const asked = e as { name?: string; key?: string }

  return asked.name ?? asked.key
}

const HEAVY = 'Build a login page with a JWT auth API and a users database table'
const PANE_ID = 'orchestrator-team'

type Listed = {
  id: string
  type: string
  status: string
  tokenCount?: number
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }[]
}

/**
 * The engine beneath the team view: state in memory, a held clock, a pane that
 * opens (or has no room), a status line that records, and an agent list the
 * test sets.
 */
function viewEngine(
  on: On,
  {
    isPlaced = true,
    isDropped = false,
    initial = {},
  }: { isPlaced?: boolean; isDropped?: boolean; initial?: Record<string, unknown> } = {},
) {
  engine(on)
  const stored = memoryState(on, initial)
  const opened: string[] = []
  const statuses: (string | undefined)[] = []
  const listed: { agents: Listed[]; during?: () => Promise<void> } = { agents: [] }
  const reads = { count: 0 }

  const clock = mock.clock(on)
  on('ui.open', (_$, e) => {
    opened.push(e.id)

    return { value: { isPlaced } } as never
  })
  on('ui.status', (_$, e) => {
    statuses.push(e.text)

    return { value: undefined }
  })
  on('agent.list', async () => {
    reads.count += 1
    // A report that lands while the list is being read, as a real one can.
    const during = listed.during
    listed.during = undefined
    await during?.()

    return { value: listed.agents } as never
  })
  on('prompt.submit', (_$, e) =>
    isDropped ? ({ text: e.text, drop: 'blocked' } as never) : { text: e.text },
  )

  return { stored, opened, statuses, listed, clock, reads }
}

/** The roles of a full team run, in the order the coordinator spawns them. */
const FULL_TEAM = [
  'product-expert',
  'solutions-architect',
  'cto',
  'frontend-engineer',
  'backend-engineer',
  'qa-engineer',
  'code-reviewer',
  'cto',
]

const TURN_DONE = { answer: 'ok', durationMs: 1, isAborted: false, reason: 'answer' } as never

/** An engine that answers each spawn with the next id: a1, a2, ... */
function spawnIds(on: On): void {
  let count = 0
  on('agent.spawn', () => ({ model: 'opus', agentId: `a${++count}` }) as never)
}

/** Spawns `roles` in order (as a1, a2, ... under spawnIds) and lists them as ended. */
async function spawnTeam($: { agent: { spawn: (input: never) => Promise<unknown> } }, roles: readonly string[]) {
  for (const role of roles) {
    await $.agent.spawn({
      tool_use_id: `t${role}`,
      prompt: `brief for ${role}`,
      description: role,
      subagentType: `orchestrator:${role}`,
      provider: { kind: 'model' },
    } as never)
  }

  return roles.map((role, index) => ({
    id: `a${index + 1}`,
    type: `orchestrator:${role}`,
    status: 'completed',
    tokenCount: 1_000,
  }))
}

const COMPOSER = { origin: { kind: 'composer' } }

function runOf(stored: ReadonlyMap<string, unknown>) {
  return (stored.get('orchestrator.run') as { value: { agents: { id: string; status: string }[]; endedAt?: number } | null } | undefined)?.value
}

describe('register', () => {
  test('session start registers the seven role agents on their models', { options: { backendModel: 'kimi-k2', reviewerModel: 'glm-4.6' } }, async ($, on) => {
    const registered = engine(on)

    await $.session.start(SESSION)

    const models = Object.fromEntries(registered.map(one => [one.name, one.model]))

    expect(models).toEqual({
      'product-expert': 'opus',
      'solutions-architect': 'sonnet',
      cto: 'opus',
      'frontend-engineer': 'sonnet',
      'backend-engineer': 'kimi-k2',
      'qa-engineer': 'sonnet',
      'code-reviewer': 'glm-4.6',
    })
  })

  test('/orchestrate lists the team', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: '' } as never)

    expect(text).toContain('Product Expert: opus (orchestrator:product-expert)')
    expect(text).toContain('Frontend Engineer: sonnet')
  })

  test('/orchestrate <task> is a dry run that shows the estimate', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({
      command: 'orchestrate',
      args: 'Build a login page with a JWT auth API and a users database table',
    } as never)

    expect(text).toContain('The team would run, with the 7 agents the task needs.')
    expect(text).toContain('| Solutions Architect | sonnet |')
  })

  test('/orchestrate lists the agents a small task leaves out', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({
      command: 'orchestrate',
      args: 'Fix the wrong total returned by the invoice api endpoint on the server',
    } as never)

    expect(text).toContain('with the 2 agents the task needs')
    expect(text).toContain('Left out:')
    expect(text).toContain('Product Expert:')
    expect(text).not.toContain('| Product Expert |')
  })

  test('/orchestrate warns when a role is on a third-party model and no router is in front', { options: { reviewerModel: 'glm-5.4' } }, async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: '' } as never)

    expect(text).toContain('Code Reviewer: glm-5.4')
    expect(text).toContain('Warning: glm-5.4 (Code Reviewer) is a third-party model')
    expect(text).toContain('claude-models')
  })

  test('/orchestrate does not warn when the session runs through the router', { options: { reviewerModel: 'glm-5.4' } }, async ($, on) => {
    engine(on)
    on('env.get', (_$, e) => ({ value: envName(e) === 'ANTHROPIC_BASE_URL' ? 'http://127.0.0.1:8790' : undefined }) as never)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: '' } as never)

    expect(text).not.toContain('Warning:')
  })

  test('/orchestrate does not warn when every role is on a Claude model', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: HEAVY } as never)

    expect(text).not.toContain('Warning:')
  })

  test('/orchestrate says so when the team would not run', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: 'rename a variable' } as never)

    expect(text).toContain('The team would not run')
  })

  test('a prompt a plugin sent is not given the team', async ($, on) => {
    engine(on)
    let seen: readonly string[] | undefined = ['unset']
    on('prompt.submit', (_$, e) => {
      seen = e.context
      return { text: e.text }
    })

    await $.prompt.submit({
      text: 'Build a login page with a JWT auth API and a users database table',
    } as never)

    expect(seen).toBeUndefined()
  })
})

describe('team view', () => {
  test('/orchestrate view opens the pane, or says there is no room', async ($, on) => {
    const { opened } = viewEngine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: 'view' } as never)

    expect(opened).toEqual([PANE_ID])
    expect(text).toBe('Team view opened.')
  })

  test('/orchestrate view says so when the surface has no room', async ($, on) => {
    viewEngine(on, { isPlaced: false })
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: 'view' } as never)

    expect(text).toContain('no room')
  })

  test('a team prompt starts a run, opens the pane and shows the status line', async ($, on) => {
    const { stored, opened, statuses } = viewEngine(on)
    await $.session.start(SESSION)

    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    expect(opened).toEqual([PANE_ID])
    expect(runOf(stored)?.agents).toEqual([])
    expect(statuses.at(-1)).toMatch(/^\(-◡-\) Orchestrator · phase 1\/\d/)
  })

  test('a team run logs the router warning for a third-party role it runs', { options: { backendModel: 'kimi-k3' } }, async ($, on) => {
    viewEngine(on)
    await $.session.start(SESSION)
    logged.length = 0

    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    expect(logged.some(line => line.includes('kimi-k3 (Backend Engineer) is a third-party model'))).toBe(true)
  })

  test('a team run does not warn about a third-party role it leaves out', { options: { productModel: 'glm-5.4' } }, async ($, on) => {
    const { opened } = viewEngine(on)
    await $.session.start(SESSION)
    logged.length = 0

    await $.prompt.submit({ text: 'Fix the wrong total returned by the invoice api endpoint on the server', ...COMPOSER } as never)

    expect(opened).toEqual([PANE_ID])
    expect(logged.some(line => line.includes('third-party model'))).toBe(false)
  })

  test('shows the status line in ASCII when the locale is not UTF-8', async ($, on) => {
    const { statuses } = viewEngine(on)
    on('env.get', (_$, e) => ({ value: (e as { name?: string; key?: string }).name === 'LANG' || (e as { key?: string }).key === 'LANG' ? 'C' : undefined }) as never)
    await $.session.start(SESSION)

    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    expect(statuses.at(-1)).toMatch(/^\S+ Orchestrator - phase 1\/\d/)
    expect(statuses.at(-1)).not.toMatch(/[^\x00-\x7f]/)
  })

  test('a prompt that is not for the team opens nothing', async ($, on) => {
    const { opened, stored } = viewEngine(on)
    await $.session.start(SESSION)

    await $.prompt.submit({ text: 'rename a variable', ...COMPOSER } as never)

    expect(opened).toEqual([])
    expect(runOf(stored)).toBeUndefined()
  })

  test('a prompt a hook beneath dropped starts no run', async ($, on) => {
    const { opened, stored } = viewEngine(on, { isDropped: true })
    await $.session.start(SESSION)

    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    expect(opened).toEqual([])
    expect(runOf(stored)).toBeUndefined()
  })

  test('a spawned team agent joins the run, and another agent does not', async ($, on) => {
    const { stored } = viewEngine(on)
    on('agent.spawn', (_$, e) => ({ model: 'opus', agentId: `id-${e.subagentType}` }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    for (const subagentType of ['orchestrator:product-expert', 'Explore']) {
      await $.agent.spawn({
        tool_use_id: 't',
        prompt: 'the brief',
        description: 'd',
        subagentType,
        provider: { kind: 'model' },
      } as never)
    }

    expect(runOf(stored)?.agents.map(agent => agent.id)).toEqual(['id-orchestrator:product-expert'])
  })

  test('a run stays open between phases, when every agent so far has ended', async ($, on) => {
    const { stored, statuses, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = await spawnTeam($, ['product-expert'])

    await $.turn.complete(TURN_DONE)

    expect(runOf(stored)?.endedAt).toBeUndefined()
    expect(runOf(stored)?.agents[0]?.status).toBe('completed')
    expect(statuses.at(-1)).toContain('Orchestrator · phase 2/7')
  })

  test('the run ends once the sign-off has ended', async ($, on) => {
    const { stored, statuses, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = await spawnTeam($, FULL_TEAM)

    await $.turn.complete(TURN_DONE)

    expect(runOf(stored)?.endedAt).toBeDefined()
    expect(runOf(stored)?.agents).toHaveLength(8)
    expect(statuses.at(-1)).toContain('Orchestrator · done · 8 agents')
  })
  test('the poll reads the running team into the run, and stops once it ended', async ($, on) => {
    const { stored, statuses, listed, clock } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'the brief',
      description: 'd',
      subagentType: 'orchestrator:product-expert',
      provider: { kind: 'model' },
    } as never)

    listed.agents = [{ id: 'a1', type: 'orchestrator:product-expert', status: 'running', tokenCount: 5_000 }]
    await clock.advance(2_000)

    const tokens = (stored.get('orchestrator.run') as { value: { agents: { tokens: number }[] } }).value
      .agents[0]?.tokens
    expect(tokens).toBe(5_000)
    expect(statuses.at(-1)).toContain('5k tok')
  })

  test('the poll stops reading once the run has ended', async ($, on) => {
    const { listed, clock, reads } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = await spawnTeam($, FULL_TEAM)
    await $.turn.complete(TURN_DONE)

    const before = reads.count
    await clock.advance(10_000)

    expect(reads.count).toBe(before)
  })

  test('a report records the agent\'s status and text, and stopped reads as killed', async ($, on) => {
    const { stored } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    on('agent.report', () => ({ consumed: 'test' }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'b',
      description: 'd',
      subagentType: 'orchestrator:product-expert',
      provider: { kind: 'model' },
    } as never)

    await $.agent.report({
      agentId: 'a1',
      subagentType: 'orchestrator:product-expert',
      status: 'stopped',
      text: 'cut short',
      provider: { kind: 'model' },
    } as never)

    const agent = (stored.get('orchestrator.run') as { value: { agents: { status: string; report?: string }[] } }).value.agents[0]
    expect(agent).toMatchObject({ status: 'killed', report: 'cut short' })
  })

  test('a turn that ends with no agent spawned ends the run, so the pane is not left waiting', async ($, on) => {
    const { stored, statuses } = viewEngine(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    await $.turn.complete(TURN_DONE)

    expect(runOf(stored)?.endedAt).toBeDefined()
    expect(statuses.at(-1)).toBeDefined()
  })

  test('an agent of the plan that spawns after such a turn reopens the run', async ($, on) => {
    const { stored } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.turn.complete(TURN_DONE)
    expect(runOf(stored)?.endedAt).toBeDefined()

    await spawnTeam($, ['product-expert'])

    expect(runOf(stored)?.endedAt).toBeUndefined()
    expect(runOf(stored)?.agents).toHaveLength(1)
  })

  test('a turn the person stopped before any agent ran ends the run', async ($, on) => {
    const { stored } = viewEngine(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)

    await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, reason: 'aborted' } as never)

    expect(runOf(stored)?.endedAt).toBeDefined()
  })
  test('a run left active by a reload still ends once its sign-off has settled', async ($, on) => {
    const signOff = { ...sampleRun.agents[2]!, id: 'a7', phase: 5, startedAt: 600_000, endedAt: 640_000 }
    const settled = {
      ...sampleRun,
      agents: [...sampleRun.agents, signOff].map(agent => ({ ...agent, status: 'completed' })),
    }
    const { stored, statuses } = viewEngine(on, {
      initial: { 'orchestrator.run': { shape: 'run-1', value: settled } },
    })
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)

    await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, reason: 'answer' } as never)

    expect(runOf(stored)?.endedAt).toBeDefined()
    expect(statuses.at(-1)).toContain('Orchestrator · done')
  })

  test('a run whose agents are still busy stays open', async ($, on) => {
    const { stored } = viewEngine(on, {
      initial: { 'orchestrator.run': { shape: 'run-1', value: sampleRun } },
    })
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)

    await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, reason: 'answer' } as never)

    expect(runOf(stored)?.endedAt).toBeUndefined()
  })

  test('the next prompt clears the summary of a run that ended, even after a reload', async ($, on) => {
    const ended = { ...sampleRun, endedAt: 400_000 }
    const { statuses } = viewEngine(on, {
      initial: { 'orchestrator.run': { shape: 'run-1', value: ended } },
    })
    await $.session.start(SESSION)

    await $.prompt.submit({ text: 'thanks', ...COMPOSER } as never)

    expect(statuses).toEqual([undefined])
  })

  test('a team agent reporting after the run ended does not bring the status line back', async ($, on) => {
    const ended = { ...sampleRun, endedAt: 400_000 }
    const { statuses } = viewEngine(on, {
      initial: { 'orchestrator.run': { shape: 'run-1', value: ended } },
    })
    on('agent.report', () => ({ consumed: 'test' }) as never)
    await $.session.start(SESSION)

    await $.agent.report({
      agentId: 'a4',
      subagentType: 'orchestrator:frontend-engineer',
      status: 'completed',
      text: 'late',
      provider: { kind: 'model' },
    } as never)

    expect(statuses).toEqual([])
  })

  test('a permission ask marks the agent as needing you, and the call running clears it', async ($, on) => {
    const { stored, statuses } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    on('classic.PermissionRequest', () => ({}) as never)
    on('tool.run', () => ({ result: {} }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'b',
      description: 'd',
      subagentType: 'orchestrator:backend-engineer',
      provider: { kind: 'model' },
    } as never)

    await $.classic.PermissionRequest({
      agent_id: 'a1',
      agent_type: 'orchestrator:backend-engineer',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
    } as never)

    const needsOf = () =>
      (stored.get('orchestrator.run') as { value: { agents: { needs?: string }[] } }).value.agents[0]?.needs
    expect(needsOf()).toBe('Bash')
    expect(statuses.at(-1)).toMatch(/^\(•◡•\)\? Orchestrator · .*1 needs you/)

    await $.tool.run({ tool_use_id: 't2', tool: 'Bash', command: 'npm test', agentId: 'a1' } as never)

    expect(needsOf()).toBeUndefined()
  })

  test('an ask a hook beneath settles marks nobody', async ($, on) => {
    const { stored } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    on('classic.PermissionRequest', () => ({ decision: { behavior: 'allow' } }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'b',
      description: 'd',
      subagentType: 'orchestrator:backend-engineer',
      provider: { kind: 'model' },
    } as never)

    await $.classic.PermissionRequest({
      agent_id: 'a1',
      agent_type: 'orchestrator:backend-engineer',
      tool_name: 'Bash',
      tool_input: {},
    } as never)

    expect(
      (stored.get('orchestrator.run') as { value: { agents: { needs?: string }[] } }).value.agents[0]?.needs,
    ).toBeUndefined()
  })
})

const LIMIT_REPORT = 'You have hit your usage limit · resets 9pm'
const USAGE = (input: number, output: number) => [
  { input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
]

describe('team run: ending, races and reloads', () => {
  test('a turn the person stopped between phases ends the run when no agent works', async ($, on) => {
    const { stored, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = await spawnTeam($, ['product-expert', 'solutions-architect'])

    await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, reason: 'aborted' } as never)

    expect(runOf(stored)?.endedAt).toBeDefined()
  })

  test('a stopped turn leaves the run open while an agent still works', async ($, on) => {
    const { stored, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = (await spawnTeam($, ['product-expert'])).map(one => ({ ...one, status: 'running' }))

    await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, reason: 'aborted' } as never)

    expect(runOf(stored)?.endedAt).toBeUndefined()
  })

  test('a list read that a report overtakes does not undo the pause the report recorded', async ($, on) => {
    const { stored, listed, clock } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    on('agent.report', (_$, e) => ({ text: e.text }) as never)
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'the brief',
      description: 'd',
      subagentType: 'orchestrator:product-expert',
      provider: { kind: 'model' },
    } as never)
    listed.agents = [{ id: 'a1', type: 'orchestrator:product-expert', status: 'running', tokenCount: 5_000 }]
    listed.during = async () => {
      await $.agent.report({
        agentId: 'a1',
        subagentType: 'orchestrator:product-expert',
        status: 'failed',
        text: LIMIT_REPORT,
        provider: { kind: 'model' },
      } as never)
    }

    await clock.advance(2_000)

    expect(runOf(stored)?.agents[0]?.status).toBe('paused')
  })

  test('stopping the turn ends the run even while a pause is waiting, so a wrong pause can be let go', async ($, on) => {
    const { stored, listed } = viewEngine(on)
    on('agent.spawn', () => ({ model: 'opus', agentId: 'a1' }) as never)
    on('agent.report', (_$, e) => ({ text: e.text }) as never)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.spawn({
      tool_use_id: 't',
      prompt: 'the brief',
      description: 'd',
      subagentType: 'orchestrator:product-expert',
      provider: { kind: 'model' },
    } as never)
    await $.agent.report({
      agentId: 'a1',
      subagentType: 'orchestrator:product-expert',
      status: 'failed',
      text: LIMIT_REPORT,
      provider: { kind: 'model' },
    } as never)
    listed.agents = [{ id: 'a1', type: 'orchestrator:product-expert', status: 'failed', tokenCount: 5_000 }]
    expect(runOf(stored)?.agents[0]?.status).toBe('paused')

    await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, reason: 'aborted' } as never)

    expect(runOf(stored)?.endedAt).toBeDefined()
  })

  test('after a stop between phases, an agent of a later phase is still recorded', async ($, on) => {
    const { stored, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    listed.agents = await spawnTeam($, ['product-expert', 'solutions-architect'])
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, reason: 'aborted' } as never)
    expect(runOf(stored)?.endedAt).toBeDefined()

    await $.agent.spawn({
      tool_use_id: 'cto',
      prompt: 'brief for cto',
      description: 'cto',
      subagentType: 'orchestrator:cto',
      provider: { kind: 'model' },
    } as never)

    expect(runOf(stored)?.endedAt).toBeUndefined()
    expect(runOf(stored)?.agents).toHaveLength(3)
  })

  test('a reload mid-run keeps the actuals line, and leaves the agents of earlier runs out of it', async ($, on) => {
    const signOff = { ...sampleRun.agents[2]!, id: 'a7', phase: 5, startedAt: 600_000, endedAt: 640_000 }
    const settled = {
      ...sampleRun,
      agents: [...sampleRun.agents, signOff].map(agent => ({ ...agent, status: 'completed' })),
    }
    const { listed } = viewEngine(on, { initial: { 'orchestrator.run': { shape: 'run-1', value: settled } } })
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    logged.length = 0
    listed.agents = [
      { id: 'old1', type: 'orchestrator:backend-engineer', status: 'completed', usage: USAGE(90_000, 9_000) },
      { id: 'a5', type: 'orchestrator:backend-engineer', status: 'completed', usage: USAGE(40_000, 5_000) },
    ]

    await $.turn.complete(TURN_DONE)

    const actual = logged.find(line => line.includes('Orchestrator actual'))
    expect(actual).toContain('~45k tokens')
    expect(actual).not.toContain('99k')
  })
})

describe('/orchestrate dry run: forced and unforced', () => {
  const dry = async ($: { command: { run: (input: never) => Promise<{ text?: string }> } }, args: string) =>
    ($.command.run({ command: 'orchestrate', args } as never)).then(result => result.text ?? '')

  test('shows every agent for a forced task, with nothing left out', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const text = await dry($, 'team: Fix the wrong total returned by the invoice api endpoint on the server')

    expect(text).toContain('team: runs every agent (7)')
    expect(text).toContain('| Product Expert |')
    expect(text).not.toContain('Left out:')
  })

  test('shows the full table for a task that would not run on its own', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    const text = await dry($, 'rename a variable')

    expect(text).toContain('The team would not run on its own')
    expect(text).toContain('| Frontend Engineer |')
    expect(text).toContain('| Code Reviewer |')
  })

  test('has no plan for "team:" with no task', async ($, on) => {
    engine(on)
    await $.session.start(SESSION)

    expect(await dry($, 'team:')).toContain('Nothing to plan')
  })
})

describe('team run: a plan that stops short, and a failing engine', () => {
  // Plans a design phase, then both engineers in the final phase (no tests, review or CTO).
  const TWO_ENGINEERS = 'Add a settings page and an api endpoint, without tests'

  async function stopShort($: never, on: On) {
    const { stored, listed } = viewEngine(on)
    spawnIds(on)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    const api = $ as unknown as Parameters<typeof spawnTeam>[0] & {
      session: { start: (input: never) => Promise<unknown> }
      prompt: { submit: (input: never) => Promise<unknown> }
      turn: { complete: (input: never) => Promise<unknown> }
    }
    await api.session.start(SESSION)
    await api.prompt.submit({ text: TWO_ENGINEERS, ...COMPOSER } as never)
    // The architect and only one of the two engineers run.
    listed.agents = await spawnTeam(api, ['solutions-architect', 'frontend-engineer'])

    return { api, stored, listed }
  }

  test('ends the run when the coordinator stops twice with the final phase part run', async ($, on) => {
    const { api, stored } = await stopShort($ as never, on)

    await api.turn.complete(TURN_DONE)
    expect(runOf(stored)?.endedAt).toBeUndefined()

    await api.turn.complete(TURN_DONE)
    expect(runOf(stored)?.endedAt).toBeDefined()
  })

  test('ends it as done, with all three agents, when the second engineer comes in between', async ($, on) => {
    const { api, stored, listed } = await stopShort($ as never, on)

    await api.turn.complete(TURN_DONE)
    listed.agents = [...listed.agents, ...(await spawnTeam(api, ['backend-engineer'])).map(one => ({ ...one, id: 'a3' }))]
    await api.turn.complete(TURN_DONE)

    expect(runOf(stored)?.endedAt).toBeDefined()
    expect(runOf(stored)?.agents).toHaveLength(3)
  })

  test('a new team prompt starts a fresh run over one that has stopped short', async ($, on) => {
    const { api, stored } = await stopShort($ as never, on)
    await api.turn.complete(TURN_DONE)

    await api.prompt.submit({ text: TWO_ENGINEERS, ...COMPOSER } as never)

    expect(runOf(stored)?.agents).toHaveLength(0)
    expect(runOf(stored)?.endedAt).toBeUndefined()
  })

  test('a role of the plan that comes late reopens a run that ended too soon', async ($, on) => {
    const { api, stored } = await stopShort($ as never, on)

    await api.turn.complete(TURN_DONE)
    await api.turn.complete(TURN_DONE)
    expect(runOf(stored)?.endedAt).toBeDefined()

    await api.agent.spawn({
      tool_use_id: 'late',
      prompt: 'brief for backend-engineer',
      description: 'backend-engineer',
      subagentType: 'orchestrator:backend-engineer',
      provider: { kind: 'model' },
    } as never)

    expect(runOf(stored)?.endedAt).toBeUndefined()
    expect(runOf(stored)?.agents).toHaveLength(3)
  })

  test('a reopened run logs only the agents since the reopen, not the ones already counted', async ($, on) => {
    const { api, listed } = await stopShort($ as never, on)
    listed.agents = listed.agents.map(agent => ({ ...agent, usage: USAGE(40_000, 5_000) })) as never
    await api.turn.complete(TURN_DONE)
    await api.turn.complete(TURN_DONE)
    expect(logged.some(line => line.includes('Orchestrator actual'))).toBe(true)
    logged.length = 0

    await api.agent.spawn({
      tool_use_id: 'late',
      prompt: 'brief for backend-engineer',
      description: 'backend-engineer',
      subagentType: 'orchestrator:backend-engineer',
      provider: { kind: 'model' },
    } as never)
    listed.agents = [
      ...listed.agents,
      { id: 'a3', type: 'orchestrator:backend-engineer', status: 'completed', usage: USAGE(8_000, 2_000) },
    ] as never
    await api.turn.complete(TURN_DONE)

    const actual = logged.find(line => line.includes('Orchestrator actual'))
    expect(actual).toContain('~10k tokens')
  })

  test('an agent that is not of the plan does not reopen a run that ran to its end', async ($, on) => {
    const { api, stored } = await stopShort($ as never, on)
    await api.turn.complete(TURN_DONE)
    await api.turn.complete(TURN_DONE)

    await api.agent.spawn({
      tool_use_id: 'extra',
      prompt: 'brief',
      description: 'extra',
      subagentType: 'orchestrator:qa-engineer',
      provider: { kind: 'model' },
    } as never)

    expect(runOf(stored)?.endedAt).toBeDefined()
    expect(runOf(stored)?.agents).toHaveLength(2)
  })

  test('ending a stale run at the next prompt logs its usage first', async ($, on) => {
    const { api, listed } = await stopShort($ as never, on)
    listed.agents = listed.agents.map(agent => ({ ...agent, usage: USAGE(40_000, 5_000) })) as never
    await api.turn.complete(TURN_DONE)
    logged.length = 0

    await api.prompt.submit({ text: TWO_ENGINEERS, ...COMPOSER } as never)

    expect(logged.find(line => line.includes('Orchestrator actual'))).toContain('tokens')
  })

  test('the prompt is submitted and the report forwarded while the agent list is down', async ($, on) => {
    engine(on)
    memoryState(on)
    mock.clock(on)
    on('ui.open', () => ({ value: { isPlaced: true } }) as never)
    on('ui.status', () => ({ value: undefined }))
    on('agent.list', () => {
      throw new Error('list is down')
    })
    let seen: readonly string[] | undefined
    on('prompt.submit', (_$, e) => {
      seen = e.context

      return { text: e.text }
    })
    let forwarded = false
    on('agent.report', (_$, e) => {
      forwarded = true

      return { text: e.text } as never
    })
    await $.session.start(SESSION)

    await $.prompt.submit({ text: HEAVY, ...COMPOSER } as never)
    await $.agent.report({
      agentId: 'a1',
      subagentType: 'orchestrator:product-expert',
      status: 'completed',
      text: 'done',
      provider: { kind: 'model' },
    } as never)

    expect(seen?.join('\n')).toContain('orchestrator:solutions-architect')
    expect(forwarded).toBe(true)
  })

  test('session start survives a refused command registration', async ($, on) => {
    const registered: string[] = []
    on('session.start', (_$, e) => ({ cwd: e.cwd }))
    on('agent.register', (_$, e) => {
      registered.push(e.name)

      return { value: { agent: `orchestrator:${e.name}` } as never }
    })
    on('command.register', () => {
      throw new Error('no commands here')
    })
    on('ui.log', () => ({ value: undefined }))

    await $.session.start(SESSION)

    expect(registered).toHaveLength(7)
  })
})
