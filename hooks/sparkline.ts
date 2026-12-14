const LEVELS = '▁▂▃▄▅▆▇█'

/**
 * A sparkline of how fast tokens were spent: `samples` are cumulative
 * readings, so each cell is the growth between two of them, the last `width`
 * scaled against the largest of those. No cells while there are fewer than two readings.
 */
export function sparkOf(samples: readonly number[], width: number): string {
  if (width <= 0) {
    return ''
  }

  const deltas = samples
    .slice(1)
    .map((reading, index) => Math.max(0, reading - (samples[index] ?? reading)))
    .slice(-width)
  const peak = Math.max(0, ...deltas)

  return deltas
    .map(delta => {
      const level = peak === 0 ? 0 : Math.round((delta / peak) * (LEVELS.length - 1))

      return LEVELS[level] ?? LEVELS[0]
    })
    .join('')
}
