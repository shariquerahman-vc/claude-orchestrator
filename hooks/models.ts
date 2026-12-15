import type { PluginOptions, SelectOption } from 'claude-code'

import {
  CLAUDE_MODEL_CHOICES,
  COMMAND,
  MAX_ADDED_MODELS,
  MODEL_ID_PATTERN,
  MODELS_ARGUMENT,
  PLUGIN,
  QUOTED_ID_MAX_CHARS,
} from './limits'
import { ROLES, type Role } from './roles'
import { isClaudeModel } from './routing'

/** What the picker makes of a model id typed into its field. */
export type AddCheck =
  | { readonly isValid: true; readonly model: string; readonly added: readonly string[] }
  | { readonly isValid: false; readonly reason: string }

/** The command that opens the picker, as a notice names it. */
const PICKER_COMMAND = `/${COMMAND} ${MODELS_ARGUMENT}`

function isWellFormed(model: string): boolean {
  return MODEL_ID_PATTERN.test(model)
}

/** An id as a notice quotes it: one line, no control characters, cut short. */
function quoted(raw: string): string {
  const line = raw.replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '').trim()

  return line.length > QUOTED_ID_MAX_CHARS ? `${line.slice(0, QUOTED_ID_MAX_CHARS - 1)}…` : line
}

function isSameModel(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * The third-party models the store holds, as the picker may trust them: a
 * list of well-formed ids that are not Claude's, each once, in order, at most
 * MAX_ADDED_MODELS. Anything else the store holds counts as nothing.
 */
export function addedModelsOf(stored: unknown): readonly string[] {
  if (!Array.isArray(stored)) {
    return []
  }

  return stored
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.trim())
    .filter(model => isWellFormed(model) && !isClaudeModel(model))
    .reduce<readonly string[]>(
      (kept, model) => (kept.some(one => isSameModel(one, model)) ? kept : [...kept, model]),
      [],
    )
    .slice(0, MAX_ADDED_MODELS)
}

/** Whether `raw`, typed into the picker's field, can be added, and the list it makes. */
export function checkAdd(raw: string, added: readonly string[]): AddCheck {
  const model = raw.trim()

  if (model === '') {
    return { isValid: false, reason: 'Type a model id first.' }
  }

  if (!isWellFormed(model)) {
    return {
      isValid: false,
      reason: `"${quoted(model)}" is not a model id: letters, digits and . _ : / - only, up to 100 characters.`,
    }
  }

  if (isClaudeModel(model)) {
    return { isValid: false, reason: `${model} is a Claude model: pick it from a role's list.` }
  }

  const existing = added.find(one => isSameModel(one, model))

  if (existing !== undefined) {
    return { isValid: false, reason: `${existing} is already added.` }
  }

  if (added.length >= MAX_ADDED_MODELS) {
    return { isValid: false, reason: `Up to ${MAX_ADDED_MODELS} third-party models: remove one first.` }
  }

  return { isValid: true, model, added: [...added, model] }
}

/** The added models without `model`. */
export function withoutModel(added: readonly string[], model: string): readonly string[] {
  return added.filter(one => one !== model)
}

/** The titles of the roles that run on `model`, whatever its case, in team order. */
export function rolesUsing(model: string, models: ReadonlyMap<string, string>): readonly string[] {
  return ROLES.filter(role => isSameModel(models.get(role.key) ?? '', model)).map(role => role.title)
}

/**
 * What a role's picker offers: the Claude models, every added third-party
 * model, and the role's own model when it is neither (set before the picker,
 * or a full Claude id), so the picker always shows what the role runs on.
 */
export function choicesFor(current: string, added: readonly string[]): readonly SelectOption[] {
  const claude = CLAUDE_MODEL_CHOICES.map(model => ({ value: model }))
  const thirdParty = added.map(model => ({ value: model, label: `${model} (third-party)` }))
  const listed = [...claude, ...thirdParty]
  const own = listed.some(option => option.value === current)
    ? []
    : [{ value: current, label: isClaudeModel(current) ? current : `${current} (third-party)` }]

  return [...listed, ...own]
}

/** A role's settings row: `<plugin>.<option>`, what `$.config.set` takes. */
export function optionKeyOf(role: Role): string | undefined {
  return role.modelOption === undefined ? undefined : `${PLUGIN}.${role.modelOption}`
}

/** The role whose model a settings row holds, or undefined for any other row. */
export function roleOfOptionKey(key: string): Role | undefined {
  return ROLES.find(role => optionKeyOf(role) === key)
}

/**
 * The options the module loaded with, overlaid with this plugin's settings
 * rows as they stand now: a pick lands in the rows before any reload hands
 * the module new options.
 */
export function optionsWithRows(
  options: PluginOptions,
  rows: readonly { readonly key: string; readonly value: unknown }[],
): PluginOptions {
  const prefix = `${PLUGIN}.`
  const ours = rows
    .filter(row => row.key.startsWith(prefix))
    .map(row => [row.key.slice(prefix.length), row.value] as const)
    .filter((entry): entry is readonly [string, string | number | boolean | readonly string[]] =>
      ['string', 'number', 'boolean'].includes(typeof entry[1]) || Array.isArray(entry[1]),
    )

  return { ...options, ...Object.fromEntries(ours) }
}

/**
 * Why a role model set outside the picker is refused: a third-party model
 * that was not added through it. A Claude model, an added one, and a value
 * that is not a model id (the role falls back to its default) go through.
 */
export function handTypedRefusal(value: string, added: readonly string[]): string | undefined {
  const model = value.trim()

  if (!isWellFormed(model) || isClaudeModel(model) || added.some(one => isSameModel(one, model))) {
    return undefined
  }

  return `${quoted(model)} is a third-party model: add it with ${PICKER_COMMAND} first, then pick it for the role there.`
}
