# Card feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every mob card shown in full ends with a link that opens a GitHub issue form already filled with its dungeon and its mob, and an unwritten card says it is unwritten and where to write it.

**Architecture:** A fourth issue form, `tip.yml`, receives the tip. A pure module, `src/lib/repository.ts`, is the only file that names the repository: it builds the form's address and the contributor guide's. A small component, `CardFeedback`, is mounted at the bottom of `MobCard` when the card is not compact. A unit test reads the real form file, so a renamed form or field fails a test instead of leaving a link that fills nothing.

**Tech Stack:** React 19, TypeScript, `yaml` (already a dependency), Vitest 4 (node and jsdom), Playwright (Chromium) on the production build, GitHub issue forms.

**Spec:** [`docs/plans/2026-12-27-card-feedback-design.md`](2026-12-27-card-feedback-design.md) — read it first. Issue: #140.

## Global Constraints

- Read `AGENTS.md`, then `.claude/skills/testing/SKILL.md` before writing or running a test, and `.claude/skills/i18n/SKILL.md` before adding a string.
- English everywhere in code, comments and commits. Every code file starts with two `// ABOUTME: ` lines. Comments are evergreen: they describe the code as it is, never how it changed. Never remove a comment unless it is false.
- **Three UI strings are added, in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`**, and no other. The French says *tu*, and writes its apostrophes as `’`, as the rest of `fr.ts` does.
- `CONTRIBUTING.md` and `CONTRIBUTING.fr.md` are edited in the same commit. The French guide says *vous*.
- TDD for every task: the failing test first, seen failing for the right reason, then the code.
- Test output must be pristine.
- The repository's address is written in `src/lib/repository.ts` and nowhere else under `src/`. Tests under `src/` import `REPO` rather than retyping it — except `SiteFooter.test.tsx`, whose literal addresses are left untouched: they are what proves the footer's links did not move.
- Never `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. Stage files by name, never `git add -u` or `-A`. No `--force`, `--amend`, `reset --hard` or `clean -f` without the maintainer's permission.
- On this machine: `rm` is denied (leave no scratch file inside the repository — use your session's scratchpad); `node` and `npm` need `export PATH="/c/Program Files/nodejs:$PATH"` at the start of a Bash call; one action per Bash call, no `cd` inside a compound command.
- **The end-to-end suite binds ports 4173 and 8787 and reuses no server.** Another session may be running it. If the web server fails to start because a port is taken, wait and run again later; never change a port, and never stop a process you did not start.
- **Do not edit `.claude/skills/testing/SKILL.md`**, and put that edit in no subagent's brief. The session that wrote this plan makes it after verifying the branch; what it adds is at the end of this plan.
- **Create no label in the repository.** The form names `tip`, which the repository does not have; creating it is the maintainer's call.
- Do not push, and do not open a pull request. Stop after Task 4 and report.
- `<scratchpad>` in a command stands for your session's scratchpad directory: long outputs go there, never into the repository.

## What was measured before this plan

- GitHub fills a form's text fields from the address, by field `id`: the maintainer opened `issues/new?template=mob-question.yml&dungeon=altar-of-fangs&mob=test+mob+%28259446%29` on 2026-12-27 and saw both fields filled. `URLSearchParams` writes a space as `+` and a parenthesis as `%28`, the two encodings that address used.
- The three existing forms give their dungeon and mob fields the ids `dungeon` and `mob` (`mob-question.yml`, `data-problem.yml`; `missing-card.yml` has `dungeon` and `mobs`).
- `gh label list` on 2026-12-27: the repository has no `tip` label. GitHub's documentation says a label the repository lacks is not put on the issue.
- Ritual Chieftain is npc `270306` in `altar-of-fangs`. Its card is written (`content/altar-of-fangs/`), its French name is `Chef du rituel` (`MobCard.test.tsx` already reads it), and the dungeon's French name is `Autel des crochets` (`src/data/generated/dungeons.json`). Both French names differ from the English ones, so a test on them can fail.
- `content/__fixtures__/` holds a stub for the same npc, `270306`: `getMobContent('__fixtures__', 270306)!.isStub` is `true` (`content.test.ts`). `MobCard.test.tsx` already renders cards under that slug.
- `MobCard` is mounted in full by `CodexPanel.tsx` (a selected mob, a selected pack) and by `route/MobPanel.tsx`; in `compact` by `CodexPanel.tsx`'s lists.
- Baselines on `main` at `cd799cc`: Vitest 117 files, 2968 tests; end to end 133 passed, 1 skipped.

## File Structure

| File | Role |
| --- | --- |
| `.github/ISSUE_TEMPLATE/tip.yml` (create) | The form a card's link opens. |
| `.github/ISSUE_TEMPLATE/config.yml` (modify) | Its comment counts the forms. |
| `src/lib/repository.ts` (create) | Pure: the repository's address, the guide's per language, the tip form's for a mob. |
| `src/lib/repository.test.ts` (create) | Its tests, which read the real form and the real guides. |
| `src/components/SiteFooter.tsx` (modify) | Reads the repository's address and the guide's from `repository.ts`. |
| `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (modify) | Three strings. |
| `src/components/codex/CardFeedback.tsx` (create) | The block at the bottom of a card. |
| `src/components/codex/MobCard.tsx` (modify) | Mounts it when the card is not compact. |
| `src/components/codex/MobCard.test.tsx` (modify) | The block on a written card, an unwritten one, in French, in compact. |
| `e2e/card-feedback.spec.ts` (create) | Two scenarios on the production build. |
| `CONTRIBUTING.md`, `CONTRIBUTING.fr.md`, `README.md` (modify) | Say the link exists. |

---

### Task 1: The form, and the addresses that lead to it

**Files:**
- Create: `.github/ISSUE_TEMPLATE/tip.yml`, `src/lib/repository.ts`
- Modify: `.github/ISSUE_TEMPLATE/config.yml`, `src/components/SiteFooter.tsx`
- Test: `src/lib/repository.test.ts`

**Interfaces:**
- Produces: `REPO: string`; `guideFile(locale: Locale): string`; `guideUrl(locale: Locale): string`; `TIP_FORM: 'tip.yml'`; `interface TipSubject { dungeon: string; mob: string }`; `tipFormUrl(subject: TipSubject): string`.

- [ ] **Step 1: Write the failing test**

`src/lib/repository.test.ts`:

```ts
// ABOUTME: The repository's addresses, checked against the files they name: the tip form, its field ids, and each language's contributor guide.
// ABOUTME: A renamed form, field or guide fails here instead of leaving a card's link that fills nothing.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { LOCALES } from './i18n/locales'
import { guideFile, guideUrl, REPO, TIP_FORM, tipFormUrl } from './repository'

const root = fileURLToPath(new URL('../../', import.meta.url))
const forms = join(root, '.github', 'ISSUE_TEMPLATE')

const subject = { dungeon: 'Altar of Fangs (altar-of-fangs)', mob: "Rav'i (259445)" }

interface FormField {
  type: string
  id?: string
  validations?: { required?: boolean }
}

/** The real form, as GitHub reads it. */
const form = () => parseYaml(readFileSync(join(forms, TIP_FORM), 'utf8')) as { labels: string[]; body: FormField[] }

describe('the tip form’s address', () => {
  it('opens a new issue of the repository, on the tip form', () => {
    const url = new URL(tipFormUrl(subject))
    expect(`${url.origin}${url.pathname}`).toBe(`${REPO}/issues/new`)
    expect(url.searchParams.get('template')).toBe(TIP_FORM)
  })

  it('carries the dungeon and the mob', () => {
    const { searchParams } = new URL(tipFormUrl(subject))
    expect(searchParams.get('dungeon')).toBe(subject.dungeon)
    expect(searchParams.get('mob')).toBe(subject.mob)
  })

  it('keeps an accent, an apostrophe and an ampersand through the encoding', () => {
    // An ampersand left as it is would cut the value short and start a parameter of its own.
    const awkward = { dungeon: 'Donjon d’été (some-slug)', mob: 'Écailles & crocs (1)' }
    const { searchParams } = new URL(tipFormUrl(awkward))
    expect(searchParams.get('dungeon')).toBe(awkward.dungeon)
    expect(searchParams.get('mob')).toBe(awkward.mob)
    expect([...searchParams.keys()]).toEqual(['template', 'dungeon', 'mob'])
  })
})

describe('the form the address names', () => {
  it('exists where GitHub looks for it', () => {
    expect(existsSync(join(forms, TIP_FORM))).toBe(true)
  })

  it('has, as text inputs, every field the address fills', () => {
    // GitHub fills text fields only, by their id: a field renamed in the form, or turned into
    // another kind, would leave the reader an empty form with no error anywhere.
    const inputs = form()
      .body.filter((field) => field.type === 'input')
      .map((field) => field.id)
    const filled = [...new URL(tipFormUrl(subject)).searchParams.keys()].filter((key) => key !== 'template')
    expect(filled).toEqual(['dungeon', 'mob'])
    for (const key of filled) expect(inputs).toContain(key)
  })

  it('asks for the dungeon, the mob and the tip, and leaves the pull and the media optional', () => {
    const fields = form().body.filter((field) => field.id)
    expect(fields.map((field) => field.id)).toEqual(['dungeon', 'mob', 'pull', 'tip', 'media'])
    expect(fields.filter((field) => field.validations?.required).map((field) => field.id)).toEqual([
      'dungeon',
      'mob',
      'tip',
    ])
  })

  it('takes a file in the fields a screenshot can be dropped into', () => {
    // GitHub accepts an attachment in a textarea, not in an input.
    const kind = (id: string) => form().body.find((field) => field.id === id)?.type
    expect(kind('tip')).toBe('textarea')
    expect(kind('media')).toBe('textarea')
  })

  it('is labelled as a tip', () => {
    expect(form().labels).toEqual(['tip'])
  })
})

describe('the contributor guide', () => {
  it('is the English file for an English reader, and its sibling for a French one', () => {
    expect(guideFile('en')).toBe('CONTRIBUTING.md')
    expect(guideFile('fr')).toBe('CONTRIBUTING.fr.md')
  })

  it.each(LOCALES)('exists at the root of the repository in %s', (locale) => {
    expect(existsSync(join(root, guideFile(locale)))).toBe(true)
  })

  it.each(LOCALES)('is linked on the main branch in %s', (locale) => {
    expect(guideUrl(locale)).toBe(`${REPO}/blob/main/${guideFile(locale)}`)
  })
})
```

- [ ] **Step 2: Run the test to see it fail**

Run: `npx vitest run --project app src/lib/repository.test.ts`
Expected: FAIL — the file cannot be collected, `./repository` does not exist.

- [ ] **Step 3: Write the module**

`src/lib/repository.ts`:

```ts
// ABOUTME: The repository's addresses: its source, the contributor guide in a reader's language, and the tip form filled for a mob.
// ABOUTME: The only file that names the repository; a fork that deploys changes it here.

import type { Locale } from './i18n/locales'

export const REPO = 'https://github.com/Dudesons/keystone-codex'

/** The contributor guide's file: `CONTRIBUTING.md`, or its sibling in the reader's language. */
export const guideFile = (locale: Locale): string =>
  locale === 'en' ? 'CONTRIBUTING.md' : `CONTRIBUTING.${locale}.md`

export const guideUrl = (locale: Locale): string => `${REPO}/blob/main/${guideFile(locale)}`

/** The issue form a card's link opens, a file of `.github/ISSUE_TEMPLATE/`. */
export const TIP_FORM = 'tip.yml'

/**
 * What the form is opened about. Each key is the `id` of a text input of the form: GitHub fills a
 * form's text fields from the address, by id, and says nothing when an id matches no field.
 */
export interface TipSubject {
  dungeon: string
  mob: string
}

/** The address that opens the tip form with its dungeon and its mob already written. */
export function tipFormUrl(subject: TipSubject): string {
  const query = new URLSearchParams({ template: TIP_FORM, ...subject })
  return `${REPO}/issues/new?${query.toString()}`
}
```

- [ ] **Step 4: Run the test again**

Run: `npx vitest run --project app src/lib/repository.test.ts`
Expected: the three tests of `the tip form’s address` and the five of `the contributor guide` PASS; the five of `the form the address names` FAIL — `tip.yml` does not exist (`ENOENT`, or `false` for the first).

- [ ] **Step 5: Write the form**

`.github/ISSUE_TEMPLATE/tip.yml`:

```yaml
name: I have a tip or a correction for a card
description: Say what you know about a mob or a pull, or what a card gets wrong. There is no file to edit.
title: "Tip: "
labels: ["tip"]
body:
  - type: markdown
    attributes:
      value: |
        A sentence is enough, and you do not need to know how a card is written: a maintainer
        carries what you say into the card. If you came here from a card on the site, the dungeon
        and the mob are already filled in.

        **Write in whichever language you prefer, French or English.**
  - type: input
    id: dungeon
    attributes:
      label: Dungeon
      description: The name, or the slug from the URL (`/d/<slug>`).
    validations:
      required: true
  - type: input
    id: mob
    attributes:
      label: Mob
      description: Its name, and its `npcId` if you have it — the id is in the URL of the mob's card.
    validations:
      required: true
  - type: input
    id: pull
    attributes:
      label: Pull
      description: Which pull, or where on the map, when the tip is about one. Leave empty if it holds wherever the mob stands.
  - type: textarea
    id: tip
    attributes:
      label: What you know, or what the card gets wrong
      description: What to do, what to avoid, what you saw in game. If the card says something that is not true, say what happens instead.
    validations:
      required: true
  - type: textarea
    id: media
    attributes:
      label: A video or a screenshot
      description: Paste a link, or drop an image into this box.
```

`.github/ISSUE_TEMPLATE/config.yml` — the comment's first line says `the three forms cover the cases CONTRIBUTING names`. It is now false; change `three` to `four` and nothing else.

- [ ] **Step 6: Run the test to see it pass**

Run: `npx vitest run --project app src/lib/repository.test.ts`
Expected: 13 passed.

- [ ] **Step 7: Have the footer read the shared addresses**

This is a refactor: the footer's links must not change. First run its tests as they are:

Run: `npx vitest run --project app src/components/SiteFooter.test.tsx`
Expected: all pass.

Then, in `src/components/SiteFooter.tsx`:

- add `import { guideUrl, REPO } from '../lib/repository'` with the other imports;
- delete the line `const REPO = 'https://github.com/Dudesons/keystone-codex'` and the blank line after it;
- delete the line `const guide = locale === 'en' ? 'CONTRIBUTING.md' : \`CONTRIBUTING.${locale}.md\``;
- change the last link's `href` from `` {`${REPO}/blob/main/${guide}`} `` to `{guideUrl(locale)}`.

`SOURCE_LINKS` keeps using `REPO`. `SiteFooter.test.tsx` is not edited.

Run: `npx vitest run --project app src/components/SiteFooter.test.tsx`
Expected: all pass, the same count as before.

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 8: Commit**

```bash
git add .github/ISSUE_TEMPLATE/tip.yml .github/ISSUE_TEMPLATE/config.yml src/lib/repository.ts src/lib/repository.test.ts src/components/SiteFooter.tsx
git commit -m "Add a form for a tip, and the address that opens it filled" -m "A reader with something to say about a mob had three forms, none for a tip. The form's dungeon and mob are text inputs GitHub fills from the address by id; the test reads the real form, so a renamed field fails a test rather than leaving an empty form. The repository's address moves to one module the footer reads too." -m "Part of #140."
```

---

### Task 2: The link on the card

**Files:**
- Create: `src/components/codex/CardFeedback.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`, `src/components/codex/MobCard.tsx`
- Test: `src/components/codex/MobCard.test.tsx`

**Interfaces:**
- Consumes: `REPO`, `TIP_FORM`, `guideUrl(locale)`, `tipFormUrl({ dungeon, mob })` from `src/lib/repository.ts`; `dungeonName(slug, locale)` and `getNpcLabel(enemy, locale).name` from `src/lib/data.ts`.
- Produces: `<CardFeedback slug enemy unwritten />`; the block's root carries `data-card-feedback`; the strings `mob.propose`, `mob.unwritten`, `mob.writeIt`.

- [ ] **Step 1: Write the failing tests**

In `src/components/codex/MobCard.test.tsx`, add to the imports:

```ts
import { fr } from '../../lib/i18n/fr'
import { REPO, TIP_FORM } from '../../lib/repository'
```

and, at the end of the file, this block:

```tsx
/**
 * The block every full card ends with. The written card is the real Ritual Chieftain; the
 * unwritten one is its stub under `content/__fixtures__/`, a file the scaffold wrote and nobody
 * filled; `unknown` is a mob with no file at all.
 */
describe('Proposing a tip or a correction', () => {
  const FIXTURES = '__fixtures__'
  const block = (container: HTMLElement) => container.querySelector('[data-card-feedback]')
  const links = (container: HTMLElement) => [...block(container)!.querySelectorAll('a')]
  const formOf = (link: HTMLAnchorElement) => new URL(link.getAttribute('href')!)

  it('links a written card to the tip form, filled with its dungeon and its mob', () => {
    const { container } = renderEn(<MobCard slug={SLUG} enemy={chieftain} />)
    const [link] = links(container)
    const url = formOf(link)
    expect(link.textContent).toBe(en['mob.propose'])
    expect(`${url.origin}${url.pathname}`).toBe(`${REPO}/issues/new`)
    expect(url.searchParams.get('template')).toBe(TIP_FORM)
    expect(url.searchParams.get('dungeon')).toBe('Altar of Fangs (altar-of-fangs)')
    expect(url.searchParams.get('mob')).toBe('Ritual Chieftain (270306)')
  })

  it('opens the form in a tab of its own, as the footer opens its links', () => {
    const { container } = renderEn(<MobCard slug={SLUG} enemy={chieftain} />)
    const [link] = links(container)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer')
  })

  it('does not call a written card unwritten', () => {
    const { container } = renderEn(<MobCard slug={SLUG} enemy={chieftain} />)
    expect(block(container)!.textContent).not.toContain(en['mob.unwritten'])
    expect(links(container)).toHaveLength(1)
  })

  it('fills the form with the names a French reader sees', () => {
    const { container } = renderFr(<MobCard slug={SLUG} enemy={chieftain} />)
    const [link] = links(container)
    const url = formOf(link)
    expect(link.textContent).toBe(fr['mob.propose'])
    expect(url.searchParams.get('dungeon')).toBe('Autel des crochets (altar-of-fangs)')
    expect(url.searchParams.get('mob')).toBe('Chef du rituel (270306)')
  })

  it('says a card nobody filled is unwritten, and where to write it', () => {
    const { container } = renderEn(<MobCard slug={FIXTURES} enemy={chieftain} />)
    expect(block(container)!.textContent).toContain(en['mob.unwritten'])
    const [form, guide] = links(container)
    expect(form.textContent).toBe(en['mob.propose'])
    expect(formOf(form).searchParams.get('mob')).toBe('Ritual Chieftain (270306)')
    expect(guide.textContent).toBe(en['mob.writeIt'])
    expect(guide.getAttribute('href')).toBe(`${REPO}/blob/main/CONTRIBUTING.md`)
    expect(guide.getAttribute('target')).toBe('_blank')
  })

  it('sends a French reader of an unwritten card to the French guide', () => {
    const { container } = renderFr(<MobCard slug={FIXTURES} enemy={chieftain} />)
    expect(block(container)!.textContent).toContain(fr['mob.unwritten'])
    const [, guide] = links(container)
    expect(guide.textContent).toBe(fr['mob.writeIt'])
    expect(guide.getAttribute('href')).toBe(`${REPO}/blob/main/CONTRIBUTING.fr.md`)
  })

  it('says the same of a mob with no file at all', () => {
    const { container } = renderEn(<MobCard slug={SLUG} enemy={unknown} />)
    expect(block(container)!.textContent).toContain(en['mob.unwritten'])
    const [form] = links(container)
    expect(formOf(form).searchParams.get('mob')).toBe(`${unknown.name} (${unknown.id})`)
  })

  it('is left out of a compact card, written or not', () => {
    const written = renderEn(<MobCard slug={SLUG} enemy={chieftain} compact />)
    expect(block(written.container)).toBeNull()
    cleanup()
    const unwritten = renderEn(<MobCard slug={FIXTURES} enemy={chieftain} compact />)
    expect(block(unwritten.container)).toBeNull()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/codex/MobCard.test.tsx`
Expected: seven of the eight FAIL — `block(container)` is `null`, so reading its links or its text throws. The last one, `is left out of a compact card`, passes already: nothing renders the block yet, and Step 5 has to keep it out of compact for that test to stay green. Every test that was in the file before still passes.

- [ ] **Step 3: Add the three strings**

`src/lib/i18n/en.ts`, after the line of `'mob.untranslated'`:

```ts
  'mob.propose': 'Propose a tip or a correction',
  'mob.unwritten': 'Nobody has written this card yet.',
  'mob.writeIt': 'Write it yourself',
```

`src/lib/i18n/fr.ts`, after the line of `'mob.untranslated'`:

```ts
  'mob.propose': 'Proposer une astuce ou une correction',
  'mob.unwritten': 'Personne n’a encore écrit cette fiche.',
  'mob.writeIt': 'Écris-la toi-même',
```

"Astuce" is the word `fr.ts` already has for a tip (`nav.tips`, `tipsIndex.title`).

- [ ] **Step 4: Write the block**

`src/components/codex/CardFeedback.tsx`:

```tsx
// ABOUTME: The last line of a mob's card: a link to the issue form where a reader proposes a tip or a correction for that mob.
// ABOUTME: On an unwritten card it says so first, and adds a link to the contributor guide in the reader's language.

import type { Enemy } from '../../lib/types'
import { dungeonName, getNpcLabel } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { guideUrl, tipFormUrl } from '../../lib/repository'

interface Props {
  slug: string
  enemy: Enemy
  /** No file, or a file holding no judgement yet: the card shows MDT's data alone. */
  unwritten: boolean
}

export default function CardFeedback({ slug, enemy, unwritten }: Props) {
  const { t, locale } = useI18n()
  // Each name as the reader sees it, then the key that does not change with the language: a
  // maintainer finds the mob whatever language the form was opened from.
  const form = tipFormUrl({
    dungeon: `${dungeonName(slug, locale)} (${slug})`,
    mob: `${getNpcLabel(enemy, locale).name} (${enemy.id})`,
  })

  return (
    <p data-card-feedback className="border-t border-ink-700 px-3 py-2 text-xs text-ink-400">
      {unwritten && <>{t('mob.unwritten')} </>}
      <a className="underline decoration-ink-600 hover:text-gold-400" href={form} target="_blank" rel="noreferrer">
        {t('mob.propose')}
      </a>
      {unwritten && (
        <>
          {' · '}
          <a
            className="underline decoration-ink-600 hover:text-gold-400"
            href={guideUrl(locale)}
            target="_blank"
            rel="noreferrer"
          >
            {t('mob.writeIt')}
          </a>
        </>
      )}
    </p>
  )
}
```

- [ ] **Step 5: Mount it on the card**

`src/components/codex/MobCard.tsx`:

- add `import CardFeedback from './CardFeedback'` after the import of `Badges`;
- directly before the closing `</article>`, after the block that renders `<MobTips … />`, add:

```tsx
      {!compact && <CardFeedback slug={slug} enemy={enemy} unwritten={!content || content.isStub} />}
```

The file's first `ABOUTME` line lists what a card holds; add the link to it: `// ABOUTME: A mob's card: portrait, threat, forces, health, trap, applicable CC, its spell list, and a link to propose a tip.`

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run --project app src/components/codex/MobCard.test.tsx`
Expected: every test passes, eight more than before this task.

Run: `npx vitest run --project app src/components`
Expected: every test passes. `MobPanel` and `CodexPanel` mount the card in full: if one of their tests counted a card's links or read its last line, narrow that test's selector to what it is about — never delete it, and say so in your report.

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 7: Commit**

```bash
git add src/components/codex/CardFeedback.tsx src/components/codex/MobCard.tsx src/components/codex/MobCard.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -m "End each card with a link to propose a tip for its mob" -m "A reader who knew something a card did not say had no way to tell us from the card, and an unwritten card looked like a short one. Every card shown in full now links to the tip form, filled with the dungeon and the mob as the reader sees them plus the slug and the id, and an unwritten card says so and points at the contributor guide." -m "Part of #140."
```

---

### Task 3: The link in a real browser

**Files:**
- Create: `e2e/card-feedback.spec.ts`

**Interfaces:**
- Consumes: the block `[data-card-feedback]` inside `article[data-npc="<id>"]`.

- [ ] **Step 1: Write the scenarios**

`e2e/card-feedback.spec.ts`:

```ts
// ABOUTME: The link from a mob's card to the tip form, on the production build: its address names the form, the dungeon and the mob.
// ABOUTME: The link is read and never followed: GitHub answers a reader with no session by its sign-in page.

import { expect, test, type Page } from '@playwright/test'

const SLUG = 'altar-of-fangs'
/** Ritual Chieftain, a written card. */
const CHIEFTAIN = 270306

/** The link of the mob's full card: the compact card of the same mob, in a list, has none. */
const proposal = (page: Page) => page.locator(`article[data-npc="${CHIEFTAIN}"] [data-card-feedback] a`).first()

const formOf = async (page: Page) => new URL((await proposal(page).getAttribute('href'))!)

test('a mob’s card links to the tip form, filled for that mob', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/codex/mob/${CHIEFTAIN}`)
  await expect(proposal(page)).toHaveText('Propose a tip or a correction')
  await expect(proposal(page)).toHaveAttribute('target', '_blank')

  const url = await formOf(page)
  expect(`${url.origin}${url.pathname}`).toBe('https://github.com/Dudesons/keystone-codex/issues/new')
  expect(url.searchParams.get('template')).toBe('tip.yml')
  expect(url.searchParams.get('dungeon')).toBe('Altar of Fangs (altar-of-fangs)')
  expect(url.searchParams.get('mob')).toBe('Ritual Chieftain (270306)')
})

test.describe('a French reader', () => {
  // The app picks its language from navigator.languages, which the context's locale sets.
  test.use({ locale: 'fr-FR' })

  test('sends the names they see, with the slug and the id that do not change', async ({ page }) => {
    await page.goto(`./#/d/${SLUG}/codex/mob/${CHIEFTAIN}`)
    await expect(proposal(page)).toHaveText('Proposer une astuce ou une correction')

    const url = await formOf(page)
    expect(url.searchParams.get('dungeon')).toBe('Autel des crochets (altar-of-fangs)')
    expect(url.searchParams.get('mob')).toBe('Chef du rituel (270306)')
  })
})
```

The repository's address is typed here on purpose: `e2e/` imports nothing from `src/`, and this is the one place a wrong constant would be caught from outside.

- [ ] **Step 2: Run them**

```bash
npm run test:e2e -- e2e/card-feedback.spec.ts > <scratchpad>/e2e-card-feedback.txt 2>&1
```

Expected: 2 passed. The code is already there, so these pass at their first run; to see one fail for the right reason, change `'tip.yml'` to `'tips.yml'` in the scenario, run it, read the failure, and put it back before committing.

- [ ] **Step 3: Commit**

```bash
git add e2e/card-feedback.spec.ts
git commit -m "Read a card's tip link in a real browser" -m "The unit and component tests build the address from the module that writes it. This reads it from the production build, with the repository's address typed here, in English and in French." -m "Part of #140."
```

---

### Task 4: Document it, verify the whole branch, and stop

**Files:**
- Modify: `CONTRIBUTING.md`, `CONTRIBUTING.fr.md`, `README.md`

- [ ] **Step 1: Say the link exists, in both guides**

`CONTRIBUTING.md`, section `## Where to ask` — after the paragraph that ends `it is unclear enough to fix.`, add a blank line and:

```markdown
A tip or a correction does not have to be a pull request. Every card on the site ends with a
link, *Propose a tip or a correction*, which opens an issue form with the dungeon and the mob
already filled in: write what you know, and a maintainer carries it into the card.
```

`CONTRIBUTING.fr.md`, section `## Où poser une question` — after the paragraph that ends `elle l'est assez pour être corrigée.`, add a blank line and:

```markdown
Une astuce ou une correction n'a pas à être une pull request. Chaque fiche du site se termine par
un lien, *Proposer une astuce ou une correction*, qui ouvre un formulaire d'issue où le donjon et
le mob sont déjà remplis : écrivez ce que vous savez, et un mainteneur le reporte dans la fiche.
```

- [ ] **Step 2: Say it in the README**

`README.md`, section `## Editing the codex` — after the paragraph that begins `**Writing your first card?**`, add a blank line and:

```markdown
A reader of the site does not have to go that far: every card shown in full ends with a link to
an issue form, filled with its dungeon and its mob, where a tip or a correction is one sentence.
A card nobody has written says so, and links to the guide as well.
```

- [ ] **Step 3: Commit the three together**

```bash
git add CONTRIBUTING.md CONTRIBUTING.fr.md README.md
git commit -m "Tell contributors each card links to a tip form" -m "The guides described the browser path and the issue forms, and nothing said a reader can start from the card itself." -m "Part of #140."
```

- [ ] **Step 4: Types**

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 5: The whole Vitest suite, verbose**

```bash
npx vitest run --reporter=verbose > <scratchpad>/vitest-card-feedback.txt 2>&1
```

Expected: every test passed, with one test file more than `main` has (`repository.test.ts`) — 118 if `main` still has 117. Then search the output for `stderr |` and `stdout |` at the start of a line: none may come from this branch's tests. The testing skill lists the lines that are known and not yours.

- [ ] **Step 6: The whole end-to-end suite**

```bash
npm run test:e2e > <scratchpad>/e2e-card-feedback-full.txt 2>&1
```

Expected: two scenarios more than `main` has, all passed — 135 passed and 1 skipped (`seasons.spec.ts`, the documented skip) if `main` still has 133 and 1. No `flaky`, no `failed`, no `[WebServer]` line. Every full card is one line taller than before: a layout scenario that fails is this branch's to explain, not to loosen.

- [ ] **Step 7: Report, and stop**

Report: the commits made, the three results above with the numbers you measured, every departure from this plan with its reason, and what was left unverified — at the least, that no test opened the form on GitHub, and that the `tip` label does not exist. Do not push, do not open a pull request, do not edit the testing skill, do not create the label.

---

## Where this plan was wrong

The tasks above are kept as they were written. The implementation departed from them on these points, and the code is right:

- **"Every card on the site ends with a link" is false.** The plan wrote it for both guides. A compact card, in a list, carries no link: the guides say "every card shown in full", as the README's paragraph already did.
- **The plan left the tip recipe out.** The design asked for the mention there; the plan put it under "Where to ask" only. Both guides now say it in the recipe too, with a pointer to that section.
- **`repository.ts` stated what nobody established.** Its comment said GitHub "says nothing when an id matches no field". No documentation read for the design says so and nobody tried it; the comment now says what the test checks. It also called the module "the only file that names the repository", which a search disproves — `SiteFooter.test.tsx` and `e2e/card-feedback.spec.ts` type the address on purpose. It is the only place the app names it.
- **The underline the plan gave the links could not be seen.** `decoration-ink-600` on the card's ground has a contrast of 1.84:1, computed by the implementing session, and on an unwritten card the underline is all that tells a link from the sentence beside it. The links take the text's own colour for their underline.
- **The scenario's `.first()` hid what it should catch.** A written card holds one link; without `.first()` the locator is strict, and a second link fails it.
- **Nothing read the guide link's `rel`.** The test of the unwritten card does now.

## For the session that wrote this plan, after it has verified the branch

Not for the implementing session.

`.claude/skills/testing/SKILL.md`:

1. Unit row: add `` `repository` `` to the list of `src/lib/` modules, saying its test reads the real `tip.yml` and the real guides.
2. Integration row: say that `MobCard.test.tsx` covers the link to the tip form on a written card, an unwritten one, in French and in compact.
3. End-to-end row: add the link from a mob's card to the tip form, read and not followed, in English and in French.
4. The list of spec files: add `` `e2e/card-feedback.spec.ts` `` in its alphabetical place.

Look at the card in a browser, in both languages and at a phone's width, written and unwritten, in the codex and in the Route tab's mob column.

With the maintainer's go-ahead, in this order: create the `tip` label; push; open the pull request, title `Link each card to a form for a tip or a correction`, body ending with `Closes #140`.

After the deploy, the maintainer clicks the link on one card, signed in to GitHub, and checks the form opens with both fields filled: no test can show it.
