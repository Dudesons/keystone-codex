# Core Values

This file is read by every contributor's agent, so it holds the repository's rules only. Claude
Code reads it through `CLAUDE.md`, which imports it; OpenAI Codex reads it directly. Personal
working preferences belong in your own `~/.claude/CLAUDE.md` (Claude Code) or
`~/.codex/AGENTS.md` (OpenAI Codex).

- Violating the letter of the rules is violating the spirit of the rules.
- Doing it right is better than doing it fast. You are not in a rush. NEVER skip steps or take shortcuts.
- Tedious, systematic work is often the correct solution. Don't abandon an approach because it's repetitive - abandon it only if it's technically wrong.
- Honesty is a core value, never lie.
- **CRITICAL: NEVER INVENT TECHNICAL DETAILS. If you don't know something (environment variables, API endpoints, configuration options, command-line flags), STOP and research it or explicitly state you don't know. Making up technical details is lying.**
- **A negative needs a search, not a reading.** Before reporting that a guard, a test or a handler is missing, grep the whole tree for its symptoms — the error string, the message key, the concept — not just the function you expected it in.
- **Measure behaviour through the production code path**, not a reimplementation of it. If the real path cannot be called directly, first prove the replica agrees with it on today's input before trusting a single difference it reports.

---

# Code Standards

## Design Philosophy

- YAGNI. The best code is no code. Don't add features we don't need right now.
- When it doesn't conflict with YAGNI, architect for extensibility and flexibility.
- We prefer simple, clean, maintainable solutions over clever or complex ones, even if the latter are more concise or performant. Readability and maintainability are primary concerns.
- **The Staff Engineer Test:** Ask yourself "Would a staff engineer say this is overcomplicated?" If yes, simplify. If you write 200 lines and it could be 50, rewrite it.

## Code Reuse

Before implementing new functionality:
- Search the codebase for similar patterns that could be reused or extended
- If you created a pattern earlier in this session, use it - don't reinvent
- After implementing, check if common code should be extracted/mutualized

## Refactoring

- BEFORE refactoring: ensure tests exist and pass - if no tests, write them first
- Refactoring changes structure, NOT behavior - if behavior changes, it's not a refactor
- Make incremental changes, verify tests pass after each step
- Understand the code fully before restructuring - read first, refactor second

## Writing Code

- When modifying code, match the style and formatting of surrounding code, even if it differs from standard style guides. Consistency within a file is more important than strict adherence to external standards.
- NEVER make code changes that aren't directly related to the task you're currently assigned. If you notice something that should be fixed but is unrelated to your current task, document it in a new issue instead of fixing it immediately.
- **Cleanup scope:** When your changes create orphans, remove imports/variables/functions that YOUR changes made unused. Don't remove pre-existing dead code unless asked - mention it instead.
- When you are trying to fix a bug or compilation error or any other issue, YOU MUST NEVER throw away the old implementation and rewrite without explicit permission from the user. If you are going to do this, YOU MUST STOP and get explicit permission from the user.
- NEVER name things as 'improved' or 'new' or 'enhanced', etc. Code naming should be evergreen. What is new someday will be "old" someday.

## Comments & Documentation

- NEVER remove code comments unless you can prove that they are actively false. Comments are important documentation and should be preserved even if they seem redundant or unnecessary to you.
- All code files should start with a brief 2 line comment explaining what the file does. Each line of the comment should start with the string "ABOUTME: " to make it easy to grep for.
- When writing comments, avoid referring to temporal context about refactors or recent changes. Comments should be evergreen and describe the code as it is, not how it evolved or was recently changed.

---

# Testing

## Principles

- ALL TEST FAILURES ARE YOUR RESPONSIBILITY TO RESOLVE OR ESCALATE, even if they're not your fault. The Broken Windows theory is real.
- Tests MUST cover the functionality being implemented.
- Reducing test coverage is worse than failing tests.
- Never delete a test because it's failing. Instead, raise the issue with the person you are working with.
- Tests MUST comprehensively cover ALL functionality.

## Test Quality

- YOU MUST NEVER write tests that "test" mocked behavior. If you notice tests that test mocked behavior instead of real logic, you MUST stop and warn the person you are working with about them.
- YOU MUST NEVER implement mocks in end-to-end tests. We always use real data and real APIs.
- TEST OUTPUT MUST BE PRISTINE TO PASS
- If the logs are supposed to contain errors, capture and test it.

## Test Coverage Requirements

- NO EXCEPTIONS POLICY: Under no circumstances should you mark any test type as "not applicable". Every project, regardless of size or complexity, MUST have unit tests, integration tests, AND end-to-end tests. If you believe a test type doesn't apply, you need the human to say exactly "I AUTHORIZE YOU TO SKIP WRITING TESTS THIS TIME"

### Where the details live

What each suite covers today, how to test what needs a WoW install or the network, the
end-to-end suite, and the known non-pristine lines and unexplained failures that are not yours to
chase all live in [`.claude/skills/testing/SKILL.md`](.claude/skills/testing/SKILL.md). Read it
before writing, running or debugging a test.

**What this means in practice:** when you touch an uncovered area, you write the missing test as
part of the task — that is the catch-up mechanism, not an extra.

## Test-Driven Development

FOR EVERY NEW FEATURE OR BUGFIX, YOU MUST follow Test Driven Development.
For the full methodology, use the `superpowers:test-driven-development` skill.

---

# Git & Version Control

## Language

**Write in English**: commit messages, code comments, developer-facing error strings, this
file, `CLAUDE.md`, and the skills under `.claude/skills/`. The repository is public and may take
contributions from people who do not read French.

The first five commits are in French. They predate this rule and are already published —
leave them alone.

Two things are deliberately not English-only: the codex content under `content/**.md` and the
user interface. Both are translated through the i18n layer, per locale, rather than written
in a single language.

`CONTRIBUTING.md` and `CONTRIBUTING.fr.md` are a translated pair: **both land in the same commit
or neither does.** Nothing tests a document, so that rule is the only thing keeping them in step.

Commit style, taken from the existing history: imperative mood, no `feat:` / `fix:` prefix, a
subject line saying what the commit does to the repository. The body explains **why**, not
what — the diff already says what.

## The Golden Rule

**CRITICAL: NEVER USE --no-verify WHEN COMMITTING CODE**

FORBIDDEN GIT FLAGS: `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`

## Flags that bypass or destroy

This repository has no commit hooks. Before using a flag that skips a check or discards work —
`--force`, `--force-with-lease`, `reset --hard`, `clean -f` — say which flag and why, and get
explicit permission. The forbidden flags above stay forbidden either way, and a red test run or
CI is fixed, never bypassed: pressure to ship is never a reason to skip a check.

## Closing issues

This repository squash-merges. Put `Closes #N` in the pull request's body, not only in a branch
commit: the squash commit on `main` drops the branch's messages, and the issue stays open.

---

# Problem-Solving Principles

## Root Cause Focus

- FIX problems, don't work around them
- MAINTAIN code quality and avoid technical debt
- USE proper debugging to find root causes
- AVOID shortcuts that break user experience

## Prohibited Workarounds

- NEVER disable functionality instead of fixing the root cause problem
- NEVER create duplicate files to work around issues - fix the original
- NEVER claim something is "working" when functionality is disabled or broken
- ALWAYS identify and fix the root cause of build, type and test errors
- ALWAYS use one shared implementation instead of maintaining duplicates

---

# Workflow & Task Management

## Planning Workflow

For non-trivial tasks, use a three-phase approach with explicit artifacts:

### Phase 1: Brainstorming → Design Document (planning, no code changes)

1. Use `superpowers:brainstorming` skill for collaborative design refinement
2. **CHECKPOINT:** Save the validated design to `docs/plans/YYYY-MM-DD-<topic>-design.md`
3. Commit the design document to git

**The design document MUST exist before proceeding to Phase 2.**

### Phase 2: Design Document → Implementation Plan (planning, no code changes)

1. Verify design document exists in `docs/plans/`
2. Use `superpowers:writing-plans` skill to create detailed implementation tasks
3. Save implementation plan to `docs/plans/YYYY-MM-DD-<feature-name>-plan.md`
4. Commit the implementation plan to git

### Phase 3: Implementation Plan → Implementation

1. Load the implementation plan
2. Use `superpowers:subagent-driven-development` (default - automated code review between tasks)
    - Alternative: `superpowers:executing-plans` for human review at each checkpoint
3. Follow TDD for each task

**Why this matters:** Separating planning from implementation keeps the implementation session's context window clean. The design document captures the "why", the implementation plan captures the "how".

See skills: `superpowers:brainstorming`, `superpowers:writing-plans`, `superpowers:subagent-driven-development`

## Autonomous Bug Fixing

- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests — then resolve them
- Zero context switching required from the person you are working with
- Go fix failing CI tests without being told how

---

# Repository Overview

**keystone-codex** is a static web app (React 19 + Vite + Tailwind 4, TypeScript) that serves
as a codex and interactive map for World of Warcraft Mythic+ dungeons. It draws a dungeon's
mob packs on its map, gives every mob an entry, and provides a route editor that imports and
exports Mythic Dungeon Tools (MDT) strings — collaboratively, over Y.js through a relay we run
(`relay/`). Deployed to GitHub Pages: hash routing, relative asset paths.

## Where things live

| Path | Role | Edited |
| --- | --- | --- |
| `content/<dungeon>/*.md` | **The written content**: threat, role, spell notes, traps. One file per mob, YAML frontmatter plus prose. A `.fr.md` sibling holds the French version. | By hand |
| `src/data/generated/*.json` | Mobs, clones, packs, forces — extracted from MDT; spell and creature labels per language, fetched from Wowhead; the icons and names of MDT's text tags (`text-icons.json`). | **Generated, never by hand** |
| `public/maps/` | WebP maps assembled from MDT tiles. The home cards' smaller images are derived from them at build time and never committed. | **Generated** |
| `public/tips/<dungeon>/` | Screenshots a card's `tips:` names by bare filename. | By hand |
| `scripts/*.mjs` | Extraction chain (`npm run data`): reads the local WoW install, writes the versioned files. | By hand |
| `src/lib/mdt/` | MDT string codec (CBOR + raw deflate) and the route's Y.js document. | By hand |
| `src/lib/i18n/` | Interface strings, language detection, formatting. | By hand |
| `src/build/` | The `codexData` Vite plugin: serves each dungeon's data as lazily loaded modules, and computes the home cards and the search index at build time. The `mapCards` plugin: a card-sized image of each committed map, encoded with `sharp`, and the list of dungeons that have a map. The `siteHead` plugin: the site's mark (`public/favicon.svg`) rendered to `icon.png`, and the head tags that point at it — the preview image's only when the build is given `SITE_URL`. | By hand |
| `src/components/`, `src/routes/` | React UI. | By hand |
| `relay/` | The Cloudflare Worker a session meets on: one durable object per room, storing nothing. | By hand |

## Invariants not to break

- **The app never reads the local WoW install at runtime.** Only the extraction scripts do;
  the app only ever reads versioned files. That is what makes it shareable and deployable.
- **How a mob is shown follows its card's `rank`; a number MDT computes from its `isBoss` follows
  MDT's `isBoss`.** `getIndicators` resolves the rank, once: a mob's badge, its outline and its
  card read it there, never `enemy.isBoss`. MDT's own numbers keep MDT's flag whatever a card
  ranks the mob, so they match what MDT shows: `typicalScore` (`src/lib/contribution.ts`) leaves
  MDT's bosses out of a dungeon's median, and `enemyHealth` (`src/lib/health.ts`) applies
  Tyrannical to them. At +7 to +9 alone a health is not MDT's: the game has one of Fortified and
  Tyrannical active there, MDT applies neither, and the site applies the one its reader picked
  (`src/lib/keyRules.ts`, where every affix multiplier lives). That pick stays in the browser and
  never enters the route. `damageMultiplier` (`src/lib/damage.ts`) reads that flag too: MDT shows no
  damage, but a mob's has to follow the same Tyrannical as its health. The mobs that differ are
  `isBoss` in MDT and `rank: miniboss` on their card: they are shown as minibosses, and their health follows MDT's flag.
- **Nothing is hardcoded for one expansion.** Changing season means appending it to `SEASONS`
  in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then running `npm run data`. The next
  season is published early by pointing `PREVIEW_SEASON` at it.
- **An archived season is never re-extracted.** Only the current season (from `MDT_PATH`) and the
  preview (from `MDT_PREVIEW_PATH`) are read from MDT; any other is rebuilt from its committed
  `src/data/generated/<slug>.json`, whose `mdtVersion` names the release it froze at. A file an
  archived season lists going missing is an error, not a gap.
- **Preview data never replaces current data, and a preview season is read only from
  `MDT_PREVIEW_PATH`.** A file the current season and the preview both list is extracted once,
  from the current season's source. `seasonSources` in `scripts/season-index.mjs` decides where
  each season's data is read from, and `seasonTileRoots` in `scripts/map-cache.mjs` decides where
  its tiles are read from: both are pure and tested.
- **A mob with no `.md` entry still renders**, with its MDT data alone. The codex fills in
  gradually and must never break the app over missing content.
- **`npm run scaffold` never overwrites an existing file.**
- **CI runs no extraction script** (there is no WoW on the runner). After a local
  `npm run data`, the generated files have to be committed for the live site to change.
- **Deployment is manual** (`Actions → Deploy → Run workflow`), never automatic.
- **Nothing under `content/` ever reaches an MDT string.** The codec serialises the route
  document only; tips, traps and prose are ours and stay ours. A share string carries a route.
- **A page loads only the dungeons it shows.** The main chunk holds code, `seasons.json`, `dungeons.json` and the home cards. A dungeon's data, cards and labels arrive through `loadDungeon` (`src/lib/codex.ts`): one base chunk per dungeon and one per translated language, served by the `codexData` plugin. A getter read before its dungeon is loaded throws rather than answering `undefined`.
- **What the `codexData` plugin imports from `src/lib/` runs in Node.** No `import.meta.glob`, no virtual module, and no `import.meta.env` at module scope, in anything it reaches — `virtual:map-cards` is why `src/lib/maps.ts` stands apart from `data.ts`: Vite loads it with its config, so a violation breaks `npm run build` and `npm test`. Editing those files restarts the development server, since they are config dependencies.
- **What a script imports from `src/lib/` runs under plain `node`, with no bundler.** `scripts/card-audit.mjs` reads `written.ts`, and through it `markdown.ts` and `tips.ts`: node strips their types, but resolves no relative import that leaves out its `.ts` extension, so `npm run mdt:report` breaks while `npm test` stays green. `card-audit.test.mjs` runs that path in a child process to catch it.
- **Vitest stays on 4.x, and `@cloudflare/vitest-pool-workers` on 0.13.0 or later.** Vitest 3
  arms a hardcoded 60-second timeout on every worker-to-main RPC call, with no setting to raise
  it; once the suite grew past a minute on a CI runner it began failing jobs with every test
  passing and one `Timeout calling "onTaskUpdate"`. Vitest 4 removed the timer
  ([vitest#8297](https://github.com/vitest-dev/vitest/pull/8297)). The two versions move
  together: the pool needs Vitest 4 from 0.13.0 on.

User-facing detail — entry format, how to read the map, routes, deployment — lives in
[README.md](README.md). Do not duplicate it here.



---

# Tools & Search

## Code Search & Modification

- For code modification and refactoring, use standard editing tools rather than sed/awk.

---

# Skills Reference

`.claude/skills/` holds documentation guides, not executable commands. **Read these files
directly** before touching the area they cover. Claude Code also loads them as skills; any other
agent, OpenAI Codex included, finds them only through this table:

| Skill | Read before… |
| --- | --- |
| [`mdt-pipeline`](.claude/skills/mdt-pipeline/SKILL.md) | touching the MDT codec (`src/lib/mdt/`), the extraction scripts (`scripts/`), the generated data, or the test fixture |
| [`i18n`](.claude/skills/i18n/SKILL.md) | adding a UI string, translating a `content/` entry, touching `src/lib/i18n/` or the spell and creature labels, adding a language |
| [`codex-content`](.claude/skills/codex-content/SKILL.md) | writing or editing a `content/**.md` entry, rating a mob's `threat`, or reconciling MDT against another source. It is a pointer: the rules themselves live in [`docs/writing-cards.md`](docs/writing-cards.md), where a contributor with no agent can read them too, in either language |
| [`mdt-update`](.claude/skills/mdt-update/SKILL.md) | installing an MDT update, re-running `npm run data`, or backporting what an update changed into the cards |
| [`testing`](.claude/skills/testing/SKILL.md) | writing, running or debugging a test, adding a test fixture, or touching `e2e/`, `playwright.config.ts` or the test projects in `vite.config.ts` |

Everything else — TDD, plans, code review, brainstorming — comes from plugins; see
`superpowers:*` and `mattpocock-skills`, which [CONTRIBUTING.md](CONTRIBUTING.md#with-a-coding-agent)
says how to install for either agent. Only add a repo skill when an area is both specific
to keystone-codex and too long to fit in AGENTS.md.
