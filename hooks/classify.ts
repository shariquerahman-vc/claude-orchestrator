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
  readonly size: Size
}

// A verb as a whole word, with its inflections: "address" is not "add".
const BUILD_VERB =
  /\b(?:implement|build|create|add|develop|refactor|migrate|rewrite|write|design|integrate|scaffold|fix|port|ship|wire)(?:s|es|ed|d|ing)?\b/i

// A question or a request to explain reads code; it does not change it.
const QUESTION_START =
  /^\s*(?:how|why|what|when|where|which|who|explain|describe|tell me|show me how|is|are|does|do|did|(?:can|could|would) you (?:please )?(?:explain|describe|tell|show))\b/i

// An edit that is small by nature, however many code words it mentions.
const TRIVIAL_EDIT = /\b(?:typo|typos|rename|reword|spelling|whitespace|indentation|formatting)\b/i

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
  'ui', 'frontend', 'front-end', 'component', 'page', 'screen', 'form',
  'button', 'css', 'layout', 'react', 'vue', 'svelte', 'tailwind', 'modal',
  'dashboard', 'view', 'responsive',
])

const BACKEND_WORDS = new Set([
  'api', 'endpoint', 'backend', 'back-end', 'database', 'db', 'schema',
  'migration', 'server', 'sql', 'query', 'auth', 'authentication', 'service',
  'webhook', 'queue', 'cache', 'rest', 'graphql', 'route', 'cron', 'controller',
  'middleware',
])

const LARGE_SCOPE =
  /\b(?:from scratch|end-to-end|full[- ]stack|platform|microservices?|multi-tenant|migrate|oauth|payments?|real-time|pipeline|system)\b/gi

function wordsOf(text: string): readonly string[] {
  return text.toLowerCase().match(/[a-z][a-z-]*/g) ?? []
}

function distinctHits(words: readonly string[], set: ReadonlySet<string>): number {
  return new Set(
    words.filter(word => set.has(word)).map(word => CANONICAL_NOUN[word] ?? word),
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
    !TRIVIAL_EDIT.test(text)

  return { isHeavyCoding, areas, size: sizeOf(sizeScore(words, nouns, areas, text)) }
}
