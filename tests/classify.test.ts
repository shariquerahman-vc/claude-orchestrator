import { describe, expect, test, tier } from 'claude-code/testing'

import { classify } from '../hooks/classify'

tier('user')

describe('classify', () => {
  test('reads a build request with several code nouns as heavy coding', () => {
    const result = classify(
      'Build a login page with a JWT auth API and a users database table',
    )

    expect(result.isHeavyCoding).toBe(true)
    expect(result.areas).toEqual(['frontend', 'backend'])
  })

  test('passes a question through: no build verb', () => {
    expect(
      classify('Explain how the authentication middleware and the API work').isHeavyCoding,
    ).toBe(false)
  })

  test('passes a short prompt through', () => {
    expect(classify('add an api endpoint').isHeavyCoding).toBe(false)
  })

  test('needs two distinct code nouns, not one repeated', () => {
    expect(
      classify('write me a really nice long poem about the sea and the api api api').isHeavyCoding,
    ).toBe(false)
  })

  test('keeps only the frontend engineer for a UI-only task', () => {
    const result = classify('Create a responsive dashboard page component with a settings form')

    expect(result.isHeavyCoding).toBe(true)
    expect(result.areas).toEqual(['frontend'])
  })

  test('keeps only the backend engineer for an API-only task', () => {
    const result = classify('Implement a REST endpoint and a database migration for invoices')

    expect(result.areas).toEqual(['backend'])
  })

  test('keeps both engineers when the task names neither side', () => {
    expect(classify('Refactor the module and the library to share one class').areas).toEqual([
      'frontend',
      'backend',
    ])
  })

  test('sizes a short task small and a sprawling one large', () => {
    const small = classify('Add an api endpoint that returns the server version')
    const large = classify(
      'Build a full-stack multi-tenant platform from scratch with oauth login, ' +
        'payments, a real-time dashboard page, a REST api, a database schema and ' +
        'migration, a queue and cache, and end-to-end tests for every service',
    )

    expect(small.size).toBe('small')
    expect(large.size).toBe('large')
  })

  test('passes read-only questions through even when they mention code', () => {
    const questions = [
      'Can you explain how the React component builds the form for the page?',
      'Why does the address form in the API return an error for the database?',
      'How does the auth middleware validate a JWT on each API route?',
      'Describe how the database migration and the queue worker fit together',
    ]

    for (const question of questions) {
      expect(classify(question).isHeavyCoding).toBe(false)
    }
  })

  test('passes a trivial edit through', () => {
    expect(
      classify('Fix the typo on the login page header text in the form').isHeavyCoding,
    ).toBe(false)
    expect(
      classify('Rename the user variable in the auth service and the api module').isHeavyCoding,
    ).toBe(false)
  })

  test('still takes a request phrased politely as a question', () => {
    expect(
      classify('Can you build a login page with a JWT auth API and a users database table?')
        .isHeavyCoding,
    ).toBe(true)
  })

  test('matches a build verb as a word, not as the start of another word', () => {
    // "address" starts with "add", "portal" with "port", "fixture" with "fix".
    expect(classify('The address portal fixture uses the api and the database for tests').isHeavyCoding).toBe(false)
  })

  test('counts an inflected verb and a plural noun once', () => {
    expect(classify('Building the new tests tests tests for the whole thing today please').isHeavyCoding).toBe(false)
    expect(classify('Implement the auth and authentication flow for every one of the users').isHeavyCoding).toBe(false)
  })
})

describe('classify: wording', () => {
  test('reads -ing verbs that drop or double a letter', () => {
    expect(
      classify('I am creating a new feature with a database schema and an api endpoint for orders')
        .isHeavyCoding,
    ).toBe(true)
  })

  test('counts a plural noun as its singular', () => {
    const result = classify('Build pages and components for the settings area with forms and buttons today')

    expect(result.isHeavyCoding).toBe(true)
    expect(result.areas).toEqual(['frontend'])
  })

  test('does not let "formatting" or "rename" inside a prompt make it trivial', () => {
    expect(
      classify('Create a currency formatting module and an api endpoint for the invoice service').isHeavyCoding,
    ).toBe(true)
    expect(
      classify('Migrate the database schema and the api service layer, and rename the old table too').isHeavyCoding,
    ).toBe(true)
  })

  test('still passes a prompt that opens with a rename or a format', () => {
    expect(classify('Rename the user variable in the auth service and the api module').isHeavyCoding).toBe(false)
    expect(classify('Fix formatting in the api service and the database module files').isHeavyCoding).toBe(false)
  })

  test('does not read "Do a ..." or "What I want: ..." as a question', () => {
    expect(
      classify('Do a full refactor of the database schema and the api service layer for the server').isHeavyCoding,
    ).toBe(true)
    expect(
      classify('What I want: build a login page with a JWT auth API and a users database table').isHeavyCoding,
    ).toBe(true)
  })

  test('takes a full-stack task to need both engineers', () => {
    const result = classify(
      'Build a full-stack app with a dashboard, oauth login and payments for the platform, from scratch',
    )

    expect(result.areas).toEqual(['frontend', 'backend'])
  })

  test('says whether the prompt named a side at all', () => {
    expect(classify('Refactor the module and the library to share one class').isSided).toBe(false)
    expect(classify('Implement a REST endpoint and a database migration for invoices').isSided).toBe(true)
  })
})

describe('classify: full-stack and plurals', () => {
  test('takes the word full-stack alone to need both engineers', () => {
    expect(classify('Build a full-stack app for the platform with login').areas).toEqual(['frontend', 'backend'])
    expect(classify('Build a fullstack app for the platform with login').isSided).toBe(true)
  })

  test('counts -ies plurals as their singular', () => {
    const result = classify('Write the queries and the libraries for the new reporting feature today please')

    expect(result.isHeavyCoding).toBe(true)
  })
})

describe('classify: typos', () => {
  test('a typo in the first sentence is a trivial edit, a word further down is not', () => {
    const body = 'The api endpoint server database service module component page.'

    expect(classify(`Fix a typo in the readme. ${body}`).isHeavyCoding).toBe(false)
    expect(classify(`Build the report page and endpoint. ${body} See the issue: a typo in the title.`).isHeavyCoding).toBe(true)
  })

  test('typo tolerance is a feature, not a typo', () => {
    expect(classify('Implement typo tolerant fuzzy search in the api endpoint and the search page').isHeavyCoding).toBe(true)
  })
})

describe('classify: second review fixes', () => {
  test('a typo is trivial only as the thing to fix, not as a word in a feature', () => {
    for (const task of [
      'Add a typo suggestion feature to the search service and api endpoint',
      'Build a spell checker feature that detects typos in the editor component and the api',
      'Implement the login api service module avoiding typos in the database schema',
    ]) {
      expect(classify(task).isHeavyCoding).toBe(true)
    }

    expect(classify('Fix README.md: the typo in the api endpoint section, and the service module docs').isHeavyCoding).toBe(false)
  })

  test('a file name or version does not end the first sentence', () => {
    expect(classify('Fix the typo in README.md and the api endpoint docs for the service module').isHeavyCoding).toBe(false)
  })
})

describe('classify: writing, not building', () => {
  test('a report or document to write is not coding work, however many code words it names', () => {
    for (const task of [
      'write notion report covering all the api test today in "My Reports"',
      'Write a summary of the api test results and the database migration for the team',
      'Draft a report on the server api and the database schema for the review',
      'Prepare release notes for the new api endpoint and the service module',
    ]) {
      expect(classify(task).isHeavyCoding).toBe(false)
    }
  })

  test('a task that lands in a workspace tool is not coding work', () => {
    expect(
      classify('Create a Jira ticket and a Confluence page for the api service and the database').isHeavyCoding,
    ).toBe(false)
    expect(
      classify('Post the api test results for the server and the database to Slack today').isHeavyCoding,
    ).toBe(false)
  })

  test('a report or a tool name that is part of the thing to build stays coding work', () => {
    for (const task of [
      'Build a report page with an api endpoint and a database table',
      'Write a report generator service and an api endpoint for the dashboard',
      'Build a Slack bot service with a webhook and an api endpoint',
      'Build a notion-like editor component with an api and a database',
      'Implement a Jira integration service with an api endpoint and a webhook',
    ]) {
      expect(classify(task).isHeavyCoding).toBe(true)
    }
  })
})
