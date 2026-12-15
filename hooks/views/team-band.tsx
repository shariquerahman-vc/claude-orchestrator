/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { Elements, RenderElement } from 'claude-code'

import type { TeamRun } from '../../types'
import { asciiOf, fit, widthOf } from '../format'
import { BAND_TEXT_COLUMNS } from '../limits'
import { mascotStateOf, miniMascotOf } from '../mascot'
import { type Look, paletteFor } from '../palette'
import { statusLineOf } from '../team-state'

/** The elements the band draws with, from `$.ui.resolve(e)`. */
export type BandKit = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/**
 * The status line, shortened to what fits beside the button by dropping whole
 * parts, never by cutting one: the name first, then the spend, then the phase.
 * "needs you" and "running" are what the band is for, so they go last. Only a
 * line that still does not fit is cut.
 */
export function shortenedLine(line: string, width: number): string {
  const parts = line.split(' · ')
  const order = [...new Set([0, parts.length - 1, 1])]
  const joined = (dropped: readonly number[]): string =>
    parts.filter((_, index) => !dropped.includes(index)).join(' · ')

  let dropped: readonly number[] = []

  for (const index of order) {
    if (parts.length - dropped.length <= 1 || widthOf(joined(dropped)) <= width) {
      break
    }

    dropped = [...dropped, index]
  }

  return fit(joined(dropped), width).trimEnd()
}

/** The run's status line, cut to what fits beside the button (symbols as ASCII in a non-UTF-8 locale). */
export function bandTextOf(run: TeamRun, isAscii: boolean): string {
  const text = shortenedLine(statusLineOf(run), BAND_TEXT_COLUMNS)

  return isAscii ? asciiOf(text) : text
}

/**
 * The row above the prompt while a run goes and its pane is closed: Maestro,
 * the run's status line and a button that opens the team view again. Pure:
 * the caller owns what the button does.
 */
export function teamBand(
  kit: BandKit,
  run: TeamRun,
  look: Look,
  onOpen: () => Promise<unknown>,
): RenderElement {
  const { Box, Button, Text } = kit
  const palette = paletteFor(look)

  return (
    <Box columnGap={1}>
      <Text color={palette.maestro}>{miniMascotOf(mascotStateOf(run), 0, look.isAscii)}</Text>
      <Text color={palette.dim}>{bandTextOf(run, look.isAscii)}</Text>
      <Button key="open-team-view" label="Open team view" onPress={onOpen} />
    </Box>
  )
}
