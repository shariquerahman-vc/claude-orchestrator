import { describe, expect, test, tier } from 'claude-code/testing'

import { classify } from '../hooks/classify'
import { fullTeam, selectRoles } from '../hooks/select'

tier('user')

const keysOf = (text: string) =>
  selectRoles(text, classify(text)).roles.map(role => role.key as string)

const FEATURE = 'Build a login page with a JWT auth API and a users database table'

describe('selectRoles', () => {
  test('gives a medium full-stack feature the whole team', () => {
    expect(keysOf(FEATURE)).toHaveLength(7)
  })

  test('skips product, design and CTO for a small, low-risk one-sided fix', () => {
    const keys = keysOf('Fix the wrong total returned by the invoice api endpoint on the server')

    expect(keys).toEqual(['backend-engineer', 'qa-engineer'])
  })

  test('keeps the CTO and a reviewer for a small fix to risky code', () => {
    const keys = keysOf('Fix the password check in the auth service api for the server')

    expect(keys).toContain('cto')
    expect(keys).toContain('code-reviewer')
    expect(keys).not.toContain('product-expert')
    expect(keys).not.toContain('solutions-architect')
  })

  test('needs no new requirements for a refactor, but still a design', () => {
    const keys = keysOf(
      'Refactor the report module and the dashboard page component to share one service class',
    )

    expect(keys).not.toContain('product-expert')
    expect(keys).toContain('solutions-architect')
  })

  test('drops QA when the person asks for no tests', () => {
    expect(keysOf(`${FEATURE}, without tests`)).not.toContain('qa-engineer')
  })

  test('drops the engineer a one-sided task does not need, and says why', () => {
    const text = 'Create a responsive dashboard page component with a settings form'
    const { roles, skipped } = selectRoles(text, classify(text))

    expect(roles.map(role => role.key)).not.toContain('backend-engineer')
    expect(skipped.find(one => one.role.key === 'backend-engineer')?.reason).toMatch(/backend/)
  })

  test('always keeps at least one engineer', () => {
    for (const text of [FEATURE, 'Fix the typo bug in the api server route handler code', 'x']) {
      const keys = keysOf(text)

      expect(keys.some(key => key.endsWith('-engineer') && key !== 'qa-engineer')).toBe(true)
    }
  })

  test('explains every role it leaves out', () => {
    const text = 'Fix the wrong total returned by the invoice api endpoint on the server'
    const { roles, skipped } = selectRoles(text, classify(text))

    expect(roles.length + skipped.length).toBe(7)
    expect(skipped.every(one => one.reason.length > 0)).toBe(true)
  })

  test('the full team is every role, with nothing skipped', () => {
    expect(fullTeam().roles).toHaveLength(7)
    expect(fullTeam().skipped).toEqual([])
  })
})

describe('selectRoles: how the prompt is read', () => {
  const whyNot = (text: string, key: string) =>
    selectRoles(text, classify(text)).skipped.find(one => one.role.key === key)?.reason

  test('reads a fix from how the prompt opens, not from a word in it', () => {
    for (const task of [
      'Build a bug tracker page with a dashboard form and an api',
      'Implement a new PATCH endpoint for the users api on the server with validation',
      'Add a crash report dashboard page component with an api for the server',
    ]) {
      expect(whyNot(task, 'product-expert')).not.toBe('the behaviour is already specified')
      expect(whyNot(task, 'solutions-architect')).not.toBe('a fix on one side needs no new design')
    }
    expect(whyNot('Fix the wrong total returned by the invoice api endpoint on the server', 'solutions-architect')).toBe(
      'a fix on one side needs no new design',
    )
  })

  test('reads a port setting as a feature, not a refactor', () => {
    const task = 'Add a configurable port setting to the server config and the cli, with validation'

    expect(whyNot(task, 'product-expert')).not.toBe('the behaviour is already specified')
  })

  test('keeps the Product Expert for a rewrite from scratch', () => {
    const keys = keysOf(
      'Rewrite the whole billing platform from scratch with a new api and a new dashboard page',
    )

    expect(keys).toContain('product-expert')
  })

  test('reads every way of asking for no tests, and not asking for them', () => {
    const base = 'Build a login page with a JWT auth API and a users database table'

    for (const ask of [`${base}. Skip the tests.`, `${base}. Do not write tests.`, `${base}, tests not needed`]) {
      expect(keysOf(ask)).not.toContain('qa-engineer')
    }
    for (const ask of [
      `${base}. Please do not skip any tests.`,
      `${base}. There is no testing framework yet, so set one up.`,
    ]) {
      expect(keysOf(ask)).toContain('qa-engineer')
    }
  })

  test('treats uploads, tokens and sessions as risky', () => {
    const keys = keysOf('Add an api endpoint that accepts file uploads and stores them in the database')

    expect(keys).toContain('cto')
    expect(keys).toContain('code-reviewer')
  })

  test('gives a small prompt that names no side no design of its own', () => {
    const keys = keysOf('Refactor the module and the library to share one class')

    expect(keys).not.toContain('solutions-architect')
  })

  test('words the CTO skip for a medium task as "neither large nor risky"', () => {
    const text = 'Create a responsive dashboard page component with a settings form and a layout'
    const reason = selectRoles(text, classify(text)).skipped.find(one => one.role.key === 'cto')?.reason

    expect(reason).toBe('a task that is neither large nor risky needs no CTO')
  })
})

describe('selectRoles: size and risk', () => {
  // Medium, two-sided, and nothing risky in it.
  const PLAIN_MEDIUM =
    'Create a responsive dashboard page component with a settings form, a REST endpoint and a database table for widgets'
  const PLAIN_LARGE =
    'Build a full-stack platform from scratch with a dashboard page, a REST api, a database schema and migration-free storage, a queue and cache, and end-to-end coverage for every service'

  test('gives a medium, non-risky feature requirements and design but no CTO', () => {
    const keys = keysOf(PLAIN_MEDIUM)

    expect(keys).toContain('product-expert')
    expect(keys).toContain('solutions-architect')
    expect(keys).toContain('code-reviewer')
    expect(keys).not.toContain('cto')
  })

  test('gives a large task the CTO even when nothing in it is risky', () => {
    const text = PLAIN_LARGE.replace('migration-free ', '')

    expect(classify(text).size).toBe('large')
    expect(keysOf(text)).toContain('cto')
  })

  test('keeps requirements and design for a medium task that opens with a fix but builds more', () => {
    const keys = keysOf(
      'Fix the dashboard layout, then build a brand new reporting module with api endpoints, database tables and react pages',
    )

    expect(keys).toContain('product-expert')
    expect(keys).toContain('solutions-architect')
  })

  test('still takes a medium fix with no new work as a fix', () => {
    const text =
      'Fix the failing totals in the invoice service api endpoint, the database query and the report page component for every tenant of the platform'
    const { roles } = selectRoles(text, classify(text))

    expect(roles.map(role => role.key)).not.toContain('product-expert')
  })

  test('reads a refactor only from how the prompt opens', () => {
    const whyNot = (text: string) =>
      selectRoles(text, classify(text)).skipped.find(one => one.role.key === 'product-expert')?.reason

    expect(
      whyNot('Build a notification service with a queue and an api endpoint, and refactor the old mailer module for the server'),
    ).not.toBe('the behaviour is already specified')
    expect(
      whyNot('Refactor the notification service queue and the api endpoint mailer module for the server into one class'),
    ).toBe('the behaviour is already specified')
    expect(whyNot('We need to refactor the notification service queue and the api endpoint module for the server')).toBe(
      'the behaviour is already specified',
    )
  })

  test('says why a refactor needs no requirements', () => {
    const text = 'Refactor the report module and the dashboard page component to share one service class'

    expect(
      selectRoles(text, classify(text)).skipped.find(one => one.role.key === 'product-expert')?.reason,
    ).toBe('the behaviour is already specified')
  })

  test('takes oauth2, SSO and 2FA as risky, and a cryptocurrency ticker as not', () => {
    for (const task of [
      'Add oauth2 sign in to the api service and the react page',
      'Add SSO and 2fa to the api service and the react page component',
    ]) {
      expect(keysOf(task)).toContain('cto')
    }
    expect(keysOf('Build a cryptocurrency price ticker react page component with a form')).not.toContain('cto')
  })

  test('does not take a description of the code as a request for no tests', () => {
    expect(
      keysOf('This service has no tests yet, add the tests and implement the new api endpoint for the database'),
    ).toContain('qa-engineer')
    expect(
      keysOf('There are no tests for the billing module, so write some and add an api endpoint to the service'),
    ).toContain('qa-engineer')
  })

  test('still takes an instruction as a request for no tests', () => {
    const base = 'Implement the new api endpoint for the database and the service'

    for (const ask of [`${base}, with no tests`, `${base}. No need to write tests.`, `${base}; don't add tests`]) {
      expect(keysOf(ask)).not.toContain('qa-engineer')
    }
  })

  test('keeps QA for "do not skip the tests" and not for an unrelated "do not skip"', () => {
    const base = 'Implement the new api endpoint for the database and the service'

    expect(keysOf(`${base}. Do not skip the tests.`)).toContain('qa-engineer')
    expect(keysOf(`${base}. Do not skip anything, but no tests please.`)).not.toContain('qa-engineer')
  })
})

describe('selectRoles: review fixes', () => {
  const whyNot = (text: string, key: string) =>
    selectRoles(text, classify(text)).skipped.find(one => one.role.key === key)?.reason

  test('runs one engineer, and no contracts to agree on, for a task that names no side', () => {
    const task = 'Write a python function and a class in the string utils module for slugifying titles'

    expect(keysOf(task)).not.toContain('frontend-engineer')
    expect(keysOf(task)).toContain('backend-engineer')
    expect(whyNot(task, 'frontend-engineer')).toContain('one engineer is enough')
  })

  test('designs the contracts for two engineers, even for a fix', () => {
    const keys = keysOf(
      'Fix the failing totals in the invoice service api endpoint, the database query and the report page component for every tenant of the platform',
    )

    expect(keys).toContain('frontend-engineer')
    expect(keys).toContain('backend-engineer')
    expect(keys).toContain('solutions-architect')
  })

  test('a short fix that also builds something keeps requirements and design', () => {
    const keys = keysOf('Fix the login bug and add a new password reset endpoint to the auth service with email')

    expect(keys).toContain('product-expert')
    expect(keys).toContain('solutions-architect')
  })

  test('keeps the CTO and a reviewer for the risks the first list missed', () => {
    for (const task of [
      'Fix the SSRF in the backend api service fetch route so internal hosts are blocked',
      'Fix the refund calculation bug in the backend api checkout service route handler',
      'Fix the cookie handling bug in the backend api server middleware module',
      'Fix the privilege escalation bug in the backend api role middleware service',
    ]) {
      expect(keysOf(task)).toContain('cto')
      expect(keysOf(task)).toContain('code-reviewer')
    }
  })

  test('keeps QA where tests are described or asked for, drops it where they are refused', () => {
    for (const task of [
      'Add a feature to a legacy module with no tests in the api service and endpoint',
      'Add a cli option to skip tests that are slow in the test runner module for the library',
      'Fix the flaky ci so that no tests are skipped in the api service module library',
    ]) {
      expect(keysOf(task)).toContain('qa-engineer')
    }

    expect(keysOf('Add the report endpoint to the api server without tests')).not.toContain('qa-engineer')
  })

  test('reads a curly apostrophe in "let\u2019s refactor"', () => {
    const task = 'Let\u2019s refactor the notification service and the dashboard page component to share one class'

    expect(whyNot(task, 'product-expert')).toBe('the behaviour is already specified')
  })
})

describe('selectRoles: second review fixes', () => {
  test('gives pure UI work its frontend engineer, whatever UI word it names', () => {
    for (const task of [
      'Add a dark mode toggle feature to the app and write tests for it',
      'Add a sidebar with a collapsible menu to the application and write tests',
      'Create a navbar and footer for the application with a theme switcher feature',
      'Add a navigation bar, a hero banner and a footer to the app and write tests',
    ]) {
      expect(keysOf(task)).toContain('frontend-engineer')
    }
  })

  test('a bug described with "add" or "adds" is still a fix', () => {
    for (const task of [
      'Fix the bug where the form component fails when users add an item to the page',
      'Fix the issue where adding items to the cart in the api service module fails',
      'Fix the flaky test in the api service module that adds a delay to the query',
      "Fix the cache module so it doesn't add duplicates to the api service and database",
      'Fix the bug in the api service. It adds a retry on failure of the module and database',
    ]) {
      const keys = keysOf(task)

      expect(keys).not.toContain('product-expert')
    }
  })

  test('a fix with a clause that builds something is more than a fix', () => {
    for (const task of [
      'Fix the layout bug on the page, then build a settings module with an api',
      'Fix the failing query in the api service and also add a new report endpoint',
    ]) {
      expect(keysOf(task)).toContain('product-expert')
    }
  })

  test('keeps QA where "no tests" is followed by what the tests should do', () => {
    for (const task of [
      'Refactor the api service module and the database layer so no tests break',
      'Make sure no tests fail after you add the endpoint to the api service and database',
      'Add a retry to the api service module and the database, no tests should be skipped',
    ]) {
      expect(keysOf(task)).toContain('qa-engineer')
    }

    expect(keysOf('Add the report endpoint to the api server and database, no tests needed')).not.toContain('qa-engineer')
  })

  test('keeps the CTO and a reviewer for the risks the review found', () => {
    for (const task of [
      'Build an endpoint that charges cards through Stripe in the backend service with a database table',
      'Build an api endpoint that deserializes user supplied yaml in the backend server service',
      'Add a REST endpoint for deleting a user account and all their data in the api service',
      'Implement authz checks in the api service and the database query layer',
      'Fix the credential leak in the backend api service route handler',
      'Fix the checkout total bug in the backend api service route handler',
      'Fix the expired certificate handling in the backend api service module for tls',
      'Fix the acl check in the backend api service route handler middleware',
      'Fix the otp check in the backend api service route handler middleware',
    ]) {
      expect(keysOf(task)).toContain('cto')
      expect(keysOf(task)).toContain('code-reviewer')
    }
  })

  test('designs a large fix, and treats jwt and payment as backend words', () => {
    const large =
      'Fix the failing totals in the invoice api service across the platform, end-to-end, from the database schema to the page component, for every tenant of the system and the whole pipeline of the billing job'

    expect(classify(large).size).toBe('large')
    expect(keysOf(large)).toContain('solutions-architect')
    expect(classify('Implement a jwt handler and a payment service for the system').areas).toEqual(['backend'])
  })
})
