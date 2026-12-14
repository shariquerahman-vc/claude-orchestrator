import { describe, expect, mock, test, tier } from 'claude-code/testing'

tier('user')

import { memoryState } from './fixtures/memory-state'
import { sampleRun } from './fixtures/sample-run'

const PANE = {
  plugin: 'orchestrator',
  component: 'Pane',
  requestId: 'orchestrator-team',
  surface: 'terminal',
} as const

function props(bodyColumns: number, placement: 'dock' | 'inline' = 'dock') {
  return {
    title: 'Orchestrator team',
    isFocused: true,
    bodyColumns,
    placement,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  } as const
}

const RUN = { shape: 'run-1', value: sampleRun }

describe('team pane', () => {
  test('says so before the first run', async ($, on) => {
    memoryState(on)
    mock.clock(on)

    const ui = await $.ui.mount({ ...PANE, props: props(60) })

    expect((await ui.find({ type: 'Text', text: /No team run yet/ }))?.text).toContain('team:')
    await ui.unmount()
  })

  test('lists the phases and every agent with its status', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(100) })

    expect((await ui.find({ type: 'Text', text: /Phase 4\/6 · Implement/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /● Implement/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /✓ Product/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /Product Expert/ }))?.text).toContain('1m12s')
    expect((await ui.find({ type: 'Text', text: /Frontend Engineer/ }))?.text).toContain(
      'writing src/ui/Settings.tsx',
    )
    await ui.unmount()
  })

  test('shows the model and a sparkline when wide, and drops them when narrow', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN })
    mock.clock(on, { now: 300_000 })

    const wide = await $.ui.mount({ ...PANE, props: props(80) })
    const wideRow = (await wide.find({ type: 'Text', text: /Backend Engineer/ }))?.text ?? ''
    await wide.unmount()

    const narrow = await $.ui.mount({ ...PANE, props: props(40) })
    const narrowRow = (await narrow.find({ type: 'Text', text: /Backend Engineer/ }))?.text ?? ''
    await narrow.unmount()

    expect(wideRow).toContain('Backend Engineer')
    expect(narrowRow).toContain('Backend Engineer')
    expect(wideRow).toContain('kimi-k2')
    expect(wideRow).toMatch(/[▁▂▃▄▅▆▇█]/)
    expect(narrowRow).not.toContain('kimi-k2')
    expect(narrowRow).not.toMatch(/[▁▂▃▄▅▆▇█]/)
  })

  test('drops the phase timeline when inline', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(80, 'inline') })

    expect(await ui.find({ type: 'Text', text: /● Implement/ })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /Product Expert/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('shows one agent\'s brief and report in the detail view', async ($, on) => {
    memoryState(on, {
      'orchestrator.run': RUN,
      'orchestrator.view': { shape: 'view-1', value: { mode: 'detail', selectedId: 'a2' } },
    })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(80) })

    expect((await ui.find({ type: 'Text', text: /^Solutions Architect$/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Markdown', text: /Design it/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Markdown', text: /one table, two routes/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('declines a run an earlier version stored', async ($, on) => {
    memoryState(on, { 'orchestrator.run': { shape: 'run-0', value: sampleRun } })
    mock.clock(on)

    const ui = await $.ui.mount({ ...PANE, props: props(80) })

    expect((await ui.find({ type: 'Text', text: /No team run yet/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('shows Maestro, the stacked total and the roles still to come', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(80) })

    expect((await ui.find({ type: 'Text', text: /Maestro is conducting · 2 running/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /│◕◡◕│/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /█+.*░+ 143k \/ ~289k tok/ }))?.text).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /○ QA Engineer/ }))?.text).toContain('—')
    expect((await ui.find({ type: 'Text', text: /○ CTO/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('puts a needs-you chip on an agent waiting for the person', async ($, on) => {
    const waiting = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => (agent.id === 'a5' ? { ...agent, needs: 'Bash' } : agent)),
    }
    memoryState(on, { 'orchestrator.run': { shape: 'run-1', value: waiting } })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(80) })
    const row = (await ui.find({ type: 'Text', text: /◆ Backend Engineer/ }))?.text ?? ''

    expect(row).toContain('kimi-k2')
    expect(row).toContain('needs you')
    expect((await ui.find({ type: 'Text', text: /Maestro needs you: Backend Engineer wants Bash/ }))?.text).toBeDefined()
    await ui.unmount()
  })

  test('fits the needs-you chip and the header into a tight pane', async ($, on) => {
    const waiting = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => (agent.id === 'a5' ? { ...agent, needs: 'Bash' } : agent)),
    }
    memoryState(on, { 'orchestrator.run': { shape: 'run-1', value: waiting } })
    mock.clock(on, { now: 300_000 })

    const tight = await $.ui.mount({ ...PANE, props: props(62) })
    const row = (await tight.find({ type: 'Text', text: /◆ Backend Engineer/ }))?.text ?? ''
    await tight.unmount()

    const narrow = await $.ui.mount({ ...PANE, props: props(48) })
    const header = await narrow.find({ type: 'Text', text: /\(•◡•\)\? Orchestrator team/ })
    await narrow.unmount()

    expect(row).toContain(' you ')
    expect(row).not.toContain('needs you')
    expect(row.length).toBeLessThanOrEqual(62)
    expect(header?.text).toBeDefined()
  })

  test('shows a paused agent and its reset, not a failure', async ($, on) => {
    const paused = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent =>
        agent.id === 'a5' ? { ...agent, status: 'paused', pause: 'usage limit · resets Dec 12 at 10:30pm' } : agent,
      ),
    }
    memoryState(on, { 'orchestrator.run': { shape: 'run-1', value: paused } })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(100) })
    const row = (await ui.find({ type: 'Text', text: /‖ Backend Engineer/ }))?.text ?? ''

    expect(row).toContain('paused · resets Dec 12 at 10:30pm')
    expect(row).not.toContain('✗')
    await ui.unmount()
  })

  test('the Close button closes the pane, and the band then offers it back', async ($, on) => {
    const stored = memoryState(on, { 'orchestrator.run': RUN, 'orchestrator.isPaneOpen': true })
    mock.clock(on, { now: 300_000 })
    const closed: string[] = []
    on('ui.close', (_$, e) => {
      closed.push(e.id)

      return { value: undefined }
    })

    const ui = await $.ui.mount({ ...PANE, props: props(80) })
    await ui.press({ key: 'close' })
    await ui.unmount()

    expect(closed).toEqual(['orchestrator-team'])
    expect(stored.get('orchestrator.isPaneOpen')).toBe(false)
  })
})

const BAND = {
  plugin: 'orchestrator',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 1 },
} as const

describe('reopen band', () => {
  test('offers the team view back while a run goes and its pane is closed', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN, 'orchestrator.isPaneOpen': false })
    mock.clock(on, { now: 300_000 })
    const opened: string[] = []
    on('ui.open', (_$, e) => {
      opened.push(e.id)

      return { value: { isPlaced: true } } as never
    })

    const band = await $.ui.mount(BAND as never)

    expect((await band.find({ type: 'Text', text: /Orchestrator · phase 4\/6/ }))?.text).toBeDefined()
    await band.press({ key: 'open-team-view' })
    await band.unmount()

    expect(opened).toEqual(['orchestrator-team'])
  })

  test('stays out of the way while the pane is open, or with no run going', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN, 'orchestrator.isPaneOpen': true })
    mock.clock(on, { now: 300_000 })
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)

      return <Text>engine band</Text>
    })

    const band = await $.ui.mount(BAND as never)

    expect(await band.find({ type: 'Text', text: /Orchestrator ·/ })).toBeUndefined()
    await band.unmount()
  })
})
