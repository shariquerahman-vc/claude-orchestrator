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

// Code points that take two terminal cells (CJK, full-width forms, emoji), and
// those that take none (combining marks, zero-width characters).
const WIDE_RANGES: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x2e80, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff],
  [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f1e6, 0x1f1ff],
  [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a], [0x1f200, 0x1f2ff],
  [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f900, 0x1faff], [0x20000, 0x3fffd],
  // Emoji in the BMP that terminals draw wide: ✅ ❌ ⚡ ⭐ ⌚ and their kin.
  [0x231a, 0x231b], [0x23e9, 0x23f3], [0x25fd, 0x25fe], [0x2614, 0x2615],
  [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693], [0x26a1, 0x26a1],
  [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26d4, 0x26d4],
  [0x26ea, 0x26ea], [0x26f2, 0x26f5], [0x2705, 0x2705], [0x270a, 0x270b],
  [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755], [0x2795, 0x2797],
  [0x2b50, 0x2b50], [0x2b55, 0x2b55], [0x2728, 0x2728], [0x2757, 0x2757],
  [0x2b1b, 0x2b1c], [0x26fa, 0x26fa], [0x26fd, 0x26fd],
]
const ZERO_RANGES: readonly (readonly [number, number])[] = [
  [0x0300, 0x036f], [0x1ab0, 0x1aff], [0x1dc0, 0x1dff], [0x20d0, 0x20ff], [0xfe20, 0xfe2f],
  [0x200b, 0x200f], [0xfe00, 0xfe0f], [0x1f3fb, 0x1f3ff],
]

function isIn(code: number, ranges: readonly (readonly [number, number])[]): boolean {
  return ranges.some(([from, to]) => code >= from && code <= to)
}

/** The terminal cells one code point takes on its own. */
function cellsOf(character: string): number {
  const code = character.codePointAt(0) ?? 0

  return isIn(code, ZERO_RANGES) ? 0 : isIn(code, WIDE_RANGES) ? 2 : 1
}

const VARIATION_SELECTOR_16 = 0xfe0f

// The first symbol that an emoji variation selector widens: a letter or a digit with one stays narrow.
const FIRST_EMOJI_CAPABLE = 0x203c

// One user-perceived character at a time (an emoji with a skin tone or a ZWJ
// sequence is one) where the runtime can tell; code points where it cannot.
const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined

function clustersOf(text: string): readonly string[] {
  return segmenter === undefined
    ? Array.from(text)
    : Array.from(segmenter.segment(text), part => part.segment)
}

/** The cells a cluster takes: its first character's, or two with an emoji variation selector. */
function clusterCells(cluster: string): number {
  const first = cellsOf(Array.from(cluster)[0] ?? '')

  const base = Array.from(cluster)[0]?.codePointAt(0) ?? 0

  return first === 1 && base >= FIRST_EMOJI_CAPABLE && cluster.includes(String.fromCodePoint(VARIATION_SELECTOR_16))
    ? 2
    : first
}

/** The terminal cells `text` takes: wide characters count twice. */
export function widthOf(text: string): number {
  return clustersOf(text).reduce((sum, cluster) => sum + clusterCells(cluster), 0)
}

/**
 * `text` cut with an ellipsis to `width` cells, or padded with spaces to it.
 * Counts cells, not UTF-16 units, and never splits a character or an emoji
 * sequence.
 */
export function fit(text: string, width: number): string {
  if (width <= 0) {
    return ''
  }

  const size = widthOf(text)

  if (size <= width) {
    return `${text}${' '.repeat(width - size)}`
  }

  let kept = ''
  let used = 0

  for (const cluster of clustersOf(text)) {
    if (used + clusterCells(cluster) > width - 1) {
      break
    }

    kept += cluster
    used += clusterCells(cluster)
  }

  // A wide character that did not fit leaves a cell to pad.
  return `${kept}…${' '.repeat(width - used - 1)}`
}

// Escape sequences (CSI and OSC), then any other control character but a
// newline or a tab.
// An OSC runs to its terminator, but at most 256 characters or a line: an
// unterminated one must not swallow the whole report. Bidi overrides and line
// or paragraph separators go too: they reorder or fake lines.
const ESCAPES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b\n]{0,256}(?:\x07|\x1b\\)?|\x1b./g
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g

/**
 * `text` with terminal escape sequences and control characters removed, for
 * text that came from an agent or the repo and is drawn in the pane or the
 * status line: it must not move the cursor, retitle the window or fake a prompt.
 */
export function plainOf(text: string): string {
  return text.replace(ESCAPES, '').replace(CONTROLS, '')
}

const ASCII_STAND_INS: Readonly<Record<string, string>> = {
  '✓': '+', '✗': 'x', '‖': '=', '●': '*', '○': 'o', '◆': '#', '›': '>',
  '█': '#', '░': '-', '─': '-', '…': '.', '·': '-', '–': '-', '—': '-',
  '▁': '_', '▂': '.', '▃': ':', '▄': '-', '▅': '=', '▆': '+', '▇': '*',
}

/** `text` in plain ASCII, for a locale that is not UTF-8: each symbol has a stand-in. */
export function asciiOf(text: string): string {
  return Array.from(text, character => ASCII_STAND_INS[character] ?? character).join('')
}
