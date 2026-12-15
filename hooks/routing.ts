import { FALLBACK_MODEL } from './limits'
import { ROLES, roleTitleOf } from './roles'

/** Claude Code's own model aliases: Anthropic serves them without a router. */
const CLAUDE_ALIASES: ReadonlySet<string> = new Set([
  'default',
  'best',
  'opus',
  'sonnet',
  'haiku',
  'fable',
  'opusplan',
])

/** A Claude model id: `claude-…`, or a cloud provider's `anthropic.claude-…` / `us.anthropic.claude-…`. */
const CLAUDE_ID = /^(?:claude|(?:[a-z0-9-]+\.)?anthropic\.)/i

/** A trailing `[1m]`-style context suffix, which does not change whose model it is. */
const CONTEXT_SUFFIX = /\[[^\]]*\]$/

/** Whether Anthropic serves `model` directly, so no router is needed for it. */
export function isClaudeModel(model: string): boolean {
  const bare = model.trim().replace(CONTEXT_SUFFIX, '').toLowerCase()

  return CLAUDE_ALIASES.has(bare) || CLAUDE_ID.test(bare)
}

/** A third-party model and the roles set to it. */
export type UnroutedModel = { readonly model: string; readonly roles: readonly string[] }

/**
 * The third-party models among `models` (role key → model) that this session
 * cannot reach: it was not started through a router, so `ANTHROPIC_BASE_URL`
 * is unset. Only the roles in `only` count, when given. Empty when every
 * model is Claude's or a router is in front.
 */
export function unroutedModels(
  models: ReadonlyMap<string, string>,
  baseUrl: string | undefined,
  only?: ReadonlySet<string>,
): readonly UnroutedModel[] {
  if (baseUrl !== undefined && baseUrl.trim() !== '') {
    return []
  }

  const byModel = ROLES.filter(role => only === undefined || only.has(role.key))
    .map(role => ({ role: role.key, model: models.get(role.key) }))
    .filter((entry): entry is { role: typeof entry.role; model: string } =>
      entry.model !== undefined && !isClaudeModel(entry.model),
    )
    .reduce<ReadonlyMap<string, readonly string[]>>(
      (grouped, { role, model }) => new Map([...grouped, [model, [...(grouped.get(model) ?? []), roleTitleOf(role)]]]),
      new Map(),
    )

  return [...byModel].map(([model, roles]) => ({ model, roles }))
}

/** The warning for models the session cannot reach, or undefined when there are none. */
export function routerWarningOf(unrouted: readonly UnroutedModel[]): string | undefined {
  if (unrouted.length === 0) {
    return undefined
  }

  const list = unrouted.map(({ model, roles }) => `${model} (${roles.join(', ')})`).join('; ')

  return (
    `Warning: ${list} ${unrouted.length === 1 ? 'is a third-party model' : 'are third-party models'}, ` +
    'and this session was not started through the model router. Quit and start Claude Code with ' +
    `claude-models (set up with: model-router setup <provider>), or ${unrouted.length === 1 ? 'that role fails' : 'those roles fail'} ` +
    `and ${unrouted.length === 1 ? 'is' : 'are'} run again on ${FALLBACK_MODEL}.`
  )
}
