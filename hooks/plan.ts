import type { Classification } from './classify'
import type { Estimate } from './estimate'
import { PLUGIN } from './limits'
import type { SkippedRole } from './select'

/** `12345` as `12k`, `800` as `800`, `1_250_000` as `1.3M`. */
export function formatTokens(count: number): string {
  if (count < 1_000) {
    return String(count)
  }

  // "1000k" and "10000k" are too wide for a column: from a million, millions.
  const thousands = Math.round(count / 1_000)

  return thousands < 1_000 ? `${thousands}k` : `${(count / 1_000_000).toFixed(1)}M`
}

/** The most roles the toast names as left out; past it, only their number. */
const MAX_NAMED_SKIPPED = 3

/** The one line the person sees when the team is triggered. */
export function summaryOf(estimate: Estimate, skipped: readonly SkippedRole[] = []): string {
  const left =
    skipped.length === 0
      ? ''
      : skipped.length > MAX_NAMED_SKIPPED
        ? ` · left out: ${skipped.length} roles`
        : ` · left out: ${skipped.map(({ role }) => role.title).join(', ')}`
  const count = estimate.rows.length

  return (
    `Orchestrator: ${count} agent${count === 1 ? '' : 's'} · ` +
    `~${formatTokens(estimate.total)} tokens ` +
    `(${formatTokens(estimate.low)}–${formatTokens(estimate.high)})${left}`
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

/**
 * A phase's note, as it reads when earlier phases are left out: with no
 * Product Expert there are no written requirements, and with no Architect no
 * contracts, so the brief must carry what the person asked for.
 */
function noteOf(number: number, keys: ReadonlySet<string>): string {
  const hasRequirements = keys.has('product-expert')
  const hasDesign = keys.has('solutions-architect')

  switch (number) {
    case 3:
      return hasDesign
        ? PHASE_NOTES[3] ?? ''
        : 'implement what the person asked for, matching the codebase\'s conventions, in parallel'
    case 4:
      return hasRequirements
        ? PHASE_NOTES[4] ?? ''
        : 'tests for what the person asked for (state the acceptance criteria in the brief)'
    case 6:
      return hasRequirements ? PHASE_NOTES[6] ?? '' : 'sign off the finished work against the person\'s request'
    default:
      return PHASE_NOTES[number] ?? ''
  }
}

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

/** Index of the CTO's design review among the phases. */
const CTO_REVIEW_PHASE = 2

/** A phase the task needs, as the plan and the team view both read it. */
export type PlannedPhase = {
  /** Its place among all seven phases, from 0. */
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
    // With no architect there is no design for the CTO to review first.
    const isDesignReviewWithoutDesign =
      number === CTO_REVIEW_PHASE && !keys.has('solutions-architect')

    return roles.length === 0 || isDesignReviewWithoutDesign
      ? []
      : [
          {
            number,
            title: PHASE_TITLES[number] ?? '',
            note: noteOf(number, keys),
            roles,
          },
        ]
  })
}

/** The phases that apply, in order, with the roles the task needs. */
function phasesFor(estimate: Estimate): readonly string[] {
  return phasesOf(estimate).map(
    (phase, index) =>
      `${index + 1}. ` +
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
  options: { readonly isForced?: boolean; readonly skipped?: readonly SkippedRole[] } = {},
): string {
  const skipped = options.skipped ?? []
  const why = options.isForced === true
    ? `The person asked for the full team (${classification.size} task).`
    : `This request was classified as heavy coding work (${classification.size}).`

  return [
    '<orchestrator>',
    `${why} ` +
      'Run it as a team of specialist subagents, not alone. Use the Agent tool ' +
      'with these subagent_type values, one phase at a time, agents of the same ' +
      'phase in parallel:',
    ...phasesFor(estimate),
    ...(skipped.length === 0
      ? []
      : [
          '',
          'Not needed for this task, so do not run them: ' +
            skipped.map(({ role, reason }) => `${PLUGIN}:${role.key} (${reason})`).join('; ') +
            '.',
        ]),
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
