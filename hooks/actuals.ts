import { PLUGIN } from './limits'
import { formatTokens } from './plan'

/** The part of `$.agent.list()`'s entries this reads. */
export type AgentUsageRow = {
  readonly id: string
  readonly type: string
  readonly status?: string
  readonly usage?: readonly {
    readonly input_tokens: number
    readonly output_tokens: number
    readonly cache_read_input_tokens: number
    readonly cache_creation_input_tokens: number
  }[]
}

/** The statuses of an agent that has not ended. */
export const BUSY_STATUSES: ReadonlySet<string> = new Set(['pending', 'running', 'waiting'])

/**
 * Where the team stands: `none` when no agent of this plugin exists, `busy`
 * while any still runs or waits (a background agent outlives the turn that
 * started it), `done` once every one has ended.
 */
export function teamStateOf(
  agents: readonly AgentUsageRow[],
): 'none' | 'busy' | 'done' {
  const team = agents.filter(row => row.type.startsWith(`${PLUGIN}:`))

  if (team.length === 0) {
    return 'none'
  }

  return team.some(row => BUSY_STATUSES.has(row.status ?? '')) ? 'busy' : 'done'
}

/** The usage of every team agent seen so far, by agent id. */
export type Ledger = ReadonlyMap<string, AgentUsageRow>

/**
 * A new ledger with the team's agents from `agents` set over the old rows,
 * leaving out the `ignored` ids (agents of an earlier run). `$.agent.list()`
 * drops a finished subagent soon after it ends, so the line is built from what
 * was seen, not from the list at the end.
 */
export function withTeam(
  ledger: Ledger,
  agents: readonly AgentUsageRow[],
  ignored: ReadonlySet<string> = new Set(),
): Ledger {
  const team = agents.filter(
    row => row.type.startsWith(`${PLUGIN}:`) && !ignored.has(row.id),
  )

  return new Map([...ledger, ...team.map((row): [string, AgentUsageRow] => [row.id, row])])
}

/** What one agent's requests used: input, output and cache, all counted. */
export function tokensOf(row: AgentUsageRow): number {
  return (row.usage ?? []).reduce(
    (sum, one) =>
      sum +
      one.input_tokens +
      one.output_tokens +
      one.cache_read_input_tokens +
      one.cache_creation_input_tokens,
    0,
  )
}

/**
 * One line of what the team's agents really used, by role, to set against the
 * estimate; undefined when no agent of this plugin ran.
 */
export function actualsLine(agents: readonly AgentUsageRow[]): string | undefined {
  const prefix = `${PLUGIN}:`
  const byRole = new Map<string, number>()

  for (const row of agents) {
    if (row.type.startsWith(prefix)) {
      const role = row.type.slice(prefix.length)
      byRole.set(role, (byRole.get(role) ?? 0) + tokensOf(row))
    }
  }

  if (byRole.size === 0) {
    return undefined
  }

  const total = [...byRole.values()].reduce((sum, count) => sum + count, 0)
  const parts = [...byRole].map(([role, count]) => `${role} ${formatTokens(count)}`)

  return `Orchestrator actual: ~${formatTokens(total)} tokens (${parts.join(', ')})`
}
