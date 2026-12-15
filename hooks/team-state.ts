import type { TeamAgent, TeamEstimate, TeamPhase, TeamRun } from '../types'
import { type AgentUsageRow, BUSY_STATUSES, tokensOf as usageOf } from './actuals'
import { BRIEF_MAX_CHARS, PLUGIN, REOPEN_WINDOW_MS, REPORT_MAX_CHARS } from './limits'
import { plainOf } from './format'
import { formatTokens } from './plan'

/** Where a phase of the timeline stands. */
export type PhaseState = 'pending' | 'active' | 'paused' | 'done' | 'failed'

/** The part of `$.agent.list()`'s entries the run reads. */
export type ListedAgent = {
  readonly id: string
  readonly status: string
  readonly label?: string
  readonly tokenCount?: number
  readonly tokenSamples?: readonly number[]
  readonly usage?: AgentUsageRow['usage']
}

const FAILED_STATUSES: ReadonlySet<string> = new Set(['failed', 'killed'])
const ENDED_STATUSES: ReadonlySet<string> = new Set(['completed', 'failed', 'killed'])

/** The status of an agent that stopped on a usage or rate limit: it can resume after the reset. */
export const PAUSED = 'paused'

// The wording of a limit error, not any mention of one: a failed agent whose
// report discusses quotas, 429s or "rate limit exceeded" handlers is a failed
// agent, not a paused one. So every form counts only where the text begins (after
// an optional short prefix ending in "error:" or "failed:"): an engine's error opens with it, test
// output and prose that merely mention a limit do not. Every quantifier is
// bounded, and `limitOf` reads only the start of the text.
const LIMIT_PATTERN = new RegExp(
  String.raw`^\s{0,3}\{?(?:[^\n:]{0,60}?(?:error|failed)[: ]{1,3})?(?:your )?(?:` +
    [
      String.raw`(?:claude |anthropic )?(?:usage|weekly|session|5-hour|daily) limits? (?:reached|exceeded|hit)`,
      String.raw`(?:you(?:'ve| have|'re)? )?(?:hit|reached|exceeded) your [a-z -]{0,40}(?:limits?|quota)`,
      String.raw`rate[_ ]?limit(?:_error| reached| exceeded| hit)`,
      String.raw`[\w.]{0,30}RateLimitError`,
      String.raw`(?:request failed with status code|http) 429\b`,
      String.raw`429[: ]{1,3}(?:too many requests|rate|\{)`,
      String.raw`request rejected \(429\)`,
      String.raw`["']?(?:status|code)["']?\s{0,3}:\s{0,3}429\b`,
      String.raw`credit balance (?:is )?too low`,
      String.raw`insufficient (?:credits?|quota)`,
      String.raw`out of (?:extra )?(?:usage|tokens|credits)`,
      String.raw`quota exceeded`,
    ].join('|') +
    ')',
  'i',
)
const RESETS_PATTERN = /resets? (?:at |on )?([A-Za-z0-9 :,./-]{1,40}?)[ ]{0,3}(?:[·∙(\n]|$)/i

/** How much of an agent's text is read for a limit: an error says so at its start. */
const LIMIT_SCAN_CHARS = 2_000

/** The longest "resets ..." text kept. */
const PAUSE_MAX_CHARS = 60

/**
 * Why a failed agent stopped, when it was a usage or rate limit rather than
 * its work: `usage limit · resets Dec 12 at 10:30pm`. Undefined for any other
 * failure.
 */
export function limitOf(text: string): string | undefined {
  const head = plainOf(text.slice(0, LIMIT_SCAN_CHARS))

  if (!LIMIT_PATTERN.test(head)) {
    return undefined
  }

  const resets = RESETS_PATTERN.exec(head)?.[1]?.trim().slice(0, PAUSE_MAX_CHARS)

  return resets === undefined || resets === '' ? 'usage limit' : `usage limit · resets ${resets}`
}

export function isBusy(status: string): boolean {
  return BUSY_STATUSES.has(status)
}

/**
 * What an agent has spent: its requests' usage, as the actuals line counts it,
 * else the engine's running count of its context.
 */
function spentOf(agent: TeamAgent, row: ListedAgent): number {
  const used =
    row.usage === undefined ? 0 : usageOf({ id: row.id, type: '', usage: row.usage })

  return used > 0 ? used : (row.tokenCount ?? agent.tokens)
}

/** The role key of a team agent type (`orchestrator:cto` is `cto`), else undefined. */
export function roleOf(type: string): string | undefined {
  const prefix = `${PLUGIN}:`

  return type.startsWith(prefix) ? type.slice(prefix.length) : undefined
}

/** A new run that has seen no agent yet. */
export function startRun(
  now: number,
  phases: readonly TeamPhase[],
  estimate: TeamEstimate,
): TeamRun {
  return {
    startedAt: now,
    phases: phases.map(({ title, roles }) => ({ title, roles })),
    estimate: { total: estimate.total, low: estimate.low, high: estimate.high },
    agents: [],
  }
}

/**
 * The phase a role's next agent belongs to. A role in two phases (the CTO,
 * who reviews the design and signs off the work) takes the first one the run
 * has not passed; a retry therefore stays in its phase. A role the task's
 * phases leave out joins the phase the run has reached.
 */
function phaseFor(run: TeamRun, role: string): number {
  const reached = Math.max(-1, ...run.agents.map(agent => agent.phase))
  const candidates = run.phases.flatMap((phase, index) =>
    phase.roles.includes(role) ? [index] : [],
  )

  return (
    candidates.find(index => index >= reached) ??
    candidates.at(-1) ??
    Math.min(Math.max(0, reached), Math.max(0, run.phases.length - 1))
  )
}

/** The run with a newly spawned team agent; other agents are ignored. */
export function withSpawn(
  run: TeamRun,
  spawn: {
    readonly id: string
    readonly type: string
    readonly model: string
    readonly brief: string
    readonly now: number
  },
): TeamRun {
  const role = roleOf(spawn.type)

  if (role === undefined || run.agents.some(agent => agent.id === spawn.id)) {
    return run
  }

  const agent: TeamAgent = {
    id: spawn.id,
    role,
    phase: phaseFor(run, role),
    model: spawn.model,
    status: 'running',
    label: '',
    startedAt: spawn.now,
    brief: plainOf(spawn.brief.slice(0, BRIEF_MAX_CHARS)),
    tokens: 0,
    samples: [],
  }

  return { ...run, agents: [...run.agents, agent] }
}

/** When an agent ended: stamped once it has, cleared while it works, kept while idle. */
function endedAtOf(agent: TeamAgent, status: string, now: number): number | undefined {
  if (ENDED_STATUSES.has(status)) {
    return agent.endedAt ?? now
  }

  return isBusy(status) ? undefined : agent.endedAt
}

function withAgent(
  run: TeamRun,
  id: string,
  change: (agent: TeamAgent) => TeamAgent,
): TeamRun {
  return {
    ...run,
    agents: run.agents.map(agent => (agent.id === id ? change(agent) : agent)),
  }
}

/** The run with an agent's final report and the status it ended with. */
export function withReport(
  run: TeamRun,
  report: {
    readonly id: string
    readonly status: 'completed' | 'failed' | 'stopped'
    readonly text: string
    readonly now: number
  },
): TeamRun {
  const pause = report.status === 'failed' ? limitOf(report.text) : undefined

  return withAgent(run, report.id, agent => {
    const base = { ...withoutNeedsOf(agent), report: plainOf(report.text.slice(0, REPORT_MAX_CHARS)) }

    // A limit is not the agent's failure: it is paused, to resume after the reset.
    return pause === undefined
      ? {
          ...withoutPauseOf(base),
          status: report.status === 'stopped' ? 'killed' : report.status,
          endedAt: agent.endedAt ?? report.now,
        }
      : { ...base, status: PAUSED, pause }
  })
}

/** An agent with no pause. */
function withoutPauseOf(agent: TeamAgent): TeamAgent {
  const { pause: _pause, ...rest } = agent

  return rest
}

/** An agent with no wait for the person. */
function withoutNeedsOf(agent: TeamAgent): TeamAgent {
  const { needs: _needs, ...rest } = agent

  return rest
}

/** The run with an agent waiting for the person to allow `tool`. */
export function withNeeds(run: TeamRun, id: string, tool: string): TeamRun {
  return withAgent(run, id, agent => ({ ...agent, needs: plainOf(tool).replace(/\s+/g, ' ').trim() }))
}

/** The run with an agent no longer waiting for the person. */
export function withoutNeeds(run: TeamRun, id: string): TeamRun {
  return withAgent(run, id, withoutNeedsOf)
}

/** Whether an agent of the run waits for the person now. */
export function isNeeding(run: TeamRun | null, id: string): boolean {
  return run?.agents.some(agent => agent.id === id && agent.needs !== undefined) ?? false
}

/**
 * The roles the plan has yet to run, from the phase the run is in: a role of
 * a phase that has no agent there yet. None once the run has ended.
 */
export function upcomingOf(run: TeamRun): readonly { role: string; phase: number }[] {
  if (run.endedAt !== undefined) {
    return []
  }

  const current = currentPhaseOf(run)

  return run.phases.flatMap((phase, index) =>
    index < current
      ? []
      : phase.roles
          .filter(role => !run.agents.some(agent => agent.phase === index && agent.role === role))
          .map(role => ({ role, phase: index })),
  )
}

/**
 * The run with what `$.agent.list()` shows now. An agent that has left the
 * list keeps what was last seen, and one that ended is stamped with `now`.
 */
export function withSnapshot(
  run: TeamRun,
  listed: readonly ListedAgent[],
  now: number,
): TeamRun {
  const byId = new Map(listed.map(row => [row.id, row]))

  return {
    ...run,
    agents: run.agents.map(agent => {
      const row = byId.get(agent.id)

      if (row === undefined) {
        return agent
      }

      // A list read before an agent's report must not undo it: an agent that
      // has ended stays ended, with the status it reported.
      // A paused agent stays paused until it works again (it was resumed).
      const isKept =
        ENDED_STATUSES.has(agent.status) || (agent.status === PAUSED && !isBusy(row.status))
      const status = isKept ? agent.status : row.status
      const kept = status === PAUSED ? agent : withoutPauseOf(agent)

      // An agent that is no longer working waits for nobody.
      return {
        ...(isBusy(status) ? kept : withoutNeedsOf(kept)),
        status,
        label: row.label === undefined ? agent.label : plainOf(row.label),
        tokens: spentOf(agent, row),
        samples: row.tokenSamples === undefined ? agent.samples : [...row.tokenSamples],
        endedAt: endedAtOf(agent, status, now),
      }
    }),
  }
}

/**
 * The run, ended. An agent still marked busy was never seen to finish (it left
 * the list without a report), so it shows as stopped.
 */
export function withEnd(run: TeamRun, now: number): TeamRun {
  return {
    ...run,
    endedAt: now,
    agents: run.agents.map(agent =>
      isBusy(agent.status)
        ? { ...withoutNeedsOf(agent), status: 'killed', endedAt: agent.endedAt ?? now }
        : withoutNeedsOf(agent),
    ),
  }
}

/**
 * Whether an agent of the run works or waits to resume after a limit. A paused
 * agent that a retry has replaced (a later agent of the same role and phase)
 * waits for nobody.
 */
export function isWorking(run: TeamRun): boolean {
  return run.agents.some(
    (agent, index) =>
      isBusy(agent.status) ||
      (agent.status === PAUSED &&
        !run.agents.some(
          (later, laterIndex) =>
            laterIndex > index && later.role === agent.role && later.phase === agent.phase,
        )),
  )
}

/** Whether an agent of the run runs right now (a paused one waits for a reset, it does not run). */
export function isRunning(run: TeamRun): boolean {
  return run.agents.some(agent => isBusy(agent.status))
}

/** The run, open again: an end that came too soon, when a role of the plan spawns after it. */
export function withReopen(run: TeamRun): TeamRun {
  const { endedAt: _endedAt, ...open } = run

  return open
}

/**
 * Whether an agent of `role` belongs to a run that ended too soon: an idle or
 * aborted end, shortly before (`REOPEN_WINDOW_MS`), with a phase that role is
 * in still unrun. A run that ran to its end is not reopened, and neither is
 * one that ended long ago: a manual agent of the same role then is another task.
 */
export function isReopenedBy(run: TeamRun | null, role: string, now: number): boolean {
  if (run === null || run.endedAt === undefined || now - run.endedAt > REOPEN_WINDOW_MS) {
    return false
  }

  const hasUnrunPhase = run.phases.some(
    (phase, index) =>
      phase.roles.includes(role) && !run.agents.some(agent => agent.phase === index && agent.role === role),
  )

  return hasUnrunPhase && !isPlanDone(run)
}

/** Whether the final phase has an agent but not one for every role: the plan stopped short of its end. */
export function isFinalPhasePartRun(run: TeamRun): boolean {
  const last = run.phases.length - 1
  const lastRoles = run.phases[last]?.roles ?? []
  const inLast = (role: string) =>
    run.agents.some(agent => agent.phase === last && agent.role === role)

  return last >= 0 && lastRoles.some(inLast) && !lastRoles.every(inLast)
}

/**
 * Whether the plan has run to its end: every role of the final phase has an
 * agent (a parallel pair is not over when one engineer has not started), and
 * no agent of the run still works. Between phases, when every agent so far has
 * ended, it is not: the coordinator may work across several turns.
 */
export function isPlanDone(run: TeamRun): boolean {
  const last = run.phases.length - 1
  const lastRoles = run.phases[last]?.roles ?? []

  return (
    last >= 0 &&
    lastRoles.every(role => run.agents.some(agent => agent.phase === last && agent.role === role)) &&
    !isWorking(run)
  )
}

/** Whether a run is going: started and not ended. */
export function isRunActive(run: TeamRun | null): run is TeamRun {
  return run !== null && run.endedAt === undefined
}

/** The agents in the order the board lists them: by phase, then by start. */
export function orderedAgents(run: TeamRun): readonly TeamAgent[] {
  return [...run.agents].sort(
    (a, b) => a.phase - b.phase || a.startedAt - b.startedAt,
  )
}

/** Each phase's state: its newest agent of every role decides done or failed. */
export function phaseStatesOf(run: TeamRun): readonly PhaseState[] {
  return run.phases.map((phase, index) => {
    const agents = run.agents.filter(agent => agent.phase === index)

    if (agents.length === 0) {
      return 'pending'
    }

    const isMissingRole = phase.roles.some(
      role => !agents.some(agent => agent.role === role),
    )

    if (agents.some(agent => isBusy(agent.status))) {
      return 'active'
    }

    const newest = phase.roles.flatMap(role => {
      const latest = agents.filter(agent => agent.role === role).at(-1)

      return latest === undefined ? [] : [latest]
    })

    if (newest.some(agent => agent.status === PAUSED)) {
      return 'paused'
    }

    if (isMissingRole && run.endedAt === undefined) {
      return 'active'
    }

    return newest.some(agent => FAILED_STATUSES.has(agent.status)) ? 'failed' : 'done'
  })
}

/** The phase the run is in: the last active, else the first failed or pending, else the last. */
export function currentPhaseOf(run: TeamRun): number {
  const states = phaseStatesOf(run)
  const active = states.lastIndexOf('active')

  if (active >= 0) {
    return active
  }

  const paused = states.indexOf('paused')

  if (paused >= 0) {
    return paused
  }

  const open = states.findIndex(state => state === 'failed' || state === 'pending')

  return open >= 0 ? open : Math.max(0, states.length - 1)
}

/** Every agent's tokens added up. */
export function tokensOf(run: TeamRun): number {
  return run.agents.reduce((sum, agent) => sum + agent.tokens, 0)
}

/** The status line: the phase, who runs and the spend; the totals once it ended. */
export function statusLineOf(run: TeamRun): string {
  const tokens = `${formatTokens(tokensOf(run))} tok`

  if (run.endedAt !== undefined) {
    const failed = phaseStatesOf(run).filter(state => state === 'failed').length
    const count = run.agents.length
    const parts = [
      'Orchestrator · done',
      `${count} agent${count === 1 ? '' : 's'}`,
      ...(failed > 0 ? [`${failed} phase${failed === 1 ? '' : 's'} failed`] : []),
      tokens,
    ]

    return parts.join(' · ')
  }

  const running = run.agents.filter(agent => isBusy(agent.status)).length
  const needs = run.agents.filter(agent => agent.needs !== undefined).length
  const paused = run.agents.filter(agent => agent.status === PAUSED)
  const resets = paused.map(agent => agent.pause).find(pause => pause?.includes('resets'))

  return [
    'Orchestrator',
    `phase ${currentPhaseOf(run) + 1}/${run.phases.length}`,
    ...(running > 0 ? [`${running} running`] : []),
    ...(needs > 0 ? [`${needs} needs you`] : []),
    ...(paused.length > 0 ? [`paused${resets === undefined ? '' : `, ${resets.replace('usage limit · ', '')}`}`] : []),
    tokens,
  ].join(' · ')
}
