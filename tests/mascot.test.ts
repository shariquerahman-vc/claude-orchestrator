import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import type { TeamRun } from '../types'
import { captionOf, mascotLines, mascotStateOf, miniMascotOf } from '../hooks/mascot'
import { sampleRun } from './fixtures/sample-run'

const withAgents = (change: (status: string) => string, extra: Partial<TeamRun> = {}): TeamRun => ({
  ...sampleRun,
  ...extra,
  agents: sampleRun.agents.map(agent => ({ ...agent, status: change(agent.status) })),
})

describe('mascotLines', () => {
  test('draws Maestro in three rows and swings the baton between frames', () => {
    expect(mascotLines('conducting', 0, false)).toEqual(['╭───╮ ', '│◕◡◕│╱', '╰─⋈─╯ '])
    expect(mascotLines('conducting', 1, false)[1]).toBe('│◕◡◕│╲')
  })

  test('keeps one pose per state, and an ASCII form', () => {
    expect(mascotLines('needs-you', 1, false)[1]).toBe('│•◡•│?')
    expect(mascotLines('failed', 0, false)[1]).toBe('│×_×│!')
    expect(mascotLines('conducting', 0, true)[1]).toBe('[o_o]/')
  })

  test('has a one-line form with no trailing space', () => {
    expect(miniMascotOf('conducting', 0, false)).toBe('(◕◡◕)╱')
    expect(miniMascotOf('idle', 0, false)).toBe('(-◡-)')
    expect(miniMascotOf('done', 0, true)).toBe('[^_^]*')
  })
})

describe('mascotStateOf', () => {
  test('conducts while an agent runs, and waits before any', () => {
    expect(mascotStateOf(sampleRun)).toBe('conducting')
    expect(mascotStateOf({ ...sampleRun, agents: [] })).toBe('idle')
    expect(captionOf({ ...sampleRun, agents: [] }, 'idle')).toBe('Maestro is waiting for the first agent')
    expect(mascotStateOf(null)).toBe('idle')
  })

  test('needs you over everything else', () => {
    const run = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => (agent.id === 'a5' ? { ...agent, needs: 'Bash' } : agent)),
    }

    expect(mascotStateOf(run)).toBe('needs-you')
    expect(captionOf(run, 'needs-you')).toBe('Maestro needs you: Backend Engineer wants Bash')
  })

  test('takes a bow when the run ended, and stops when a phase failed', () => {
    const done = withAgents(() => 'completed', { endedAt: 500_000 })
    const failed = withAgents(status => (status === 'running' ? 'failed' : status), { endedAt: 500_000 })

    expect(mascotStateOf(done)).toBe('done')
    expect(captionOf(done, 'done')).toBe('Maestro takes a bow · 5 agents · 143k tok')
    expect(mascotStateOf(failed)).toBe('failed')
    expect(captionOf(failed, 'failed')).toBe('Maestro stopped: Backend Engineer failed')
  })

  test('says how many run while it conducts', () => {
    expect(captionOf(sampleRun, 'conducting')).toBe('Maestro is conducting · 2 running')
  })
})

describe('between phases', () => {
  test('waits for the next phase once some agents have run and none works', () => {
    const between = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent => ({ ...agent, status: 'completed' })),
    }

    expect(mascotStateOf(between)).toBe('idle')
    expect(captionOf(between, 'idle')).toBe('Maestro is waiting for the next phase')
  })
})

describe('paused', () => {
  test('rests while the team waits for a usage limit to reset', () => {
    const paused = {
      ...sampleRun,
      agents: sampleRun.agents.map(agent =>
        agent.id === 'a5' ? { ...agent, status: 'paused', pause: 'usage limit · resets Dec 12 at 10:30pm' } : agent,
      ),
    }

    expect(mascotStateOf(paused)).toBe('paused')
    expect(captionOf(paused, 'paused')).toBe('Maestro paused the team: usage limit · resets Dec 12 at 10:30pm')
    expect(mascotLines('paused', 0, false)[1]).toBe('│-_-│z')
  })
})
