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
