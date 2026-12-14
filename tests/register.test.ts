import { describe, expect, mock, test, tier } from 'claude-code/testing'

tier('user')

import type { On } from 'claude-code'

import { memoryState } from './fixtures/memory-state'
import { sampleRun } from './fixtures/sample-run'

type Registered = { name: string; model?: string; tools?: readonly string[] }

/**
 * Stands in for the engine beneath the plugin: a session that starts, agents
 * and commands that register (recorded), and a log and toast that go nowhere.
 */
function engine(on: On): Registered[] {
  const registered: Registered[] = []

  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('agent.register', (_$, e) => {
    registered.push(e)

    return { value: { agent: `orchestrator:${e.name}` } as never }
  })
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))

  return registered
}

const SESSION = { cwd: '/repo' } as never

const HEAVY = 'Build a login page with a JWT auth API and a users database table'
const PANE_ID = 'orchestrator-team'

type Listed = { id: string; type: string; status: string; tokenCount: number }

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
  const listed: { agents: Listed[] } = { agents: [] }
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
  on('agent.list', () => {
    reads.count += 1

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

    expect(text).toContain('The team would run.')
    expect(text).toContain('| Solutions Architect | sonnet |')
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
