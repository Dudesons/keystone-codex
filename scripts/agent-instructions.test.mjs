// ABOUTME: Tests that every coding agent reaches the repository's rules and guides.
// ABOUTME: Claude Code reads CLAUDE.md, OpenAI Codex reads AGENTS.md; both must lead to the same text.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

/**
 * OpenAI Codex's default `project_doc_max_bytes`. Past it, OpenAI Codex truncates AGENTS.md with only a
 * warning. https://github.com/openai/codex/blob/main/codex-rs/config/defaults.toml
 */
const CODEX_AGENTS_MD_BUDGET = 32768

describe('agent instructions', () => {
  it('imports AGENTS.md from CLAUDE.md, since Claude Code skips AGENTS.md when CLAUDE.md exists', () => {
    const claude = read('CLAUDE.md')
    expect(claude.split('\n').map((line) => line.trim())).toContain('@AGENTS.md')
    // Claude Code ignores an import inside a fenced block, and CLAUDE.md needs no fence at all.
    expect(claude).not.toMatch(/^\s*(```|~~~)/m)
  })

  it('keeps AGENTS.md within the bytes OpenAI Codex reads before truncating', () => {
    expect(fs.statSync(path.join(root, 'AGENTS.md')).size).toBeLessThanOrEqual(CODEX_AGENTS_MD_BUDGET)
  })

  it('links every guide under .claude/skills from AGENTS.md', () => {
    const agents = read('AGENTS.md')
    const guides = fs
      .readdirSync(path.join(root, '.claude/skills'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `.claude/skills/${entry.name}/SKILL.md`)
    expect(guides.filter((guide) => !agents.includes(`](${guide})`))).toEqual([])
  })

  it('resolves every relative link in AGENTS.md', () => {
    const targets = [...read('AGENTS.md').matchAll(/\]\(([^)\s]+)\)/g)]
      .map((match) => match[1].split('#')[0])
      .filter((target) => target !== '' && !/^[a-z]+:/i.test(target))
    expect(targets.filter((target) => !fs.existsSync(path.join(root, target)))).toEqual([])
  })
})
