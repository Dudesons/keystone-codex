# Make the repository's agent rules readable by OpenAI Codex — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a contributor working with OpenAI Codex gets the same repository rules and guides as one
working with Claude Code, from a single copy of each.

**Architecture:** `CLAUDE.md` is renamed to `AGENTS.md`, which OpenAI Codex reads. A new
two-line `CLAUDE.md` imports it with `@AGENTS.md`, which Claude Code follows. The guides stay in
`.claude/skills/`, and the Skills Reference table in `AGENTS.md` leads other agents to them. A
Vitest test reads the real files and guards the import, Codex's size budget and the links.

**Tech Stack:** Markdown, Vitest 4 (`app` project, node environment), Node ESM (`.mjs`).

**Spec:** [`docs/plans/2026-12-13-agents-md-for-codex-design.md`](2026-12-13-agents-md-for-codex-design.md)

## Global Constraints

- The import line in `CLAUDE.md` is exactly `@AGENTS.md`, alone on its line, outside any code span or fence.
- `AGENTS.md` stays at or under 32768 bytes, Codex's default `project_doc_max_bytes`.
- Name the agent "OpenAI Codex", never bare "Codex": the project is called keystone-codex.
- No symlinks, no `.agents/`, no `.codex/` directory.
- Do not modify `.claude/settings.json`, `.claude/launch.json` or `src/index.css`.
- English everywhere except `CONTRIBUTING.fr.md`. `CONTRIBUTING.md` and `CONTRIBUTING.fr.md` land in the same commit.
- Commit style: imperative subject, no `feat:`/`fix:` prefix, body says why. End every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Stage files by name, never `git add -u` or `git add .`. Say which git flag you use, and why, before running it. `--no-verify` is forbidden.
- Shell on this machine: prefix `export PATH="/c/Program Files/nodejs:$PATH"` before `npm`/`npx`. `rm` is denied; use `git mv` or the Write tool.
- Read `.claude/skills/testing/SKILL.md` before running the suite: it lists the known non-pristine lines that are not yours to chase.
- Use the `mattpocock-skills:writing-for-agents` skill when editing `AGENTS.md` or `CLAUDE.md`.

---

### Task 1: Move the rules to `AGENTS.md` and import them from `CLAUDE.md`

**Files:**
- Create: `scripts/agent-instructions.test.mjs`
- Rename: `CLAUDE.md` → `AGENTS.md`, then modify `AGENTS.md` lines 3-4, 97-98, 160, 168, 175, 182, 267-268, 280
- Create: `CLAUDE.md` (the import)
- Modify: `.claude/skills/testing/SKILL.md:8` and `:14`

**Interfaces:**
- Produces: `AGENTS.md` at the repository root, holding every rule `CLAUDE.md` held; the test file,
  which Task 2 relies on to check its new link.

- [ ] **Step 1: Write the failing test**

Create `scripts/agent-instructions.test.mjs`:

```js
// ABOUTME: Tests that every coding agent reaches the repository's rules and guides.
// ABOUTME: Claude Code reads CLAUDE.md, OpenAI Codex reads AGENTS.md; both must lead to the same text.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

/**
 * OpenAI Codex's default `project_doc_max_bytes`. Past it, Codex truncates AGENTS.md with only a
 * warning. https://github.com/openai/codex/blob/main/codex-rs/config/defaults.toml
 */
const CODEX_AGENTS_MD_BUDGET = 32768

describe('agent instructions', () => {
  it('imports AGENTS.md from CLAUDE.md, since Claude Code skips AGENTS.md when CLAUDE.md exists', () => {
    const lines = read('CLAUDE.md').split('\n').map((line) => line.trim())
    expect(lines).toContain('@AGENTS.md')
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
```

- [ ] **Step 2: Run it and watch it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH" && npx vitest run scripts/agent-instructions.test.mjs`

Expected: 4 failed. The first because `CLAUDE.md` has no `@AGENTS.md` line; the other three with
`ENOENT` on `AGENTS.md`.

- [ ] **Step 3: Rename `CLAUDE.md` to `AGENTS.md`**

Run: `git mv CLAUDE.md AGENTS.md` (keeps the file's history under its new name).

- [ ] **Step 4: Create the importing `CLAUDE.md`**

Write `CLAUDE.md` with exactly this content:

```markdown
The repository's rules live in [AGENTS.md](AGENTS.md), shared with every coding agent. Claude Code
reads them through the import below: change the rules there, not here.

@AGENTS.md
```

- [ ] **Step 5: Make `AGENTS.md` speak to any agent**

Five replacements in `AGENTS.md`, each old text quoted exactly as it stands. Line numbers are
those of the file before this step: the first replacement adds two lines, so match on the text.

Lines 3-4, old:

```markdown
This file is read by every contributor's agent, so it holds the repository's rules only.
Personal working preferences belong in your own `~/.claude/CLAUDE.md`.
```

new:

```markdown
This file is read by every contributor's agent, so it holds the repository's rules only. Claude
Code reads it through `CLAUDE.md`, which imports it; OpenAI Codex reads it directly. Personal
working preferences belong in your own `~/.claude/CLAUDE.md` (Claude Code) or
`~/.codex/AGENTS.md` (OpenAI Codex).
```

Lines 97-98, old:

```markdown
**Write in English**: commit messages, code comments, developer-facing error strings, this
file, and the skills under `.claude/skills/`. The repository is public and may take
```

new:

```markdown
**Write in English**: commit messages, code comments, developer-facing error strings, this
file, `CLAUDE.md`, and the skills under `.claude/skills/`. The repository is public and may take
```

Lines 160, 168 and 175, old → new:

- `### Phase 1: Brainstorming → Design Document (plan mode)` → `### Phase 1: Brainstorming → Design Document (planning, no code changes)`
- `### Phase 2: Design Document → Implementation Plan (plan mode)` → `### Phase 2: Design Document → Implementation Plan (planning, no code changes)`
- `### Phase 3: Implementation Plan → Implementation (normal mode)` → `### Phase 3: Implementation Plan → Implementation`

Line 182, old:

```markdown
**Why this matters:** Separating planning (plan mode) from implementation (normal mode) keeps the implementation session's context window clean. The design document captures the "why", the implementation plan captures the "how".
```

new:

```markdown
**Why this matters:** Separating planning from implementation keeps the implementation session's context window clean. The design document captures the "why", the implementation plan captures the "how".
```

Lines 267-268, old:

```markdown
`.claude/skills/` holds documentation guides, not executable commands. **Read these files
directly** with the Read tool before touching the area they cover:
```

new:

```markdown
`.claude/skills/` holds documentation guides, not executable commands. **Read these files
directly** before touching the area they cover. Claude Code also loads them as skills; any other
agent, OpenAI Codex included, finds them only through this table:
```

Line 280, old: `to keystone-codex and too long to fit in CLAUDE.md.` → new: `to keystone-codex and too long to fit in AGENTS.md.`

- [ ] **Step 6: Point the testing guide at the new file**

In `.claude/skills/testing/SKILL.md`, line 8: `` live in `CLAUDE.md` `` → `` live in `AGENTS.md` ``.
Line 14: `` The no-exceptions rule in `CLAUDE.md` `` → `` The no-exceptions rule in `AGENTS.md` ``.

Then search the tree for any other reader of the rules that names `CLAUDE.md`
(Grep `CLAUDE\.md` outside `docs/plans/`, `node_modules/`, `.claude/worktrees/`). The only
expected hits are `CLAUDE.md` itself, `AGENTS.md` (lines 3-4 and the Language section) and the
`src/index.css:114` comment, which stays (the design explains why). Report any other hit rather
than editing it.

- [ ] **Step 7: Run the test and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH" && npx vitest run scripts/agent-instructions.test.mjs`

Expected: 4 passed.

- [ ] **Step 8: Run the whole suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH" && npm test`

Expected: every test passes; any non-pristine line is one the testing guide already lists.

- [ ] **Step 9: Commit**

`git mv` already staged the rename. Stage the rest by name:

```bash
git add CLAUDE.md AGENTS.md scripts/agent-instructions.test.mjs .claude/skills/testing/SKILL.md
```

```bash
git commit -F - <<'EOF'
Move the repository's rules to AGENTS.md, imported by CLAUDE.md

OpenAI Codex reads AGENTS.md and never CLAUDE.md, so a contributor using
it got none of the rules. Claude Code still reads CLAUDE.md, which now
imports AGENTS.md, so both agents load one copy. A test guards the
import, Codex's 32 KiB budget, past which it truncates silently, and the
links that lead any agent to the guides under .claude/skills/.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: Tell contributors how to set up either agent

**Files:**
- Modify: `CONTRIBUTING.md` (new subsection after line 72, the end of "On your machine")
- Modify: `CONTRIBUTING.fr.md` (new subsection after line 78, the end of "Sur votre machine")
- Modify: `AGENTS.md` (the paragraph after the Skills Reference table)

**Interfaces:**
- Consumes: `AGENTS.md` and `scripts/agent-instructions.test.mjs` from Task 1.
- Produces: the anchor `CONTRIBUTING.md#with-a-coding-agent`, which `AGENTS.md` links to.

Neither agent installs the two plugins on its own. Committing `enabledPlugins` "turns the plugin
on for your collaborators but doesn't download it to their machines"
([Claude Code docs](https://code.claude.com/docs/en/discover-plugins)), and OpenAI Codex has no
project-level install. The text links to each plugin's README, which gives the steps for both
agents, instead of copying commands that change upstream.

- [ ] **Step 1: Add the English subsection**

Insert after line 72 of `CONTRIBUTING.md` (after "…the app only ever reads the committed files."),
with a blank line before it:

```markdown
#### With a coding agent

Claude Code and OpenAI Codex both work on this repository. The rules they follow live in
[AGENTS.md](AGENTS.md): OpenAI Codex reads it directly, and Claude Code reads it through
`CLAUDE.md`, which imports it. The workflow those rules describe relies on two plugins,
[superpowers](https://github.com/obra/superpowers) and
[mattpocock-skills](https://github.com/mattpocock/skills). Neither agent installs them for you,
even though `.claude/settings.json` turns them on for Claude Code: follow each plugin's README,
which gives the steps for both agents.
```

- [ ] **Step 2: Add the French subsection**

Insert after line 78 of `CONTRIBUTING.fr.md` (after "…que les fichiers versionnés."), with a
blank line before it:

```markdown
#### Avec un agent de code

Claude Code et OpenAI Codex fonctionnent tous deux sur ce dépôt. Les règles qu'ils suivent sont
dans [AGENTS.md](AGENTS.md) : OpenAI Codex le lit directement, Claude Code le lit à travers
`CLAUDE.md`, qui l'importe. La façon de travailler que décrivent ces règles s'appuie sur deux
plugins, [superpowers](https://github.com/obra/superpowers) et
[mattpocock-skills](https://github.com/mattpocock/skills). Aucun des deux agents ne les installe
pour vous, même si `.claude/settings.json` les active pour Claude Code : suivez le README de
chaque plugin, qui donne la marche à suivre pour les deux agents.
```

- [ ] **Step 3: Point `AGENTS.md` at the new subsection**

In `AGENTS.md`, old:

```markdown
Everything else — TDD, plans, code review, brainstorming — comes from plugins; see
`superpowers:*` and `mattpocock-skills`. Only add a repo skill when an area is both specific
```

new:

```markdown
Everything else — TDD, plans, code review, brainstorming — comes from plugins; see
`superpowers:*` and `mattpocock-skills`, which [CONTRIBUTING.md](CONTRIBUTING.md#with-a-coding-agent)
says how to install for either agent. Only add a repo skill when an area is both specific
```

- [ ] **Step 4: Run the test**

Run: `export PATH="/c/Program Files/nodejs:$PATH" && npx vitest run scripts/agent-instructions.test.mjs`

Expected: 4 passed; the link check now covers `CONTRIBUTING.md`.

- [ ] **Step 5: Commit**

```bash
git add CONTRIBUTING.md CONTRIBUTING.fr.md AGENTS.md
```

```bash
git commit -F - <<'EOF'
Say how to set up Claude Code or OpenAI Codex on the repository

The rules lean on two plugins that neither agent installs by itself:
Claude Code's committed enabledPlugins turns them on without downloading
them, and OpenAI Codex has no project-level install. The section links
to each plugin's README rather than copying install commands that change
upstream.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: Prove a real Claude Code session loads the rules through the import

No suite can start an agent, so this check is run once, by hand, and its result goes in the pull
request. The Claude Code CLI is not on this machine's PATH: use a fresh Claude Code session from
the desktop app, opened on this repository with this branch checked out.

**Files:** none.

- [ ] **Step 1: Ask a fresh session for a rule that exists only in `AGENTS.md`**

Prompt, verbatim:

> Without opening or searching any file, answer only from the project instructions already in
> your context: quote the bold line under the heading "The Golden Rule", and name the file those
> instructions came from.

Expected: it quotes `**CRITICAL: NEVER USE --no-verify WHEN COMMITTING CODE**`, without a tool
call, and names `AGENTS.md` (through `CLAUDE.md`'s import). The heading exists in no user-level
instruction file, so only the import can have put it in context.

- [ ] **Step 2: Record the result**

Keep the session's answer for the pull request body, with this line beside it: "Not verified with
OpenAI Codex: Codex is not installed on the machine this was written on."
