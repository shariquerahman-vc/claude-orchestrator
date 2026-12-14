import type { On } from 'claude-code'

/**
 * Answers `$.state` from a map in memory, as the engine keeps a plugin's own:
 * what a hook writes it reads back, and `initial` is what it holds at the
 * start, by `plugin.key`.
 */
export function memoryState(
  on: On,
  initial: Readonly<Record<string, unknown>> = {},
): ReadonlyMap<string, unknown> {
  const stored = new Map(Object.entries(initial))
  let version = 1

  on('state.get', (_$, e) => ({
    value: { value: stored.get(`${e.plugin}.${e.key}`), version },
  }) as never)
  on('state.set', (_$, e) => {
    stored.set(`${e.plugin}.${e.key}`, e.value)
    version += 1

    return { value: { isSet: true, version } } as never
  })

  return stored
}
