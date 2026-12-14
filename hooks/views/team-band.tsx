/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { Elements, RenderElement } from 'claude-code'

import type { TeamRun } from '../../types'
import { mascotStateOf, miniMascotOf } from '../mascot'
import { type Look, paletteFor } from '../palette'
import { statusLineOf } from '../team-state'

/** The elements the band draws with, from `$.ui.resolve(e)`. */
export type BandKit = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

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
      <Text color={palette.dim}>{statusLineOf(run)}</Text>
      <Button key="open-team-view" label="Open team view" onPress={onOpen} />
    </Box>
  )
}
