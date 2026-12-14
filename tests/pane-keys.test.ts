import { describe, expect, test, tier } from 'claude-code/testing'

tier('user')

import { selectedIdOf, viewAfterKey } from '../hooks/pane-keys'
import { sampleRun } from './fixtures/sample-run'

const BOARD = { mode: 'board' } as const

describe('selectedIdOf', () => {
  test('is the first agent listed until one is picked', () => {
    expect(selectedIdOf(sampleRun, BOARD)).toBe('a1')
    expect(selectedIdOf(sampleRun, { mode: 'board', selectedId: 'a4' })).toBe('a4')
  })

  test('falls back to the first agent when the pick is gone', () => {
    expect(selectedIdOf(sampleRun, { mode: 'board', selectedId: 'gone' })).toBe('a1')
  })
})

describe('viewAfterKey', () => {
  test('moves the selection with j/k and the arrows, and stops at the ends', () => {
    const second = viewAfterKey(sampleRun, BOARD, 'j')
    expect(second?.selectedId).toBe('a2')
    expect(viewAfterKey(sampleRun, second ?? BOARD, 'down')?.selectedId).toBe('a3')
    expect(viewAfterKey(sampleRun, BOARD, 'k')?.selectedId).toBe('a1')
    expect(viewAfterKey(sampleRun, { mode: 'board', selectedId: 'a5' }, 'up')?.selectedId).toBe('a4')
    expect(viewAfterKey(sampleRun, { mode: 'board', selectedId: 'a5' }, 'j')?.selectedId).toBe('a5')
  })

  test('opens the selected agent on Enter and goes back on Escape', () => {
    const detail = viewAfterKey(sampleRun, { mode: 'board', selectedId: 'a4' }, 'return')

    expect(detail).toEqual({ mode: 'detail', selectedId: 'a4' })
    expect(viewAfterKey(sampleRun, detail ?? BOARD, 'escape')).toEqual({
      mode: 'board',
      selectedId: 'a4',
    })
  })

  test('leaves j/k and the arrows to the report in the details, and Enter does nothing there', () => {
    const detail = { mode: 'detail', selectedId: 'a2' } as const

    expect(viewAfterKey(sampleRun, detail, 'j')).toBeUndefined()
    expect(viewAfterKey(sampleRun, detail, 'up')).toBeUndefined()
    expect(viewAfterKey(sampleRun, detail, 'return')).toBeUndefined()
  })

  test('leaves Escape and every other key to the prompt on the board', () => {
    expect(viewAfterKey(sampleRun, BOARD, 'escape')).toBeUndefined()
    expect(viewAfterKey(sampleRun, BOARD, 'x')).toBeUndefined()
  })

  test('takes no key before the run has an agent', () => {
    expect(viewAfterKey(null, BOARD, 'j')).toBeUndefined()
    expect(viewAfterKey({ ...sampleRun, agents: [] }, BOARD, 'return')).toBeUndefined()
  })

  test('does not change the view it was given', () => {
    const view = { mode: 'board', selectedId: 'a2' } as const
    viewAfterKey(sampleRun, view, 'j')

    expect(view).toEqual({ mode: 'board', selectedId: 'a2' })
  })
})
