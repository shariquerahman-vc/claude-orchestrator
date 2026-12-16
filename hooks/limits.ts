/** The plugin's name: role agents are spelled `<PLUGIN>:<role>`. */
export const PLUGIN = 'orchestrator'

/** The model a role falls back to when its option is unset or malformed. */
export const FALLBACK_MODEL = 'sonnet'

/** A prompt shorter than this many words is never read as a heavy task. */
export const MIN_WORDS_FOR_TEAM = 8

/** How many distinct code nouns a prompt needs to read as coding work. */
export const MIN_CODE_NOUNS = 2

/** Prompt length, in words, that adds to the size score. */
export const MEDIUM_WORDS = 30
export const LONG_WORDS = 80

/** Size score at which a task is medium and large. */
export const MEDIUM_SCORE = 2
export const LARGE_SCORE = 4

/** A prompt with this many distinct code nouns spans a lot of ground. */
export const BROAD_CODE_NOUNS = 5

/** What one token is worth in characters, for English and code alike. */
export const CHARS_PER_TOKEN = 4

/** How much more or less than the estimate a team run may really use. */
export const LOW_FACTOR = 0.6
export const HIGH_FACTOR = 1.8

/** Tokens the coordinating main thread spends, plus a share per agent. */
export const COORDINATOR_BASE_TOKENS = 6_000
export const COORDINATOR_PER_AGENT_TOKENS = 1_500

/** Prefix that forces the team in `manual` mode (and in `auto` too). */
export const FORCE_PREFIX = 'team:'

/** A model a role may be set to: a Claude alias (`opus`, `sonnet`, `haiku`, `fable`) or a `claude-…` id. */
export const CLAUDE_MODEL_PATTERN = /^(?:opus|sonnet|haiku|fable|claude-[A-Za-z0-9._:-]{1,90})$/i

/** What a task's size does to every role's token base. */
export const SIZE_FACTORS = { small: 0.5, medium: 1, large: 2.5 } as const

/** Prompt origins that are the person's own words, not a notification or another plugin's. */
export const PERSONAL_ORIGINS: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])

/** How many cells of status line the band above the prompt shows, so its row stays on one line beside the button. */
export const BAND_TEXT_COLUMNS = 48

/** The team view pane's id, and how wide it docks at most. */
export const PANE_ID = 'orchestrator-team'
export const PANE_TITLE = 'Orchestrator team'
export const PANE_COLUMNS = 74

/**
 * Coordinator turns that may end with the final phase part run and nothing
 * working before the run is over: one is a turn between spawns, two a role it
 * left out.
 */
export const MAX_IDLE_TURNS = 2

/**
 * How long after a run ended an agent of its plan may still reopen it: a late
 * spawn of the same coordinator turn or the next, not another task an hour on.
 */
export const REOPEN_WINDOW_MS = 30 * 60_000

/** How often a running team's agents are read for the pane, in milliseconds. */
export const POLL_MS = 2_000

/**
 * Below this many columns the board drops the model and sparkline columns. A
 * wide row is 57 cells, the short " you " chip adds 5, and one cell is spare,
 * so no row is wider than the pane (the long chip needs 69 columns).
 */
export const WIDE_MIN_COLUMNS = 63

/** Below this many columns the header shows Maestro in one line, not three. */
export const HEADER_MIN_COLUMNS = 52

/** Width of the board's token sparkline, in cells. */
export const SPARK_WIDTH = 8

/** Width of the token bar, in cells: on the board, and in a compact seat. */
export const BAR_WIDTH = 40
export const COMPACT_BAR_WIDTH = 20

/** How much of a brief and of a report the run keeps, in characters. */
export const BRIEF_MAX_CHARS = 4_000
export const REPORT_MAX_CHARS = 8_000

/** The argument of `/orchestrate` that opens the team view. */
export const VIEW_ARGUMENT = 'view'
