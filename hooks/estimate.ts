import {
  CHARS_PER_TOKEN,
  COORDINATOR_BASE_TOKENS,
  COORDINATOR_PER_AGENT_TOKENS,
  HIGH_FACTOR,
  LOW_FACTOR,
  SIZE_FACTORS,
} from './limits'
import type { Size } from './classify'
import type { Role } from './roles'

export type RoleEstimate = {
  readonly role: Role
  readonly model: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}

export type Estimate = {
  readonly rows: readonly RoleEstimate[]
  readonly coordinatorTokens: number
  readonly total: number
  readonly low: number
  readonly high: number
}

/** The model-independent part of a prompt's weight, in tokens. */
export function tokensOfText(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

/**
 * Estimates what running the team costs in tokens: each role's base scaled by
 * the task's size, with the prompt added to every role's input, plus the
 * coordinating main thread. A planning figure, not a quote: real agent loops
 * run from about 0.6x to 1.8x of it.
 */
export function estimate(
  roles: readonly Role[],
  models: ReadonlyMap<string, string>,
  size: Size,
  promptTokens: number,
): Estimate {
  const factor = SIZE_FACTORS[size]
  const hasDesign = roles.some(role => role.key === 'solutions-architect')
  const rows = roles.map((role): RoleEstimate => {
    // The CTO reviews the design and signs off the work; with no design to
    // review it makes one pass, not two.
    const passes = role.passes ?? 1
    const share = role.key === 'cto' && !hasDesign ? 1 / passes : 1
    const inputTokens = Math.round(role.baseInput * factor * share) + promptTokens
    const outputTokens = Math.round(role.baseOutput * factor * share)

    return {
      role,
      model: models.get(role.key) ?? role.defaultModel,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
    }
  })
  const coordinatorTokens =
    COORDINATOR_BASE_TOKENS + COORDINATOR_PER_AGENT_TOKENS * roles.length
  const total = rows.reduce((sum, row) => sum + row.totalTokens, coordinatorTokens)

  return {
    rows,
    coordinatorTokens,
    total,
    low: Math.round(total * LOW_FACTOR),
    high: Math.round(total * HIGH_FACTOR),
  }
}
