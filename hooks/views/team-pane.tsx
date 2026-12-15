/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { Elements, RenderElement } from 'claude-code'

import type { PaneView, TeamAgent, TeamRun } from '../../types'
import { asciiOf, durationOf, fit, plainOf, widthOf } from '../format'
import { BAR_WIDTH, COMPACT_BAR_WIDTH, HEADER_MIN_COLUMNS, SPARK_WIDTH, WIDE_MIN_COLUMNS } from '../limits'
import { type MascotState, captionOf, mascotLines, mascotStateOf, miniMascotOf } from '../mascot'
import type { Look, Palette } from '../palette'
import { paletteFor } from '../palette'
import { selectedIdOf } from '../pane-keys'
import { formatTokens } from '../plan'
import { roleTitleOf } from '../roles'
import { sparkOf } from '../sparkline'
import {
  PAUSED,
  type PhaseState,
  currentPhaseOf,
  isBusy,
  orderedAgents,
  phaseStatesOf,
  tokensOf,
  upcomingOf,
} from '../team-state'
import { tokenBarOf } from '../token-bar'

/** The elements the pane draws with, from `$.ui.resolve(e)`. */
export type Kit = Pick<Elements['terminal'], 'Box' | 'Text' | 'Markdown' | 'Button'>

/** What of a `Pane`'s props the layout reads. */
export type PaneLayout = {
  readonly bodyColumns: number
  readonly placement: 'dock' | 'inline' | 'widget' | 'full'
}

/** What the pane's buttons do; the caller owns the effects. */
export type PaneActions = {
  /** Closes the pane; the press waits for it. */
  readonly onClose: () => Promise<unknown>
  readonly onBack: () => void
  readonly onViewTranscript: (agentId: string) => void
}

/** How a frame is drawn: the look, and which baton frame (0 or 1) shows. */
export type PaneStyle = { readonly look: Look; readonly frame: number }

/** A run of text in one colour. */
export type Segment = {
  readonly text: string
  readonly color?: string
  readonly bold?: boolean
  readonly inverse?: boolean
}

const ROLE_WIDTH = 21
const MODEL_WIDTH = 8
const TIME_WIDTH = 7
const TOKENS_WIDTH = 5
// A compact row besides its role name: marker, glyph, two spaces, time and tokens.
const COMPACT_FIXED = 4 + (TIME_WIDTH + 1) + (TOKENS_WIDTH + 1)
const MIN_ROLE_WIDTH = 4
const NEEDS_CHIP = ' needs you '
const COMPACT_NEEDS_CHIP = ' you '

const AGENT_GLYPHS: Readonly<Record<string, string>> = { completed: '✓', failed: '✗', killed: '✗', paused: '‖' }
const PHASE_GLYPHS: Readonly<Record<PhaseState, string>> = {
  done: '✓',
  active: '●',
  paused: '‖',
  failed: '✗',
  pending: '○',
}

function glyphOf(agent: TeamAgent): string {
  if (agent.needs !== undefined) {
    return '◆'
  }

  return AGENT_GLYPHS[agent.status] ?? (isBusy(agent.status) ? '●' : '○')
}

function statusColorOf(agent: TeamAgent, palette: Palette): string | undefined {
  if (agent.needs !== undefined) {
    return palette.needs
  }

  if (agent.status === 'completed') {
    return palette.done
  }

  if (agent.status === 'failed' || agent.status === 'killed') {
    return palette.failed
  }

  return isBusy(agent.status) || agent.status === PAUSED ? palette.running : palette.pending
}

function mascotColorOf(state: MascotState, palette: Palette): string | undefined {
  const colors: Readonly<Record<MascotState, string | undefined>> = {
    conducting: palette.maestro,
    'needs-you': palette.needs,
    paused: palette.running,
    done: palette.done,
    failed: palette.failed,
    idle: palette.dim,
  }

  return colors[state]
}

function elapsedOf(agent: TeamAgent, now: number): string {
  return durationOf((agent.endedAt ?? now) - agent.startedAt)
}

/** The plain text of segments, as the row reads without colour. */
export function textOf(segments: readonly Segment[]): string {
  return segments.map(segment => segment.text).join('').trimEnd()
}

/**
 * One agent's row as coloured segments: marker, status glyph, role, then the
 * model, time, tokens and sparkline on a wide pane, and what it does now, or a
 * filled "needs you" chip while it waits for the person.
 */
export function rowSegmentsOf(
  agent: TeamAgent,
  now: number,
  columns: number,
  isSelected: boolean,
  palette: Palette,
): readonly Segment[] {
  const role = palette.roles[agent.role]
  const roleWidth = roleWidthOf(columns)
  const head: readonly Segment[] = [
    { text: isSelected ? '›' : ' ', color: palette.maestro },
    { text: glyphOf(agent), color: statusColorOf(agent, palette) },
    { text: ` ${fit(roleTitleOf(agent.role), roleWidth)} `, color: role, bold: isSelected },
  ]
  const time = { text: `${fit(elapsedOf(agent, now), TIME_WIDTH)} `, color: palette.text }
  const tokens = { text: `${fit(formatTokens(agent.tokens), TOKENS_WIDTH)} `, color: palette.text }

  if (columns < WIDE_MIN_COLUMNS) {
    const chip: readonly Segment[] =
      agent.needs === undefined ? [] : [{ text: COMPACT_NEEDS_CHIP, color: palette.needs, inverse: true }]

    return [...head, time, tokens, ...chip]
  }

  const used = 3 + ROLE_WIDTH + 1 + MODEL_WIDTH + 1 + TIME_WIDTH + 1 + TOKENS_WIDTH + 1 + SPARK_WIDTH + 1
  const room = columns - used - 1
  const now_: Segment =
    agent.status === PAUSED
      ? { text: fit(`paused · ${(agent.pause ?? 'usage limit').replace('usage limit · ', '')}`, room).trimEnd(), color: palette.running }
      : agent.needs === undefined
      ? {
          text: fit(agent.label.replace(/\s+/g, ' ').trim(), room).trimEnd(),
          color: isSelected ? palette.text : palette.dim,
        }
      : {
          text: room >= NEEDS_CHIP.length ? NEEDS_CHIP : COMPACT_NEEDS_CHIP,
          color: palette.needs,
          inverse: true,
        }

  return [
    ...head,
    { text: `${fit(agent.model, MODEL_WIDTH)} `, color: palette.dim },
    time,
    tokens,
    { text: `${fit(sparkOf(agent.samples, SPARK_WIDTH), SPARK_WIDTH)} `, color: role },
    now_,
  ]
}

/**
 * The role column's width: the full width on a wide pane; on a compact one
 * what the time, tokens and the "needs you" chip leave. The same for every row,
 * with or without a chip, so the columns line up.
 */
function roleWidthOf(columns: number): number {
  return columns < WIDE_MIN_COLUMNS
    ? Math.max(MIN_ROLE_WIDTH, Math.min(ROLE_WIDTH, columns - 1 - COMPACT_FIXED - COMPACT_NEEDS_CHIP.length))
    : ROLE_WIDTH
}

/** A role the plan has yet to run, all in the pending colour. */
export function upcomingSegmentsOf(role: string, columns: number, palette: Palette): readonly Segment[] {
  const cells =
    columns < WIDE_MIN_COLUMNS
      ? [fit(roleTitleOf(role), roleWidthOf(columns)), fit('—', TIME_WIDTH), fit('—', TOKENS_WIDTH)]
      : [fit(roleTitleOf(role), ROLE_WIDTH), fit('—', MODEL_WIDTH), fit('—', TIME_WIDTH), fit('—', TOKENS_WIDTH)]

  return [{ text: ` ○ ${cells.join(' ')}`.trimEnd(), color: palette.pending }]
}

/** The footer's hint, and the cells the Close button and the gap take beside it. */
const HINT = 'j/k select · enter details · esc close'
const CLOSE_BUTTON_COLUMNS = 9

const HEADER_ROW =
  `   ${fit('ROLE', ROLE_WIDTH)} ${fit('MODEL', MODEL_WIDTH)} ${fit('TIME', TIME_WIDTH)} ` +
  `${fit('TOK', TOKENS_WIDTH)} ${fit('SPEND', SPARK_WIDTH)} NOW`

/**
 * The segments cut to `width` cells: whole segments while they fit, the one
 * that does not cut with an ellipsis, the rest dropped. No line of the board
 * is wider than its pane, whatever the pane's width.
 */
export function clipSegments(segments: readonly Segment[], width: number): readonly Segment[] {
  const clipped: Segment[] = []
  let left = Math.max(0, width)

  for (const segment of segments) {
    const size = widthOf(segment.text)

    if (size <= left) {
      clipped.push(segment)
      left -= size
      continue
    }

    // Padding that does not fit is dropped, not marked as cut text; a chip that
    // does not fit whole is dropped, not left as a mangled inverse stub.
    const trimmed = segment.text.trimEnd()

    if (widthOf(trimmed) <= left) {
      clipped.push({ ...segment, text: trimmed })
    } else if (left > 0 && segment.inverse !== true) {
      clipped.push({ ...segment, text: fit(segment.text, left).trimEnd() })
    }

    break
  }

  return clipped
}

/** `text` without terminal control sequences, in its ASCII stand-in when the locale is not UTF-8. */
function plain(text: string, isAscii: boolean): string {
  const safe = plainOf(text)

  return isAscii ? asciiOf(safe) : safe
}

/** A line of segments; `isAscii` swaps each symbol for its ASCII stand-in. */
function line(kit: Kit, isAscii: boolean, segments: readonly Segment[]): RenderElement {
  const { Text } = kit

  return (
    <Text>
      {segments.map(segment => (
        <Text color={segment.color} bold={segment.bold} inverse={segment.inverse}>
          {plain(segment.text, isAscii)}
        </Text>
      ))}
    </Text>
  )
}

function headerTextOf(run: TeamRun): string {
  if (run.endedAt !== undefined) {
    return 'done'
  }

  const index = currentPhaseOf(run)

  return `Phase ${index + 1}/${run.phases.length} · ${run.phases[index]?.title ?? ''}`
}

function headerOf(
  kit: Kit,
  run: TeamRun,
  palette: Palette,
  style: PaneStyle,
  isCompact: boolean,
  columns: number,
): RenderElement {
  const { Box, Text } = kit
  const state = mascotStateOf(run)
  const color = mascotColorOf(state, palette)

  if (isCompact) {
    const mascot = `${miniMascotOf(state, style.frame, style.look.isAscii)} `
    const title = 'Orchestrator team'
    // What the pane leaves of the line after the mascot and the title, never wrapping.
    const room = columns - 1 - widthOf(mascot) - title.length

    return line(
      kit,
      style.look.isAscii,
      clipSegments(
        [
          { text: mascot, color },
          { text: title, bold: true },
          { text: fit(` · ${headerTextOf(run)}`, room).trimEnd(), color: palette.dim },
        ],
        columns - 1,
      ),
    )
  }

  return (
    <Box columnGap={2}>
      <Box flexDirection="column">
        {mascotLines(state, style.frame, style.look.isAscii).map(row => (
          <Text color={color}>{row}</Text>
        ))}
      </Box>
      <Box flexDirection="column" flexGrow={1}>
        <Box justifyContent="space-between">
          <Text bold>Orchestrator team</Text>
          <Text color={palette.dim}>{plain(headerTextOf(run), style.look.isAscii)}</Text>
        </Box>
        <Text color={color}>{plain(captionOf(run, state), style.look.isAscii)}</Text>
      </Box>
    </Box>
  )
}

function timelineOf(kit: Kit, run: TeamRun, palette: Palette, isAscii: boolean): RenderElement {
  const { Box, Text } = kit
  const states = phaseStatesOf(run)

  return (
    <Box flexWrap="wrap" columnGap={2}>
      {run.phases.map((phase, index) => {
        const state = states[index] ?? 'pending'

        return state === 'active' ? (
          <Text color={palette.running} inverse bold>{plain(` ${PHASE_GLYPHS.active} ${phase.title} `, isAscii)}</Text>
        ) : (
          line(kit, isAscii, [
            {
              text: `${PHASE_GLYPHS[state]} `,
              color:
                state === 'done'
                  ? palette.done
                  : state === 'failed'
                    ? palette.failed
                    : state === 'paused'
                      ? palette.running
                      : palette.pending,
            },
            { text: phase.title, color: state === 'pending' ? palette.pending : palette.dim },
          ])
        )
      })}
    </Box>
  )
}

/** The spend bar and its figures as segments, cut to the pane. */
export function barSegmentsOf(
  run: TeamRun,
  palette: Palette,
  width: number,
  columns: number,
): readonly Segment[] {
  const bar = tokenBarOf(run, width)

  return clipSegments(
    [
      ...bar.segments.map(({ role, cells }) => ({ text: '█'.repeat(cells), color: palette.roles[role] })),
      { text: '░'.repeat(bar.empty), color: palette.pending },
      { text: ` ${formatTokens(tokensOf(run))}`, bold: true },
      { text: ` / ~${formatTokens(run.estimate.total)} tok`, color: palette.dim },
    ],
    columns - 1,
  )
}

/** The footer's hint, cut to what the pane leaves beside the Close button. */
export function hintOf(columns: number): string {
  return fit(HINT, Math.min(widthOf(HINT), Math.max(0, columns - CLOSE_BUTTON_COLUMNS - 3))).trimEnd()
}

function boardOf(
  kit: Kit,
  run: TeamRun,
  view: PaneView,
  layout: PaneLayout,
  now: number,
  style: PaneStyle,
  actions: PaneActions,
): RenderElement {
  const { Box, Text, Button } = kit
  const palette = paletteFor(style.look)
  const isCompact = layout.placement === 'inline' || layout.placement === 'widget'
  const columns = isCompact ? Math.min(layout.bodyColumns, WIDE_MIN_COLUMNS - 1) : layout.bodyColumns
  const isWide = columns >= WIDE_MIN_COLUMNS
  const selectedId = selectedIdOf(run, view)
  const percent = Math.round((tokensOf(run) / Math.max(1, run.estimate.total)) * 100)
  const rule = '─'.repeat(Math.max(1, Math.min(columns, 80) - 1))

  return (
    <Box flexDirection="column">
      {headerOf(kit, run, palette, style, isCompact || layout.bodyColumns < HEADER_MIN_COLUMNS, columns)}
      {!isCompact && timelineOf(kit, run, palette, style.look.isAscii)}
      {line(kit, style.look.isAscii, barSegmentsOf(run, palette, isWide ? BAR_WIDTH : COMPACT_BAR_WIDTH, columns))}
      {!isCompact && (
        <Text color={palette.dim}>
          {plain(fit(`${percent}% of the estimate · range ${formatTokens(run.estimate.low)}–${formatTokens(run.estimate.high)}`, columns - 1).trimEnd(), style.look.isAscii)}
        </Text>
      )}
      {!isCompact && <Text color={palette.dim}>{plain(rule, style.look.isAscii)}</Text>}
      {isWide && <Text color={palette.dim}>{HEADER_ROW}</Text>}
      {run.agents.length === 0 && <Text color={palette.dim}>{plain(fit('Waiting for the first agent.', columns - 1).trimEnd(), style.look.isAscii)}</Text>}
      {orderedAgents(run).map(agent => line(kit, style.look.isAscii, clipSegments(rowSegmentsOf(agent, now, columns, agent.id === selectedId, palette), columns - 1)))}
      {upcomingOf(run).map(({ role }) => line(kit, style.look.isAscii, clipSegments(upcomingSegmentsOf(role, columns, palette), columns - 1)))}
      {!isCompact && <Text color={palette.dim}>{plain(rule, style.look.isAscii)}</Text>}
      <Box columnGap={2}>
        <Text color={palette.dim}>{plain(hintOf(columns), style.look.isAscii)}</Text>
        <Button key="close" label="Close" hotkey="x" onPress={actions.onClose} />
      </Box>
    </Box>
  )
}

function detailOf(kit: Kit, run: TeamRun, view: PaneView, now: number, style: PaneStyle, actions: PaneActions): RenderElement {
  const { Box, Text, Markdown, Button } = kit
  const palette = paletteFor(style.look)
  const agent = run.agents.find(one => one.id === selectedIdOf(run, view))

  if (agent === undefined) {
    return <Text color={palette.dim}>No agent selected.</Text>
  }

  const phase = run.phases[agent.phase]?.title ?? ''

  return (
    <Box flexDirection="column">
      {line(kit, style.look.isAscii, [
        { text: roleTitleOf(agent.role), color: palette.roles[agent.role], bold: true },
        ...(agent.needs === undefined ? [] : [{ text: ' ' }, { text: ` ◆${NEEDS_CHIP}`, color: palette.needs, inverse: true }]),
      ])}
      {line(kit, style.look.isAscii, [
        { text: `${glyphOf(agent)} ${agent.status}`, color: statusColorOf(agent, palette) },
        { text: ` · ${agent.model} · ${elapsedOf(agent, now)} · ${formatTokens(agent.tokens)} tok · ${phase}`, color: palette.dim },
      ])}
      {agent.status === PAUSED && line(kit, style.look.isAscii, [
        { text: 'Paused: ', color: palette.running },
        { text: `${agent.pause ?? 'usage limit'}. It resumes when the coordinator messages it after the reset.` },
      ])}
      {agent.needs !== undefined && line(kit, style.look.isAscii, [
        { text: 'Waiting for permission: ', color: palette.dim },
        { text: agent.needs },
      ])}
      <Box flexDirection="column" overflowY="scroll" flexGrow={1}>
        <Text bold>Brief</Text>
        <Markdown text={agent.brief === '' ? '_No brief recorded._' : plainOf(agent.brief)} />
        <Text bold>Report</Text>
        <Markdown text={agent.report !== undefined && agent.report !== '' ? plainOf(agent.report) : plain(isBusy(agent.status) ? '_Still working…_' : '_No report._', style.look.isAscii)} />
      </Box>
      <Box columnGap={2}>
        <Button label="View transcript" hotkey="v" onPress={() => actions.onViewTranscript(agent.id)} />
        <Button label="Back" hotkey="b" onPress={actions.onBack} />
      </Box>
    </Box>
  )
}

/**
 * The team view's body: the board, one agent's details, or a note before the
 * first run. Pure: the caller reads the state, the clock and the look, and
 * owns what the buttons do.
 */
export function teamPane(
  kit: Kit,
  run: TeamRun | null,
  view: PaneView,
  layout: PaneLayout,
  now: number,
  style: PaneStyle,
  actions: PaneActions,
): RenderElement {
  const { Text } = kit

  if (run === null) {
    return (
      <Text color={paletteFor(style.look).dim}>
        No team run yet. Start a prompt with team: or run /orchestrate {'<task>'}.
      </Text>
    )
  }

  return view.mode === 'detail'
    ? detailOf(kit, run, view, now, style, actions)
    : boardOf(kit, run, view, layout, now, style, actions)
}
