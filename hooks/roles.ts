import { MODEL_ID_PATTERN, PLUGIN } from './limits'

export type RoleKey =
  | 'product-expert'
  | 'solutions-architect'
  | 'cto'
  | 'frontend-engineer'
  | 'backend-engineer'
  | 'qa-engineer'
  | 'code-reviewer'

export type Role = {
  readonly key: RoleKey
  readonly title: string
  readonly description: string
  readonly prompt: string
  readonly tools: readonly string[]
  /** Model when no option overrides it. */
  readonly defaultModel: string
  /** The `userConfig` field that may override the model, if any. */
  readonly modelOption?: string
  /** Tokens a medium task costs this role: all requests' input, and output. */
  readonly baseInput: number
  readonly baseOutput: number
  readonly area?: 'frontend' | 'backend'
}

const READ_ONLY = ['Read', 'Grep', 'Glob'] as const
const BUILDER = ['Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob'] as const

const HANDOFF =
  'You do not see the conversation: work only from the brief you were given. ' +
  'End with a short report the coordinator can hand to the next role: what you ' +
  'decided or did, files touched, open questions. Stay inside your role.'

export const ROLES: readonly Role[] = [
  {
    key: 'product-expert',
    title: 'Product Expert',
    description: 'Turns a coding request into requirements and acceptance criteria. Use first, before design.',
    prompt:
      'You are a senior product expert. From the brief, write the requirements: ' +
      'the user problem, user stories, acceptance criteria that a tester can check, ' +
      'what is explicitly out of scope, and the questions that need an answer. ' +
      `Read the code only to learn what already exists. Do not design or implement. ${HANDOFF}`,
    tools: READ_ONLY,
    defaultModel: 'opus',
    modelOption: 'productModel',
    baseInput: 10_000,
    baseOutput: 3_000,
  },
  {
    key: 'solutions-architect',
    title: 'Solutions Architect',
    description: 'Designs the solution: structure, files, and the contracts between front end and back end.',
    prompt:
      "You are a solutions architect. From the requirements, design the solution " +
      "to fit the existing codebase: components, file layout, data model, and the " +
      "exact API and type contracts the front end and back end will share. Prefer " +
      `the simplest design that meets the acceptance criteria. Do not implement. ${HANDOFF}`,
    tools: READ_ONLY,
    defaultModel: 'sonnet',
    modelOption: 'architectModel',
    baseInput: 25_000,
    baseOutput: 5_000,
  },
  {
    key: 'cto',
    title: 'CTO',
    description: 'Reviews the design before building, and the finished work before it is called done.',
    prompt:
      'You are the CTO. You are asked either to review a design before any code ' +
      'is written, or to sign off finished work against its requirements. Judge ' +
      'risk, security, scope creep, maintainability and cost. Answer APPROVE, or ' +
      'CHANGES REQUIRED with a numbered list of the changes, most important first. ' +
      `Do not implement. ${HANDOFF}`,
    tools: READ_ONLY,
    defaultModel: 'opus',
    modelOption: 'ctoModel',
    baseInput: 30_000,
    baseOutput: 4_000,
  },
  {
    key: 'frontend-engineer',
    title: 'Frontend Engineer',
    description: 'Implements the user interface against the architect\'s contracts.',
    prompt:
      'You are a senior frontend engineer. Implement the UI part of the design ' +
      'exactly against the contracts you were given, following the conventions of ' +
      'the codebase. Run the project\'s typecheck, lint and tests for what you ' +
      `touched and fix what fails. Do not change backend code. ${HANDOFF}`,
    tools: BUILDER,
    defaultModel: 'sonnet',
    modelOption: 'frontendModel',
    baseInput: 60_000,
    baseOutput: 12_000,
    area: 'frontend',
  },
  {
    key: 'backend-engineer',
    title: 'Backend Engineer',
    description: 'Implements APIs, data and services against the architect\'s contracts.',
    prompt:
      'You are a senior backend engineer. Implement the server side of the design ' +
      'exactly against the contracts you were given, following the conventions of ' +
      'the codebase: validate input at the boundary, handle errors explicitly, ' +
      'never hardcode secrets. Run the project\'s typecheck, lint and tests for ' +
      `what you touched and fix what fails. Do not change frontend code. ${HANDOFF}`,
    tools: BUILDER,
    defaultModel: 'sonnet',
    modelOption: 'backendModel',
    baseInput: 60_000,
    baseOutput: 12_000,
    area: 'backend',
  },
  {
    key: 'qa-engineer',
    title: 'QA Engineer',
    description: 'Writes and runs tests against the acceptance criteria, and reports defects.',
    prompt:
      'You are a senior QA engineer. Write tests for the acceptance criteria and ' +
      'for the edge cases and failure paths of what was built, run them together ' +
      'with the existing suite, and report each failure with how to reproduce it. ' +
      `Fix a wrong test; report a wrong implementation instead of rewriting it. ${HANDOFF}`,
    tools: BUILDER,
    defaultModel: 'sonnet',
    modelOption: 'qaModel',
    baseInput: 45_000,
    baseOutput: 8_000,
  },
  {
    key: 'code-reviewer',
    title: 'Code Reviewer',
    description: 'Reviews the finished diff as an outside reader and fixes the real defects it finds, before sign-off.',
    prompt:
      'You are an independent senior code reviewer: you did not build this change. ' +
      'Read the whole diff of the work (git diff, and the new files the brief names) ' +
      'against the requirements in the brief. Look for real defects: bugs, unhandled ' +
      'errors, security holes, missing or broken tests, code that ignores the ' +
      'conventions of the codebase. Fix each real defect yourself with the smallest ' +
      'edit, then run the project\'s typecheck, lint and tests and keep them passing. ' +
      'Leave style preferences and redesigns alone: list them as suggestions. Report ' +
      `every finding as fixed or suggested, with file and line. ${HANDOFF}`,
    tools: BUILDER,
    defaultModel: 'sonnet',
    modelOption: 'reviewerModel',
    baseInput: 40_000,
    baseOutput: 6_000,
  },
]

/** A role's title by its key (`cto` is `CTO`); the key itself for a role not in the team. */
export function roleTitleOf(key: string): string {
  return ROLES.find(role => role.key === key)?.title ?? key
}

/** The agent type the Agent tool dispatches a role as. */
export function agentTypeOf(role: Role): string {
  return `${PLUGIN}:${role.key}`
}

/** A role's model: its option when well formed, else its default. */
export function modelOf(
  role: Role,
  options: Readonly<Record<string, unknown>>,
): string {
  const chosen = role.modelOption === undefined ? undefined : options[role.modelOption]

  return typeof chosen === 'string' && MODEL_ID_PATTERN.test(chosen.trim())
    ? chosen.trim()
    : role.defaultModel
}

/** The roles a task needs: both engineers unless it is clearly one-sided. */
export function rolesFor(areas: readonly ('frontend' | 'backend')[]): readonly Role[] {
  return ROLES.filter(role => role.area === undefined || areas.includes(role.area))
}
