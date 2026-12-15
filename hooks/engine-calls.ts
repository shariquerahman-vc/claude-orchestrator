import type { EngineInterface, PluginOptions } from 'claude-code'

import { isAsciiOf, isColorlessOf, type Look, schemeOf } from './palette'
import type { Role } from './roles'
import { optionsWithRows } from './models'

/** Where the look is kept once read: one per registered module. */
export type LookCache = { look: Look | undefined }

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

/**
 * How the views draw: dark or light from the `/config` menu's `theme` row or
 * the terminal's COLORFGBG, no colour under NO_COLOR, ASCII Maestro in a
 * locale that is not UTF-8. Read once and kept. Each read stands alone: one a
 * surface does not answer (a test, a remote client) counts as unset, so it
 * falls to that value's default and the others still count.
 */
export async function lookOf($: EngineInterface, cache: LookCache): Promise<Look> {
  if (cache.look !== undefined) {
    return cache.look
  }

  // The scan lists the variables a module reads, so each name is written out.
  const unset = (): undefined => undefined
  const [rows, colorFgBg, noColor, lcAll, lcCtype, lang] = await Promise.all([
    $.config.list().catch(unset),
    $.env.get('COLORFGBG').catch(unset),
    $.env.get('NO_COLOR').catch(unset),
    $.env.get('LC_ALL').catch(unset),
    $.env.get('LC_CTYPE').catch(unset),
    $.env.get('LANG').catch(unset),
  ])
  const theme = rows?.find(row => row.key === 'theme')?.value
  const locale = [lcAll, lcCtype, lang].find(value => value !== undefined && value !== '')

  cache.look = {
    scheme: schemeOf(theme, colorFgBg),
    isColorless: isColorlessOf(noColor),
    isAscii: isAsciiOf(locale),
  }

  return cache.look
}

/**
 * ANTHROPIC_BASE_URL, which the model router's launcher sets. A surface that
 * does not answer (a test, a remote client) counts as unset.
 */
export async function baseUrlOf($: EngineInterface): Promise<string | undefined> {
  return $.env.get('ANTHROPIC_BASE_URL').catch(() => undefined)
}

/**
 * The plugin's options as they stand now: the ones the module loaded with,
 * overlaid with its settings rows, so a model picked a moment ago counts
 * before any reload. Settings that cannot be read leave the loaded options.
 */
export async function currentOptionsOf(
  $: EngineInterface,
  options: PluginOptions,
): Promise<PluginOptions> {
  const rows = await $.config.list().catch(() => [])

  return optionsWithRows(options, rows)
}

/** Registers (or, under the same name, replaces) a role's agent on `model`. */
export async function registerRole($: EngineInterface, role: Role, model: string): Promise<void> {
  await $.agent.register({
    name: role.key,
    description: role.description,
    prompt: role.prompt,
    tools: role.tools,
    model,
  })
}
