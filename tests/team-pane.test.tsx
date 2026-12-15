import { describe, expect, mock, test, tier } from 'claude-code/testing'

tier('user')

import { memoryState } from './fixtures/memory-state'
import { sampleRun } from './fixtures/sample-run'
import { widthOf } from '../hooks/format'
import { DEFAULT_LOOK, paletteFor } from '../hooks/palette'
import { bandTextOf, shortenedLine } from '../hooks/views/team-band'
import { barSegmentsOf, clipSegments, hintOf, rowSegmentsOf, upcomingSegmentsOf } from '../hooks/views/team-pane'
import { startRun, statusLineOf } from '../hooks/team-state'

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

describe('team pane layout', () => {
  const look = { ...DEFAULT_LOOK, isAscii: false }
  const needing = { ...sampleRun.agents[4]!, needs: 'Bash' }
  const cellsOf = (columns: number, agent: (typeof sampleRun.agents)[number] = needing) =>
    rowSegmentsOf(agent, 300_000, columns, false, paletteFor(look)).reduce(
      (sum, segment) => sum + widthOf(segment.text),
      0,
    )

  test('no needs-you row is wider than the pane, from the narrowest to wide', () => {
    for (let columns = 40; columns <= 100; columns += 1) {
      expect(cellsOf(columns)).toBeLessThanOrEqual(columns)
    }
  })

  test('a wide label does not push the row past the pane', () => {
    const { needs: _needs, ...withoutNeeds } = needing
    const agent = { ...withoutNeeds, label: '设'.repeat(40) }

    expect(cellsOf(90, agent)).toBeLessThanOrEqual(90)
  })
})

describe('team pane: no line wider than the pane', () => {
  const look = { ...DEFAULT_LOOK, isAscii: false }
  const wide = (segments: readonly { text: string }[]) =>
    segments.reduce((sum, segment) => sum + widthOf(segment.text), 0)

  test('clips segments to a width, cutting the one that does not fit', () => {
    const clipped = clipSegments([{ text: 'abc' }, { text: 'defgh' }, { text: 'ij' }], 6)

    expect(clipped.map(segment => segment.text)).toEqual(['abc', 'de…'])
    expect(wide(clipped)).toBe(6)
    expect(clipSegments([{ text: 'abc' }], 0)).toEqual([])
    expect(clipSegments([{ text: 'abc' }], 3)).toEqual([{ text: 'abc' }])
  })

  test('even a 10-column pane gets rows that fit, with or without a chip', () => {
    for (const needs of [undefined, 'Bash']) {
      const agent = { ...sampleRun.agents[4]!, needs }

      for (let columns = 8; columns <= 100; columns += 1) {
        const segments = clipSegments(
          rowSegmentsOf(agent, 300_000, columns, true, paletteFor(look)),
          columns - 1,
        )

        expect(wide(segments)).toBeLessThanOrEqual(columns - 1)
      }
    }
  })

  test('keeps the band text to what fits beside its button, and in ASCII when asked', () => {
    const run = startRun(0, sampleRun.phases, sampleRun.estimate)
    const long = {
      ...run,
      agents: [{ ...sampleRun.agents[4]!, status: 'paused', pause: 'usage limit · resets Dec 12 at 10:30pm' }],
    }

    expect(statusLineOf(long).length).toBeGreaterThan(48)
    expect(widthOf(bandTextOf(long, false))).toBeLessThanOrEqual(48)
    expect(bandTextOf(long, true)).not.toMatch(/[^\x00-\x7f]/)
  })
})

describe('team pane in a locale that is not UTF-8', () => {
  test('draws no symbol outside ASCII, on the board, the bar and the caption', async ($, on) => {
    memoryState(on, { 'orchestrator.run': RUN })
    mock.clock(on, { now: 300_000 })
    on('env.get', (_$, e) => ({ value: (e as { name?: string; key?: string }).name === 'LANG' || (e as { key?: string }).key === 'LANG' ? 'C' : undefined }) as never)

    const ui = await $.ui.mount({ ...PANE, props: props(100) })
    const texts = await Promise.all(
      [/Phase 4/, /Product Expert/, /Frontend Engineer/, /of the estimate/, /Maestro/, /tok/, /Implement/].map(
        async text => (await ui.find({ type: 'Text', text }))?.text ?? '',
      ),
    )

    expect(texts.join('')).not.toBe('')
    expect(texts.join('')).not.toMatch(/[^\x00-\x7f]/)
    await ui.unmount()
  })
})

describe('team pane: a narrow mounted board', () => {
  test('keeps an agent row inside a 20-column pane', async ($, on) => {
    const waiting = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => (agent.id === 'a5' ? { ...agent, needs: 'Bash' } : agent)),
    }
    memoryState(on, { 'orchestrator.run': { shape: 'run-1', value: waiting } })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(20, 'inline') })
    const row = (await ui.find({ type: 'Text', text: /◆/ }))?.text ?? ''

    expect(row).not.toBe('')
    expect(widthOf(row)).toBeLessThanOrEqual(19)
    await ui.unmount()
  })
})


describe('team pane: review fixes', () => {
  const look = { ...DEFAULT_LOOK, isAscii: false }
  const palette = paletteFor(look)
  const textsOf = (segments: readonly { text: string }[]) => segments.map(segment => segment.text)

  test('the band keeps "needs you" and drops the name, then the spend, before cutting a word', () => {
    const run = {
      ...startRun(0, sampleRun.phases, sampleRun.estimate),
      agents: [
        { ...sampleRun.agents[4]!, status: 'running', needs: 'Bash' },
        { ...sampleRun.agents[3]!, id: 'b', status: 'running' },
      ],
    }
    const text = bandTextOf(run, false)

    expect(statusLineOf(run).length).toBeGreaterThan(48)
    expect(text).toContain('1 needs you')
    expect(text).toContain('2 running')
    expect(text).not.toContain('Orchestrator')
    expect(widthOf(text)).toBeLessThanOrEqual(48)
  })

  test('a whole line is kept untouched when it fits', () => {
    const run = startRun(0, sampleRun.phases, sampleRun.estimate)

    expect(bandTextOf(run, false)).toBe(statusLineOf(run))
  })

  test('the needs-you row and the other rows share their columns on a narrow pane', () => {
    const plainRow = rowSegmentsOf({ ...sampleRun.agents[4]!, needs: undefined }, 300_000, 40, false, palette)
    const needsRow = rowSegmentsOf({ ...sampleRun.agents[4]!, needs: 'Bash' }, 300_000, 40, false, palette)

    expect(widthOf(textsOf(needsRow).slice(0, 3).join(''))).toBe(widthOf(textsOf(plainRow).slice(0, 3).join('')))
  })

  test('clips without marking cut padding, and drops a chip it cannot show whole', () => {
    expect(textsOf(clipSegments([{ text: 'abc' }, { text: 'def     ' }], 7))).toEqual(['abc', 'def'])
    expect(textsOf(clipSegments([{ text: 'ab' }, { text: ' needs you ', inverse: true }], 6))).toEqual(['ab'])
    expect(textsOf(clipSegments([{ text: 'ab' }, { text: 'cdefgh' }], 6))).toEqual(['ab', 'cde…'])
  })

  test('the token bar and the footer hint stay inside any pane', () => {
    for (let columns = 8; columns <= 100; columns += 1) {
      const bar = barSegmentsOf(sampleRun, palette, columns < 63 ? 20 : 30, columns)

      expect(textsOf(bar).reduce((sum, text) => sum + widthOf(text), 0)).toBeLessThanOrEqual(columns - 1)
      expect(widthOf(hintOf(columns)) + 12).toBeLessThanOrEqual(Math.max(columns, 12))
    }
  })

  test('draws no escape sequence an agent put in its needs text', async ($, on) => {
    const evil = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => (agent.id === 'a5' ? { ...agent, needs: 'Bash\x1b[2J\x1b]0;pwned\x07' } : agent)),
    }
    memoryState(on, { 'orchestrator.run': { shape: 'run-1', value: evil }, 'orchestrator.view': { shape: 'view-1', value: { mode: 'detail', selectedId: 'a5' } } })
    mock.clock(on, { now: 300_000 })

    const ui = await $.ui.mount({ ...PANE, props: props(100) })
    const waiting = (await ui.find({ type: 'Text', text: /Bash/ }))?.text ?? ''

    expect(waiting).toContain('Bash')
    expect(waiting).not.toContain('\x1b')
    await ui.unmount()
  })
})

describe('team band and rows: what the second review pinned', () => {
  const palette = paletteFor({ ...DEFAULT_LOOK, isAscii: false })
  const LINE = 'Orchestrator · phase 4/6 · 2 running · 1 needs you · 1200k tokens spent so far'

  test('drops the name, then the spend, then the phase, in that order', () => {
    expect(shortenedLine(LINE, 36)).toBe('phase 4/6 · 2 running · 1 needs you')
    expect(shortenedLine(LINE, 25)).toBe('2 running · 1 needs you')
  })

  test('never drops the last part, and cuts it when it alone is too long', () => {
    expect(widthOf(shortenedLine('x'.repeat(200), 48))).toBe(48)
    expect(shortenedLine('Orchestrator · ' + 'y'.repeat(100), 48)).toMatch(/^y+…$/)
  })

  test('an upcoming row lines up with an agent row on a compact pane', () => {
    const agent = rowSegmentsOf({ ...sampleRun.agents[4]!, needs: undefined }, 300_000, 40, false, palette)
    const upcoming = upcomingSegmentsOf('qa-engineer', 40, palette)
    const head = widthOf(agent.slice(0, 3).map(segment => segment.text).join(''))
    const upcomingText = upcoming.map(segment => segment.text).join('')

    expect(widthOf(upcomingText.slice(0, upcomingText.indexOf('—')))).toBe(head)
  })
})
