import {
  BROAD_CODE_NOUNS,
  LARGE_SCORE,
  LONG_WORDS,
  MEDIUM_SCORE,
  MEDIUM_WORDS,
  MIN_CODE_NOUNS,
  MIN_WORDS_FOR_TEAM,
} from './limits'

export type Area = 'frontend' | 'backend'
export type Size = 'small' | 'medium' | 'large'

export type Classification = {
  readonly isHeavyCoding: boolean
  readonly areas: readonly Area[]
  /** Whether the prompt names a side of the stack; if not, `areas` is both by default. */
  readonly isSided: boolean
  readonly size: Size
}

// A verb as a whole word, with its inflections: "address" is not "add".
// "-ing" forms that drop the stem's "e" or double its last letter are spelled out.
const BUILD_VERB =
  /\b(?:implement|build|create|add|develop|refactor|migrate|rewrite|write|design|integrate|scaffold|fix|port|ship|wire)(?:s|es|ed|d|ing)?\b|\b(?:creating|migrating|writing|rewriting|integrating|wiring|shipping)\b/i

// A question or a request to explain reads code; it does not change it.
const QUESTION_START =
  /^\s*(?:how|why|when|where|which|who|what(?:'s| is| are| does| do| did| happens| would| if)|explain|describe|tell me|show me how|is|are|does|do (?:you|we|i|they)|did|(?:can|could|would) you (?:please )?(?:explain|describe|tell|show))\b/i

// An edit that is small by nature, however many code words it mentions: a
// typo, or a rename or format that is what the prompt opens with ("create a
// currency formatting module" is not one). Read in the first sentence only: a
// pasted issue further down saying "typo" must not turn a task into small talk.
const TRIVIAL_EDIT =
  /\b(?:fix|correct|repair)\w*\s+(?:\S+\s+){0,2}typos?\b|^\s*(?:please\s+)?typos?\b|^\s*(?:please\s+)?(?:(?:fix|correct|apply|do)\s+(?:the\s+|some\s+|all\s+)?)?(?:rename|reword|spelling|whitespace|indentation|formatting)\b/i

// Work whose product is a document or a message, not code: "write a report on
// the api tests", or anything that lands in a workspace tool (Notion, Jira,
// Slack ...). Read in the first sentence only, like a trivial edit. A report
// that is the thing to build ("a report generator", "a report page") and a tool
// that is the thing to integrate ("a Slack bot", "a Jira integration",
// "notion-like") stay coding work.
const BUILT_THING =
  '(?![-\\s](?:like|style|clone|bot|app|integration|plugin|connector|webhook|api|service|sdk|oauth|generator|builder|page|endpoint|module|component|feature|form|table|view|screen|route|query|tab|dashboard|export|engine|template|viewer)\\b)'

const NON_CODE_DELIVERABLE = new RegExp(
  `\\b(?:write|draft|prepare|compose|generate|summari[sz])\\w*\\s+(?:up\\s+)?(?:\\S+\\s+){0,3}?` +
    `(?:report|summary|write-?up|memo|release notes|changelog)\\b${BUILT_THING}` +
    `|\\b(?:notion|confluence|jira|slack|gmail|google\\s+(?:docs?|sheets?|slides?)|spreadsheet)\\b${BUILT_THING}`,
  'i',
)

// Two spellings of one thing count once.
const CANONICAL_NOUN: Readonly<Record<string, string>> = {
  tests: 'test',
  authentication: 'auth',
}

const CODE_NOUNS = new Set([
  'api', 'endpoint', 'component', 'database', 'schema', 'migration', 'feature',
  'function', 'class', 'module', 'service', 'backend', 'frontend', 'ui', 'page',
  'form', 'auth', 'authentication', 'login', 'dashboard', 'test', 'tests',
  'query', 'table', 'route', 'hook', 'typescript', 'react', 'python', 'sql',
  'rest', 'graphql', 'app', 'application', 'cli', 'library', 'sdk', 'webhook',
  'queue', 'cache', 'server', 'model', 'controller', 'middleware',
])

const FRONTEND_WORDS = new Set([
  'full-stack', 'fullstack', 'ui', 'frontend', 'front-end', 'component', 'page', 'screen', 'form',
  'button', 'css', 'layout', 'react', 'vue', 'svelte', 'tailwind', 'modal',
  'dashboard', 'view', 'responsive', 'toggle', 'navbar', 'navigation', 'sidebar', 'menu', 'footer',
  'header', 'theme', 'icon', 'tooltip', 'spinner', 'styling', 'styles', 'animation', 'banner', 'dropdown',
  'tab', 'tabs', 'widget',
])

const BACKEND_WORDS = new Set([
  'full-stack', 'fullstack', 'oauth', 'jwt', 'payment', 'api', 'endpoint', 'backend', 'back-end', 'database', 'db', 'schema',
  'migration', 'server', 'sql', 'query', 'auth', 'authentication', 'service',
  'webhook', 'queue', 'cache', 'rest', 'graphql', 'route', 'cron', 'controller',
  'middleware',
])

const LARGE_SCOPE =
  /\b(?:from scratch|end-to-end|full[- ]stack|platform|microservices?|multi-tenant|migrate|oauth|payments?|real-time|pipeline|system)\b/gi

function wordsOf(text: string): readonly string[] {
  return text.toLowerCase().match(/[a-z][a-z-]*/g) ?? []
}

/** A word as the set spells it: itself, or its singular ("pages" is "page"). */
function listedAs(word: string, set: ReadonlySet<string>): string | undefined {
  if (set.has(word)) {
    return word
  }

  const singular = word.endsWith('ies') && set.has(`${word.slice(0, -3)}y`)
    ? `${word.slice(0, -3)}y`
    : word.endsWith('es') && set.has(word.slice(0, -2))
      ? word.slice(0, -2)
      : word.endsWith('s') ? word.slice(0, -1) : undefined

  return singular !== undefined && set.has(singular) ? singular : undefined
}

function distinctHits(words: readonly string[], set: ReadonlySet<string>): number {
  return new Set(
    words.flatMap(word => {
      const listed = listedAs(word, set)

      return listed === undefined ? [] : [CANONICAL_NOUN[listed] ?? listed]
    }),
  ).size
}

function areasOf(words: readonly string[]): readonly Area[] {
  const hasFrontend = distinctHits(words, FRONTEND_WORDS) > 0
  const hasBackend = distinctHits(words, BACKEND_WORDS) > 0

  // A task naming neither side, or both, needs both engineers.
  if (hasFrontend === hasBackend) {
    return ['frontend', 'backend']
  }

  return hasFrontend ? ['frontend'] : ['backend']
}

function sizeScore(
  words: readonly string[],
  nouns: number,
  areas: readonly Area[],
  text: string,
): number {
  const lengthScore = words.length >= LONG_WORDS ? 2 : words.length >= MEDIUM_WORDS ? 1 : 0
  const scopeScore = (text.match(LARGE_SCOPE) ?? []).length

  return (
    lengthScore +
    scopeScore +
    (areas.length === 2 ? 1 : 0) +
    (nouns >= BROAD_CODE_NOUNS ? 1 : 0)
  )
}

function sizeOf(score: number): Size {
  return score >= LARGE_SCORE ? 'large' : score >= MEDIUM_SCORE ? 'medium' : 'small'
}

/** The prompt up to its first full stop, question mark or line break. */
function firstSentenceOf(text: string): string {
  return text.split(/[.!?](?=\s|$)|\n/)[0] ?? text
}

/**
 * Reads a prompt without a model call: is it heavy coding work, which sides
 * of the stack it touches, and how big it is.
 */
export function classify(text: string): Classification {
  const words = wordsOf(text)
  const nouns = distinctHits(words, CODE_NOUNS)
  const areas = areasOf(words)
  const isHeavyCoding =
    words.length >= MIN_WORDS_FOR_TEAM &&
    BUILD_VERB.test(text) &&
    nouns >= MIN_CODE_NOUNS &&
    !QUESTION_START.test(text) &&
    !TRIVIAL_EDIT.test(firstSentenceOf(text)) &&
    !NON_CODE_DELIVERABLE.test(firstSentenceOf(text))

  return {
    isHeavyCoding,
    areas,
    isSided: distinctHits(words, FRONTEND_WORDS) + distinctHits(words, BACKEND_WORDS) > 0,
    size: sizeOf(sizeScore(words, nouns, areas, text)),
  }
}
