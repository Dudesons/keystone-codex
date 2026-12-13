# Make the repository's agent rules readable by OpenAI Codex — design

**Goal:** a contributor working with OpenAI Codex gets the same repository rules and the same five
guides as one working with Claude Code, from a single copy of each.

**Why:** the rules live in `CLAUDE.md` and the guides in `.claude/skills/`. Codex reads neither.
Nothing in either is specific to Claude in substance: only the file names and a few phrases are.

## What each agent reads

Researched on 2026-12-13 against each vendor's documentation and, where the documentation was
silent, Codex's source.

| | Claude Code | OpenAI Codex |
| --- | --- | --- |
| Rules file | `CLAUDE.md`, following `@path` imports. Reads `AGENTS.md` itself only when no `CLAUDE.md` exists. | `AGENTS.md`, as raw text: no imports, no links followed. Truncated past `project_doc_max_bytes`, 32 768 bytes by default. |
| Guides (skills) | `.claude/skills/` only | `.agents/skills/` (plus an undocumented `.codex/skills/`). Never `.claude/skills/`. |
| Symlinked folders | Followed | Followed |
| Command guards | `permissions.deny` in `.claude/settings.json` | `.codex/rules/*.rules`, loaded only in a project the user trusts |
| Plugins | Turned on by `enabledPlugins` in `.claude/settings.json`, installed by each user | Installed by each user (`/plugins`, `codex plugin marketplace add`) |

Sources:
[Claude Code memory](https://code.claude.com/docs/en/memory),
[Claude Code skills](https://code.claude.com/docs/en/skills),
[Codex AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md),
[Codex skills](https://learn.chatgpt.com/docs/build-skills),
[Codex rules](https://learn.chatgpt.com/docs/agent-configuration/rules),
[`agents_md.rs`](https://github.com/openai/codex/blob/main/codex-rs/core/src/agents_md.rs) and
[`defaults.toml`](https://github.com/openai/codex/blob/main/codex-rs/config/defaults.toml).

## The decision: `AGENTS.md` holds the rules, `CLAUDE.md` imports it

1. **`AGENTS.md` becomes the rules file.** `CLAUDE.md`'s text moves there unchanged, except for the
   phrases listed below.
2. **`CLAUDE.md` shrinks to the import:** an `@AGENTS.md` line, and one sentence telling a human
   editor that the rules live in `AGENTS.md`. Anthropic's documentation recommends this arrangement
   when a project has both files.
3. **The guides stay in `.claude/skills/`.** Claude Code keeps loading them as skills. The Skills
   Reference table in `AGENTS.md`, always in Codex's context, already tells an agent which file to
   read before touching an area. One added sentence says that this table is how agents other than
   Claude Code reach them.
4. **`CONTRIBUTING.md` and `CONTRIBUTING.fr.md` say how to set up either agent**, in the same commit.
   Neither agent installs superpowers or mattpocock-skills on its own. A committed `enabledPlugins`
   "turns the plugin on for your collaborators but doesn't download it to their machines"
   ([Claude Code plugins](https://code.claude.com/docs/en/discover-plugins)), and OpenAI Codex has
   no project-level install. The section links to each plugin's README, which gives the steps for
   both agents, rather than copying commands that change upstream.
5. **A test guards the arrangement** (see Testing).

### Phrases that change in the move

| In `CLAUDE.md` today | In `AGENTS.md` |
| --- | --- |
| Personal preferences belong in `~/.claude/CLAUDE.md` | … in `~/.claude/CLAUDE.md` (Claude Code) or `~/.codex/AGENTS.md` (OpenAI Codex) |
| "**Read these files directly** with the Read tool" | "**Read these files directly**", plus the sentence from point 3 |
| "(plan mode)", "(normal mode)" in the planning workflow | "(planning, no code changes)", "(implementation)" |
| English applies to "this file, and the skills under `.claude/skills/`" | "… this file, `CLAUDE.md`, and the skills under `.claude/skills/`" |
| A repo skill is for an area "too long to fit in CLAUDE.md" | "… too long to fit in AGENTS.md" |

`AGENTS.md` also opens with one line saying that Claude Code reads it through `CLAUDE.md`, so an
editor changes the rules here. Wherever the text names Codex the agent, it writes "OpenAI Codex":
the project's own name, keystone-codex, already contains the word.

The `testing` guide says twice that the rules "live in `CLAUDE.md`"; both become `AGENTS.md`. The
comment in `src/index.css` that cites "per CLAUDE.md" stays: `CLAUDE.md` still carries that rule
through the import, so the comment is not false.

### Out of scope

`.claude/settings.json` and `.claude/launch.json` do not change.

## Rejected

- **Deleting `CLAUDE.md` and letting Claude Code read `AGENTS.md` on its own.** Claude Code does so
  only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists, only from v2.1.277,
  and not under every "Project instructions" setting. A contributor's own `CLAUDE.local.md` would
  silently cut them off from the rules; the import works in each of those cases.
- **A symlink between `AGENTS.md` and `CLAUDE.md`, or from `.agents/skills` to `.claude/skills`.**
  Git for Windows checks a symlink out as a small text file unless `core.symlinks` is on, and it is
  off by default, including on the maintainer's own clone. A Windows contributor would get a Codex
  with no rules and no guides, and no error saying so.
- **`CLAUDE.md` as the source, read by Codex through `project_doc_fallback_filenames` in a committed
  `.codex/config.toml`.** The documentation shows that setting only in the user's own config;
  project-level support is an inference from Codex's source. It would also apply only once a
  contributor marks the project trusted.
- **Stub skills under `.agents/skills/`** pointing at the real guides, so that Codex lists them as
  skills. That means five more files and a test to keep their frontmatter in step, for a gain no
  Codex contributor has asked for yet. It stays a cheap addition if one does.
- **`.codex/rules/` forbidding `--no-verify`.** It could not be tested here, where Codex is not
  installed, and Codex loads it only in a trusted project. The rule itself stays in `AGENTS.md`,
  which both agents read. Claude Code's own `deny` entries match by prefix in the same way, so
  they are no stronger.
- **Codex's `/import`.** It copies `CLAUDE.md` and the skills into Codex's own files, once and per
  user: a second copy that drifts.

## Testing

A unit test, `scripts/agent-instructions.test.mjs`, reads the real files and checks the three
failures that would otherwise go unnoticed:

1. **`CLAUDE.md` holds an `@AGENTS.md` import line.** Without it Claude Code reads no rules at
   all: `CLAUDE.md` exists, so Claude Code does not read `AGENTS.md` on its own.
2. **`AGENTS.md` stays under 32 768 bytes.** Past that, Codex truncates it with only a warning.
   It is 16 116 bytes today.
3. **Every guide under `.claude/skills/*/SKILL.md` is linked from `AGENTS.md`, and every relative
   link in `AGENTS.md` resolves.** Codex has no other way to find a guide.

No test in CI can start an agent and watch it load these files. The import is checked by hand
instead: a Claude Code session started on the branch must quote a rule that exists only in
`AGENTS.md`. The Codex side cannot be checked here, because Codex is not installed; the pull
request says so.
