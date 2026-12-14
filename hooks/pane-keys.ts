import type { PaneView, TeamRun } from '../types'
import { orderedAgents } from './team-state'

const NEXT_KEYS: ReadonlySet<string> = new Set(['j', 'down'])
const PREVIOUS_KEYS: ReadonlySet<string> = new Set(['k', 'up'])
const OPEN_KEYS: ReadonlySet<string> = new Set(['return', 'enter'])

/** The id of the agent the pane has selected: its own pick, else the first listed. */
export function selectedIdOf(run: TeamRun, view: PaneView): string | undefined {
  const agents = orderedAgents(run)

  return agents.some(agent => agent.id === view.selectedId)
    ? view.selectedId
    : agents[0]?.id
}

/**
 * The view a key leads to, or undefined for a key the pane leaves alone (it
 * then goes on to the prompt): j/k and the arrows move the selection, Enter
 * (`return`) opens the details of the selected agent, Escape goes back from them.
 * The selection keys are the board's only: in the details they scroll.
 */
export function viewAfterKey(
  run: TeamRun | null,
  view: PaneView,
  key: string,
): PaneView | undefined {
  if (run === null || run.agents.length === 0) {
    return undefined
  }

  const agents = orderedAgents(run)
  const selectedId = selectedIdOf(run, view)
  const index = agents.findIndex(agent => agent.id === selectedId)
  const step = NEXT_KEYS.has(key) ? 1 : PREVIOUS_KEYS.has(key) ? -1 : 0

  // In the details those keys scroll the report: they are the board's.
  if (step !== 0 && view.mode === 'board') {
    const moved = agents[Math.min(agents.length - 1, Math.max(0, index + step))]

    return { ...view, selectedId: moved?.id }
  }

  if (OPEN_KEYS.has(key) && view.mode === 'board') {
    return { mode: 'detail', selectedId }
  }

  if (key === 'escape' && view.mode === 'detail') {
    return { mode: 'board', selectedId }
  }

  return undefined
}
