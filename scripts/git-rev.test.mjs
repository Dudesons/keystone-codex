// ABOUTME: Tests reading a tracked file as it stood at a git revision, against this repository's own HEAD.
// ABOUTME: The silent case runs in a child process, the only place what reaches stderr can be seen.

import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { showAtRev } from './git-rev.mjs'

const MODULE_URL = new URL('./git-rev.mjs', import.meta.url).href

describe('showAtRev', () => {
  it('reads a tracked file as it stands at the revision', () => {
    expect(JSON.parse(showAtRev('HEAD', 'package.json')).name).toBe('keystone-codex')
  })

  it('answers null for a file the revision lacks, and prints nothing', () => {
    // A file on disk that HEAD does not track, as a dungeon file new since the base is: git's
    // complaint is then "exists on disk, but not in 'HEAD'". node_modules is never tracked, and
    // vitest is installed wherever this test runs.
    const missing = 'node_modules/vitest/package.json'
    const child = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { showAtRev } from ${JSON.stringify(MODULE_URL)}
         process.stdout.write(JSON.stringify(showAtRev('HEAD', ${JSON.stringify(missing)})))`,
      ],
      { encoding: 'utf8' },
    )

    expect(child.stderr).toBe('')
    expect(child.stdout).toBe('null')
    expect(child.status).toBe(0)
  })
})
