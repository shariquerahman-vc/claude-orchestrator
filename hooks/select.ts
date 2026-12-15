import type { Area, Classification } from './classify'
import { ROLES, type Role, type RoleKey } from './roles'

/** A role the task does not need, and why, so the person can see the call. */
export type SkippedRole = {
  readonly role: Role
  readonly reason: string
}

/** The roles a team runs for a task, and the ones it leaves out. */
export type RoleSelection = {
  readonly roles: readonly Role[]
  readonly skipped: readonly SkippedRole[]
}

// How a request is introduced: "please", "we need to", "let's".
const LEAD = String.raw`^\s*(?:please\s+)?(?:(?:we|i)\s+(?:need|want|should|would like)\s+to\s+|let['’]?s\s+)?`

// A bug fix: the prompt opens with the verb, or fixes "the ... bug". A noun
// ("a bug tracker", "a PATCH endpoint", "a crash report page") is not one.
const FIX_INTENT = new RegExp(
  `${LEAD}(?:fix|debug|patch|hotfix|resolve|repair)\\b|` +
    String.raw`\b(?:fix(?:es|ed|ing)?|resolve|debug)\s+(?:the|a|an|this|that|these|those)\s+(?:[\w-]+\s+){0,3}?(?:bugs?|crash(?:es)?|errors?|regressions?|failures?|issues?)\b`,
  'i',
)

// A change of shape, not of behaviour: the requirements already exist. Only
// the opening counts: "add a port setting" is not a port, and "build X and
// refactor Y" is a feature.
const REFACTOR_INTENT = new RegExp(
  `${LEAD}(?:refactor|restructure|reorgani[sz]e|rewrite|migrate|port|clean ?up)\\b`,
  'i',
)

// A rewrite from scratch is new work, with new requirements.
const FROM_SCRATCH = /\bfrom scratch\b/i

// A fix that also builds something is more than a fix: a build verb that
// starts a clause ("fix the bug and add an endpoint", "fix X, then build Y").
// A verb inside a description of the bug ("when users add an item", "it adds a
// delay") is not new work.
const NEW_WORK =
  /(?:^|[,;:.!?]\s*|\b(?:and|also|then|plus|but)\s+)(?:please\s+)?(?:build|create|add|implement|develop|design|scaffold|integrate|introduce)\b/i

// Work where a mistake costs more: a second pair of eyes is worth its tokens.
const RISK_WORDS =
  /\b(?:auth|authenticat\w*|authori[sz]\w*|oauth\w*|sso|saml|2fa|mfa|jwts?|login|passwords?|permissions?|rbac|security|secure|encrypt\w*|cryptograph\w*|crypto|secrets?|tokens?|sessions?|csrf|xss|cors|uploads?|api[- ]keys?|webhooks?|sql|admin|payments?|billing|migrations?|pii|gdpr|credentials?|privileges?|escalation|ssrf|injection|cookies?|refunds?|checkout|payouts?|tls|ssl|certificates?|acl|iam|otp|rce|private[- ]keys?|secret[- ]keys?|authz|authn|stripe|charg(?:e|es|ed|ing)|exec|shell|deserializ\w*|sanitiz\w*|traversal|eval|pci|hipaa|ssn|firewall|delet\w*\s+(?:\w+\s+){0,3}(?:accounts?|users?|data))\b/i

// The person asked for no tests: "without tests", "skip the tests", "do not
// write tests", "tests are not needed". A description ("this service has no
// tests in the module", "there is no testing framework", "skip tests that are
// slow") says nothing of the sort.
const NO_TESTS =
  /(?<!\b(?:has|have|had|are|is|was|were|there|contains?|currently)\s)\b(?:no|without|skip(?:ping)?|omit(?:ting)?)\s+(?:any\s+|the\s+|new\s+|unit\s+)?(?:tests?|testing|qa)\b(?=\s{0,3}(?:[.,;:!?)]|$|\s(?:needed|required|please|and|or|here|this|at all)\b))|\b(?:do not|don't|dont|no need to|need not)\s+(?:write\s+|add\s+|need\s+|run\s+)?(?:any\s+|the\s+|new\s+)?(?:tests?|testing)\b|\btests?\s+(?:are\s+)?not\s+(?:needed|required|wanted)\b/i

// "do not skip the tests" asks for tests, whatever else the line matches.
const KEEPS_TESTS =
  /\b(?:do not|don't|dont|never|not)\s+(?:to\s+)?(?:skip|omit|forget)\s+(?:the\s+|any\s+|all\s+)?(?:tests?|testing|qa)\b/i

/** The side a task that names none is built on: its logic, not a screen. */
const UNSIDED_AREAS: readonly Area[] = ['backend']

type Need = { readonly isNeeded: boolean; readonly reason: string }

/** Whether each role is needed for a task, and the reason it is not. */
function needsOf(
  text: string,
  { areas, size, isSided }: Classification,
): ReadonlyMap<RoleKey, Need> {
  // A fix that also builds something is more than a fix, and its size, read
  // from the words, is not small: it is a new part with a bug beside it.
  const hasFixIntent = FIX_INTENT.test(text)
  const hasNewWork = NEW_WORK.test(text)
  const isFix = hasFixIntent && !hasNewWork
  const isSmall = size === 'small' && !(hasFixIntent && hasNewWork)
  const isRefactor = REFACTOR_INTENT.test(text) && !FROM_SCRATCH.test(text)
  const isRisky = RISK_WORDS.test(text)
  // A prompt that names no side is not thereby two-sided, and it runs one engineer.
  const hasTwoSides = areas.length === 2 && isSided

  const needsRequirements = !isFix && !isRefactor && !isSmall
  // Two engineers in parallel need contracts to agree on, even for a fix.
  const needsDesign = hasTwoSides || (isFix ? size === 'large' : !isSmall)
  const needsCto = size === 'large' || isRisky
  const needsReview = !isSmall || isRisky
  const needsTests = KEEPS_TESTS.test(text) || !NO_TESTS.test(text)

  const needs: readonly [RoleKey, boolean, string][] = [
    [
      'product-expert',
      needsRequirements,
      isFix || isRefactor
        ? 'the behaviour is already specified'
        : 'a small task needs no new requirements',
    ],
    [
      'solutions-architect',
      needsDesign,
      isFix ? 'a fix on one side needs no new design' : 'a small task on one side needs no design',
    ],
    ['cto', needsCto, 'a task that is neither large nor risky needs no CTO'],
    ['qa-engineer', needsTests, 'you asked for no tests'],
    ['code-reviewer', needsReview, 'a small, low-risk change needs no separate review'],
  ]

  return new Map(
    needs.map(([key, isNeeded, reason]): [RoleKey, Need] => [key, { isNeeded, reason }]),
  )
}

/** Every role: what an explicit `team:` runs, whatever the task. */
export function fullTeam(): RoleSelection {
  return { roles: ROLES, skipped: [] }
}

/**
 * Picks the roles a task needs, from the prompt and its classification: no
 * model call. An engineer runs for each side of the stack the task touches;
 * the rest are dropped when the task is too small, too well specified or too
 * safe to be worth their tokens. There is always an engineer.
 */
export function selectRoles(text: string, classification: Classification): RoleSelection {
  const needs = needsOf(text, classification)
  const roles: Role[] = []
  const skipped: SkippedRole[] = []

  // A task that names no side runs one engineer, not two with nothing to agree on.
  const sides = classification.isSided ? classification.areas : UNSIDED_AREAS

  for (const role of ROLES) {
    if (role.area !== undefined) {
      if (sides.includes(role.area)) {
        roles.push(role)
      } else {
        skipped.push({
          role,
          reason: classification.isSided
            ? `the task does not touch the ${role.area}`
            : `the task names no ${role.area}, so one engineer is enough`,
        })
      }
      continue
    }

    const need = needs.get(role.key)

    if (need === undefined || need.isNeeded) {
      roles.push(role)
    } else {
      skipped.push({ role, reason: need.reason })
    }
  }

  return { roles, skipped }
}
