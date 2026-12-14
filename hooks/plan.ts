import type { Classification } from './classify'
import type { Estimate } from './estimate'
import { PLUGIN } from './limits'

/** `12345` as `12k`, `800` as `800`. */
export function formatTokens(count: number): string {
  return count < 1_000 ? String(count) : `${Math.round(count / 1_000)}k`
}

/** The one line the person sees when the team is triggered. */
export function summaryOf(estimate: Estimate): string {
  return (
    `Orchestrator: ${estimate.rows.length} agents · ` +
    `~${formatTokens(estimate.total)} tokens ` +
    `(${formatTokens(estimate.low)}–${formatTokens(estimate.high)})`
  )
}

/** The estimate as a markdown table, for the person and the coordinator. */
export function tableOf(estimate: Estimate): string {
  const lines = estimate.rows.map(
    ({ role, model, inputTokens, outputTokens, totalTokens }) =>
      `| ${role.title} | ${model} | ${formatTokens(inputTokens)} | ${formatTokens(outputTokens)} | ${formatTokens(totalTokens)} |`,
  )

  return [
    '| Role | Model | Input | Output | Total |',
    '| --- | --- | ---: | ---: | ---: |',
    ...lines,
    `| Coordinator (main thread) | session's | | | ${formatTokens(estimate.coordinatorTokens)} |`,
    `| **Estimate** | | | | **~${formatTokens(estimate.total)}** (${formatTokens(estimate.low)}–${formatTokens(estimate.high)}) |`,
  ].join('\n')
}

/** The roles of each phase, in the order the team runs them. */
export const PHASES: readonly (readonly string[])[] = [
  ['product-expert'],
  ['solutions-architect'],
  ['cto'],
  ['frontend-engineer', 'backend-engineer'],
  ['qa-engineer'],
  ['code-reviewer'],
  ['cto'],
]

export const PHASE_NOTES: readonly string[] = [
  'requirements and acceptance criteria',
  'design and the contracts between front end and back end',
  'review the design: APPROVE, or CHANGES REQUIRED (send it back to the architect, once)',
  'implement against the contracts, in parallel',
  'tests against the acceptance criteria',
  'review the diff as an outside reader and fix the real defects it finds; suggest the rest',
  'sign off the finished work against the requirements',
]

/** A phase's short name, for the team view's timeline. */
export const PHASE_TITLES: readonly string[] = [
  'Product',
  'Architect',
  'CTO review',
  'Implement',
  'QA',
  'Code review',
  'Sign-off',
]

/** A phase the task needs, as the plan and the team view both read it. */
export type PlannedPhase = {
  /** Its place among all six phases, from 0. */
  readonly number: number
  readonly title: string
  readonly note: string
  /** The role keys the task needs in it. */
  readonly roles: readonly string[]
}

/** The phases that apply to the estimate's roles, in order. */
export function phasesOf(estimate: Estimate): readonly PlannedPhase[] {
  const keys = new Set<string>(estimate.rows.map(({ role }) => role.key))

  return PHASES.flatMap((phaseKeys, number) => {
    const roles = phaseKeys.filter(key => keys.has(key))

    return roles.length === 0
      ? []
      : [
          {
            number,
            title: PHASE_TITLES[number] ?? '',
            note: PHASE_NOTES[number] ?? '',
            roles,
          },
        ]
  })
}

/** The phases that apply, in order, with the roles the task needs. */
function phasesFor(estimate: Estimate): readonly string[] {
  return phasesOf(estimate).map(
    phase =>
      `${phase.number + 1}. ` +
      `${phase.roles.map(key => `${PLUGIN}:${key}`).join(' + ')}: ${phase.note}`,
  )
}

/**
 * What the main model reads beside the prompt. It carries no text of the
 * prompt, only the plan, so the person's words are not copied or reshaped.
 */
export function instructionsOf(
  classification: Classification,
  estimate: Estimate,
): string {
  return [
    '<orchestrator>',
    `This request was classified as heavy coding work (${classification.size}). ` +
      'Run it as a team of specialist subagents, not alone. Use the Agent tool ' +
      'with these subagent_type values, one phase at a time, agents of the same ' +
      'phase in parallel:',
    ...phasesFor(estimate),
    '',
    'Each agent sees none of this conversation: write every brief to stand ' +
      'alone (goal, constraints, relevant files, what earlier phases decided). ' +
      'You coordinate and report; do not do their work yourself. If a role ' +
      'fails because its model is unavailable, run it again once with the ' +
      'Agent tool\'s model set to "sonnet". If an agent stops on a usage or rate ' +
      'limit, the team is paused: start no other agent and retry nothing; tell ' +
      'the person when the limit resets, and resume each paused agent (send it a ' +
      'message) once it has.',
    '',
    'Before the first agent, show the person this token estimate, as is:',
    tableOf(estimate),
    '</orchestrator>',
  ].join('\n')
}
