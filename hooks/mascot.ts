import type { TeamRun } from '../types'
import { formatTokens } from './plan'
import { roleTitleOf } from './roles'
import { PAUSED, isBusy, phaseStatesOf, tokensOf } from './team-state'

/** What Maestro is doing, which the run decides. */
export type MascotState = 'conducting' | 'needs-you' | 'paused' | 'done' | 'failed' | 'idle'

type Pose = { readonly face: string; readonly marks: readonly [string, string] }

const POSES: Readonly<Record<MascotState, Pose>> = {
  conducting: { face: '◕◡◕', marks: ['╱', '╲'] },
  'needs-you': { face: '•◡•', marks: ['?', '?'] },
  paused: { face: '-_-', marks: ['z', 'z'] },
  done: { face: '^◡^', marks: ['✦', '✦'] },
  failed: { face: '×_×', marks: ['!', '!'] },
  idle: { face: '-◡-', marks: [' ', ' '] },
}

const ASCII_POSES: Readonly<Record<MascotState, Pose>> = {
  conducting: { face: 'o_o', marks: ['/', '\\'] },
  'needs-you': { face: '?_?', marks: ['?', '?'] },
  paused: { face: '-_-', marks: ['z', 'z'] },
  done: { face: '^_^', marks: ['*', '*'] },
  failed: { face: 'x_x', marks: ['!', '!'] },
  idle: { face: '-_-', marks: [' ', ' '] },
}

function poseOf(state: MascotState, isAscii: boolean): Pose {
  return (isAscii ? ASCII_POSES : POSES)[state]
}

/**
 * Maestro, three rows by six cells. `frame` (0 or 1) swings the baton while
 * it conducts; the ASCII form, for a terminal that is not UTF-8, keeps its rows.
 */
export function mascotLines(
  state: MascotState,
  frame: number,
  isAscii: boolean,
): readonly [string, string, string] {
  const { face, marks } = poseOf(state, isAscii)
  const mark = marks[frame % 2] ?? marks[0]

  return isAscii
    ? ['      ', `[${face}]${mark}`, '      ']
    : ['╭───╮ ', `│${face}│${mark}`, '╰─⋈─╯ ']
}

/** Maestro in one line, for the status line and a compact seat: `(◕◡◕)╱`. */
export function miniMascotOf(state: MascotState, frame: number, isAscii: boolean): string {
  const { face, marks } = poseOf(state, isAscii)

  const mark = marks[frame % 2] ?? marks[0]

  return (isAscii ? `[${face}]${mark}` : `(${face})${mark}`).trimEnd()
}

/**
 * Needs-you wins; then a team paused on a usage limit; then a run that ended
 * (stopped or done); then conducting while any agent works.
 */
export function mascotStateOf(run: TeamRun | null): MascotState {
  if (run === null) {
    return 'idle'
  }

  if (run.agents.some(agent => agent.needs !== undefined)) {
    return 'needs-you'
  }

  if (run.endedAt === undefined && run.agents.some(agent => agent.status === PAUSED)) {
    return 'paused'
  }

  if (run.endedAt !== undefined) {
    return phaseStatesOf(run).includes('failed') ? 'failed' : 'done'
  }

  return run.agents.some(agent => isBusy(agent.status)) ? 'conducting' : 'idle'
}

/** The line beside Maestro: what it is doing, in the run's own words. */
export function captionOf(run: TeamRun, state: MascotState): string {
  const waiting = run.agents.find(agent => agent.needs !== undefined)
  const running = run.agents.filter(agent => isBusy(agent.status)).length
  const needs = run.agents.filter(agent => agent.needs !== undefined).length

  switch (state) {
    case 'needs-you':
      return `Maestro needs you: ${roleTitleOf(waiting?.role ?? '')} wants ${waiting?.needs ?? 'a tool'}`
    case 'paused': {
      const pause = run.agents.find(agent => agent.status === PAUSED)?.pause ?? 'usage limit'

      return `Maestro paused the team: ${pause}`
    }
    case 'done':
      return `Maestro takes a bow · ${run.agents.length} agents · ${formatTokens(tokensOf(run))} tok`
    case 'failed': {
      const failed = run.agents.filter(agent => agent.status === 'failed' || agent.status === 'killed').at(-1)

      return `Maestro stopped: ${roleTitleOf(failed?.role ?? '')} failed`
    }
    case 'conducting':
      return [`Maestro is conducting · ${running} running`, ...(needs > 0 ? [`${needs} needs you`] : [])].join(' · ')
    case 'idle':
      return run.agents.length === 0
        ? 'Maestro is waiting for the first agent'
        : 'Maestro is waiting for the next phase'
  }
}
