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

/** A model id a role may be set to: an alias or a provider's id. */
export const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/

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

/** The argument of `/orchestrate` that opens the model picker. */
export const MODELS_ARGUMENT = 'models'

/** The model picker pane's id and title. */
export const MODELS_PANE_ID = 'orchestrator-models'
export const MODELS_PANE_TITLE = 'Orchestrator models'

/** The Claude models every role's picker offers, before the third-party ones. */
export const CLAUDE_MODEL_CHOICES: readonly string[] = ['opus', 'sonnet', 'haiku']

/** The `$.store` key that keeps the third-party models added through the picker, across sessions. */
export const ADDED_MODELS_KEY = 'thirdPartyModels'

/** How many third-party models the picker keeps at most. */
export const MAX_ADDED_MODELS = 20

/** How many times the picker writes its list of added models before it gives up to a write another session keeps making. */
export const ADDED_MODELS_WRITE_ATTEMPTS = 2

/** How much of a refused model id a notice quotes, in characters. */
export const QUOTED_ID_MAX_CHARS = 40

/** The plugin's slash command, without its slash. */
export const COMMAND = 'orchestrate'
