import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions, Timer } from 'claude-code'

import type { PaneView } from '../types'

import { type Ledger, actualsLine, teamStateOf, withTeam } from './actuals'
import {
  FALLBACK_MODEL,
  FORCE_PREFIX,
  PANE_COLUMNS,
  PANE_ID,
  PANE_TITLE,
  PLUGIN,
  POLL_MS,
  VIEW_ARGUMENT,
} from './limits'
import { mascotStateOf, miniMascotOf } from './mascot'
import { type Look, isAsciiOf, isColorlessOf, schemeOf } from './palette'
import { viewAfterKey } from './pane-keys'
import { tableOf } from './plan'
import { ROLES, agentTypeOf } from './roles'
import { type TeamPrompt, modelsOf, planFor, teamPromptFor } from './submit'
import {
  isPlanDone,
  isRunActive,
  roleOf,
  startRun,
  statusLineOf,
  withEnd,
  withReport,
  withNeeds,
  withSnapshot,
  withSpawn,
  withoutNeeds,
} from './team-state'
import { teamBand } from './views/team-band'
import { teamPane } from './views/team-pane'

const COMMAND = 'orchestrate'
const NO_ROOM_TEXT =
  'There is no room for the team view at this width: widen the terminal and run it again.'

/** The team and the models it runs on, for `/orchestrate` with no task. */
function teamText(options: PluginOptions): string {
  const models = modelsOf(options)
  const lines = ROLES.map(
    role => `  ${role.title}: ${models.get(role.key)} (${agentTypeOf(role)})`,
  )

  return [
    'Orchestrator team:',
    ...lines,
    `Run /${COMMAND} <task> for a plan and token estimate, start a prompt with ${FORCE_PREFIX} to force the team, or /${COMMAND} ${VIEW_ARGUMENT} to open the team view.`,
  ].join('\n')
}

function dryRunText(task: string, options: PluginOptions): string {
  const { classification, estimate: planned } = planFor(task, options)
  const isTeam =
    teamPromptFor({ text: task, originKind: 'composer', hasCommand: false }, options) !==
    undefined
  const verdict = isTeam
    ? 'The team would run.'
    : `The team would not run (start the prompt with ${FORCE_PREFIX} to force it). ` +
      'Estimate if it did:'

  return `${verdict}\nSize: ${classification.size}\n\n${tableOf(planned)}`
}

const BOARD: PaneView = { mode: 'board' }

// The scan of a hook module reads an atom only where it is declared, with the
// plugin and key as literals, so the atoms sit in the file that reads and
// writes them. Change a tag when the
// fields of what it stores change: a reload that names another tag reads the
// stored value as absent.
/** The team run the pane shows; null before the first. */
const runAtom = atom({ plugin: 'orchestrator', key: 'run' } as const, null, { shape: 'run-1' })

/** What the pane shows of the run: the board, or one agent's details. */
const viewAtom = atom({ plugin: 'orchestrator', key: 'view' } as const, BOARD, { shape: 'view-1' })

/** Whether the team view pane is open: the band offers to reopen it while it is not. */
const paneOpenAtom = atom({ plugin: 'orchestrator', key: 'isPaneOpen' } as const, false)

/**
 * What the team view keeps outside the engine's state: the timer that reads
 * the team's agents, and whether the status line holds a finished run's
 * summary. One per registered module; the functions below set its fields,
 * because a hook may hand `$` only to a function declared at the top of a file.
 */
type TeamViewHandle = {
  poll: Timer | undefined
  hasFinalStatus: boolean
  /** The look, read once from the settings and the environment. */
  look: Look | undefined
  /**
   * The ids of the agents waiting for the person, so a tool call reads no
   * state; undefined until first read from the run (after a reload too).
   */
  needing: ReadonlySet<string> | undefined
}

function newHandle(): TeamViewHandle {
  return { poll: undefined, hasFinalStatus: false, look: undefined, needing: undefined }
}

/** The agents waiting for the person, from the handle, else read once from the run. */
async function needingOf($: EngineInterface, handle: TeamViewHandle): Promise<ReadonlySet<string>> {
  if (handle.needing === undefined) {
    const run = await read($, runAtom)

    handle.needing = new Set(
      (run?.agents ?? []).filter(agent => agent.needs !== undefined).map(agent => agent.id),
    )
  }

  return handle.needing
}

/**
 * How the view draws: dark or light from the `/config` menu's `theme` row or
 * the terminal's COLORFGBG, no colour under NO_COLOR, ASCII Maestro in a
 * locale that is not UTF-8. Read once and kept. Each read stands alone: one a
 * surface does not answer (a test, a remote client) counts as unset, so it
 * falls to that value's default and the others still count.
 */
async function lookOf($: EngineInterface, handle: TeamViewHandle): Promise<Look> {
  if (handle.look !== undefined) {
    return handle.look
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

  handle.look = {
    scheme: schemeOf(theme, colorFgBg),
    isColorless: isColorlessOf(noColor),
    isAscii: isAsciiOf(locale),
  }

  return handle.look
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

/** Opens the team view; false where the surface has no room for it. */
async function openPane($: EngineInterface): Promise<boolean> {
  const placed = await $.ui.open({ id: PANE_ID, title: PANE_TITLE, columns: PANE_COLUMNS })

  if (placed.isPlaced) {
    await update($, paneOpenAtom, () => true)
  }

  return placed.isPlaced
}

/**
 * Closes the team view and records it. A plugin's own hooks do not hear its
 * own close, so the `ui.close` hook below covers only the person's.
 */
async function closePane($: EngineInterface): Promise<void> {
  await $.ui.close({ id: PANE_ID })
  await update($, paneOpenAtom, () => false)
}

/**
 * Puts the run's summary in the status line. A run that has ended shows it
 * only when `isFinal`: a late event must not bring back a cleared line.
 */
async function showStatus(
  $: EngineInterface,
  handle: TeamViewHandle,
  isFinal = false,
): Promise<void> {
  const run = await read($, runAtom)

  if (run !== null && (isFinal || run.endedAt === undefined)) {
    const look = await lookOf($, handle)
    const mascot = miniMascotOf(mascotStateOf(run), 0, look.isAscii)

    $.ui.status(`${mascot} ${statusLineOf(run)}`)
  }
}

/** Marks a team agent as waiting for the person to allow `tool`. */
async function markNeeds(
  $: EngineInterface,
  handle: TeamViewHandle,
  agentId: string,
  tool: string,
): Promise<void> {
  const run = await read($, runAtom)

  if (!isRunActive(run) || !run.agents.some(agent => agent.id === agentId)) {
    return
  }

  await update($, runAtom, current =>
    isRunActive(current) ? withNeeds(current, agentId, tool) : current,
  )
  handle.needing = new Set([...(await needingOf($, handle)), agentId])
  await showStatus($, handle)
}

/** Clears an agent's wait for the person; writes nothing when it was not waiting. */
async function clearNeeds($: EngineInterface, handle: TeamViewHandle, agentId: string): Promise<void> {
  const needing = await needingOf($, handle)

  if (!needing.has(agentId)) {
    return
  }

  handle.needing = new Set([...needing].filter(id => id !== agentId))
  await update($, runAtom, current => (current === null ? null : withoutNeeds(current, agentId)))
  await showStatus($, handle)
}

/** Runs the team view's part of a hook; a failure is logged, never thrown into the hook. */
async function guarded($: EngineInterface, work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch (error: unknown) {
    $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`)
  }
}

/** Reads the team's agents into the run: their status, progress and tokens. */
async function snapshot($: EngineInterface): Promise<void> {
  const [listed, now] = await Promise.all([$.agent.list(), $.clock.now()])

  await update($, runAtom, run => (isRunActive(run) ? withSnapshot(run, listed, now) : run))
}

function stopPoll(handle: TeamViewHandle): void {
  handle.poll?.cancel()
  handle.poll = undefined
}

async function tick($: EngineInterface, handle: TeamViewHandle): Promise<void> {
  const run = await read($, runAtom)

  if (!isRunActive(run)) {
    stopPoll(handle)

    return
  }

  // Nothing to read until the first agent is spawned.
  if (run.agents.length === 0) {
    return
  }

  await snapshot($)
  await showStatus($, handle)
}

/**
 * Keeps the running team's agents read into the run. A reload loses the timer,
 * so the events of a run call this again.
 */
function ensurePoll($: EngineInterface, handle: TeamViewHandle): void {
  if (handle.poll !== undefined) {
    return
  }

  handle.poll = $.clock.every(POLL_MS, () => {
    void tick($, handle).catch((error: unknown) => {
      $.ui.log(`${PLUGIN}: could not read the team: ${messageOf(error)}`)
    })
  })
}

/** Ends the run: a last read of the agents, the end stamped, the summary shown. */
async function endRun($: EngineInterface, handle: TeamViewHandle): Promise<void> {
  stopPoll(handle)
  await snapshot($)

  const now = await $.clock.now()
  await update($, runAtom, run => (isRunActive(run) ? withEnd(run, now) : run))
  await showStatus($, handle, true)
  handle.hasFinalStatus = true
}

/**
 * Ends the run once its plan has run to its end (isPlanDone: the sign-off has
 * an agent and none works; the run holds each agent's status, so this holds
 * after a reload and once the agents have left `$.agent.list()`), or when the
 * person stopped the turn before any agent ran. A turn that ends between
 * phases leaves the run open: the coordinator may work across several turns.
 * Otherwise keeps the poll going.
 *
 * @returns whether the run is over now; undefined where there is no run
 */
async function closeRunIfSettled(
  $: EngineInterface,
  handle: TeamViewHandle,
  isAborted: boolean,
): Promise<boolean | undefined> {
  const before = await read($, runAtom)

  if (before === null) {
    return undefined
  }

  if (!isRunActive(before)) {
    stopPoll(handle)

    return true
  }

  await snapshot($)

  const run = await read($, runAtom)
  // A turn the person stopped before any agent spawned leaves nothing to wait for.
  const isAbandoned = isRunActive(run) && run.agents.length === 0 && isAborted

  if (isRunActive(run) && (isPlanDone(run) || isAbandoned)) {
    await endRun($, handle)

    return true
  }

  ensurePoll($, handle)
  await showStatus($, handle)

  return false
}

/**
 * Clears a finished run's summary from the status line, at the next prompt.
 * The run says whether one stands, so this also holds after a reload.
 */
async function clearFinalStatus($: EngineInterface, handle: TeamViewHandle): Promise<void> {
  const run = await read($, runAtom)

  if (handle.hasFinalStatus || (run !== null && run.endedAt !== undefined)) {
    $.ui.status(undefined)
    handle.hasFinalStatus = false
  }
}

/**
 * Starts the run the pane shows, unless the prompt joins one still going, and
 * opens the pane. A failure is logged: the team runs without its view.
 */
async function beginRun(
  $: EngineInterface,
  handle: TeamViewHandle,
  team: TeamPrompt,
  isJoining: boolean,
): Promise<void> {
  try {
    const [existing, now] = await Promise.all([read($, runAtom), $.clock.now()])

    if (!(isJoining && isRunActive(existing))) {
      await update($, runAtom, () => startRun(now, team.phases, team.estimate))
      await update($, viewAtom, () => BOARD)
      handle.needing = new Set()
    }

    ensurePoll($, handle)
    await showStatus($, handle)
    await openPane($)
  } catch (error: unknown) {
    $.ui.log(`${PLUGIN}: could not open the team view: ${messageOf(error)}`)
  }
}

/**
 * Registers the orchestrator: the six role agents and `/orchestrate` at
 * session start, a heavy coding prompt answered with a team plan and token
 * estimate for the model to follow, a team view pane that follows the run, and
 * a line of actual usage afterwards.
 *
 * @param on the engine's registrar
 * @param options `mode` (`auto` or `manual`) and each role's model option
 *   (`productModel`, `architectModel`, `ctoModel`, `frontendModel`,
 *   `backendModel`, `qaModel`, `reviewerModel`)
 */
export function register(on: On, options: PluginOptions): void {
  let isTeamRunning = false
  let ledger: Ledger = new Map()
  // Team agents of earlier runs, which the current run's line leaves out.
  let earlier: ReadonlySet<string> = new Set()
  const handle = newHandle()

  on('session.start', async ($, e, next) => {
    const models = modelsOf(options)

    for (const role of ROLES) {
      try {
        await $.agent.register({
          name: role.key,
          description: role.description,
          prompt: role.prompt,
          tools: role.tools,
          model: models.get(role.key) ?? FALLBACK_MODEL,
        })
      } catch (error: unknown) {
        $.ui.log(
          `${PLUGIN}: could not register ${role.key}: ` +
            (error instanceof Error ? error.message : 'unknown error'),
        )
      }
    }

    await $.command.register({
      name: COMMAND,
      description: 'Show the agent team, a plan and token estimate for a task, or the team view',
      argumentHint: `[task | ${VIEW_ARGUMENT}]`,
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const task = e.args.trim()

    if (task === VIEW_ARGUMENT) {
      return { text: (await openPane($)) ? 'Team view opened.' : NO_ROOM_TEXT }
    }

    return { text: task === '' ? teamText(options) : dryRunText(task, options) }
  })

  on('prompt.submit', async ($, e, next) => {
    await guarded($, () => clearFinalStatus($, handle))

    const team = teamPromptFor(
      {
        text: e.text,
        originKind: e.origin.kind,
        isMeta: e.isMeta,
        hasCommand: e.command !== undefined,
      },
      options,
    )

    if (team === undefined) {
      return next(e)
    }

    // A run still going keeps its ledger: a prompt typed mid-turn joins it.
    const wasRunning = isTeamRunning
    const priorEarlier = earlier

    if (!wasRunning) {
      earlier = new Set(withTeam(new Map(), await $.agent.list()).keys())
      ledger = new Map()
    }

    isTeamRunning = true

    const result = await next({
      ...e,
      text: team.text,
      context: [...(e.context ?? []), team.instructions],
    })

    // A prompt that did not enter (a hook beneath blocked it) starts no team.
    if (result.drop !== undefined) {
      isTeamRunning = wasRunning
      earlier = priorEarlier

      return result
    }

    $.ui.toast(team.summary)

    await beginRun($, handle, team, wasRunning)

    return result
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)

    if (result.deny !== undefined || result.agentId === undefined) {
      return result
    }

    const { agentId, model } = result

    if (roleOf(e.subagentType) !== undefined) {
      await guarded($, async () => {
        const now = await $.clock.now()

        await update($, runAtom, run =>
          isRunActive(run)
            ? withSpawn(run, { id: agentId, type: e.subagentType, model, brief: e.prompt, now })
            : run,
        )
        ensurePoll($, handle)
        await showStatus($, handle)
      })
    }

    return result
  })

  // A finished agent leaves $.agent.list() soon, so its usage is kept as it reports.
  on('agent.report', async ($, e, next) => {
    if (isTeamRunning) {
      ledger = withTeam(ledger, await $.agent.list(), earlier)
    }

    if (roleOf(e.subagentType) !== undefined) {
      await guarded($, async () => {
        const now = await $.clock.now()

        await update($, runAtom, run =>
          isRunActive(run)
            ? withReport(run, { id: e.agentId, status: e.status, text: e.text, now })
            : run,
        )
        ensurePoll($, handle)
        await showStatus($, handle)
      })
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const answer = await next(e)

    if (e.agentId !== undefined) {
      return answer
    }

    let teamState: 'none' | 'busy' | 'done' = 'none'

    if (isTeamRunning) {
      const agents = (await $.agent.list()).filter(one => !earlier.has(one.id))
      teamState = teamStateOf(agents)
      ledger = withTeam(ledger, agents)
    }

    // The persisted run says when the team is over (its plan ran to its end),
    // which holds across turns and reloads; with no run, the agents say.
    let isOver: boolean | undefined

    try {
      isOver = await closeRunIfSettled($, handle, e.isAborted)
    } catch (error: unknown) {
      $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`)
    }

    const line =
      isTeamRunning && (isOver ?? teamState === 'done')
        ? actualsLine([...ledger.values()])
        : undefined

    // A background agent outlives the turn that started it, and a reply that
    // asks a question spawns none yet: keep waiting until the team has run
    // to its end, then report once.
    if (line !== undefined) {
      $.ui.log(line)
      isTeamRunning = false
      ledger = new Map()
    }

    return answer
  })

  // The person's answer to a team agent's permission ask is awaited by the
  // engine after these hooks: until then the agent needs them.
  on('classic.PermissionRequest', async ($, e, next) => {
    const agentId = e.agent_id

    if (agentId === undefined) {
      return next(e)
    }

    await guarded($, () => markNeeds($, handle, agentId, e.tool_name))

    const result = await next(e)

    // A hook beneath settled it: nobody is asked.
    if (result.decision !== undefined) {
      await guarded($, () => clearNeeds($, handle, agentId))
    }

    return result
  })

  // The asked call running, or the agent's next call after a refusal, ends the wait.
  on('tool.call', async ($, e, next) => {
    const agentId = e.agentId

    if (agentId !== undefined) {
      await guarded($, () => clearNeeds($, handle, agentId))
    }

    return next(e)
  })

  on('tool.run', async ($, e, next) => {
    const agentId = e.agentId

    if (agentId !== undefined) {
      await guarded($, () => clearNeeds($, handle, agentId))
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
    const kit = $.ui.resolve(e)
    const [run, view, now, look] = await Promise.all([
      read($, runAtom),
      read($, viewAtom),
      $.clock.now(),
      lookOf($, handle),
    ])

    return teamPane(
      kit,
      run,
      view,
      { bodyColumns: e.props.bodyColumns, placement: e.props.placement },
      now,
      // The baton swings with each read of the team, which redraws the pane.
      { look, frame: Math.floor(now / POLL_MS) % 2 },
      {
        onClose: () =>
          closePane($).catch((error: unknown) =>
            $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`),
          ),
        onBack: () => {
          void update($, viewAtom, current => ({ ...current, mode: 'board' as const })).catch(
            (error: unknown) => $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`),
          )
        },
        onViewTranscript: agentId => {
          void $.ui
            .view({ agentId })
            .then(shown => {
              if (shown.deny !== undefined) {
                $.ui.toast(shown.deny)
              }
            })
            .catch((error: unknown) => $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`))
        },
      },
    )
  })

  // The person's own close (the surface's close mark) records it too, so the band takes over.
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)

    if (e.id === PANE_ID) {
      await guarded($, async () => {
        await update($, paneOpenAtom, () => false)
      })
    }

    return closed
  })

  // While a run goes and its pane is closed, one row above the prompt offers it back.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const [run, isPaneOpen] = await Promise.all([read($, runAtom), read($, paneOpenAtom)])

    if (e.props.hasSurvey || isPaneOpen || !isRunActive(run)) {
      return next(e)
    }

    return teamBand($.ui.resolve(e), run, await lookOf($, handle), () =>
      openPane($).catch((error: unknown) =>
        $.ui.log(`${PLUGIN}: team view: ${messageOf(error)}`),
      ),
    )
  })

  on('ui.key', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    const [run, view] = await Promise.all([read($, runAtom), read($, viewAtom)])
    // A chord (ctrl+j, a capital J) is not the pane's key.
    const hasModifier = e.ctrl === true || e.meta === true || e.shift === true
    const after = hasModifier ? undefined : viewAfterKey(run, view, e.key)

    // Escape on the board closes the pane; in an agent's details it goes back.
    if (after === undefined && !hasModifier && e.key === 'escape' && view.mode === 'board') {
      await closePane($)

      return {}
    }

    if (after === undefined) {
      return next(e)
    }

    await update($, viewAtom, () => after)

    return {}
  })
}
