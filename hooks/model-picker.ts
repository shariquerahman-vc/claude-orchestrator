import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import {
  ADDED_MODELS_KEY,
  ADDED_MODELS_WRITE_ATTEMPTS,
  MODELS_PANE_ID,
  MODELS_PANE_TITLE,
  PANE_COLUMNS,
  PLUGIN,
} from './limits'
import {
  type LookCache,
  baseUrlOf,
  currentOptionsOf,
  lookOf,
  messageOf,
  registerRole,
} from './engine-calls'
import { addedModelsOf, checkAdd, handTypedRefusal, optionKeyOf, roleOfOptionKey, rolesUsing, withoutModel } from './models'
import { ROLES } from './roles'
import { modelsOf } from './submit'
import { modelsPane } from './views/models-pane'

// The scan reads an atom only where it is declared, so it sits in the file
// that reads and writes it. Change the tag when a notice's fields change.
/** The picker's last notice: what a pick, an add or a remove came to. */
const noticeAtom = atom({ plugin: 'orchestrator', key: 'modelNotice' } as const, null, {
  shape: 'model-notice-1',
})

/** The third-party models added through the picker; nothing when the store cannot be read. */
async function addedOf($: EngineInterface): Promise<readonly string[]> {
  return addedModelsOf(await $.store.get(ADDED_MODELS_KEY))
}

async function say($: EngineInterface, text: string, isError: boolean): Promise<void> {
  await update($, noticeAtom, () => ({ text, isError }))
}

/** Runs a picker action; a failure is logged and shown in the pane, never thrown into the engine. */
async function acting($: EngineInterface, what: string, work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch (error: unknown) {
    $.ui.log(`${PLUGIN}: model picker: could not ${what}: ${messageOf(error)}`)
    await say($, `Could not ${what}: ${messageOf(error)}`, true).catch(() => undefined)
  }
}

/** What a change to the added models comes to: the new list and its notice, or why it is refused. */
type AddedChange =
  | { readonly added: readonly string[]; readonly notice: string }
  | { readonly refusal: string }

/**
 * Changes the added models, which every session shares: the list is read with
 * its version and written only while it stands there, so a write another
 * session made meanwhile is read again and kept, not overwritten.
 */
async function changeAdded(
  $: EngineInterface,
  change: (added: readonly string[]) => AddedChange,
): Promise<void> {
  for (let attempt = 0; attempt < ADDED_MODELS_WRITE_ATTEMPTS; attempt += 1) {
    const stored = await $.store.get(ADDED_MODELS_KEY, { isVersioned: true })
    const result = change(addedModelsOf(stored.value))

    if ('refusal' in result) {
      await say($, result.refusal, true)

      return
    }

    const { isSet } = await $.store.set(ADDED_MODELS_KEY, result.added, { ifVersion: stored.version })

    if (isSet) {
      await say($, result.notice, false)

      return
    }
  }

  await say($, 'Another session changed the third-party models meanwhile: try again.', true)
}

async function addModel($: EngineInterface, text: string): Promise<void> {
  await changeAdded($, added => {
    const check = checkAdd(text, added)

    return check.isValid
      ? { added: check.added, notice: `Added ${check.model}. Pick it for a role above.` }
      : { refusal: check.reason }
  })
}

async function removeModel($: EngineInterface, options: PluginOptions, model: string): Promise<void> {
  const users = rolesUsing(model, modelsOf(await currentOptionsOf($, options)))

  if (users.length > 0) {
    const them = users.length === 1 ? 'it' : 'them'

    await say($, `${model} is in use by ${users.join(', ')}: pick another model for ${them} first.`, true)

    return
  }

  await changeAdded($, added => ({ added: withoutModel(added, model), notice: `Removed ${model}.` }))
}

/**
 * Sets a role's model: its settings row (which reloads the module with the
 * new options), and its agent re-registered at once, so the next spawn uses it
 * whether or not the reload has come. A third-party model must have been added.
 */
async function pickModel($: EngineInterface, roleKey: string, model: string): Promise<void> {
  const role = ROLES.find(one => one.key === roleKey)
  const key = role === undefined ? undefined : optionKeyOf(role)

  if (role === undefined || key === undefined) {
    return
  }

  const refusal = handTypedRefusal(model, await addedOf($))

  if (refusal !== undefined) {
    await say($, refusal, true)

    return
  }

  const { deny } = await $.config.set({ key, value: model })

  if (deny !== undefined) {
    await say($, `Could not set ${role.title}'s model: ${deny}`, true)

    return
  }

  await registerRole($, role, model)
  await say($, `${role.title} now runs on ${model}.`, false)
}

/** Opens the model picker with the keyboard, its last notice cleared; false where there is no room. */
export async function openModelsPane($: EngineInterface): Promise<boolean> {
  // A notice left from an earlier visit is stale; one that cannot be cleared does not stop the pane.
  await update($, noticeAtom, () => null).catch((error: unknown) =>
    $.ui.log(`${PLUGIN}: model picker: ${messageOf(error)}`),
  )

  const placed = await $.ui.open({
    id: MODELS_PANE_ID,
    title: MODELS_PANE_TITLE,
    columns: PANE_COLUMNS,
    focus: true,
    closeOnEscape: true,
  })

  return placed.isPlaced
}

/**
 * Registers the model picker: the pane where each role's model is picked and
 * third-party models are added, and the gate that keeps a third-party model
 * out of a role's settings row until it was added there.
 *
 * @param on the engine's registrar
 * @param options the options the module loaded with
 * @param cache where the module keeps the look once read
 */
export function registerModelPicker(on: On, options: PluginOptions, cache: LookCache): void {
  on('ui.render', { component: 'Pane', requestId: MODELS_PANE_ID }, async ($, e) => {
    const [notice, added, current, baseUrl, look] = await Promise.all([
      read($, noticeAtom),
      addedOf($).catch(() => []),
      currentOptionsOf($, options),
      baseUrlOf($),
      lookOf($, cache),
    ])

    return modelsPane(
      $.ui.resolve(e),
      {
        models: modelsOf(current),
        added,
        notice,
        isRouted: baseUrl !== undefined && baseUrl.trim() !== '',
        look,
      },
      {
        onPick: (roleKey, model) => acting($, 'set the model', () => pickModel($, roleKey, model)),
        onAdd: text => acting($, 'add the model', () => addModel($, text)),
        onRemove: model => acting($, 'remove the model', () => removeModel($, options, model)),
        onClose: () =>
          $.ui.close({ id: MODELS_PANE_ID }).catch((error: unknown) =>
            $.ui.log(`${PLUGIN}: model picker: ${messageOf(error)}`),
          ),
      },
    )
  })

  // A third-party model reaches a role only through the picker: one typed into
  // /config, or set by another plugin, is refused until it was added there.
  // The picker's own writes skip this plugin's hooks.
  on('config.set', async ($, e, next) => {
    if (roleOfOptionKey(e.key) === undefined || typeof e.value !== 'string') {
      return next(e)
    }

    let added: readonly string[] = []

    try {
      added = await addedOf($)
    } catch (error: unknown) {
      $.ui.log(`${PLUGIN}: model picker: could not read the added models: ${messageOf(error)}`)
    }

    const refusal = handTypedRefusal(e.value, added)

    return refusal === undefined ? next(e) : { deny: refusal }
  })
}
