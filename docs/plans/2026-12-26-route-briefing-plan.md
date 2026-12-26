# A route's briefing page — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/d/<slug>/route/briefing` lists, pull by pull, what the cards say about every mob of the
route that is open, and the route panel copies a link that brings a group to it.

**Architecture:** a pure module, `src/lib/routeBriefing.ts`, derives one entry per pull from the
route, the dungeon's data and the cards; it shares `pullMobs` with the route panel and `highlightMob`
with the Overview's derivation. A `RouteBriefing` component draws it with the Overview's `MobTable`,
in the map's place on the route page: `DungeonPage` takes a view, `'map' | 'briefing'`, beside its
mode, and one more address in `App.tsx` names it. The route panel takes the same view for its
heading's link and its link button.

**Tech Stack:** React 19, react-router, TypeScript, Vitest 4 (`app` project, node and jsdom),
Testing Library, Playwright.

**Spec:** [`docs/plans/2026-12-26-route-briefing-design.md`](2026-12-26-route-briefing-design.md).
Read it before any task: its *Decisions* are settled, and its *Not changed* list is the scope. No
text copy of the briefing, no change to a pull's own briefing in the panel, no read-only route.

## Global Constraints

- **Where.** Branch `route-briefing`, which holds the design and this plan. Never commit to `main`.
- **Machine note.** The Bash tool's PATH lacks `node` and `npm`: prefix a command with
  `export PATH="/c/Program Files/nodejs:$PATH";`, and a `gh` command with
  `export PATH="/c/Program Files/GitHub CLI:$PATH";`. The steps below give the plain form. A hook
  rewrites shell commands through `rtk`, which can shorten output: `rtk proxy <command>` gives it
  raw. `rm` is denied: use the Write tool, or `node -e "require('fs').unlinkSync('<file>')"`. Never
  pass a `gh` body through a heredoc: write it to a file and use `--body-file`.
- **TDD for every task:** failing test, see it fail, minimal code, see it pass, commit. Unit,
  component and end-to-end tests are all required by `AGENTS.md`; the design's *Testing* section
  lists them, and each is in a task below.
- **Real data.** Tests use real data and real exports (`src/lib/mdt/__fixtures__/real-export.txt`,
  the committed dungeon data), never mocks of the logic under test. Read
  `.claude/skills/testing/SKILL.md` before the first test. Test output must be pristine: check with
  `--reporter=verbose` before calling a task green, since the default reporter hides what a passing
  test prints.
- **Files and comments.** Every code file starts with two `// ABOUTME: ` lines. Comments are
  evergreen: no "new", no reference to this change. Never remove an existing comment unless it has
  become false; update it instead. English everywhere except the French dictionary.
- **Strings.** Every UI string goes in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`. `fr.ts`
  is typed against `en.ts`, so `npm run typecheck` fails on a key one of them lacks.
- **Invariants.** "How a mob is shown follows its card's `rank`": rank comes from `getIndicators`,
  never from `enemy.isBoss`. "A mob with no `.md` entry still renders." "Nothing under `content/`
  ever reaches an MDT string": the link carries the string a route link carries.
- **Refactors.** A refactor changes structure, not behaviour. The two extractions (`pullMobs` out of
  `RoutePanel.tsx:285`, `highlightMob` out of `getHighlights` in `src/lib/highlights.ts:237-262`)
  each have their own task, run against the existing tests before and after, with no behaviour
  change in the same commit.
- **Commits.** Imperative subject with no `feat:` / `fix:` prefix; the body says why. Stage files by
  name (never `git add -u` or `-A`). Never `--no-verify`. End every message with
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. The pull request's body, not a
  commit, carries `Closes #137`.
- **Typecheck covers the tests.** `tsconfig.json` includes `src` and `e2e` with `noUnusedLocals`:
  an import or a constant a test file does not use yet fails `npm run typecheck`. Each task's test
  code imports only what that task uses.

## What the code settles

The design was read against `main` at `13065c2`. Its first version left six points open or stated
them differently from the code; it was amended in the commit that holds this plan, and now says
what this list says. Each task below follows it.

1. **`pullMobs` keeps the panel's order.** The design's comment says "in the order their clones
   appear". The panel's grouping sorts by forces, heaviest first (`RoutePanel.tsx:295`), and a test
   pins it (`RoutePanel.test.tsx:784`). An extraction changes no behaviour, so `pullMobs` keeps the
   sort. `routeBriefing` sorts again anyway.
2. **"A route with no pull" means "no pull holds a mob".** A route always has a pull: the document
   gives an empty one to a route that holds none (`src/lib/mdt/useRouteDoc.ts:450`). The page shows
   its one sentence when no pull holds a mob, the test `DungeonPage.tsx:372` and `RoutePanel.tsx:276`
   already call `hasRoute`. Once one pull holds a mob, every pull has a block, the empty ones with
   the panel's "empty" word.
3. **The docking test is `src/lib/docking.test.tsx`,** not `.ts`.
4. **The panel gains a `Link`, so its tests gain a router.** `RoutePanel.test.tsx` mounts the panel
   with no router today. Task 7 wraps every render the way `CodexPanel.test.tsx:19-25` does.
5. **No committed mob lacks a card.** Every loadable dungeon was checked. "A mob with no card" is
   tested with an enemy of the real type added to a copy of the real dungeon, as
   `MobCard.test.tsx:66` and `src/test/listedTwice.ts` do.
6. **Narrow screens.** The design says what the switch bar offers. It does not say what is in front
   after the panel's link is followed, or after a briefing link's route is loaded: on a phone the
   route panel would stay over the page the reader asked for. Tasks 8 and 9 bring that page to the
   front. Task 8 also drops the drawing tool on the briefing, so that Delete cannot remove an object
   selected on a map nobody is looking at.

Two choices of this plan, for the same reader: the briefing scrolls when another pull **becomes**
current, not on arrival and not when a peer's edit moves the current pull down the list (it follows
the pull's id); and an unrated card reads `threat: null`, not `undefined`, so tests assert "no
rating" with `toBeFalsy()`.

## File map

| File | Change |
| --- | --- |
| `src/lib/routeBriefing.ts` | New: `pullMobs`, `routeBriefing`, `BriefingMob`, `PullBriefing` |
| `src/lib/highlights.ts` | New exports `highlightMob` and `byThreatThenName`; `getHighlights` calls both |
| `src/components/highlights/MobTable.tsx` | A count, the `BOSS` mark, `trapsOpen`, rows keyed by `mdtIdx` |
| `src/components/route/RouteBriefing.tsx` | New: the top lines and one block per pull |
| `src/lib/docking.ts`, `src/components/ViewSwitch.tsx` | `RouteView`; the briefing has no left column; the middle view's name |
| `src/components/route/RoutePanel.tsx` | Calls `pullMobs`; takes the view; the heading's link; `briefingLink`; the link button |
| `src/routes/DungeonPage.tsx`, `src/App.tsx` | The view, the address, what is in front, `routeLoaded` |
| `src/lib/i18n/en.ts`, `fr.ts` | Four strings |
| `src/lib/routeBriefing.test.ts`, `highlights.test.ts`, `docking.test.tsx` | Unit tests |
| `MobTable.test.tsx`, `RouteBriefing.test.tsx`, `ViewSwitch.test.tsx`, `RoutePanel.test.tsx`, `DungeonPage.test.tsx` | Component tests |
| `e2e/briefing.spec.ts` | New: three end-to-end scenarios |
| `README.md`, `.claude/skills/testing/SKILL.md` | What the route tab offers; what the suites cover |

---

### Task 1: Extract a pull's mobs into `routeBriefing.ts`

**Files:**
- Create: `src/lib/routeBriefing.ts`
- Create: `src/lib/routeBriefing.test.ts`
- Modify: `src/components/route/RoutePanel.tsx` (imports, lines 4-6 and 16; the `pullMobs` memo,
  lines 284-297; its one reader, line 640)

**Interfaces:**
- Produces: `pullMobs(pull: Pull, lookup: DungeonLookup): { enemy: Enemy; n: number }[]`, the
  distinct MDT enemy entries of a pull with their unit count, heaviest in forces first. A clone the
  data does not know is skipped.

- [ ] **Step 1: Run the panel's tests as they stand**

Run: `npx vitest run --project app src/components/route/RoutePanel.test.tsx`
Expected: PASS, 152 tests. This is the behaviour the extraction must leave alone.

- [ ] **Step 2: Write the failing tests**

Create `src/lib/routeBriefing.test.ts`:

```ts
// ABOUTME: Tests a route's briefing on a route MDT exported, against the real dungeon data and cards.
// ABOUTME: Landmarks are pulls of that export; only a mob with no card is built by hand.

import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup } from './data'
import { luaToRoute, nextColor } from './mdt/route'
import { decodeMdtString } from './mdt/string'
import { pullMobs } from './routeBriefing'

/**
 * `real-export.txt` is a route of Altar of Fangs, fifteen pulls long. Its landmarks:
 *
 * - Pull 1 holds five mobs: Primal Serpent ×3 and Ritual Chieftain ×1 (`high`), Ravenous Descendant
 *   ×9 and Twinfang Harrower ×1 (`medium`), Venom Leech ×3 (`low`).
 * - Pull 6 names two High Evolutionists, and one of the two clones is not in the dungeon's data.
 */
const SLUG = 'altar-of-fangs'
const HIGH_EVOLUTIONIST = 261557

const exported = fs.readFileSync(path.join(__dirname, 'mdt', '__fixtures__', 'real-export.txt'), 'utf8').trim()
const route = luaToRoute(decodeMdtString(exported).table)

beforeAll(() => loadDungeon(SLUG, 'en'))

const lookup = () => getLookup(SLUG)!

describe('pullMobs', () => {
  it('counts the units of each mob of a pull', () => {
    const counted = pullMobs(route.pulls[0], lookup()).map(({ enemy, n }) => [enemy.name, n] as const)
    expect(new Map(counted)).toEqual(
      new Map([
        ['Primal Serpent', 3],
        ['Ravenous Descendant', 9],
        ['Twinfang Harrower', 1],
        ['Ritual Chieftain', 1],
        ['Venom Leech', 3],
      ]),
    )
  })

  it('puts the mob worth the most forces in the pull first', () => {
    const forces = pullMobs(route.pulls[0], lookup()).map(({ enemy, n }) => enemy.count * n)
    expect(forces).toEqual([...forces].sort((a, b) => b - a))
  })

  it('skips a clone the dungeon’s data does not know', () => {
    const evolutionist = lookup().enemyById.get(HIGH_EVOLUTIONIST)!
    const named = route.pulls[5].clones.filter((ref) => ref.enemyIdx === evolutionist.mdtIdx)
    expect(named).toHaveLength(2)
    const counted = pullMobs(route.pulls[5], lookup()).find(({ enemy }) => enemy === evolutionist)!
    expect(counted.n).toBe(1)
  })

  it('gives an empty pull no mob', () => {
    expect(pullMobs({ color: nextColor(0), clones: [] }, lookup())).toEqual([])
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run --project app src/lib/routeBriefing.test.ts`
Expected: FAIL, the module `./routeBriefing` cannot be resolved.

- [ ] **Step 4: Move the grouping into the module**

Create `src/lib/routeBriefing.ts`. The body of `pullMobs` is the body of the panel's memo, moved
without a change:

```ts
// ABOUTME: A route read pull by pull: the distinct mobs of a pull with their unit count.
// ABOUTME: Pure derivation over the route and the dungeon's data, no React.

import { cloneKey, type DungeonLookup } from './data'
import type { Pull } from './mdt/route'
import type { Enemy } from './types'

/**
 * Distinct mobs of a pull with their unit count, the entry worth the most forces in the pull first.
 *
 * A mob here is an MDT enemy entry, not an npc id: MDT lists an npc id several times when its units
 * cast different spells, and each entry counts on its own. A clone the dungeon's data does not know
 * is skipped: a route written for another release of MDT can name one.
 */
export function pullMobs(pull: Pull, lookup: DungeonLookup): { enemy: Enemy; n: number }[] {
  const counts = new Map<Enemy, { enemy: Enemy; n: number }>()
  for (const ref of pull.clones) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (!entry) continue
    const hit = counts.get(entry.enemy)
    if (hit) hit.n++
    else counts.set(entry.enemy, { enemy: entry.enemy, n: 1 })
  }
  return [...counts.values()].sort((a, b) => b.enemy.count * b.n - a.enemy.count * a.n)
}
```

- [ ] **Step 5: Make the panel call it**

In `src/components/route/RoutePanel.tsx`, replace:

```ts
import { cloneKey, dungeonName, getNpcLabel } from '../../lib/data'
```

with (`cloneKey` has no other reader in this file):

```ts
import { dungeonName, getNpcLabel } from '../../lib/data'
```

After the line `import { clickPull, currentOf, openMenuOn, pullAfterDelete, pullAfterMerge } from '../../lib/pullSelection'`, add:

```ts
import { pullMobs } from '../../lib/routeBriefing'
```

Replace the memo:

```ts
  /** Distinct mobs in a pull, with their unit count. */
  const pullMobs = useMemo(() => {
    return route.pulls.map((pull) => {
      const counts = new Map<Enemy, { enemy: Enemy; n: number }>()
      for (const ref of pull.clones) {
        const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
        if (!entry) continue
        const hit = counts.get(entry.enemy)
        if (hit) hit.n++
        else counts.set(entry.enemy, { enemy: entry.enemy, n: 1 })
      }
      return [...counts.values()].sort((a, b) => b.enemy.count * b.n - a.enemy.count * a.n)
    })
  }, [route.pulls, lookup])
```

with:

```ts
  /** Distinct mobs in a pull, with their unit count. */
  const mobsByPull = useMemo(() => route.pulls.map((pull) => pullMobs(pull, lookup)), [route.pulls, lookup])
```

and, in the pull list, replace `const mobs = pullMobs[i]` with `const mobs = mobsByPull[i]`. The
`Enemy` import stays: `PullMobLine` reads it.

- [ ] **Step 6: Run the tests and the typecheck**

Run: `npx vitest run --project app src/lib/routeBriefing.test.ts src/components/route/RoutePanel.test.tsx`
Expected: PASS, 4 and 152 tests: every panel test that passed in Step 1 passes unchanged.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add src/lib/routeBriefing.ts src/lib/routeBriefing.test.ts src/components/route/RoutePanel.tsx
git commit -m "Move the grouping of a pull's mobs out of the route panel

The route's briefing page lists a pull's mobs with their unit counts,
as the panel's rows do. One function now holds the grouping, so the two
cannot disagree on what a pull holds. The panel's behaviour is unchanged.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 2: Extract a mob's row out of `getHighlights`

**Files:**
- Modify: `src/lib/highlights.ts` (the `trapHtml` comment, lines 50-52; after `rankOf`, line 117;
  before `EMPTY`, line 187; `getHighlights`, lines 215-275)
- Test: `src/lib/highlights.test.ts` (the import on line 5; two describes at the end of the file)

**Interfaces:**
- Produces: `highlightMob(slug: string, enemy: Enemy, locale: Locale): HighlightMob`, the object
  `getHighlights` builds for a boss and for a shortlisted mob, for any enemy.
- Produces: `byThreatThenName(locale: Locale)`, a comparator over `{ threat, name }`: most dangerous
  first, an unrated mob last, then by name as the locale sorts it.

- [ ] **Step 1: Run the Overview's tests as they stand**

Run: `npx vitest run --project app src/lib/highlights.test.ts src/components/highlights src/routes/HighlightsPage.test.tsx`
Expected: PASS. `highlights.test.ts` holds 32 tests.

- [ ] **Step 2: Write the failing tests**

In `src/lib/highlights.test.ts`, replace the import on line 5:

```ts
import { chipsOf, getHighlights, orderBosses, type HighlightMob } from './highlights'
```

with:

```ts
import { byThreatThenName, chipsOf, getHighlights, highlightMob, orderBosses, type HighlightMob } from './highlights'
```

and append to the file:

```ts

describe('highlightMob', () => {
  const enemy = (slug: string, npcId: number) => getLookup(slug)!.enemyById.get(npcId)!

  it('is the row getHighlights gives a shortlisted mob', () => {
    const row = getHighlights(ALTAR).mobs.find((m) => m.npcId === TWINFANG)!
    expect(highlightMob(ALTAR, enemy(ALTAR, TWINFANG), 'en')).toEqual(row)
  })

  it('is the card getHighlights gives a boss', () => {
    const bosses = getHighlights(ALTAR).bosses
    expect(bosses.length).toBeGreaterThan(0)
    for (const boss of bosses) expect(highlightMob(ALTAR, enemy(ALTAR, boss.npcId), 'en')).toEqual(boss)
  })

  it('gives a row to a mob the shortlist leaves out, with its trap', () => {
    // Unleashed Imp is `threat: low`: the Overview gives it no row and lists its trap apart.
    expect(getHighlights(MURDER_ROW).mobs.some((m) => m.npcId === UNLEASHED_IMP)).toBe(false)
    const row = highlightMob(MURDER_ROW, enemy(MURDER_ROW, UNLEASHED_IMP), 'en')
    expect(row.threat).toBe('low')
    expect(row.trapHtml).toBe(getHighlights(MURDER_ROW).traps.find((t) => t.npcId === UNLEASHED_IMP)!.html)
  })

  it('names the mob in the reader’s language', () => {
    expect(highlightMob(ALTAR, enemy(ALTAR, TWINFANG), 'fr').name).toBe('Persécuteur crochet-double')
  })

  it('takes the rank from the card, not from MDT’s flag', () => {
    // MDT flags Echo of Nalorakk a boss; its card ranks it a miniboss.
    const echo = enemy('den-of-nalorakk', 247301)
    expect(echo.isBoss).toBe(true)
    expect(highlightMob('den-of-nalorakk', echo, 'en').rank).toBe('miniboss')
  })
})

describe('byThreatThenName', () => {
  it('is the order of the Overview’s table, in each language', () => {
    for (const locale of ['en', 'fr'] as const) {
      const rows = getHighlights(ALTAR, locale).mobs
      expect([...rows].reverse().sort(byThreatThenName(locale))).toEqual(rows)
    }
  })

  it('puts a mob no card rates after a harmless one', () => {
    // Venom Leech is `threat: low`; Ritual Snake's card leaves its threat empty.
    const leech = highlightMob(ALTAR, getLookup(ALTAR)!.enemyById.get(261550)!, 'en')
    const snake = highlightMob(ALTAR, getLookup(ALTAR)!.enemyById.get(268358)!, 'en')
    expect(leech.threat).toBe('low')
    expect(snake.threat).toBeFalsy()
    expect(byThreatThenName('en')(leech, snake)).toBeLessThan(0)
    expect(byThreatThenName('en')(snake, leech)).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run --project app src/lib/highlights.test.ts -t "highlightMob|byThreatThenName"`
Expected: the seven new tests FAIL, `highlightMob is not a function` or `byThreatThenName is not a
function`.

- [ ] **Step 4: Extract the row and the order**

In `src/lib/highlights.ts`, replace the comment on `trapHtml`, which the extraction makes false
(the row is now filled for any mob):

```ts
  /** The `trap:` sentence as inline HTML. Filled for bosses and shortlisted mobs, whose card
   *  or row shows it. */
  trapHtml?: string
```

with:

```ts
  /** The `trap:` sentence as inline HTML, absent when the card holds none. */
  trapHtml?: string
```

After the line `const rankOf = (threat?: Threat) => (threat ? THREAT_RANK[threat] : 4)`, add:

```ts

/**
 * The order of the briefing's rows: most dangerous first, then by name as `locale` sorts it. Shared
 * by the Overview's table and a route's briefing, so a mob sits in the same place on both.
 */
export const byThreatThenName =
  (locale: Locale) =>
  (a: Pick<HighlightMob, 'threat' | 'name'>, b: Pick<HighlightMob, 'threat' | 'name'>): number =>
    rankOf(a.threat) - rankOf(b.threat) || a.name.localeCompare(b.name, locale)
```

Before the line `const EMPTY: DungeonHighlights = { mobs: [], traps: [], bosses: [], tips: [] }`,
add:

```ts
/**
 * What the cards say about one MDT enemy entry, as a row shows it: its name in the reader's
 * language, its threat, role and rank, its trap sentence and its `prio: 1` chips.
 *
 * Whether the mob earns a row is not decided here: `getHighlights` keeps a shortlist, and a route's
 * briefing lists every mob of a pull. A mob with no card still gives a row, with its MDT name, the
 * rank MDT flags and no chip.
 */
export function highlightMob(slug: string, enemy: Enemy, locale: Locale): HighlightMob {
  const content = getMobContent(slug, enemy.id, locale)
  return {
    npcId: enemy.id,
    // Wowhead localizes creature names; MDT only has English. Every other view goes through
    // getNpcLabel, so a briefing naming its mobs in English beside a French codex would be the
    // one place the two disagree. The alphabetical tie-break sorts on this name, which is why
    // it is resolved here rather than in the components.
    name: getNpcLabel(enemy, locale).name,
    displayId: enemy.displayId,
    threat: content?.threat,
    role: content?.role,
    rank: getIndicators(slug, enemy, locale).rank,
    trapHtml: inlineMarkdown(content?.trap) || undefined,
    spells: chipsOf(slug, enemy, locale),
  }
}

```

In `getHighlights`, replace:

```ts
    const content = getMobContent(slug, enemy.id, locale)
    const spells = chipsOf(slug, enemy, locale)
    // Wowhead localizes creature names; MDT only has English. Every other view goes through
    // getNpcLabel, so a briefing naming its mobs in English beside a French codex would be the
    // one place the two disagree. The alphabetical tie-break below sorts on this name, which is
    // why it is resolved here rather than in the components.
    const { name } = getNpcLabel(enemy, locale)
    const { rank } = getIndicators(slug, enemy, locale)
```

with (the comment moved into `highlightMob`, above):

```ts
    const content = getMobContent(slug, enemy.id, locale)
    const mob = highlightMob(slug, enemy, locale)
    const { name, rank, spells } = mob
```

Replace:

```ts
      bosses.push({
        npcId: enemy.id,
        name,
        displayId: enemy.displayId,
        threat: content?.threat,
        role: content?.role,
        rank,
        trapHtml: inlineMarkdown(content?.trap) || undefined,
        spells,
      })
      continue
```

with:

```ts
      bosses.push(mob)
      continue
```

Replace:

```ts
    if (hasRow) {
      mobs.push({
        npcId: enemy.id,
        name,
        displayId: enemy.displayId,
        threat: content?.threat,
        role: content?.role,
        rank,
        trapHtml: inlineMarkdown(content?.trap) || undefined,
        spells,
      })
    }
```

with:

```ts
    if (hasRow) mobs.push(mob)
```

Replace:

```ts
  mobs.sort((a, b) => rankOf(a.threat) - rankOf(b.threat) || a.name.localeCompare(b.name, locale))
```

with:

```ts
  mobs.sort(byThreatThenName(locale))
```

The `traps` and `tips` sorts stay as they are: they sort on `mobName`. `content`, `name`, `rank` and
`spells` keep their other readers in the loop (the tips, `earnsARow`, the trap list).

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run --project app src/lib/highlights.test.ts src/components/highlights src/routes/HighlightsPage.test.tsx`
Expected: PASS: the 32 tests of Step 1 unchanged and the seven new ones, 39 in `highlights.test.ts`.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/highlights.ts src/lib/highlights.test.ts
git commit -m "Build a mob's briefing row in one place

getHighlights built the same object twice, for a boss and for a
shortlisted mob. A route's briefing needs it for every mob of a pull,
shortlisted or not, in the Overview's order. The shortlist rule stays
in getHighlights, which gives what it gave.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 3: Derive a route's briefing

**Files:**
- Modify: `src/lib/routeBriefing.ts`
- Test: `src/lib/routeBriefing.test.ts`
- Modify: `.claude/skills/testing/SKILL.md` (the Unit row of the coverage table, line 36)

**Interfaces:**
- Consumes: `pullMobs` (Task 1); `highlightMob`, `byThreatThenName`, `HighlightMob` (Task 2).
- Produces:

```ts
interface BriefingMob extends HighlightMob { n: number; mdtIdx: number }
interface PullBriefing { index: number; color: string; mobs: BriefingMob[] }
routeBriefing(route: Route, slug: string, lookup: DungeonLookup, locale: Locale): PullBriefing[]
```

  One entry per pull in route order, an empty pull included. `color` is the pull's colour as CSS
  (`#ff3eff`). `mobs` holds every mob of the pull: bosses first, then by threat, then by name in
  `locale`, then by `mdtIdx`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/routeBriefing.test.ts`, replace everything from the first `import` down to and
including the line `const lookup = () => getLookup(SLUG)!` with:

```ts
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup, registerDungeon } from './data'
import { luaToRoute, nextColor, type Route } from './mdt/route'
import { decodeMdtString } from './mdt/string'
import { pullMobs, routeBriefing } from './routeBriefing'
import type { Enemy } from './types'

/**
 * `real-export.txt` is a route of Altar of Fangs, fifteen pulls long. Its landmarks:
 *
 * - Pull 1 holds five mobs: Primal Serpent ×3 and Ritual Chieftain ×1 (`high`), Ravenous Descendant
 *   ×9 and Twinfang Harrower ×1 (`medium`), Venom Leech ×3 (`low`).
 * - Pull 6 names two High Evolutionists, and one of the two clones is not in the dungeon's data.
 *   Its Bloodletters are `low` and carry no `prio: 1` spell.
 * - Pull 9 holds a boss, The Writhing Coil, and two MDT entries both named Uncoiled Writhe.
 * - Pull 15 holds a boss, Zul'jan, and Ritual Snake, which no card rates.
 */
const SLUG = 'altar-of-fangs'
const NALORAKK = 'den-of-nalorakk'
const HIGH_EVOLUTIONIST = 261557

const exported = fs.readFileSync(path.join(__dirname, 'mdt', '__fixtures__', 'real-export.txt'), 'utf8').trim()
const route = luaToRoute(decodeMdtString(exported).table)

beforeAll(() =>
  Promise.all([SLUG, NALORAKK].flatMap((slug) => [loadDungeon(slug, 'en'), loadDungeon(slug, 'fr')])),
)

const lookup = () => getLookup(SLUG)!
const briefing = (locale: 'en' | 'fr' = 'en') => routeBriefing(route, SLUG, lookup(), locale)
const names = (pull: { mobs: { name: string }[] }) => pull.mobs.map((mob) => mob.name)
```

Leave the `pullMobs` describe as it is, and append:

```ts

describe('routeBriefing', () => {
  it('gives one entry per pull, in route order, with the pull’s colour', () => {
    const pulls = briefing()
    expect(pulls.map((pull) => pull.index)).toEqual(route.pulls.map((_, i) => i))
    expect(pulls[0].color).toBe('#ff3eff')
  })

  it('counts the units of each mob', () => {
    expect(briefing()[0].mobs.map((mob) => [mob.name, mob.n])).toEqual([
      ['Primal Serpent', 3],
      ['Ritual Chieftain', 1],
      ['Ravenous Descendant', 9],
      ['Twinfang Harrower', 1],
      ['Venom Leech', 3],
    ])
  })

  it('orders a pull by threat, then by name', () => {
    expect(briefing()[0].mobs.map((mob) => mob.threat)).toEqual(['high', 'high', 'medium', 'medium', 'low'])
  })

  it('lists a low mob, with its chips when it has a prio-1 spell and none when it has not', () => {
    const leech = briefing()[0].mobs.find((mob) => mob.name === 'Venom Leech')!
    expect(leech.threat).toBe('low')
    expect(leech.spells.length).toBeGreaterThan(0)

    const bloodletter = briefing()[5].mobs.find((mob) => mob.name === 'Bloodletter')!
    expect(bloodletter.threat).toBe('low')
    expect(bloodletter.n).toBe(5)
    expect(bloodletter.spells).toEqual([])
  })

  it('lists a mob no card rates, after the rated ones and after the boss', () => {
    const last = briefing()[14]
    expect(names(last)).toEqual(["Zul'jan", 'Ritual Snake'])
    expect(last.mobs.map((mob) => mob.rank)).toEqual(['boss', undefined])
    // A card that leaves `threat:` empty reads as null, and a missing key as undefined: neither is a rating.
    expect(last.mobs.every((mob) => !mob.threat)).toBe(true)
  })

  it('puts a boss first, whatever the threat of the mobs beside it', () => {
    const coil = briefing()[8]
    expect(coil.mobs[0].name).toBe('The Writhing Coil')
    expect(coil.mobs[0].rank).toBe('boss')
    expect(coil.mobs[0].trapHtml).toBeTruthy()
  })

  it('gives each MDT entry a row of its own, in MDT’s order when two share a name', () => {
    const writhes = briefing()[8].mobs.filter((mob) => mob.name === 'Uncoiled Writhe')
    expect(writhes).toHaveLength(2)
    expect(writhes[0].npcId).not.toBe(writhes[1].npcId)
    expect(writhes[0].mdtIdx).toBeLessThan(writhes[1].mdtIdx)
  })

  it('counts only the clones the data knows', () => {
    const evolutionist = briefing()[5].mobs.find((mob) => mob.npcId === HIGH_EVOLUTIONIST)!
    expect(evolutionist.n).toBe(1)
  })

  it('keeps an empty pull, with no mob', () => {
    const withEmpty: Route = { ...route, pulls: [...route.pulls, { color: nextColor(15), clones: [] }] }
    const pulls = routeBriefing(withEmpty, SLUG, lookup(), 'en')
    expect(pulls).toHaveLength(16)
    expect(pulls[15]).toEqual({ index: 15, color: `#${nextColor(15)}`, mobs: [] })
  })

  it('names the mobs in the reader’s language, and orders them by those names', () => {
    // "Chef du rituel" sorts before "Serpent primordial": the two `high` mobs swap places.
    expect(names(briefing('fr')[0])).toEqual([
      'Chef du rituel',
      'Serpent primordial',
      'Descendant vorace',
      'Persécuteur crochet-double',
      'Sangsue venimeuse',
    ])
  })

  it('takes a mob’s rank from its card, not from MDT’s flag', () => {
    // MDT flags both as bosses; the Echo's card ranks it a miniboss.
    const den = getLookup(NALORAKK)!
    const nalorakk = den.enemyById.get(246404)!
    const echo = den.enemyById.get(247301)!
    expect(echo.isBoss).toBe(true)
    const clones = [nalorakk, echo].map((e) => ({ enemyIdx: e.mdtIdx, cloneIdx: e.clones[0].mdtIdx }))
    const [pull] = routeBriefing(
      { ...route, slug: NALORAKK, mdtIndex: den.dungeon.mdtIndex, pulls: [{ color: nextColor(0), clones }] },
      NALORAKK,
      den,
      'en',
    )
    expect(pull.mobs.map((mob) => [mob.name, mob.rank])).toEqual([
      ['Nalorakk', 'boss'],
      ['Echo of Nalorakk', 'miniboss'],
    ])
  })

  it('lists a mob with no card, with its MDT name and no chip', () => {
    // Every mob of the committed dungeons has a card, so this one is added to a copy of the real dungeon.
    const cardless: Enemy = {
      mdtIdx: Math.max(...lookup().dungeon.enemies.map((e) => e.mdtIdx)) + 1,
      id: 888_137,
      name: 'Mob with no card',
      count: 4,
      health: 1000,
      level: 80,
      scale: 1,
      cc: [],
      spells: [{ id: 999_777 }],
      clones: [{ mdtIdx: 1, x: 0, y: 0, g: null, sublevel: 1 }],
    }
    registerDungeon({ ...lookup().dungeon, slug: 'with-a-cardless-mob', enemies: [...lookup().dungeon.enemies, cardless] })
    const [pull] = routeBriefing(
      { ...route, pulls: [{ color: nextColor(0), clones: [...route.pulls[0].clones, { enemyIdx: cardless.mdtIdx, cloneIdx: 1 }] }] },
      SLUG,
      getLookup('with-a-cardless-mob')!,
      'en',
    )
    expect(pull.mobs).toHaveLength(6)
    // Unrated, so last.
    expect(pull.mobs[5]).toEqual({
      npcId: 888_137,
      name: 'Mob with no card',
      displayId: undefined,
      threat: undefined,
      role: undefined,
      rank: undefined,
      trapHtml: undefined,
      spells: [],
      n: 1,
      mdtIdx: cardless.mdtIdx,
    })
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/lib/routeBriefing.test.ts`
Expected: the twelve `routeBriefing` tests FAIL, `routeBriefing is not a function`. The four
`pullMobs` tests PASS.

- [ ] **Step 3: Write the derivation**

Replace the whole of `src/lib/routeBriefing.ts` with (`pullMobs` and its comment are unchanged):

```ts
// ABOUTME: A route read pull by pull: each pull's distinct mobs with their unit count, and what
// ABOUTME: the cards say about each. Pure derivation, no React: the route's briefing page draws it.

import { cloneKey, type DungeonLookup } from './data'
import { byThreatThenName, highlightMob, type HighlightMob } from './highlights'
import type { Locale } from './i18n/locales'
import { toCssColor, type Pull, type Route } from './mdt/route'
import type { Enemy } from './types'

/**
 * Distinct mobs of a pull with their unit count, the entry worth the most forces in the pull first.
 *
 * A mob here is an MDT enemy entry, not an npc id: MDT lists an npc id several times when its units
 * cast different spells, and each entry counts on its own. A clone the dungeon's data does not know
 * is skipped: a route written for another release of MDT can name one.
 */
export function pullMobs(pull: Pull, lookup: DungeonLookup): { enemy: Enemy; n: number }[] {
  const counts = new Map<Enemy, { enemy: Enemy; n: number }>()
  for (const ref of pull.clones) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (!entry) continue
    const hit = counts.get(entry.enemy)
    if (hit) hit.n++
    else counts.set(entry.enemy, { enemy: entry.enemy, n: 1 })
  }
  return [...counts.values()].sort((a, b) => b.enemy.count * b.n - a.enemy.count * a.n)
}

/** A row of a pull's briefing: what the Overview's row holds, for one MDT enemy entry of the pull. */
export interface BriefingMob extends HighlightMob {
  /** How many units of this entry the pull holds. */
  n: number
  /** The MDT enemy entry, which tells apart two entries of one npc id. */
  mdtIdx: number
}

export interface PullBriefing {
  /** The pull's place in the route, from zero. */
  index: number
  /** The pull's colour, as CSS. */
  color: string
  /** Every mob of the pull: bosses first, then by threat, then by name in the reader's language. */
  mobs: BriefingMob[]
}

/**
 * A route's briefing: one entry per pull, in route order, an empty pull included.
 *
 * A pull is a census where the Overview is a shortlist: a `low` mob, an unrated one and a mob with
 * no `prio: 1` spell each have a row, and so has a mob with no card at all.
 */
export function routeBriefing(route: Route, slug: string, lookup: DungeonLookup, locale: Locale): PullBriefing[] {
  const bossesFirst = (mob: BriefingMob) => (mob.rank === 'boss' ? 0 : 1)
  return route.pulls.map((pull, index) => ({
    index,
    color: toCssColor(pull.color),
    mobs: pullMobs(pull, lookup)
      .map(({ enemy, n }) => ({ ...highlightMob(slug, enemy, locale), n, mdtIdx: enemy.mdtIdx }))
      .sort(
        (a, b) =>
          bossesFirst(a) - bossesFirst(b) ||
          byThreatThenName(locale)(a, b) ||
          // Two entries of one npc id share a threat and can share a name: MDT's order settles it.
          a.mdtIdx - b.mdtIdx,
      ),
  }))
}
```

- [ ] **Step 4: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/lib/routeBriefing.test.ts`
Expected: PASS, 16 tests, and nothing printed between them.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 5: Say what the unit suite covers**

In `.claude/skills/testing/SKILL.md`, in the Unit row of the coverage table, replace
`` `data`, `highlights`, `tips`, `` with `` `data`, `highlights`, `routeBriefing`, `tips`, ``.

- [ ] **Step 6: Commit**

```bash
git add src/lib/routeBriefing.ts src/lib/routeBriefing.test.ts .claude/skills/testing/SKILL.md
git commit -m "Derive a route's briefing, pull by pull

A pull is a census where the Overview is a shortlist: every mob of the
pull has a row, low, unrated or without a prio-1 spell, with its unit
count. The order is the Overview's, bosses first. A row is an MDT enemy
entry, as in the panel's list, and its rank is the card's.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 4: `MobTable` shows a count, a boss and open traps

**Files:**
- Modify: `src/components/highlights/MobTable.tsx`
- Test: `src/components/highlights/MobTable.test.tsx` (the imports, lines 5-12; a describe at the end)

**Interfaces:**
- Consumes: `routeBriefing` (Task 3), for the test's rows.
- Produces: `MobTable({ slug, mobs, trapsOpen? })`, with `mobs: TableMob[]` and
  `type TableMob = HighlightMob & { n?: number; mdtIdx?: number }` (exported). A row shows `n×`
  before the name when `n` is set, `BOSS` when `rank === 'boss'`, and its trap unfolded when
  `trapsOpen`. Rows are keyed by `mdtIdx ?? npcId`. The Overview passes none of these and never
  passes a boss, so its rendering is unchanged.

- [ ] **Step 1: Write the failing tests**

In `src/components/highlights/MobTable.test.tsx`, replace the imports:

```tsx
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MobTable from './MobTable'
import { loadDungeon } from '../../lib/codex'
import { getHighlights } from '../../lib/highlights'
import { KeyLevelProvider } from '../../lib/keyLevel'
import { renderEn, renderFr } from '../../test/render'
```

with:

```tsx
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MobTable from './MobTable'
import { loadDungeon } from '../../lib/codex'
import { getLookup, registerDungeon } from '../../lib/data'
import { getHighlights } from '../../lib/highlights'
import { KeyLevelProvider } from '../../lib/keyLevel'
import { luaToRoute, nextColor } from '../../lib/mdt/route'
import { decodeMdtString } from '../../lib/mdt/string'
import { routeBriefing } from '../../lib/routeBriefing'
import { listedTwice } from '../../test/listedTwice'
import { renderEn, renderFr } from '../../test/render'
```

and append to the file:

```tsx

/**
 * The rows a route's briefing gives the table: the pulls of the route MDT exported in
 * `real-export.txt`. Pull 1 holds five mobs, pull 6 Bloodletters with no `prio: 1` spell, pull 9 a boss.
 */
describe('MobTable, given the mobs of a pull', () => {
  const exported = fs
    .readFileSync(path.join(__dirname, '..', '..', 'lib', 'mdt', '__fixtures__', 'real-export.txt'), 'utf8')
    .trim()
  const route = luaToRoute(decodeMdtString(exported).table)
  const pulls = routeBriefing(route, SLUG, getLookup(SLUG)!, 'en')

  const mountPull = (index: number, trapsOpen?: boolean) =>
    renderEn(<MobTable slug={SLUG} mobs={pulls[index].mobs} trapsOpen={trapsOpen} />, { wrapper: MemoryRouter })

  it('shows how many units the pull holds, before the mob’s name', () => {
    const { container } = mountPull(0)
    const descendant = container.querySelector('[data-mob="261553"]')!
    expect(descendant.querySelector('[data-count]')!.textContent).toBe('9×')
    expect(descendant.textContent).toMatch(/^9×Ravenous Descendant/)
  })

  it('shows no count on the Overview, whose rows carry none', () => {
    const { container } = mount()
    expect(container.querySelector('[data-count]')).toBeNull()
  })

  it('marks a boss, on its own row alone', () => {
    const { container } = mountPull(8)
    const coil = container.querySelector<HTMLElement>('[data-mob="259446"]')!
    expect(within(coil).getByText('BOSS')).toBeDefined()
    expect(screen.getAllByText('BOSS')).toHaveLength(1)
  })

  it('marks no boss on the Overview, whose table holds none', () => {
    mount()
    expect(screen.queryByText('BOSS')).toBeNull()
  })

  it('gives a mob with no prio-1 spell a row with no chip', () => {
    const { container } = mountPull(5)
    const bloodletter = container.querySelector('[data-mob="261552"]')!
    expect(bloodletter.textContent).toContain('Bloodletter')
    expect(bloodletter.querySelector('a[href*="#spell-"]')).toBeNull()
  })

  it('opens every trap sentence when asked to', () => {
    const { container } = mountPull(0, true)
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.length).toBeGreaterThan(0)
    expect(traps.every((trap) => trap.open)).toBe(true)
  })

  it('still folds the trap sentences of a pull when not asked to open them', () => {
    const { container } = mountPull(0)
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.some((trap) => trap.open)).toBe(false)
  })

  it('gives each entry of an npc id MDT lists twice a row of its own', () => {
    const { dungeon, first, second } = listedTwice(getLookup(SLUG)!.dungeon)
    registerDungeon({ ...dungeon, slug: 'listed-twice' })
    const clones = [first, second].map((e) => ({ enemyIdx: e.mdtIdx, cloneIdx: e.clones[0].mdtIdx }))
    const [pull] = routeBriefing(
      { ...route, pulls: [{ color: nextColor(0), clones }] },
      SLUG,
      getLookup('listed-twice')!,
      'en',
    )
    // React reports two rows under one key on the console.
    const complaints = vi.spyOn(console, 'error')
    const { container } = renderEn(<MobTable slug={SLUG} mobs={pull.mobs} />, { wrapper: MemoryRouter })
    expect(container.querySelectorAll(`[data-mob="${first.id}"]`)).toHaveLength(2)
    expect(complaints).not.toHaveBeenCalled()
    complaints.mockRestore()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/highlights/MobTable.test.tsx`
Expected: four FAIL — the count (`[data-count]` is null), the boss (no `BOSS` in the row), the open
traps (`trap.open` is false) and the npc id listed twice (React's "two children with the same key"
reaches `console.error`, and prints). The other 19 PASS, the two "on the Overview" tests and the
folded-traps one among them: they pin what must not change.

- [ ] **Step 3: Write the three additions**

Replace the whole of `src/components/highlights/MobTable.tsx` with:

```tsx
// ABOUTME: One row per mob: its name, threat and optional trap disclosure on the left, its
// ABOUTME: prio-1 spells as chips on the right. A row is a mob, the unit a player thinks in.

import { Link } from 'react-router-dom'
import type { HighlightMob } from '../../lib/highlights'
import { portraitUrl } from '../../lib/data'
import { useI18n } from '../../lib/i18n/context'
import { ThreatBadge } from '../codex/Badges'
import SpellChip from './SpellChip'
import TrapText from './TrapText'

/**
 * A row's mob. The Overview's rows are npc ids, one each; a pull's rows are MDT enemy entries, which
 * carry how many units the pull holds and which entry of the npc id they are.
 */
export type TableMob = HighlightMob & { n?: number; mdtIdx?: number }

const RANK_MARK =
  'rounded border border-gold-500/40 bg-gold-500/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-gold-400'

export default function MobTable({
  slug,
  mobs,
  trapsOpen = false,
}: {
  slug: string
  mobs: TableMob[]
  /** Shows every trap sentence unfolded, for a page read from top to bottom. */
  trapsOpen?: boolean
}) {
  if (!mobs.length) return null

  return (
    <div className="overflow-hidden rounded-lg border border-ink-800">
      {mobs.map((mob) => (
        // MDT can list an npc id twice, and a pull can hold both entries.
        <MobRow key={mob.mdtIdx ?? mob.npcId} slug={slug} mob={mob} trapsOpen={trapsOpen} />
      ))}
    </div>
  )
}

function MobRow({ slug, mob, trapsOpen }: { slug: string; mob: TableMob; trapsOpen: boolean }) {
  const { t } = useI18n()

  return (
    <div
      data-mob={mob.npcId}
      className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-ink-800 px-3 py-2.5 last:border-b-0 hover:bg-ink-800/40"
    >
      <div className="flex min-w-[13rem] flex-col gap-1.5">
        <div className="flex items-center gap-2">
          {mob.displayId != null && (
            <img
              src={portraitUrl(mob.displayId)}
              alt=""
              loading="lazy"
              className="h-7 w-7 shrink-0 rounded-full border border-gold-500/40 object-cover"
            />
          )}
          {mob.n != null && (
            <span data-count className="text-xs text-ink-400 tabular-nums">
              {mob.n}×
            </span>
          )}
          <Link
            to={`/d/${slug}/codex/mob/${mob.npcId}`}
            className="text-sm font-semibold text-ink-100 hover:text-gold-400"
          >
            {mob.name}
          </Link>
          <ThreatBadge threat={mob.threat} />
          {mob.rank === 'boss' && <span className={RANK_MARK}>{t('mob.boss')}</span>}
          {mob.rank === 'miniboss' && <span className={RANK_MARK}>{t('mob.miniboss')}</span>}
        </div>
        {mob.trapHtml && (
          <details
            data-trap={mob.npcId}
            open={trapsOpen}
            className="group border-l-2 border-ink-700 pl-3 hover:border-gold-500"
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
              <span className="text-ink-500 transition-transform group-open:rotate-90">▸</span>
              <span className="text-xs font-semibold text-ink-100">{t('highlights.trap')}</span>
            </summary>
            <TrapText
              slug={slug}
              npcId={mob.npcId}
              html={mob.trapHtml}
              className="mt-0.5 pl-5 text-xs leading-relaxed text-ink-400"
            />
          </details>
        )}
      </div>
      <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
        {mob.spells.map((spell) => (
          <SpellChip key={spell.name} slug={slug} npcId={mob.npcId} spell={spell} variant="row" />
        ))}
      </div>
    </div>
  )
}
```

What changed against the file as it stands: the `TableMob` type and the `RANK_MARK` class string
(the miniboss mark's own, now shared with the boss mark), the `trapsOpen` prop passed down to
`open=`, the row key, the count's `<span>`, and the boss mark. Nothing else.

- [ ] **Step 4: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/components/highlights src/routes/HighlightsPage.test.tsx`
Expected: PASS, 23 tests in `MobTable.test.tsx`, and nothing printed between them.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add src/components/highlights/MobTable.tsx src/components/highlights/MobTable.test.tsx
git commit -m "Let the mob table show a pull's rows

A pull's row carries what the Overview's does not: how many units the
pull holds, a boss among its mobs, and a trap sentence read before a
key rather than looked up. An npc id MDT lists twice gives two rows in
a pull, so a row is keyed by its MDT entry. The Overview passes none of
these, and its table is unchanged.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 5: The briefing component

**Files:**
- Create: `src/components/route/RouteBriefing.tsx`
- Create: `src/components/route/RouteBriefing.test.tsx`
- Modify: `src/lib/i18n/en.ts` (after `'route.briefing'`, line 262), `src/lib/i18n/fr.ts` (after
  `'route.briefing'`, line 258)
- Modify: `.claude/skills/testing/SKILL.md` (the Integration row of the coverage table, line 37)

**Interfaces:**
- Consumes: `routeBriefing` (Task 3); `MobTable` with `trapsOpen` (Task 4); `routeStats`,
  `pullHealth`, `useKeystone`, `quotesDamage`, which exist.
- Produces: `RouteBriefing({ slug, lookup, route, current })`, a scrolling column whose root carries
  `data-testid="route-briefing"`. Each pull's block carries `data-pull-block="<index>"`, its forces
  `data-pull-forces`, its health `data-pull-health`. `current` is the current pull's index.
- Produces: the strings `briefing.toMap` and `briefing.noPulls`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/route/RouteBriefing.test.tsx`:

```tsx
// ABOUTME: Tests a route's briefing page on the route MDT exported: a block per pull with its numbers, every
// ABOUTME: mob listed with its trap open, the empty pull, the route with no mob, and the scroll to the current pull.

// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { loadDungeon } from '../../lib/codex'
import { getLookup } from '../../lib/data'
import { pullHealth } from '../../lib/health'
import { formatHealth, formatPercent } from '../../lib/i18n/format'
import { KeyLevelProvider } from '../../lib/keyLevel'
import { emptyRoute, luaToRoute, nextColor, routeStats, type Route } from '../../lib/mdt/route'
import { decodeMdtString } from '../../lib/mdt/string'
import { keyAt } from '../../test/keystone'
import { renderEn, renderFr } from '../../test/render'
import RouteBriefing from './RouteBriefing'

afterEach(cleanup)

beforeAll(() => {
  // jsdom does not implement scrollIntoView; the briefing calls it to follow the current pull.
  Element.prototype.scrollIntoView = () => {}
})

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await Promise.all([loadDungeon(SLUG, 'en'), loadDungeon(SLUG, 'fr')])
const lookup = getLookup(SLUG)!

/** The route MDT exported in `real-export.txt`: fifteen pulls of Altar of Fangs, named "weekly route". */
const exported = fs
  .readFileSync(path.join(__dirname, '..', '..', 'lib', 'mdt', '__fixtures__', 'real-export.txt'), 'utf8')
  .trim()
const route = luaToRoute(decodeMdtString(exported).table)

const briefingOf = (shown: Route, current = 0) => (
  <RouteBriefing slug={SLUG} lookup={lookup} route={shown} current={current} />
)
const mount = (shown: Route = route, current = 0) => renderEn(briefingOf(shown, current), { wrapper: MemoryRouter })
const blocks = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-pull-block]')]

/** Runs `act` and gives the elements it scrolled to, in place of the `beforeAll` no-op stub. */
function scrollsOf(act: () => void): Element[] {
  const scrolled: Element[] = []
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this as Element)
  }
  try {
    act()
  } finally {
    Element.prototype.scrollIntoView = original
  }
  return scrolled
}

describe('The top of the briefing', () => {
  it('names the route', () => {
    mount()
    expect(screen.getByRole('heading', { level: 2, name: 'weekly route' })).toBeDefined()
  })

  it('links back to the map', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Back to the map' }).getAttribute('href')).toBe(`/d/${SLUG}/route`)
  })

  it('says which key level the damage is given at', () => {
    renderEn(<KeyLevelProvider level={12}>{briefingOf(route)}</KeyLevelProvider>, { wrapper: MemoryRouter })
    expect(screen.getByText('Damage at +12, before armour and defensives')).toBeDefined()
  })
})

describe('A pull’s block', () => {
  it('draws one block per pull, in route order', () => {
    const { container } = mount()
    expect(blocks(container).map((block) => block.querySelector('h3 span')!.textContent)).toEqual(
      route.pulls.map((_, i) => `Pull ${i + 1}`),
    )
  })

  it('heads a pull with its number on its colour', () => {
    const { container } = mount()
    const number = within(blocks(container)[0]).getByText('Pull 1')
    // The export's first pull is `ff3eff`.
    expect(number.style.background).toBe('rgb(255, 62, 255)')
  })

  it('gives a pull’s forces, the share of the dungeon reached with it, and its health', () => {
    const { cumulative, required } = routeStats(route, lookup)
    const { container } = mount()
    const [first, second] = blocks(container)
    expect(first.querySelector('[data-pull-forces]')!.textContent).toBe(
      `+${cumulative[0]} · ${formatPercent('en', (cumulative[0] / required) * 100)}`,
    )
    // The forces are the pull's own; the share is the route's so far.
    expect(second.querySelector('[data-pull-forces]')!.textContent).toBe(
      `+${cumulative[1] - cumulative[0]} · ${formatPercent('en', (cumulative[1] / required) * 100)}`,
    )
    // With no provider the page's level is +10.
    expect(first.querySelector('[data-pull-health]')!.textContent).toBe(
      `${formatHealth('en', pullHealth(route.pulls[0].clones, lookup, keyAt(10)))} HP`,
    )
  })

  it('gives a pull’s health at the key level of the page', () => {
    const { container } = renderEn(<KeyLevelProvider level={15}>{briefingOf(route)}</KeyLevelProvider>, {
      wrapper: MemoryRouter,
    })
    expect(blocks(container)[0].querySelector('[data-pull-health]')!.textContent).toBe(
      `${formatHealth('en', pullHealth(route.pulls[0].clones, lookup, keyAt(15)))} HP`,
    )
  })

  it('lists every mob of the pull with its unit count, a low one included', () => {
    const { container } = mount()
    const rows = [...blocks(container)[0].querySelectorAll('[data-mob]')]
    expect(rows.map((row) => `${row.querySelector('[data-count]')!.textContent} ${row.querySelector('a')!.textContent}`)).toEqual([
      '3× Primal Serpent',
      '1× Ritual Chieftain',
      '9× Ravenous Descendant',
      '1× Twinfang Harrower',
      '3× Venom Leech',
    ])
    expect(within(rows[4] as HTMLElement).getByText('Harmless')).toBeDefined()
  })

  it('shows every trap sentence open', () => {
    const { container } = mount()
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.length).toBeGreaterThan(0)
    expect(traps.every((trap) => trap.open)).toBe(true)
  })

  it('gives a trap’s damage at the key level of the page', () => {
    const { container } = renderEn(<KeyLevelProvider level={12}>{briefingOf(route)}</KeyLevelProvider>, {
      wrapper: MemoryRouter,
    })
    // Ritual Chieftain's trap quotes 581k: 581,000 × 1.2 × 1.07^9 × 1.1^2 = 1,550,946
    expect(blocks(container)[0].querySelector('[data-trap="270306"] p')!.textContent).toContain('1.55M')
  })

  it('marks the boss of a pull', () => {
    const { container } = mount()
    expect(within(blocks(container)[8]).getByText('BOSS')).toBeDefined()
  })

  it('says an empty pull is empty, with its heading and no health', () => {
    const withEmpty: Route = { ...route, pulls: [...route.pulls, { color: nextColor(15), clones: [] }] }
    const { container } = mount(withEmpty)
    const last = blocks(container)[15]
    expect(within(last).getByText('Pull 16')).toBeDefined()
    expect(last.textContent).toContain('empty — click a pack on the map')
    expect(last.querySelector('[data-mob]')).toBeNull()
    expect(last.querySelector('[data-pull-health]')).toBeNull()
  })
})

describe('A route with no mob in any pull', () => {
  const fresh = emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Fresh route')

  it('says so in one sentence, and draws no block', () => {
    const { container } = mount(fresh)
    expect(screen.getByText(/This route holds no mob yet/)).toBeDefined()
    expect(blocks(container)).toHaveLength(0)
    expect(screen.queryByText(/Damage at/)).toBeNull()
  })

  it('still names the route and links to the map', () => {
    mount(fresh)
    expect(screen.getByRole('heading', { level: 2, name: 'Fresh route' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Back to the map' })).toBeDefined()
  })
})

describe('Following the current pull', () => {
  /** The export's pulls under the ids a document gives them. */
  const held: Route = { ...route, pulls: route.pulls.map((pull, i) => ({ ...pull, id: `pull-${i}` })) }

  it('does not scroll on arrival', () => {
    expect(scrollsOf(() => void mount(route, 7))).toEqual([])
  })

  it('scrolls to the block of the pull that becomes current', () => {
    const { container, rerender } = mount(route, 0)
    const scrolled = scrollsOf(() => rerender(briefingOf(route, 3)))
    expect(scrolled).toEqual([blocks(container)[3]])
  })

  it('stays where it is when a peer’s edit moves the current pull down the route', () => {
    const { rerender } = mount(held, 2)
    const pushed: Route = { ...held, pulls: [{ id: 'theirs', color: nextColor(15), clones: [] }, ...held.pulls] }
    expect(scrollsOf(() => rerender(briefingOf(pushed, 3)))).toEqual([])
  })

  it('scrolls when another pull becomes current at the same place', () => {
    const { container, rerender } = mount(held, 2)
    const without: Route = { ...held, pulls: held.pulls.filter((pull) => pull.id !== 'pull-2') }
    const scrolled = scrollsOf(() => rerender(briefingOf(without, 2)))
    expect(scrolled).toEqual([blocks(container)[2]])
  })
})

describe('In French', () => {
  it('names the mobs, the link and the damage line in French', () => {
    const { container } = renderFr(briefingOf(route), { wrapper: MemoryRouter })
    expect(screen.getByRole('link', { name: 'Retour à la carte' })).toBeDefined()
    expect(screen.getByText('Dégâts en +10, avant armure et défensifs')).toBeDefined()
    expect(blocks(container)[0].querySelector('[data-mob] a')!.textContent).toBe('Chef du rituel')
  })

  it('says a route holds no mob', () => {
    renderFr(briefingOf(emptyRoute(SLUG, lookup.dungeon.mdtIndex)), { wrapper: MemoryRouter })
    expect(screen.getByText(/Cette route ne contient encore aucun mob/)).toBeDefined()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/route/RouteBriefing.test.tsx`
Expected: FAIL, the module `./RouteBriefing` cannot be resolved.

- [ ] **Step 3: Add the two strings**

In `src/lib/i18n/en.ts`, after the line `'route.briefing': '▸ Briefing',`, add:

```ts
  'briefing.toMap': 'Back to the map',
  'briefing.noPulls': 'This route holds no mob yet. Add packs to a pull on the map, and its briefing shows here.',
```

In `src/lib/i18n/fr.ts`, after the line `'route.briefing': '▸ Briefing',`, add (the apostrophe is
`’`, as in the rest of the file):

```ts
  'briefing.toMap': 'Retour à la carte',
  'briefing.noPulls': 'Cette route ne contient encore aucun mob. Ajoute des packs à un pull sur la carte, et son briefing s’affiche ici.',
```

The other words on the page exist: `mob.pull`, `mob.damageLevel`, `common.health`,
`route.emptyPull`.

- [ ] **Step 4: Write the component**

Create `src/components/route/RouteBriefing.tsx`:

```tsx
// ABOUTME: A route's briefing: one block per pull, in route order, with what the cards say about every mob it holds.
// ABOUTME: Takes the map's place on the route page, and reads the route that is open, so it follows every edit.

import { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { DungeonLookup } from '../../lib/data'
import { quotesDamage } from '../../lib/damage'
import { pullHealth } from '../../lib/health'
import { useI18n } from '../../lib/i18n/context'
import { useKeystone } from '../../lib/keyLevel'
import { routeStats, type Route } from '../../lib/mdt/route'
import { routeBriefing } from '../../lib/routeBriefing'
import MobTable from '../highlights/MobTable'

export default function RouteBriefing({
  slug,
  lookup,
  route,
  current,
}: {
  slug: string
  lookup: DungeonLookup
  route: Route
  /** The current pull's place in the route: the briefing scrolls to its block when it changes. */
  current: number
}) {
  const { t, formatPercent, formatHealth, locale } = useI18n()
  const keystone = useKeystone()
  const pulls = useMemo(() => routeBriefing(route, slug, lookup, locale), [route, slug, lookup, locale])
  const stats = routeStats(route, lookup)
  const hasMobs = pulls.some((pull) => pull.mobs.length > 0)
  const givesDamage = pulls.some((pull) => pull.mobs.some((mob) => quotesDamage(mob.trapHtml)))

  // Which pull is current, and not where it sits: a peer who adds a pull above it moves it down the
  // route without the reader having chosen another, and the page must not jump under their eyes. A
  // pull read straight from an MDT string has no id, and its place stands for it.
  const held = route.pulls[current]?.id ?? current
  const shown = useRef(held)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (shown.current === held) return
    shown.current = held
    scroller.current
      ?.querySelector(`[data-pull-block="${current}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [held, current])

  return (
    <div ref={scroller} data-testid="route-briefing" className="thin-scroll min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 py-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold text-ink-100">{route.name}</h2>
          <Link to={`/d/${slug}/route`} className="text-xs text-ink-400 hover:text-gold-400">
            {t('briefing.toMap')}
          </Link>
        </div>

        {!hasMobs && <p className="text-sm text-ink-400">{t('briefing.noPulls')}</p>}

        {hasMobs && givesDamage && (
          <p className="mb-3 text-[11px] text-ink-400">{t('mob.damageLevel', { n: keystone.level })}</p>
        )}

        {hasMobs &&
          pulls.map((pull) => {
            const { id, clones } = route.pulls[pull.index]
            const forces = stats.cumulative[pull.index] - (pull.index > 0 ? stats.cumulative[pull.index - 1] : 0)
            return (
              <section key={id ?? pull.index} data-pull-block={pull.index} className="mb-6">
                <h3 className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-bold text-ink-950"
                    style={{ background: pull.color }}
                  >
                    {t('mob.pull', { n: pull.index + 1 })}
                  </span>
                  <span data-pull-forces className="text-[11px] text-ink-400 tabular-nums">
                    +{forces} · {formatPercent((stats.cumulative[pull.index] / stats.required) * 100)}
                  </span>
                  {pull.mobs.length > 0 && (
                    <span data-pull-health className="text-[11px] text-ink-500 tabular-nums">
                      {t('common.health', { n: formatHealth(pullHealth(clones, lookup, keystone)) })}
                    </span>
                  )}
                </h3>
                {pull.mobs.length > 0 ? (
                  <MobTable slug={slug} mobs={pull.mobs} trapsOpen />
                ) : (
                  <p className="text-xs text-ink-400">{t('route.emptyPull')}</p>
                )}
              </section>
            )
          })}
      </div>
    </div>
  )
}
```

The root is a flex item that scrolls, as the page's two side columns are
(`DungeonPage.tsx:619`, `:735`): Task 8 puts it straight into the page's row, where the map's
wrapper is.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/components/route/RouteBriefing.test.tsx`
Expected: PASS, 20 tests, and nothing printed between them.

Run: `npm run typecheck`
Expected: no output. An error naming `briefing.toMap` or `briefing.noPulls` means one dictionary
lacks the key.

- [ ] **Step 6: Say what the component suite covers**

In `.claude/skills/testing/SKILL.md`, in the Integration row of the coverage table, replace
`` `RoutePanel`, `RouteImportDialog`, `` with `` `RoutePanel`, `RouteBriefing`, `RouteImportDialog`, ``.

- [ ] **Step 7: Commit**

```bash
git add src/components/route/RouteBriefing.tsx src/components/route/RouteBriefing.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts .claude/skills/testing/SKILL.md
git commit -m "Draw a route's briefing, a block per pull

Each pull's heading carries the numbers its row in the panel shows, and
under it every mob of the pull with its trap open: the page is for
reading the whole route before a key. It scrolls to the pull that
becomes current, following the pull and not its place, so a peer's
edit above it does not move the page under the reader.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 6: The briefing has no left column

**Files:**
- Modify: `src/lib/docking.ts`
- Modify: `src/components/ViewSwitch.tsx`
- Modify: `src/lib/i18n/en.ts` (after `'view.map'`, line 95), `src/lib/i18n/fr.ts` (after
  `'view.map'`, line 96)
- Test: `src/lib/docking.test.tsx`, `src/components/ViewSwitch.test.tsx`

**Interfaces:**
- Produces: `type RouteView = 'map' | 'briefing'`, exported from `src/lib/docking.ts`.
- Produces: `switchViews(mode, docked, view = 'map')` and `inFront(chosen, mode, docked, view = 'map')`.
  With `view === 'briefing'`, `'tools'` is never offered and never in front. The third and fourth
  parameters default to `'map'`, so every existing caller and test is unchanged.
- Produces: `ViewSwitch` takes `view?: RouteView` and names the `'map'` view `Briefing` when it is
  `'briefing'`.
- Produces: the string `view.briefing`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/docking.test.tsx`, inside `describe('switchViews', …)`, after the test
`offers nothing on the route page once both dock`, add:

```ts

  it('offers the briefing and the route panel, and no left column, on a route’s briefing', () => {
    expect(switchViews('route', NONE, 'briefing')).toEqual(['map', 'panel'])
  })

  it('offers nothing on a route’s briefing once the route panel docks', () => {
    expect(switchViews('route', PANEL, 'briefing')).toEqual([])
    expect(switchViews('route', BOTH, 'briefing')).toEqual([])
  })
```

Inside `describe('inFront', …)`, after the test `shows the map when the map is chosen`, add:

```ts

  it('shows the briefing when a route’s briefing is asked for a left column it does not have', () => {
    expect(inFront('tools', 'route', NONE, 'briefing')).toBe('map')
    expect(inFront('tools', 'route', PANEL, 'briefing')).toBe('map')
  })

  it('still shows the route panel folded over a route’s briefing', () => {
    expect(inFront('panel', 'route', NONE, 'briefing')).toBe('panel')
    expect(inFront('panel', 'route', PANEL, 'briefing')).toBe('map')
  })
```

In `src/components/ViewSwitch.test.tsx`, before the test
`marks what is in front as pressed, and nothing else`, add:

```tsx
  it('names the middle view after the briefing on a route’s briefing', () => {
    renderEn(<ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Briefing', 'Route'])
    expect(pressed('Briefing')).toBe('true')
  })

  it('reports the briefing pressed as the middle view', () => {
    const chosen: View[] = []
    renderEn(
      <ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="panel" onChoose={(v) => chosen.push(v)} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Briefing' }))
    expect(chosen).toEqual(['map'])
  })

```

and after the test `speaks French`, inside the same describe, add:

```tsx

  it('names the briefing in French', () => {
    renderFr(<ViewSwitch mode="route" view="briefing" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Afficher' }))).toEqual(['Briefing', 'Route'])
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/lib/docking.test.tsx src/components/ViewSwitch.test.tsx`
Expected: six FAIL, three in each file. `switchViews('route', NONE, 'briefing')` gives
`['tools', 'map', 'panel']`, `switchViews('route', PANEL, 'briefing')` gives `['tools', 'map']`,
`inFront('tools', 'route', NONE, 'briefing')` gives `'tools'`, and the switch names its middle view
`Map` (`Carte` in French), so it holds no `Briefing` button to press.
`still shows the route panel folded over a route’s briefing` PASSES already: it pins what must
hold.

- [ ] **Step 3: Tell docking about the briefing**

In `src/lib/docking.ts`, replace:

```ts
/**
 * What a reader can bring to the front below a docking width: the route page's left column
 * (`tools` — the drawing tools, then the mob card or the object editor), the map, or the right
 * panel (`panel` — the codex or the route panel).
 */
export type View = 'tools' | 'map' | 'panel'
```

with:

```ts
/** What the route page draws between its panels: the map, or the briefing of the route that is open. */
export type RouteView = 'map' | 'briefing'

/**
 * What a reader can bring to the front below a docking width: the route page's left column
 * (`tools` — the drawing tools, then the mob card or the object editor), the map, or the right
 * panel (`panel` — the codex or the route panel). The route's briefing takes the map's place, and
 * its name here.
 */
export type View = 'tools' | 'map' | 'panel'
```

Replace:

```ts
/**
 * The views the switch offers, in the order they sit on screen: the map, and each panel this page
 * has that is not docked. Empty once every panel docks, since there is nothing to switch between.
 */
export function switchViews(mode: PageMode, docked: Docked): View[] {
  const views: View[] = []
  if (mode === 'route' && !docked.tools) views.push('tools')
```

with:

```ts
/**
 * Whether the page has a left column: the route page alone, and only around its map. A briefing
 * is read, and there is nothing on it to draw on.
 */
const hasTools = (mode: PageMode, view: RouteView): boolean => mode === 'route' && view === 'map'

/**
 * The views the switch offers, in the order they sit on screen: the map, and each panel this page
 * has that is not docked. Empty once every panel docks, since there is nothing to switch between.
 */
export function switchViews(mode: PageMode, docked: Docked, view: RouteView = 'map'): View[] {
  const views: View[] = []
  if (hasTools(mode, view) && !docked.tools) views.push('tools')
```

Replace:

```ts
/**
 * What is in front, given what the reader chose. A docked panel sits beside the map rather than
 * over it, and the codex page has no left column, so choosing either leaves the map in front.
 */
export function inFront(chosen: View, mode: PageMode, docked: Docked): View {
  if (chosen === 'map') return 'map'
  if (chosen === 'tools' && mode !== 'route') return 'map'
```

with:

```ts
/**
 * What is in front, given what the reader chose. A docked panel sits beside the map rather than
 * over it, and neither the codex page nor a route's briefing has a left column, so choosing either
 * leaves the map in front.
 */
export function inFront(chosen: View, mode: PageMode, docked: Docked, view: RouteView = 'map'): View {
  if (chosen === 'map') return 'map'
  if (chosen === 'tools' && !hasTools(mode, view)) return 'map'
```

- [ ] **Step 4: Name the middle view**

In `src/lib/i18n/en.ts`, after `'view.map': 'Map',`, add:

```ts
  'view.briefing': 'Briefing',
```

In `src/lib/i18n/fr.ts`, after `'view.map': 'Carte',`, add:

```ts
  'view.briefing': 'Briefing',
```

In `src/components/ViewSwitch.tsx`, replace:

```tsx
import type { PageMode, View } from '../lib/docking'
```

with:

```tsx
import type { PageMode, RouteView, View } from '../lib/docking'
```

Replace:

```tsx
  mode,
  views,
  front,
  onChoose,
}: {
  mode: PageMode
```

with:

```tsx
  mode,
  view = 'map',
  views,
  front,
  onChoose,
}: {
  mode: PageMode
  /** What the route page draws between its panels, which the middle button is named after. */
  view?: RouteView
```

and replace `map: t('view.map'),` with:

```tsx
    map: t(view === 'briefing' ? 'view.briefing' : 'view.map'),
```

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/lib/docking.test.tsx src/components/ViewSwitch.test.tsx`
Expected: PASS, 20 and 9 tests.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/docking.ts src/lib/docking.test.tsx src/components/ViewSwitch.tsx src/components/ViewSwitch.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -m "Give a route's briefing no left column to offer

The left column holds the drawing tools and the mob under the cursor,
and a briefing has no map to draw on or hover. Below the docking width
the switch bar offers the briefing and the route there, and a left
column asked for from the map leaves the briefing in front.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 7: The panel's link to the briefing

**Files:**
- Modify: `src/components/route/RoutePanel.tsx` (imports; `Props`, line 62; the destructuring, line
  147; the pull list's heading, lines 617-634)
- Test: `src/components/route/RoutePanel.test.tsx` (imports and `afterEach`, lines 5-26; a describe
  before `An invitation carried by a link`, line 1448)

**Interfaces:**
- Consumes: `RouteView` and the string `view.briefing` (Task 6).
- Produces: `RoutePanel` takes `view?: RouteView`, `'map'` by default. The pull list's heading holds
  a link beside *Select several*: `Briefing`, to `/d/<slug>/route/briefing`, on the map; `Map`, to
  `/d/<slug>/route`, on the briefing.

- [ ] **Step 1: Give every render of the panel's tests a router**

The panel is about to hold a `Link`, which throws outside a router. Do this first, on its own, so
the file is seen green with the router before anything else changes.

In `src/components/route/RoutePanel.test.tsx`, replace:

```tsx
import { useState } from 'react'
import { cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
```

with:

```tsx
import { useState, type ReactElement } from 'react'
import { cleanup, createEvent, fireEvent, screen, waitFor, within, type RenderOptions } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
```

Replace:

```tsx
import { renderEn, renderFr } from '../../test/render'
```

with:

```tsx
import { renderEn as renderEnBare, renderFr as renderFrBare } from '../../test/render'
```

and after the line `afterEach(cleanup)`, add:

```tsx

// The pull list's heading links to the route's briefing, and a `Link` needs a router: every render
// in this file gets one. Every call site keeps calling `renderEn` unchanged; only the binding
// gains the router.
const renderEn = (ui: ReactElement, options?: RenderOptions) =>
  renderEnBare(ui, { ...options, wrapper: MemoryRouter })
const renderFr = (ui: ReactElement, options?: RenderOptions) =>
  renderFrBare(ui, { ...options, wrapper: MemoryRouter })
```

Run: `npx vitest run --project app src/components/route/RoutePanel.test.tsx`
Expected: PASS, 152 tests, as before the router.

- [ ] **Step 2: Write the failing tests**

In the same file, before `describe('An invitation carried by a link', …)`, add:

```tsx
describe('The way to the briefing', () => {
  it('links the pull list’s heading to the route’s briefing, beside Select several', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Briefing' }).getAttribute('href')).toBe('/d/altar-of-fangs/route/briefing')
    expect(screen.getByRole('button', { name: 'Select several' })).toBeDefined()
  })

  it('links back to the map from the briefing', () => {
    mount({ view: 'briefing' })
    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('href')).toBe('/d/altar-of-fangs/route')
    expect(screen.queryByRole('link', { name: 'Briefing' })).toBeNull()
  })

  it('names both in French', () => {
    mount({}, renderFr)
    expect(screen.getByRole('link', { name: 'Briefing' })).toBeDefined()
    cleanup()
    mount({ view: 'briefing' }, renderFr)
    expect(screen.getByRole('link', { name: 'Carte' })).toBeDefined()
  })

  it('leaves each pull its own briefing to unfold, in either view', () => {
    mount({ view: 'briefing' })
    expect(screen.getAllByText('▸ Briefing')).toHaveLength(2)
  })
})

```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run --project app src/components/route/RoutePanel.test.tsx -t "The way to the briefing"`
Expected: the first three FAIL, no link named `Briefing`, `Map` or `Carte`. The fourth PASSES: it
pins that the per-pull `▸ Briefing` buttons are left alone. `npm run typecheck` would also flag
`view`, which is not a prop yet.

- [ ] **Step 4: Add the view and the link**

In `src/components/route/RoutePanel.tsx`, after `import { useMemo, useState } from 'react'`, add:

```tsx
import { Link } from 'react-router-dom'
```

After the line `import { dungeonName, getNpcLabel } from '../../lib/data'`, add:

```tsx
import type { RouteView } from '../../lib/docking'
```

In `interface Props`, after `slug: string`, add:

```tsx
  /** What the page draws beside the panel: the heading's link leads to the other one. */
  view?: RouteView
```

In the component's destructuring, after `slug,`, add:

```tsx
  view = 'map',
```

In the pull list's heading, replace:

```tsx
          <h3 className="text-[10px] font-bold tracking-widest text-ink-400">
            {t('route.pulls', { n: route.pulls.length })}
          </h3>
          <button
```

with:

```tsx
          <h3 className="text-[10px] font-bold tracking-widest text-ink-400">
            {t('route.pulls', { n: route.pulls.length })}
          </h3>
          <span className="flex-1" />
          {/* A link and not a button: the briefing and the map are addresses, as the tabs are. */}
          <Link
            to={view === 'briefing' ? `/d/${slug}/route` : `/d/${slug}/route/briefing`}
            className="rounded border border-ink-700 px-2 py-1 text-[10px] text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t(view === 'briefing' ? 'view.map' : 'view.briefing')}
          </Link>
          <button
```

The spacer keeps the heading on the left and puts the link beside *Select several* on the right:
the row is `justify-between`, which would otherwise set the link in the middle.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/components/route/RoutePanel.test.tsx`
Expected: PASS, 156 tests, and nothing printed between them.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx
git commit -m "Link the pull list's heading to the route's briefing

The briefing is a view of the Route tab with an address of its own, so
the way to it is a link, and so is the way back to the map. The panel's
tests mount it inside a router from here on, since a link needs one.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 8: The briefing's address

**Files:**
- Modify: `src/App.tsx` (the ABOUTME, line 1; the route table, line 30)
- Modify: `src/routes/DungeonPage.tsx` (imports, lines 13 and 21; `DungeonPage`, lines 49-59;
  `DungeonView`'s props, line 61; the tool effect, lines 286-292; `front`, line 416; the
  `ViewSwitch`, line 612; the left column, line 615; the map, lines 670-731; the `RoutePanel`, line
  759)
- Test: `src/routes/DungeonPage.test.tsx` (`page` and `at`, lines 112-134; the describe
  `Arriving with a route link`, line 1663; a describe at the end of the file)
- Modify: `README.md` (the *Reading the map* paragraph, line 192; the *Routes* list, after line 240)

**Interfaces:**
- Consumes: `RouteBriefing` (Task 5); `RouteView`, `switchViews`, `inFront`, `ViewSwitch`'s `view`
  (Task 6); `RoutePanel`'s `view` (Task 7).
- Produces: `DungeonPage({ mode, view? })`, with `view: RouteView`, `'map'` by default, and the
  address `/d/:slug/route/briefing`. On it, `RouteBriefing` is drawn where the map is, the left
  column is not drawn, and the route panel stays.

- [ ] **Step 1: Write the failing tests**

In `src/routes/DungeonPage.test.tsx`, replace:

```tsx
const page = (mode: 'codex' | 'route') => (
  <Suspense fallback={null}>
    <DungeonPage mode={mode} />
  </Suspense>
)
```

with:

```tsx
const page = (mode: 'codex' | 'route', view?: 'map' | 'briefing') => (
  <Suspense fallback={null}>
    <DungeonPage mode={mode} view={view} />
  </Suspense>
)
```

In `at`, after the line `<Route path="/d/:slug/route" element={page('route')} />`, add:

```tsx
        <Route path="/d/:slug/route/briefing" element={page('route', 'briefing')} />
```

In `describe('Arriving with a route link', …)`, before the test
`shows only the room invitation when the link carries both`, add:

```tsx
  it('offers the route on the briefing’s address, with no redirect to the map', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    expect(await screen.findByRole('button', { name: 'Load this route' })).toBeDefined()
    expect(container.querySelector('[data-testid="route-briefing"]')).not.toBeNull()
    expect(container.querySelector('.map-surface')).toBeNull()
  })

  it('shows the briefing of the route that is open when the offer is declined', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.getByText('PULLS · 1')).toBeDefined()
    expect(screen.getByText(/This route holds no mob yet/)).toBeDefined()
    expect(container.querySelector('[data-pull-block]')).toBeNull()
  })

```

Append to the file:

```tsx

describe('A route’s briefing', () => {
  const briefing = (container: HTMLElement) => container.querySelector('[data-testid="route-briefing"]')
  const blocks = (container: HTMLElement) => [...container.querySelectorAll('[data-pull-block]')]

  /** The route page with three pulls of one pack each, built on the map as a reader builds them. */
  const withThreePulls = async () => {
    const opened = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    for (const i of [0, 1, 2]) {
      if (i > 0) fireEvent.click(screen.getByRole('button', { name: '+ Pull' }))
      clickPack(opened.container, i)
    }
    return opened
  }

  it('takes the map’s place at its address, without the left column, beside the route panel', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route/briefing`))
    await loaded()
    expect(briefing(container)).not.toBeNull()
    expect(container.querySelector('.map-surface')).toBeNull()
    expect(container.querySelector('[data-testid="mob-panel"]')).toBeNull()
    expect(screen.getByText('PULLS · 1')).toBeDefined()
  })

  it('is one link away from the map, and back, with the route kept', async () => {
    const { container } = await withThreePulls()
    expect(briefing(container)).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(blocks(container)).toHaveLength(3)
    expect(container.querySelector('.map-surface')).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Map' }))
    expect(briefing(container)).toBeNull()
    expect(container.querySelector('.map-surface')).not.toBeNull()
    expect(rows(container)).toHaveLength(3)
  })

  it('follows an edit made in the route panel', async () => {
    const { container } = await withThreePulls()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Pull' }))
    expect(blocks(container)).toHaveLength(4)
    expect(blocks(container)[3].textContent).toContain('empty — click a pack on the map')
  })

  it('scrolls to the block of a pull chosen in the list', async () => {
    const { container } = await withThreePulls()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))

    const scrolled: Element[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this as Element)
    }
    try {
      // The last pull built is the current one.
      fireEvent.click(row(container, 0))
    } finally {
      Element.prototype.scrollIntoView = original
    }
    expect(scrolled).toEqual([blocks(container)[0]])
  })

  it('drops the drawing tool on the way', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBe('true')

    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    // Awaited, unlike the other clicks on this link: left synchronous in this test, React warns that a
    // component suspended inside an `act` scope, and the warning breaks pristine output.
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Map' })))
    expect(screen.getByRole('button', { name: 'Note' }).dataset.active).toBeUndefined()
  })

  describe('on a phone', () => {
    beforeEach(() => layOutAt(375))

    it('offers the briefing and the route panel, and no mob column', async () => {
      await openEn(at(`/d/${SLUG}/route/briefing`))
      const group = await viewSwitch()
      expect(labelsOf(group)).toEqual(['Briefing', 'Route'])
      expect(pressed(group, 'Route')).toBe('true')
    })

    it('comes to the front when the panel’s link is followed, and so does the map on the way back', async () => {
      const { container } = await openEn(at(`/d/${SLUG}/route`))
      const group = await viewSwitch()
      expect(pressed(group, 'Route')).toBe('true')

      fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
      expect(labelsOf(group)).toEqual(['Briefing', 'Route'])
      expect(pressed(group, 'Briefing')).toBe('true')
      expect(briefing(container)).not.toBeNull()

      // The panel is folded away, and the briefing carries its own way back.
      fireEvent.click(screen.getByRole('link', { name: 'Back to the map' }))
      expect(labelsOf(group)).toEqual(['Mob & tools', 'Map', 'Route'])
      expect(pressed(group, 'Map')).toBe('true')
    })

    it('opens the Codex tab on its panel when the briefing is left for it', async () => {
      await openEn(at(`/d/${SLUG}/route/briefing`))
      const group = await viewSwitch()
      fireEvent.click(within(group).getByRole('button', { name: 'Briefing' }))
      fireEvent.click(screen.getByRole('link', { name: 'Codex' }))
      expect(pressed(await viewSwitch(), 'Codex')).toBe('true')
    })
  })
})
```

`rows`, `row`, `clickPack`, `viewSwitch`, `pressed` and `labelsOf` are the file's own helpers,
declared above the end of the file.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/routes/DungeonPage.test.tsx -t "briefing"`
Expected: the ten new tests FAIL. `DungeonPage` ignores `view`, so the briefing address draws the
map: `[data-testid="route-briefing"]` is null, and the panel's `Briefing` link leaves the map on
screen. The `-t` filter also runs the file's older tests about a pull's own briefing, which PASS.

- [ ] **Step 3: Add the address**

In `src/App.tsx`, replace the first ABOUTME line:

```tsx
// ABOUTME: The route table: home, a dungeon's briefing, its codex (with a mob focused or not), and its route.
```

with:

```tsx
// ABOUTME: The route table: home, a dungeon's briefing, its codex (with a mob focused or not), its route and that route's briefing.
```

and after the line `<Route path="/d/:slug/route" element={<DungeonPage mode="route" />} />`, add:

```tsx
            <Route path="/d/:slug/route/briefing" element={<DungeonPage mode="route" view="briefing" />} />
```

Both addresses render a `DungeonPage` in the same place, so going from one to the other changes its
props without a remount: the route document, a session and the selection survive, as they do
between the Codex and Route tabs.

- [ ] **Step 4: Give the page its view**

In `src/routes/DungeonPage.tsx`, after `import RoutePanel from '../components/route/RoutePanel'`,
add:

```tsx
import RouteBriefing from '../components/route/RouteBriefing'
```

Replace:

```tsx
import { inFront, switchViews, useDocked, type PageMode, type View } from '../lib/docking'
```

with:

```tsx
import { inFront, switchViews, useDocked, type PageMode, type RouteView, type View } from '../lib/docking'
```

Replace:

```tsx
export default function DungeonPage({ mode }: { mode: PageMode }) {
```

with:

```tsx
export default function DungeonPage({ mode, view = 'map' }: { mode: PageMode; view?: RouteView }) {
```

Replace:

```tsx
  return <DungeonView key={slug} slug={slug} npcId={npcId} mode={mode} />
}

function DungeonView({ slug, npcId, mode }: { slug: string; npcId?: string; mode: PageMode }) {
```

with:

```tsx
  return <DungeonView key={slug} slug={slug} npcId={npcId} mode={mode} view={view} />
}

function DungeonView({
  slug,
  npcId,
  mode,
  view,
}: {
  slug: string
  npcId?: string
  mode: PageMode
  /** What the route page draws between its panels. The codex page has the map alone. */
  view: RouteView
}) {
```

Replace the tool's effect:

```tsx
  // handing `drawing` to the map — landing a full-surface hit target over the codex tab's
  // blips, with nothing in that tab wired to give it a gesture.
  useEffect(() => {
    if (mode !== 'route') setTool(null)
  }, [mode])
```

with:

```tsx
  // handing `drawing` to the map — landing a full-surface hit target over the codex tab's
  // blips, with nothing in that tab wired to give it a gesture. The briefing drops it for another
  // reason: with the tool goes the object it selected, which Delete would otherwise remove from a
  // map nobody is looking at.
  useEffect(() => {
    if (mode !== 'route' || view === 'briefing') setTool(null)
  }, [mode, view])
```

Replace:

```tsx
  const front = inFront(chosen, mode, docked)

```

with (the rule sits **before** the `modeSeen` one that follows it: the last `setChosen` of a render
holds, and a change of tab must win):

```tsx
  const front = inFront(chosen, mode, docked, view)

  // The map and the briefing are two addresses of one page, and the link between them sits in the
  // route panel: on a screen too narrow to dock it, following that link has to show what it leads
  // to, not leave the panel over it. Checked before the tab's rule below, which wins when both
  // change at once: leaving the briefing for the Codex tab is an arrival on a tab.
  const [viewSeen, setViewSeen] = useState(view)
  if (view !== viewSeen) {
    setViewSeen(view)
    setChosen('map')
  }

```

Replace:

```tsx
        <ViewSwitch mode={mode} views={switchViews(mode, docked)} front={front} onChoose={setChosen} />
```

with:

```tsx
        <ViewSwitch
          mode={mode}
          view={view}
          views={switchViews(mode, docked, view)}
          front={front}
          onChoose={setChosen}
        />
```

Replace the left column's condition:

```tsx
          {mode === 'route' && (
            <aside
              data-testid="mob-panel"
```

with:

```tsx
          {mode === 'route' && view === 'map' && (
            <aside
              data-testid="mob-panel"
```

Wrap the map. Replace its opening:

```tsx
          <div className="min-w-0 flex-1">
            <DungeonMap
```

with:

```tsx
          {mode === 'route' && view === 'briefing' ? (
            <RouteBriefing slug={slug} lookup={lookup} route={route} current={currentPull} />
          ) : (
            <div className="min-w-0 flex-1">
              <DungeonMap
```

and its closing, just above the right `<aside>`:

```tsx
              }
            />
          </div>

          <aside
            hidden={!docked.panel && front !== 'panel'}
```

with:

```tsx
                }
              />
            </div>
          )}

          <aside
            hidden={!docked.panel && front !== 'panel'}
```

Indent every line between that opening and that closing two spaces further, comments included.
Change nothing else in them: `git diff -w` on this hunk must show only the lines added above.

Last, give the panel the view. Replace:

```tsx
              <RoutePanel
                slug={slug}
                lookup={lookup}
```

with:

```tsx
              <RoutePanel
                slug={slug}
                view={view}
                lookup={lookup}
```

`routeLoaded` is Task 9's.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/routes/DungeonPage.test.tsx -t "briefing"`
Expected: PASS, and nothing printed between the tests. A line saying a component "suspended inside
an `act` scope" names a click that needs an awaited `act`, as the tool test's way back to the map
does: the testing skill's *Re-rendering a suspending page* is the rule.

Run: `npx vitest run --project app src/routes/DungeonPage.test.tsx`
Expected: PASS, the ten new tests and the 162 that were there. It takes about two minutes: run it
in the background.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 6: Say what the Route tab now offers**

In `README.md`, in *Routes*, after the bullet that ends
`pull when somebody else in the session edits the list, and closes if they delete it;`, add:

```markdown
- read the route's **briefing**, at `/d/<slug>/route/briefing`: *Briefing*, above the pull list, puts
  it in the map's place, and *Map* brings the map back. It lists the pulls in route order, each with
  its forces, the share of the dungeon reached with it and its health, and under each pull every mob
  it holds, bosses first and then by threat: how many units, its `prio: 1` spells with their tags
  and dispel types, and its trap sentence, open. A `low` or unrated mob has its row too: the
  Overview is a shortlist, a pull is a census. Clicking a pull in the list scrolls the briefing to
  it. The page reads the route that is open, so it follows your edits and a session's as they happen;
```

In *Reading the map*, replace the line:

```markdown
again whenever you switch between the Codex and Route tabs. Clicking a mob on the map brings the
```

with:

```markdown
again whenever you switch between the Codex and Route tabs. A route's briefing has no left column: the bar
offers the briefing and the route there, and *Briefing* or *Map* brings forward what it leads to. Clicking a
mob on the map brings the
```

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx README.md
git commit -m "Show a route's briefing at an address of its own

/d/<slug>/route/briefing draws the briefing where the map is, without
the left column, beside the route panel. It is a view of the Route tab:
the page is not remounted, so the route, a session and the selection
carry over. On a narrow screen following the link brings the briefing
forward, since the panel that holds the link would otherwise cover it.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 9: The link to the briefing

**Files:**
- Modify: `src/components/route/RoutePanel.tsx` (after `routeLink`, line 113; `Props`' comment on
  `view`; `handleCopyRouteLink`, line 439; the button, line 593)
- Modify: `src/routes/DungeonPage.tsx` (`routeLoaded`, lines 103-113)
- Modify: `src/lib/i18n/en.ts` (after `'route.copyRouteLink'`, line 287), `src/lib/i18n/fr.ts`
  (after `'route.copyRouteLink'`, line 283)
- Test: `src/components/route/RoutePanel.test.tsx`, `src/routes/DungeonPage.test.tsx`
- Modify: `README.md` (the bullet Task 8 added)

**Interfaces:**
- Consumes: the view on `RoutePanel` (Task 7) and on `DungeonView` (Task 8).
- Produces: `briefingLink(slug: string, mdtString: string): string`, exported from `RoutePanel.tsx`:
  `…#/d/<slug>/route/briefing?route=<encoded string>`.
- Produces: on the briefing, the panel's link button reads `route.copyBriefingLink` and copies
  `briefingLink`; on the map it is unchanged. `routeLoaded` keeps the view.

- [ ] **Step 1: Write the failing tests**

In `src/components/route/RoutePanel.test.tsx`, replace:

```tsx
import RoutePanel, { LINK_LIMIT, routeLink, sessionLink } from './RoutePanel'
```

with:

```tsx
import RoutePanel, { LINK_LIMIT, briefingLink, routeLink, sessionLink } from './RoutePanel'
```

Before `describe('The way to the briefing', …)`, add:

```tsx
describe('briefingLink', () => {
  it('is the route’s link but for its path', () => {
    const payload = 'a+b/c=d&e?f'
    expect(briefingLink('altar-of-fangs', payload)).toBe(
      routeLink('altar-of-fangs', payload).replace('/route?route=', '/route/briefing?route='),
    )
  })

  it('round-trips a real MDT export unchanged', () => {
    const real = encodeMdtString(routeToLua(routeWith(3)))
    const link = briefingLink('altar-of-fangs', real)
    expect(link).toContain('#/d/altar-of-fangs/route/briefing?route=')
    expect(new URLSearchParams(link.split('?')[1]).get('route')).toBe(real)
  })
})

```

Before `describe('An invitation carried by a link', …)`, add:

```tsx
describe('Copying a link to the briefing', () => {
  it('names the route on the map, and the briefing on the briefing', () => {
    mount()
    expect(screen.getByText('Copy a link to this route')).toBeDefined()
    expect(screen.queryByText('Copy a link to this briefing')).toBeNull()
    cleanup()
    mount({ view: 'briefing' })
    expect(screen.getByText('Copy a link to this briefing')).toBeDefined()
    expect(screen.queryByText('Copy a link to this route')).toBeNull()
  })

  it('copies the briefing’s address, carrying the route under the uid the document gives it', async () => {
    const written = clipboard()
    mount({ view: 'briefing', route: routeWith(3) })
    fireEvent.click(screen.getByText('Copy a link to this briefing'))
    await screen.findByText('Link copied.')
    expect(written).toHaveLength(1)
    expect(written[0]).toContain('#/d/altar-of-fangs/route/briefing?route=')
    const payload = new URLSearchParams(written[0].split('?')[1]).get('route')!
    expect(uidOf(payload)).toBe(GIVEN_UID)
    expect(luaToRoute(decodeMdtString(payload).table).pulls).toHaveLength(3)
  })

  it('still copies an over-long link, and says how long it is', async () => {
    const written = clipboard()
    mount({ view: 'briefing', route: drawnRoute(30) })
    fireEvent.click(screen.getByText('Copy a link to this briefing'))
    expect(written[0].length).toBeGreaterThan(LINK_LIMIT)
    expect(await screen.findByText(/too long for a Discord message/)).toBeDefined()
    expect(screen.getByText(new RegExp(String(written[0].length)))).toBeDefined()
  })

  it('names the briefing in French', () => {
    mount({ view: 'briefing' }, renderFr)
    expect(screen.getByText('Copier un lien vers ce briefing')).toBeDefined()
  })
})

```

`clipboard`, `uidOf`, `routeWith` and `drawnRoute` are the file's own helpers; `clipboard` and
`uidOf` are declared above `Copying a link to the route`, so this describe sits after them.

In `src/routes/DungeonPage.test.tsx`, in `describe('Arriving with a route link', …)`, after the test
`offers the route on the briefing’s address, with no redirect to the map`, add:

```tsx
  it('stays on the briefing once the offer is accepted, and shows the route it carried', async () => {
    const { container } = await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    fireEvent.click(await screen.findByRole('button', { name: 'Load this route' }))
    expect(screen.getByText('PULLS · 3')).toBeDefined()
    expect(container.querySelectorAll('[data-pull-block]')).toHaveLength(3)
    expect(screen.getByRole('heading', { level: 2, name: 'Shared route' })).toBeDefined()
    expect(container.querySelector('.map-surface')).toBeNull()
    // The parameter went with the import: nothing is offered a second time.
    expect(container.textContent).not.toContain('This link carries a route')
  })

  it('brings the briefing to the front on a phone once the offer is accepted', async () => {
    layOutAt(375)
    await openEn(withRoute(`/d/${SLUG}/route/briefing`))
    const group = await viewSwitch()
    // The offer is read in the route panel, which is what a phone opens on.
    expect(pressed(group, 'Route')).toBe('true')
    fireEvent.click(await screen.findByRole('button', { name: 'Load this route' }))
    expect(pressed(group, 'Briefing')).toBe('true')
  })

```

and in `describe('A route’s briefing', …)`, after the test
`scrolls to the block of a pull chosen in the list`, add:

```tsx
  it('copies a link to itself from the route panel', async () => {
    await withThreePulls()
    expect(screen.getByText('Copy a link to this route')).toBeDefined()
    fireEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(screen.getByText('Copy a link to this briefing')).toBeDefined()
    expect(screen.queryByText('Copy a link to this route')).toBeNull()
  })

```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/route/RoutePanel.test.tsx -t "briefingLink|Copying a link to the briefing"`
Expected: all six FAIL, `briefingLink is not a function`, or no text `Copy a link to this briefing`.

Run: `npx vitest run --project app src/routes/DungeonPage.test.tsx -t "once the offer is accepted|copies a link to itself"`
Expected: three FAIL. Accepting sends the reader to `/d/<slug>/route`: no `[data-pull-block]`, and
on a phone the switch has no `Briefing` button. The button still reads `Copy a link to this route`
on the briefing.

- [ ] **Step 3: Add the string**

In `src/lib/i18n/en.ts`, after `'route.copyRouteLink': 'Copy a link to this route',`, add:

```ts
  'route.copyBriefingLink': 'Copy a link to this briefing',
```

In `src/lib/i18n/fr.ts`, after `'route.copyRouteLink': 'Copier un lien vers cette route',`, add:

```ts
  'route.copyBriefingLink': 'Copier un lien vers ce briefing',
```

`route.routeLinkCopied` and `route.routeLinkLong` are shared: they name a link, not a route.

- [ ] **Step 4: Make the button follow the view**

In `src/components/route/RoutePanel.tsx`, after the `routeLink` function, add:

```ts

/**
 * A link that carries the route and leads to its briefing: `routeLink` but for its path. The route
 * is offered for import on arrival the same way, and the reader then stays on the briefing.
 */
export function briefingLink(slug: string, mdtString: string): string {
  return `${location.origin}${location.pathname}#/d/${slug}/route/briefing?route=${encodeURIComponent(mdtString)}`
}
```

In `interface Props`, replace:

```tsx
  /** What the page draws beside the panel: the heading's link leads to the other one. */
  view?: RouteView
```

with:

```tsx
  /** What the page draws beside the panel: the heading's link leads to the other one, and the link button copies this one's address. */
  view?: RouteView
```

In `handleCopyRouteLink`, replace:

```ts
      const link = routeLink(slug, exported())
```

with:

```ts
      const link = view === 'briefing' ? briefingLink(slug, exported()) : routeLink(slug, exported())
```

and on the button, replace `{t('route.copyRouteLink')}` with:

```tsx
            {t(view === 'briefing' ? 'route.copyBriefingLink' : 'route.copyRouteLink')}
```

The uid (`exported()` calls `actions.ensureUid()`), the over-length warning and the message are the
handler's own, so both links share them.

- [ ] **Step 5: Keep the view once a route is loaded**

In `src/routes/DungeonPage.tsx`, replace:

```tsx
   * second copy of it to the list, and in a session it would replace the shared route.
   */
  const routeLoaded = useCallback(() => {
    navigate(`/d/${slug}/route`, { replace: true })
  }, [navigate, slug])
```

with:

```tsx
   * second copy of it to the list, and in a session it would replace the shared route.
   *
   * The view is kept: a briefing link leads to the briefing of the route it carried. On a screen
   * too narrow to dock the route panel, where the offer was read, the briefing comes to the front.
   */
  const routeLoaded = useCallback(() => {
    if (view === 'briefing') {
      navigate(`/d/${slug}/route/briefing`, { replace: true })
      setChosen('map')
      return
    }
    navigate(`/d/${slug}/route`, { replace: true })
  }, [navigate, slug, view])
```

`setChosen` is declared further down the component, as it is for `placeNote`, which already calls
it from above: the callback runs after the render that declared both.

- [ ] **Step 6: Run the tests and the typecheck**

Run: `npx vitest run --project app --reporter=verbose src/components/route/RoutePanel.test.tsx`
Expected: PASS, 162 tests, and nothing printed between them.

Run: `npx vitest run --project app --reporter=verbose src/routes/DungeonPage.test.tsx -t "route link|briefing"`
Expected: PASS, and nothing printed between the tests.

Run: `npm run typecheck`
Expected: no output.

- [ ] **Step 7: Say what the link does**

In `README.md`, in the bullet Task 8 added, replace its last sentence:

```markdown
  it. The page reads the route that is open, so it follows your edits and a session's as they happen;
```

with:

```markdown
  it. The page reads the route that is open, so it follows your edits and a session's as they happen.
  There the link button reads *Copy a link to this briefing*: whoever opens that link is offered the
  route, as with a route's link, and stays on the briefing once it is loaded;
```

- [ ] **Step 8: Commit**

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts README.md
git commit -m "Copy a link that leads a group to the route's briefing

What goes into a chat is the link: it carries the route as a route's
link does and goes through the same import offer, so nothing is loaded
unasked. Once the route is accepted the reader stays on the briefing,
where a route's link still leads to the map. One button serves both,
named after the view in front.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 10: End to end, and what the suites cover

**Files:**
- Create: `e2e/briefing.spec.ts`
- Modify: `.claude/skills/testing/SKILL.md` (the End-to-end row, line 39; the list of specs, line 181)

**Interfaces:**
- Consumes: `[data-pull-block]`, `[data-pull-forces]` (Task 5); the heading's link (Task 7); the
  address (Task 8); the link button and `routeLoaded` (Task 9); `e2e/fixtures.ts` and `e2e/pulls.ts`,
  which exist.

This task was written without running Playwright: starting the suite was out of bounds while the
plan was written. Treat a locator that does not match as a fault of the spec to fix, and a wrong
page as a fault of the feature.

- [ ] **Step 1: Write the scenarios**

Create `e2e/briefing.spec.ts`:

```ts
// ABOUTME: A route's briefing between real browsers: the pulls of an imported route, the link that brings a
// ABOUTME: second browser to the same briefing through the import offer, and a guest reading it while the host edits.

import { expect, test, type Page } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'
import { EMPTY, EXPORT, PULLS, SLUG, importString, rows } from './pulls'

const blocks = (page: Page) => page.locator('[data-pull-block]')
/** Every block as a reader sees it: the pull's heading, then its mobs with their chips and traps. */
const blockTexts = (page: Page) => blocks(page).allInnerTexts()
/**
 * The link in the pull list's heading. Exact, and a link: Playwright matches a name as a
 * substring, and each pull's own "▸ Briefing" button and "Copy a link to this briefing" hold the word too.
 */
const toBriefing = (page: Page) => page.getByRole('link', { name: 'Briefing', exact: true })
const onTheBriefing = new RegExp(`#/d/${SLUG}/route/briefing$`)

/** The room code, from the share link: `openSession` does not return it. */
async function roomOf(page: Page) {
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)
  expect(room, 'the copied link should carry a room code').toBeTruthy()
  return room
}

test('the briefing lists the pulls of an imported route', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await expect(rows(page)).toHaveCount(PULLS)

  await toBriefing(page).click()
  await expect(page).toHaveURL(onTheBriefing)
  await expect(blocks(page)).toHaveCount(PULLS)
  // In the map's place, not beside it.
  await expect(page.locator('[data-map-viewport]')).toHaveCount(0)

  // Pull 1 of the export: five mobs, the most dangerous first, each with its unit count.
  const first = blocks(page).first()
  await expect(first).toContainText('Pull 1')
  await expect(first.locator('[data-mob]')).toHaveCount(5)
  await expect(first.locator('[data-mob]').first()).toContainText('3×')
  await expect(first.locator('[data-mob]').first()).toContainText('Primal Serpent')
  await expect(first.locator('[data-mob]').last()).toContainText('Venom Leech')
  // A trap is read without a click.
  await expect(first.locator('details[data-trap] p').first()).toBeVisible()

  // The block's forces are the ones its row in the panel shows.
  await expect(rows(page).first()).toContainText(await first.locator('[data-pull-forces]').innerText())

  // And the way back.
  await page.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(page.locator('[data-map-viewport]')).toBeVisible()
  await expect(rows(page)).toHaveCount(PULLS)
})

test('a briefing link brings a second browser to the same briefing', async ({ page, browser }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(blocks(page)).toHaveCount(PULLS)
  const read = await blockTexts(page)

  await page.getByRole('button', { name: 'Copy a link to this briefing' }).click()
  await expect(page.getByText('Link copied.')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  // The deployed sub-path has to be in there, or the link is dead off this machine.
  expect(link).toContain('/keystone-codex/')
  expect(link).toContain(`#/d/${SLUG}/route/briefing?route=`)

  const context = await newParticipant(browser)
  const second = await context.newPage()
  try {
    await second.goto(link)
    await expect(second.getByText('This link carries a route')).toBeVisible()
    // Nothing is loaded until it is accepted: the briefing is the fresh route's.
    await expect(second.getByText('This route holds no mob yet')).toBeVisible()
    await expect(blocks(second)).toHaveCount(0)

    await second.getByRole('button', { name: 'Load this route' }).click()
    await expect(second).toHaveURL(onTheBriefing)
    await expect(blocks(second)).toHaveCount(PULLS)
    expect(await blockTexts(second)).toEqual(read)
  } finally {
    await context.close()
  }
})

test('a guest on the briefing sees a pull the host adds', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Host')
  const room = await roomOf(page)

  const context = await newParticipant(browser)
  const guest = await context.newPage()
  try {
    await acceptInvitation(guest, SLUG, room, 'Guest')
    await importString(page, EXPORT)
    await expect(rows(page)).toHaveCount(PULLS)
    await expect(rows(guest)).toHaveCount(PULLS)

    // The link drops `?room=` from the address, and the session goes on.
    await toBriefing(guest).click()
    await expect(guest).toHaveURL(onTheBriefing)
    await expect(blocks(guest)).toHaveCount(PULLS)

    await page.getByRole('button', { name: '+ Pull' }).click()
    await expect(rows(page)).toHaveCount(PULLS + 1)
    await expect(blocks(guest)).toHaveCount(PULLS + 1)
    await expect(blocks(guest).last()).toContainText(EMPTY)
  } finally {
    await context.close()
  }
})
```

`roomOf` is each session spec's own (`markers.spec.ts:42`, `drawing-tools.spec.ts:24`,
`pull-selection.spec.ts:23`): `openSession` keeps the room code to itself on purpose
(`e2e/fixtures.ts:94-96`).

- [ ] **Step 2: Watch them fail on a broken feature, then pass on the real one**

The feature exists by this task, so break it on purpose, in the working tree only. The suite
builds the app itself, and the build typechecks: each break below still compiles. Ports 4173 and
8787 must be free; never stop a server this session did not start.

1. In `src/App.tsx`, change the path `"/d/:slug/route/briefing"` to `"/d/:slug/route/elsewhere"`.
   Run: `npm run test:e2e -- e2e/briefing.spec.ts`
   Expected: the three scenarios FAIL: the address falls through to the home page, and no
   `[data-pull-block]` appears.
2. Put the path back. In `src/routes/DungeonPage.tsx`, `routeLoaded`, change
   `` navigate(`/d/${slug}/route/briefing`, { replace: true }) `` to
   `` navigate(`/d/${slug}/route`, { replace: true }) ``. Run the same command.
   Expected: the second scenario FAILS on `toHaveURL`: the second browser lands on the map. The
   first and the third PASS.
3. Undo that change. Check `git diff src/App.tsx src/routes/DungeonPage.tsx` shows nothing. Run the
   same command.
   Expected: PASS, three scenarios.

- [ ] **Step 3: Say what the suite covers**

In `.claude/skills/testing/SKILL.md`:

- In the End-to-end row of the coverage table, replace
  `and an icon turning with a rotated text — plus one smoke test` with
  `and an icon turning with a rotated text; a route's briefing listing the pulls of an imported
  route in the map's place, its link bringing a second browser to the same briefing through the
  import offer, and a guest on the briefing seeing a pull the host adds — plus one smoke test`
  (on one line, as the row is).
- In the list of specs under *The end-to-end suite*, add `` `e2e/briefing.spec.ts`, `` after
  `` `e2e/batch-export.spec.ts`, ``.

- [ ] **Step 4: Run the whole end-to-end suite**

Run: `npm run test:e2e > e2e-out.txt 2>&1` in the background, then read `e2e-out.txt`.
Expected: every scenario passes. The relay's `Uncaught Error: internal error` line may appear: the
testing skill documents it, and it is not this task's to chase. Any other failure is. Delete
`e2e-out.txt` afterwards (`node -e "require('fs').unlinkSync('e2e-out.txt')"`): it must not be
committed.

- [ ] **Step 5: Commit**

```bash
git add e2e/briefing.spec.ts .claude/skills/testing/SKILL.md
git commit -m "Prove a route's briefing end to end

Only real browsers show the link carrying the deployed sub-path into a
second browser, the import offer on the briefing's address, and a
guest's briefing following the host through the relay. The scenarios
were watched failing with the address removed and with an accepted
import sent back to the map.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 11: Verify, look at it, and open the pull request

**Files:** none, unless a check fails.

- [ ] **Step 1: Run everything**

Run: `npm run typecheck`
Expected: no output.

Run: `npx vitest run --reporter=verbose > <a file outside the working tree> 2>&1` in the background,
then read the end of that file and search it for `stderr` and `stdout`.
Expected: every test passes. No `stderr` or `stdout` block names a file this plan touched. The
relay project may print a `TypeError: Can't call WebSocket send() after close()` line: it comes
from workerd, predates this work, and is not in the testing skill; say so in the pull request if it
appears, and leave it.

Run: `npm run build`
Expected: the build completes.

- [ ] **Step 2: Look at the page**

No test sees a layout. Start the app (`npm run dev -- --port 5199 --strictPort`, in the
background), open `http://localhost:5199/#/d/altar-of-fangs/route`, paste
`src/lib/mdt/__fixtures__/real-export.txt` into the import field, and follow *Briefing*. Check, at
1280 px wide and again at 375 px:

- the briefing scrolls inside its own column, and the header and the route panel stay in place;
- clicking a pull in the list brings its block to the top of the briefing;
- at 375 px the bar reads `Briefing` and `Route`, the briefing is in front after the link, and
  nothing is wider than the screen;
- a boss's row carries `BOSS`, and a trap is open.

Stop the server you started, by its port. If something is off, fix it in the task it belongs to,
with a test where one can see it, and say so in the pull request.

- [ ] **Step 3: Check the scope**

Run: `git fetch origin`, then `git diff --stat origin/main...HEAD`
Expected: the files of the File map, the design and this plan. Nothing under `content/`,
`src/data/generated/`, `src/lib/mdt/` or `relay/`: the codec, the route document, the relay and the
cards are unchanged.

- [ ] **Step 4: Open the pull request**

Write the body to a file outside the working tree, then:

```bash
git push -u origin route-briefing
gh pr create --base main --title "Show a route's briefing, pull by pull, and link a group to it" --body-file <path to the body>
```

The body says what the page shows and how a group reaches it, lists the six points of *What the
code settles*, says what was run (the Vitest suite, the end-to-end suite, the look at 1280 px and
375 px), and ends with:

```markdown
Closes #137

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

`Closes #137` belongs in this body: the repository squash-merges, and a commit's own message does
not reach `main`.
