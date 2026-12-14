import type { TeamRun } from '../types'
import { orderedAgents } from './team-state'

/** One role's run of cells in the token bar. */
export type BarSegment = { readonly role: string; readonly cells: number }

/** The token bar: each role's share of the spend, in phase order, and the cells still empty. */
export type TokenBar = { readonly segments: readonly BarSegment[]; readonly empty: number }

/** Each role's tokens, in the order its first agent is listed. */
export function spendByRole(run: TeamRun): readonly { role: string; tokens: number }[] {
  const order = [...new Set(orderedAgents(run).map(agent => agent.role))]

  return order.map(role => ({
    role,
    tokens: run.agents
      .filter(agent => agent.role === role)
      .reduce((sum, agent) => sum + agent.tokens, 0),
  }))
}

/**
 * The spend as `width` cells set against the estimate (against the spend once
 * it passes the estimate). Boundaries are rounded on the running total, so the
 * segments never add up to more than the bar.
 */
export function tokenBarOf(run: TeamRun, width: number): TokenBar {
  const spend = spendByRole(run)
  const total = spend.reduce((sum, one) => sum + one.tokens, 0)
  const scale = Math.max(run.estimate.total, total, 1)
  const cellsAt = (tokens: number) => Math.round((tokens / scale) * width)

  let running = 0
  const segments = spend.flatMap(({ role, tokens }) => {
    const before = cellsAt(running)
    running += tokens
    const cells = cellsAt(running) - before

    return cells > 0 ? [{ role, cells }] : []
  })

  return { segments, empty: Math.max(0, width - cellsAt(running)) }
}
