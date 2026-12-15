import type { PluginOptions } from 'claude-code'

import type { TeamEstimate, TeamPhase } from '../types'
import { classify } from './classify'
import { estimate, tokensOfText } from './estimate'
import { FORCE_PREFIX, PERSONAL_ORIGINS } from './limits'
import { instructionsOf, phasesOf, summaryOf } from './plan'
import { ROLES, modelOf } from './roles'
import { fullTeam, selectRoles } from './select'

/** What of a `prompt.submit` input the decision reads. */
export type Submission = {
  readonly text: string
  readonly originKind: string
  readonly isMeta?: boolean
  readonly hasCommand: boolean
}

/** What to do with a prompt that gets the team. */
export type TeamPrompt = {
  readonly text: string
  readonly instructions: string
  readonly summary: string
  /** The phases the task needs and the token estimate, for the team view. */
  readonly phases: readonly TeamPhase[]
  readonly estimate: TeamEstimate
}

export function modelsOf(options: PluginOptions): ReadonlyMap<string, string> {
  return new Map(ROLES.map(role => [role.key, modelOf(role, options)]))
}

/** A prompt without its `team:` prefix, and whether it had one. */
export function parseForced(text: string): { readonly text: string; readonly isForced: boolean } {
  const trimmed = text.trimStart()
  const isForced = trimmed.toLowerCase().startsWith(FORCE_PREFIX)

  return { text: isForced ? trimmed.slice(FORCE_PREFIX.length).trim() : text, isForced }
}

/**
 * Classifies a task and estimates the team it needs: the roles the task calls
 * for, or all of them when the person forced the team with `team:`.
 */
export function planFor(text: string, options: PluginOptions, isForced = false) {
  const classification = classify(text)
  const selection = isForced ? fullTeam() : selectRoles(text, classification)
  const planned = estimate(
    selection.roles,
    modelsOf(options),
    classification.size,
    tokensOfText(text),
  )

  return { classification, selection, estimate: planned }
}

/**
 * Decides whether a prompt gets the team: only the person's own, never a
 * command or a meta prompt, when `team:` forces it or the mode is `auto` and
 * it reads as heavy coding. A forced team runs every role; an automatic one
 * only the roles the task needs. Undefined leaves the prompt alone.
 */
export function teamPromptFor(
  submission: Submission,
  options: PluginOptions,
): TeamPrompt | undefined {
  const isPersonal =
    PERSONAL_ORIGINS.has(submission.originKind) &&
    !submission.hasCommand &&
    submission.isMeta !== true

  if (!isPersonal) {
    return undefined
  }

  const { text, isForced } = parseForced(submission.text)

  // "team:" alone has no task to run.
  if (text === '') {
    return undefined
  }

  const { classification, selection, estimate: planned } = planFor(text, options, isForced)
  const isAutomatic = options.mode !== 'manual' && classification.isHeavyCoding

  return isForced || isAutomatic
    ? {
        text,
        instructions: instructionsOf(classification, planned, { isForced, skipped: selection.skipped }),
        summary: summaryOf(planned, selection.skipped),
        phases: phasesOf(planned),
        estimate: { total: planned.total, low: planned.low, high: planned.high },
      }
    : undefined
}
