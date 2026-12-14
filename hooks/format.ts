const SECOND_MS = 1_000
const MINUTE_S = 60
const HOUR_S = 3_600

/** `72_000` as `1m12s`, `48_000` as `48s`, `3_720_000` as `1h02m`. */
export function durationOf(ms: number): string {
  const seconds = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / SECOND_MS)) : 0

  if (seconds < MINUTE_S) {
    return `${seconds}s`
  }

  if (seconds < HOUR_S) {
    return `${Math.floor(seconds / MINUTE_S)}m${String(seconds % MINUTE_S).padStart(2, '0')}s`
  }

  const minutes = Math.floor((seconds % HOUR_S) / MINUTE_S)

  return `${Math.floor(seconds / HOUR_S)}h${String(minutes).padStart(2, '0')}m`
}

/** `text` cut with an ellipsis to `width` cells, or padded with spaces to it. */
export function fit(text: string, width: number): string {
  if (width <= 0) {
    return ''
  }

  return text.length > width
    ? `${text.slice(0, Math.max(0, width - 1))}…`
    : text.padEnd(width)
}
