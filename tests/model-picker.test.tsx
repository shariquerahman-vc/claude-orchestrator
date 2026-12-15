import { describe, expect, mock, test, tier } from 'claude-code/testing'

tier('user')

import type { On } from 'claude-code'


const MODELS_PANE = {
  plugin: 'orchestrator',
  component: 'Pane',
  requestId: 'orchestrator-models',
  surface: 'terminal',
} as const

const PANE_PROPS = {
  title: 'Orchestrator models',
  isFocused: true,
  bodyColumns: 72,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 30 },
  view: {},
} as const

const SESSION = { cwd: '/repo' } as never
const STORE_KEY = 'thirdPartyModels'

type Registered = { name: string; model?: string }
type ConfigWrite = { key: string; value: unknown }

/** The variable an `env.get` asks for, however the event spells it. */
function envName(e: unknown): string | undefined {
  const asked = e as { name?: string; key?: string }

  return asked.name ?? asked.key
}

/**
 * The engine beneath the model picker (the kit answers `$.state`): a store in memory, agents and
 * commands that register (recorded), settings rows the plugin writes
 * (recorded, refused when `deny` is set), a pane that opens, and an
 * environment with or without the model router.
 */
function pickerEngine(
  on: On,
  {
    store = {},
    deny,
    baseUrl,
    isPlaced = true,
    raceWith,
    isStoreDown = false,
    isConfigDown = false,
  }: {
    store?: Record<string, unknown>
    deny?: string
    baseUrl?: string
    isPlaced?: boolean
    /** What another session writes to the list just before this one's first conditional write. */
    raceWith?: readonly string[]
    isStoreDown?: boolean
    isConfigDown?: boolean
  } = {},
) {
  const registered: Registered[] = []
  const writes: ConfigWrite[] = []
  const opened: { id: string; focus?: true }[] = []
  const rows = new Map<string, unknown>()
  const kept = new Map(Object.entries(store))
  const versions = new Map<string, number>()
  let race = raceWith

  on('store.get', (_$, e) => {
    if (isStoreDown) {
      return { deny: 'store unavailable' } as never
    }

    return { value: kept.get(e.key), version: versions.get(e.key) ?? 0 } as never
  })
  on('store.set', (_$, e) => {
    if (race !== undefined) {
      kept.set(e.key, race)
      versions.set(e.key, (versions.get(e.key) ?? 0) + 1)
      race = undefined
    }

    const version = versions.get(e.key) ?? 0

    if (e.ifVersion !== undefined && e.ifVersion !== version) {
      return { value: { isSet: false, version } } as never
    }

    kept.set(e.key, e.value)
    versions.set(e.key, version + 1)

    return { value: { isSet: true, version: version + 1 } } as never
  })
  mock.clock(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('agent.register', (_$, e) => {
    registered.push(e)

    return { value: { agent: `orchestrator:${e.name}` } as never }
  })
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', (_$, e) => {
    opened.push({ id: e.id, focus: e.focus })

    return { value: { isPlaced } } as never
  })
  on('ui.close', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: envName(e) === 'ANTHROPIC_BASE_URL' ? baseUrl : undefined }) as never)
  on('config.list', () => {
    if (isConfigDown) {
      return { deny: 'settings unavailable' } as never
    }

    return {
      value: [...rows].map(([key, value]) => ({ key, value, label: key, kind: 'text', isLocked: false })),
    } as never
  })
  on('config.set', (_$, e) => {
    if (deny !== undefined) {
      return { deny }
    }

    writes.push({ key: e.key, value: e.value })
    rows.set(e.key, e.value)

    return { value: e.value }
  })

  return { registered, writes, opened, rows, kept }
}

/** A role model typed into /config by the person. */
function typed(key: string, value: string) {
  return {
    key,
    value,
    previous: 'sonnet',
    provider: { plugin: 'orchestrator', tier: 'user' },
    origin: { kind: 'composer' },
  } as never
}

describe('/orchestrate models', () => {
  test('opens the model picker with the keyboard', async ($, on) => {
    const { opened } = pickerEngine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: 'models' } as never)

    expect(opened).toEqual([{ id: 'orchestrator-models', focus: true }])
    expect(text).toContain('Model picker opened')
  })

  test('says so when the surface has no room', async ($, on) => {
    pickerEngine(on, { isPlaced: false })
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: 'models' } as never)

    expect(text).toContain('no room')
  })

  test('/orchestrate with no task names the picker', async ($, on) => {
    pickerEngine(on)
    await $.session.start(SESSION)

    const { text } = await $.command.run({ command: 'orchestrate', args: '' } as never)

    expect(text).toContain('/orchestrate models')
  })
})

describe('model picker pane', () => {
  test('shows every role with its model, and the field to add a third-party one', async ($, on) => {
    pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] } })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    const selects = await ui.findAll({ type: 'Select' })
    const frontend = await ui.find({ key: 'role:frontend-engineer' })

    expect(selects).toHaveLength(7)
    expect(frontend?.props.value).toBe('sonnet')
    expect((frontend?.props.options as { value: string }[]).map(option => option.value)).toContain('glm-5.4')
    expect((await ui.find({ key: 'add-model' }))?.type).toBe('Input')
    expect((await ui.find({ key: 'remove:glm-5.4' }))?.type).toBe('Button')
    await ui.unmount()
  })

  test('adding a model keeps it across sessions and offers it to every role', async ($, on) => {
    const { kept } = pickerEngine(on)
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.input({ key: 'add-model', text: ' glm-5.4 ' })

    expect(kept.get(STORE_KEY)).toEqual(['glm-5.4'])
    expect((await ui.find({ type: 'Text', text: /Added glm-5\.4/ }))?.text).toBeDefined()

    const qa = await ui.find({ key: 'role:qa-engineer' })

    expect((qa?.props.options as { value: string }[]).map(option => option.value)).toContain('glm-5.4')
    await ui.unmount()
  })

  test('a model id that is not one is refused, with the reason, and nothing is kept', async ($, on) => {
    const { kept } = pickerEngine(on)
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.input({ key: 'add-model', text: 'opus' })

    expect(kept.get(STORE_KEY)).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /is a Claude model/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('picking a model for a role writes its setting and re-registers its agent', async ($, on) => {
    const { writes, registered } = pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] }, baseUrl: 'http://127.0.0.1:8790' })
    await $.session.start(SESSION)
    registered.length = 0

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.select({ key: 'role:frontend-engineer', value: 'glm-5.4' })

    expect(writes).toEqual([{ key: 'orchestrator.frontendModel', value: 'glm-5.4' }])
    expect(registered).toEqual([expect.objectContaining({ name: 'frontend-engineer', model: 'glm-5.4' })])
    expect((await ui.find({ type: 'Text', text: /Frontend Engineer now runs on glm-5\.4/ }))?.text).toBeDefined()
    expect((await ui.find({ key: 'role:frontend-engineer' }))?.props.value).toBe('glm-5.4')
    await ui.unmount()
  })

  test('a pick the settings refuse says why and registers nothing', async ($, on) => {
    const { registered } = pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] }, deny: 'managed by your organization' })
    await $.session.start(SESSION)
    registered.length = 0

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.select({ key: 'role:qa-engineer', value: 'glm-5.4' })

    expect(registered).toEqual([])
    expect((await ui.find({ type: 'Text', text: /managed by your organization/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('a model no role uses can be removed', async ($, on) => {
    const { kept } = pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4', 'kimi-k3'] } })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.press({ key: 'remove:glm-5.4' })

    expect(kept.get(STORE_KEY)).toEqual(['kimi-k3'])
    expect(await ui.find({ key: 'remove:glm-5.4' })).toBeUndefined()
    await ui.unmount()
  })

  test('a model a role runs on is not removed', { options: { reviewerModel: 'glm-5.4' } }, async ($, on) => {
    const { kept } = pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] } })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.press({ key: 'remove:glm-5.4' })

    expect(kept.get(STORE_KEY)).toEqual(['glm-5.4'])
    expect((await ui.find({ type: 'Text', text: /in use by Code Reviewer/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('a model added in another session meanwhile is kept beside this one', async ($, on) => {
    const { kept } = pickerEngine(on, { raceWith: ['kimi-k3'] })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.input({ key: 'add-model', text: 'glm-5.4' })

    expect(kept.get(STORE_KEY)).toEqual(['kimi-k3', 'glm-5.4'])
    expect((await ui.find({ type: 'Text', text: /Added glm-5\.4/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('a model a role runs on in another case is not removed either', { options: { qaModel: 'glm-5.4' } }, async ($, on) => {
    const { kept } = pickerEngine(on, { store: { [STORE_KEY]: ['GLM-5.4'] } })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.press({ key: 'remove:GLM-5.4' })

    expect(kept.get(STORE_KEY)).toEqual(['GLM-5.4'])
    expect((await ui.find({ type: 'Text', text: /in use by QA Engineer/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('a store that cannot be read is said in the pane, not thrown', async ($, on) => {
    pickerEngine(on, { isStoreDown: true })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    await ui.input({ key: 'add-model', text: 'glm-5.4' })

    expect((await ui.find({ type: 'Text', text: /Could not add the model: .*store unavailable/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('settings that cannot be read leave the models the module loaded with', { options: { backendModel: 'opus' } }, async ($, on) => {
    pickerEngine(on, { isConfigDown: true })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })

    expect((await ui.find({ key: 'role:backend-engineer' }))?.props.value).toBe('opus')
    await ui.unmount()
  })

  test('a role set to a third-party model before the picker still gets the router hint', { options: { frontendModel: 'glm-4.6' } }, async ($, on) => {
    pickerEngine(on)
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })
    const frontend = await ui.find({ key: 'role:frontend-engineer' })

    expect(frontend?.props.value).toBe('glm-4.6')
    expect((await ui.find({ type: 'Text', text: /claude-models/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('warns that a third-party model needs the router when none is in front', async ($, on) => {
    pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] } })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })

    expect((await ui.find({ type: 'Text', text: /claude-models/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('says nothing of the router when it is in front', async ($, on) => {
    pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] }, baseUrl: 'http://127.0.0.1:8790' })
    await $.session.start(SESSION)

    const ui = await $.ui.mount({ ...MODELS_PANE, props: PANE_PROPS })

    expect(await ui.find({ type: 'Text', text: /claude-models/ })).toBeUndefined()
    await ui.unmount()
  })
})

describe('a role model set outside the picker', () => {
  test('a third-party model nobody added is refused, naming the picker', async ($, on) => {
    const { writes } = pickerEngine(on)
    await $.session.start(SESSION)

    const result = await $.config.set(typed('orchestrator.backendModel', 'glm-5.4'))

    expect(result.deny).toContain('/orchestrate models')
    expect(writes).toEqual([])
  })

  test('a third-party model added through the picker goes through', async ($, on) => {
    const { writes } = pickerEngine(on, { store: { [STORE_KEY]: ['glm-5.4'] } })
    await $.session.start(SESSION)

    const result = await $.config.set(typed('orchestrator.backendModel', 'glm-5.4'))

    expect(result.deny).toBeUndefined()
    expect(writes).toEqual([{ key: 'orchestrator.backendModel', value: 'glm-5.4' }])
  })

  test('with the store unreadable, a third-party model is refused and a Claude model goes through', async ($, on) => {
    const { writes } = pickerEngine(on, { isStoreDown: true })
    await $.session.start(SESSION)

    const refused = await $.config.set(typed('orchestrator.qaModel', 'glm-5.4'))
    await $.config.set(typed('orchestrator.qaModel', 'haiku'))

    expect(refused.deny).toContain('/orchestrate models')
    expect(writes).toEqual([{ key: 'orchestrator.qaModel', value: 'haiku' }])
  })

  test('a Claude model, and any other row, go through', async ($, on) => {
    const { writes } = pickerEngine(on)
    await $.session.start(SESSION)

    await $.config.set(typed('orchestrator.backendModel', 'opus'))
    await $.config.set(typed('orchestrator.mode', 'manual'))

    expect(writes).toEqual([
      { key: 'orchestrator.backendModel', value: 'opus' },
      { key: 'orchestrator.mode', value: 'manual' },
    ])
  })
})
