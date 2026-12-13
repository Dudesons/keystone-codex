// ABOUTME: Reads a tracked file as it stood at a git revision, for the MDT update report.
// ABOUTME: Lives apart from mdt-report.mjs, which runs main() at import, so that a test can call it.

import { execFileSync } from 'node:child_process'
import { ROOT } from './config.mjs'

/**
 * A tracked file as of `rev`, or null when it did not exist there.
 *
 * `stdio: 'pipe'` keeps git's own complaint off the terminal: without a `stdio` option,
 * execFileSync copies the child's stderr to ours, and a file new since `rev` is an answer here,
 * not a failure.
 */
export function showAtRev(rev, repoPath) {
  try {
    return execFileSync('git', ['show', `${rev}:${repoPath}`], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: 'pipe',
    })
  } catch {
    return null
  }
}
