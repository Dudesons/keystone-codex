// ABOUTME: Runs a test body in which an error boundary catches an error, with React's report of it silenced and checked.
// ABOUTME: Keeps the test output pristine without hiding an error nobody expected.

import { expect, vi } from 'vitest'

/**
 * Runs `body` with `console.error` silenced, and checks that React reported `error` there: it
 * logs every error a boundary catches, so that line is expected. Restored even when the body
 * fails, so a later test's errors are never hidden.
 */
export function reporting(error: unknown, body: () => void) {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    body()
    expect(logged.mock.calls.flat()).toContain(error)
  } finally {
    logged.mockRestore()
  }
}
