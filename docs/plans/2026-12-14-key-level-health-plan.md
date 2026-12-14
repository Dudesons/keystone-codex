# Key level and health Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pick a key level per route, and show every health on screen as MDT shows it at that
level: on the mob card, in the map tooltip, and as each pull's total.

**Architecture:**
- A pure module, `src/lib/health.ts`, transcribes `MDT:CalculateEnemyHealth` and both its
  roundings.
- A React context, `src/lib/keyLevel.tsx`, carries the level on screen to `MobCard`, `MobStats`
  and `RoutePanel`. Until the last task provides it, it reads +10.
- The last task, which waits for #88 to merge, stores the level in the route's Y.js document as
  MDT's `difficulty`, and wires the provider and the field into `DungeonPage`.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind 4, Y.js, Vitest 4 (node and jsdom),
Playwright.

**Spec:** `docs/plans/2026-12-14-key-level-health-design.md`. Read it first: every decision
below argues from it.

## Global Constraints

- **Language:** code, comments, commit messages and test names are in English.
- **New files** start with two `// ABOUTME: ` lines saying what the file does.
- **No mocks.** Tests read the real generated data and the real `content/`.
  - Component tests carry `// @vitest-environment jsdom` and declare their own
    `afterEach(cleanup)`.
  - They mount through `renderEn` / `renderFr` from `src/test/render.tsx`.
  - `.claude/skills/testing/SKILL.md` holds the details; read it before writing a test.
- **Pristine output:** test output must stay clean. Check a passing run with
  `--reporter=verbose`, because the default reporter hides the console output of passing tests.
- **Off-limits in tasks 1 to 7:** `src/lib/mdt/useRouteDoc.ts`, `src/lib/mdt/route.ts`,
  `src/components/map/DungeonMap.tsx`, `src/routes/DungeonPage.tsx` and
  `src/components/route/ObjectToolbar.tsx`. #88 is rewriting them.
- **The MDT sources are read-only:** `C:/Users/damien/claude_perso/mdt-ptr-12.2` must never be
  pulled, fetched or edited, and the same goes for
  `D:/jeux/World of Warcraft/_retail_/Interface/AddOns/MythicDungeonTools`.
- **Shell on this Windows machine:**
  - prefix every `node`, `npm` or `npx` command with `export PATH="/c/Program Files/nodejs:$PATH";`;
  - prefix every `gh` command with `export PATH="/c/Program Files/GitHub CLI:$PATH";`;
  - `rm` is denied: delete a file with `git rm` or `node -e "require('fs').unlinkSync('<path>')"`.
- **Committing:**
  - commit plainly: the repository's local config holds the identity, so never pass
    `-c user.name`;
  - stage files by name, never with `git add -u` or `git add -A`;
  - never use `--no-verify`;
  - commit subjects are imperative, with no `feat:` prefix, and the body says why;
  - every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Never** push, merge, rebase or force anything unless a task says so.

---

### Task 1: The extraction reads `ignoreFortified`

**Files:**
- Modify: `scripts/mdt-dungeon.mjs`, in the `enemies` mapping of `parseDungeon`, right after
  the `isBoss:` line
- Modify: `src/lib/types.ts`, `Enemy`, right after `isBoss?: true`
- Test: `scripts/mdt-dungeon.test.mjs`, the `describe('Mobs', …)` block

**Interfaces:**
- Produces: `Enemy.ignoreFortified?: true`, which Task 2 reads.

Read `.claude/skills/mdt-pipeline/SKILL.md` before starting: this task touches `scripts/`.

- [ ] **Step 1: Write the failing test**

Add to `describe('Mobs', …)` in `scripts/mdt-dungeon.test.mjs`:

```js
  it('reads ignoreFortified when MDT sets it, and leaves it undefined otherwise', () => {
    // No dungeon file sets it, in the installed release or in ptr-12.2: only MDT's code reads
    // it (`data.ignoreFortified`). So the real fixture is patched in memory, one enemy gaining
    // the field the way MDT's files write their flags.
    expect(dungeon.enemies.every((e) => e.ignoreFortified === undefined)).toBe(true)
    const patchedSource = source.replace('["id"] = 270306,', '["id"] = 270306,\n    ["ignoreFortified"] = true,')
    expect(patchedSource).not.toBe(source)
    const patched = parseDungeon(patchedSource, 'AltarOfFangs', () => {})
    expect(patched.enemies.find((e) => e.id === 270306).ignoreFortified).toBe(true)
    expect(patched.enemies.filter((e) => e.ignoreFortified !== undefined)).toHaveLength(1)
  })
```

- [ ] **Step 2: Run it and watch it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app scripts/mdt-dungeon.test.mjs -t ignoreFortified`
Expected: FAIL. `ignoreFortified` is `undefined` on the patched enemy.

- [ ] **Step 3: Read the field**

In `scripts/mdt-dungeon.mjs`, after `isBoss: enemy.isBoss === true ? true : undefined,`:

```js
    ignoreFortified: enemy.ignoreFortified === true ? true : undefined,
```

In `src/lib/types.ts`, in `Enemy`, after `isBoss?: true`:

```ts
  /**
   * MDT's exemption from Fortified's ×1.2, which `MDT:CalculateEnemyHealth` honours. No dungeon
   * file sets it as of MDT 6.3.35 and `ptr-12.2`; it is read so that a future one is not
   * silently overstated. Absent from a dungeon archived before the extraction read it.
   */
  ignoreFortified?: true
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app scripts/mdt-dungeon.test.mjs`
Expected: PASS, the whole file.

- [ ] **Step 5: Prove the generated data does not move**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH="C:/Users/damien/claude_perso/mdt-ptr-12.2" npm run extract`

Then run `git status --short src/data/generated`.

Expected: no output. No file sets the flag, so no JSON changes.

**If anything is listed, stop.** Do not commit those files, and do not restore them. Report
`git diff --stat src/data/generated` to the controller: it means the installed MDT has moved
since the last extraction, and that is not this task's to commit.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add scripts/mdt-dungeon.mjs scripts/mdt-dungeon.test.mjs src/lib/types.ts
git commit -F - <<'EOF'
Read MDT's ignoreFortified into each enemy

MDT's health formula exempts an enemy from Fortified when its file sets
ignoreFortified. No dungeon file sets it today, so the generated data
does not change, but a future one would otherwise show a health 20%
too high from +10 without anything failing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: `health.ts`, MDT's formula and both its roundings

**Files:**
- Create: `src/lib/health.ts`
- Test: `src/lib/health.test.ts`
- Modify: `AGENTS.md`, the bullet starting "**A card's `rank` outranks MDT's `isBoss`**"
- Modify: `src/lib/indicators.ts`, the doc comment on `MobIndicators.rank`
- Modify: `.claude/skills/testing/SKILL.md`, the Unit row of the table

**Interfaces:**
- Consumes: `Enemy.ignoreFortified?: true` (Task 1); `cloneKey(enemyIdx, cloneIdx)` and
  `type DungeonLookup` from `src/lib/data.ts`; `CloneRef` and `Enemy` from `src/lib/types.ts`.
- Produces:
  - `MIN_KEY_LEVEL = 1`, `MAX_KEY_LEVEL = 35`, `DEFAULT_KEY_LEVEL = 10`;
  - `healthMultiplier(level: number, boss: boolean, ignoreFortified?: boolean): number`;
  - `enemyHealth(enemy: Enemy, level: number): number`;
  - `pullHealth(clones: CloneRef[], lookup: DungeonLookup, level: number): number`;
  - `keyLevel(difficulty: number | undefined): number`.

Every expected value below comes from MDT's function, worked by hand, and was cross-checked
with Python, whose `'%.0f'` rounds half to even like the game client. **Never** fill one in
from this module's own output: the test would then pass by construction.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/health.test.ts`:

```ts
// ABOUTME: Tests a mob's health at a key level against values worked out by hand from MDT's function.
// ABOUTME: Covers Fortified and Tyrannical from +10, both roundings, a pull's total and a route's level.

import { describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getLookup } from './data'
import { getIndicators } from './indicators'
import { DEFAULT_KEY_LEVEL, enemyHealth, healthMultiplier, keyLevel, pullHealth } from './health'
import type { Enemy } from './types'

// Awaited here rather than in a beforeAll: the lookups below are read while the file is collected.
await Promise.all([loadDungeon('murder-row', 'en'), loadDungeon('ruby-life-pools', 'en')])

const murderRow = getLookup('murder-row')!
const byName = (name: string, slug = 'murder-row'): Enemy => {
  const enemy = getLookup(slug)!.dungeon.enemies.find((e) => e.name === name)
  if (!enemy) throw new Error(`no mob named ${name} in ${slug}`)
  return enemy
}

/** 7,783,812 base health, no `isBoss`. */
const captain = byName('Bribed Captain')
/** 23,648,734 base health, `isBoss`. */
const xathuux = byName('Xathuux the Annihilator')

/*
 * MDT:CalculateEnemyHealth (MythicDungeonTools.lua:113-145):
 *   multiplier = round2(affix × 1.07^min(level − 1, 9) × 1.1^max(0, level − 10))
 *   health     = round0(multiplier × base)
 * with affix = 1.2 for a non-boss and 1.25 for a boss from +10, 1 below.
 *
 *   1.07^1 = 1.07                       1.07^9 = 1.838459…     1.1^10 = 2.593742…
 *   +10:  1.2 × 1.838459 = 2.206151 → 2.21       1.25 × 1.838459 = 2.298074 → 2.30
 *   +11:  2.206151 × 1.1 = 2.426766 → 2.43       2.298074 × 1.1 = 2.527881 → 2.53
 *   +20:  2.206151 × 2.593742 = 5.722188 → 5.72  2.298074 × 2.593742 = 5.960612 → 5.96
 */
describe('enemyHealth — against values worked out from MDT’s function', () => {
  it('scales a non-boss ×1.07 at +2', () => {
    // 7,783,812 × 1.07 = 8,328,678.84
    expect(enemyHealth(captain, 2)).toBe(8_328_679)
  })

  it('scales a boss ×1.07 at +2, with no affix yet', () => {
    // 23,648,734 × 1.07 = 25,304,145.38
    expect(enemyHealth(xathuux, 2)).toBe(25_304_145)
  })

  it('adds Fortified to a non-boss at +10', () => {
    // 7,783,812 × 2.21 = 17,202,224.52
    expect(enemyHealth(captain, 10)).toBe(17_202_225)
  })

  it('adds Tyrannical to a boss at +10', () => {
    // 23,648,734 × 2.30 = 54,392,088.2
    expect(enemyHealth(xathuux, 10)).toBe(54_392_088)
  })

  it('switches to ×1.1 per level from +11, for a non-boss', () => {
    // 7,783,812 × 2.43 = 18,914,663.16
    expect(enemyHealth(captain, 11)).toBe(18_914_663)
  })

  it('switches to ×1.1 per level from +11, for a boss', () => {
    // 23,648,734 × 2.53 = 59,831,297.02
    expect(enemyHealth(xathuux, 11)).toBe(59_831_297)
  })

  it('reaches +20, for a non-boss', () => {
    // 7,783,812 × 5.72 = 44,523,404.64
    expect(enemyHealth(captain, 20)).toBe(44_523_405)
  })

  it('reaches +20, for a boss', () => {
    // 23,648,734 × 5.96 = 140,946,454.64
    expect(enemyHealth(xathuux, 20)).toBe(140_946_455)
  })

  it('leaves the base health untouched at +1', () => {
    expect(enemyHealth(captain, 1)).toBe(captain.health)
    expect(enemyHealth(xathuux, 1)).toBe(xathuux.health)
  })

  it('treats a boss and a non-boss alike until +10', () => {
    // 1.07^8 = 1.718186 → 1.72, no affix below +10.
    expect(healthMultiplier(9, false)).toBe(1.72)
    expect(healthMultiplier(9, true)).toBe(1.72)
    expect(healthMultiplier(10, false)).toBe(2.21)
    expect(healthMultiplier(10, true)).toBe(2.3)
  })
})

describe('enemyHealth — the rounding to an integer', () => {
  /*
   * At +7 the multiplier is exactly 1.5 (1.07^6 = 1.500730 → 1.50), so an odd base health lands
   * on an exact half. MDT rounds with ("%.0f"):format(x), and the game client's runtime rounds a
   * tie to even: `/run print(("%.0f"):format(4.5), ("%.0f"):format(7.5), ("%.0f"):format(2.5))`
   * prints `4 8 2` (measured 2026-12-14). Math.round would round both of these up.
   */
  it('rounds an exact half down when the lower neighbour is even', () => {
    // Keen Taskmaster: 3,243,255 × 1.5 = 4,864,882.5
    expect(enemyHealth(byName('Keen Taskmaster'), 7)).toBe(4_864_882)
  })

  it('rounds an exact half up when the upper neighbour is even', () => {
    // Row Hooligan: 1,945,953 × 1.5 = 2,918,929.5
    expect(enemyHealth(byName('Row Hooligan'), 7)).toBe(2_918_930)
  })
})

describe('enemyHealth — the flags MDT reads', () => {
  it('drops Fortified for an enemy that sets ignoreFortified', () => {
    // 1.07^9 = 1.838459 → 1.84; 7,783,812 × 1.84 = 14,322,214.08
    expect(enemyHealth({ ...captain, ignoreFortified: true }, 10)).toBe(14_322_214)
  })

  it('leaves a boss’s Tyrannical alone under ignoreFortified', () => {
    expect(enemyHealth({ ...xathuux, ignoreFortified: true }, 10)).toBe(54_392_088)
  })

  it('takes Tyrannical from MDT’s isBoss even where the card ranks the mob a miniboss', () => {
    // Thunderhead: MDT flags it isBoss, its card says `rank: miniboss`. AGENTS.md records why
    // health follows MDT here: the number is MDT's. 8,432,463 × 2.30 = 19,394,664.9
    const thunderhead = byName('Thunderhead', 'ruby-life-pools')
    expect(thunderhead.isBoss).toBe(true)
    expect(getIndicators('ruby-life-pools', thunderhead).rank).toBe('miniboss')
    expect(enemyHealth(thunderhead, 10)).toBe(19_394_665)
  })
})

describe('healthMultiplier — levels where the multiplier is exact in binary', () => {
  it('is exactly 1.5 at +7 and 19.75 for a non-boss at +33', () => {
    expect(healthMultiplier(7, false)).toBe(1.5)
    expect(healthMultiplier(33, false)).toBe(19.75)
  })

  it('reaches 24.9 for a boss at +35', () => {
    expect(healthMultiplier(35, true)).toBe(24.9)
  })
})

describe('pullHealth', () => {
  const ref = (enemy: Enemy) => ({ enemyIdx: enemy.mdtIdx, cloneIdx: enemy.clones[0].mdtIdx })

  it('sums each unit’s rounded health, as MDT’s pull total does', () => {
    // 17,202,225 + 54,392,088
    expect(pullHealth([ref(captain), ref(xathuux)], murderRow, 10)).toBe(71_594_313)
  })

  it('counts a clone the dungeon does not hold for nothing', () => {
    expect(pullHealth([ref(captain), { enemyIdx: 999, cloneIdx: 1 }], murderRow, 10)).toBe(17_202_225)
  })

  it('is zero for an empty pull', () => {
    expect(pullHealth([], murderRow, 10)).toBe(0)
  })
})

describe('keyLevel', () => {
  it('takes a route’s difficulty from +1 to +35 as it is', () => {
    expect(keyLevel(1)).toBe(1)
    expect(keyLevel(15)).toBe(15)
    expect(keyLevel(35)).toBe(35)
  })

  it('falls back to +10 for a route that names no level, or one MDT would not offer', () => {
    expect(DEFAULT_KEY_LEVEL).toBe(10)
    expect(keyLevel(undefined)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(0)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(36)).toBe(DEFAULT_KEY_LEVEL)
    expect(keyLevel(12.5)).toBe(DEFAULT_KEY_LEVEL)
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/health.test.ts`
Expected: FAIL, because `./health` does not exist.

- [ ] **Step 3: Write the module**

Create `src/lib/health.ts`:

```ts
// ABOUTME: A mob's health at a key level, as MDT computes it, and the key level a route carries.
// ABOUTME: Pure: MDT's formula and both its roundings, transcribed from the addon source.

import { cloneKey, type DungeonLookup } from './data'
import type { CloneRef, Enemy } from './types'

/** MDT's stepper runs from +1 to +35 (`Modules/Sidebar.lua:9`). */
export const MIN_KEY_LEVEL = 1
export const MAX_KEY_LEVEL = 35
/** The level MDT starts a reader at (`Core/SavedVariables.lua:20`), and ours for a route that names none. */
export const DEFAULT_KEY_LEVEL = 10

const FORTIFIED = 1.2
const TYRANNICAL = 1.25
const SCALING_NORMAL = 1.07
/** MDT's comment names this one "Xalatath's Guile". */
const SCALING_EXTRA = 1.1
const EXTRA_SCALING_LEVEL = 11

/**
 * `MDT:CalculateEnemyHealth`'s multiplier (`MythicDungeonTools.lua:113-145`), transcribed:
 *
 *     mult = 1
 *     if level >= 10 then
 *       if not boss and (fortified and not ignoreFortified) then mult = mult * 1.2 end
 *       if boss and tyrannical then mult = mult * 1.25 end
 *     end
 *     scaling = mult * 1.07 ^ min(level - 1, 9) * 1.1 ^ max(0, level - 10)
 *     return round(scaling, 2)
 *
 * MDT holds Fortified and Tyrannical always on from +10. The rounding to two decimals cannot
 * meet a tie, since no double equals an `x.xx5`; and over +1 to +35 the unrounded value never
 * comes nearer than 4.3e-5 to a rounding boundary, so JavaScript's `**` and C's `pow` cannot
 * disagree on the result.
 */
export function healthMultiplier(level: number, boss: boolean, ignoreFortified = false): number {
  let mult = 1
  if (level >= 10) {
    if (!boss && !ignoreFortified) mult *= FORTIFIED
    if (boss) mult *= TYRANNICAL
  }
  const scaling =
    mult *
    SCALING_NORMAL ** Math.min(level - 1, EXTRA_SCALING_LEVEL - 2) *
    SCALING_EXTRA ** Math.max(0, level - EXTRA_SCALING_LEVEL + 1)
  return Number(scaling.toFixed(2))
}

/**
 * Rounds to the nearest integer, an exact half to the even neighbour.
 *
 * MDT rounds with `("%.0f"):format(x)`, which hands a tie to the C runtime, and in the game
 * client that rounds half to even: `/run print(("%.0f"):format(4.5), ("%.0f"):format(7.5),
 * ("%.0f"):format(2.5))` prints `4 8 2` (measured 2026-12-14). The ties are real: at +7 the
 * multiplier is exactly 1.5, and most base healths are odd. `Math.round` and `toFixed(0)` both
 * round them up.
 */
function roundHalfEven(x: number): number {
  const floor = Math.floor(x)
  const fraction = x - floor
  if (fraction > 0.5) return floor + 1
  if (fraction < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

/**
 * One unit's health at `level`, as MDT shows it.
 *
 * Tyrannical follows MDT's own `isBoss`, not the card's `rank`. This reproduces a number MDT
 * computes from that flag, and decides nothing about how the mob is shown; AGENTS.md records it
 * as the one exception to the rank rule.
 */
export function enemyHealth(enemy: Enemy, level: number): number {
  return roundHalfEven(
    healthMultiplier(level, enemy.isBoss === true, enemy.ignoreFortified === true) * enemy.health,
  )
}

/**
 * A pull's health at `level`: each unit's, rounded, then summed, as `MDT:SumCurrentPullHealth`
 * does (`Modules/Pulls.lua:46-65`). A clone the dungeon does not hold counts for nothing, as
 * MDT's `IsCloneIncluded` has it.
 */
export function pullHealth(clones: CloneRef[], lookup: DungeonLookup, level: number): number {
  let total = 0
  for (const ref of clones) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (entry) total += enemyHealth(entry.enemy, level)
  }
  return total
}

/**
 * The level a route's `difficulty` puts on screen: an integer from +1 to +35 as it is; anything
 * else (absent, out of range, fractional) gives `DEFAULT_KEY_LEVEL`. The route's own value is
 * left alone, so an import re-exports the `difficulty` it came with.
 */
export function keyLevel(difficulty: number | undefined): number {
  return difficulty !== undefined &&
    Number.isInteger(difficulty) &&
    difficulty >= MIN_KEY_LEVEL &&
    difficulty <= MAX_KEY_LEVEL
    ? difficulty
    : DEFAULT_KEY_LEVEL
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/health.test.ts --reporter=verbose`
Expected: every test passes, with no console output.

- [ ] **Step 5: Prove the tie test bites**

Temporarily replace the body of `roundHalfEven` with `return Math.round(x)`, then rerun the
file.

Expected: exactly `rounds an exact half down when the lower neighbour is even` fails, with
4864883 against 4864882. Restore the original body and rerun to green.

- [ ] **Step 6: Record the exception in AGENTS.md and in `indicators.ts`**

In `AGENTS.md`, replace:

```
- **A card's `rank` outranks MDT's `isBoss`, and is derived once.** `getIndicators` is the only
  place that resolution happens; nothing else may read `enemy.isBoss` to decide how a mob is shown.
```

with:

```
- **A card's `rank` outranks MDT's `isBoss`, and is derived once.** `getIndicators` is the only
  place that resolution happens; nothing else may read `enemy.isBoss` to decide how a mob is shown.
  One reader of `isBoss` is deliberate, and decides nothing about display: `enemyHealth`
  (`src/lib/health.ts`) applies Tyrannical from it, because the health it computes is MDT's
  number, and MDT picks Tyrannical with its own `isBoss`. Six mobs differ today, all `isBoss` in
  MDT and `rank: miniboss` on their card, and their health matches MDT's.
```

In `src/lib/indicators.ts`, in the doc comment on `MobIndicators.rank`, replace:

```
   * This is the only place that derivation happens — nothing downstream reads `enemy.isBoss`.
```

with:

```
   * This is the only place that derivation happens — nothing downstream reads `enemy.isBoss` to
   * decide how a mob is shown. `enemyHealth` reads it for Tyrannical, to give MDT's own number.
```

In `.claude/skills/testing/SKILL.md`, in the Unit row of the table, insert `` `health`, `` after
`` `contribution`, ``.

- [ ] **Step 7: Typecheck and run the whole app project**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Then: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app`
Expected: no errors, all green.

- [ ] **Step 8: Commit**

```bash
git add src/lib/health.ts src/lib/health.test.ts AGENTS.md src/lib/indicators.ts .claude/skills/testing/SKILL.md
git commit -F - <<'EOF'
Compute a mob's health at a key level as MDT does

Transcribes MDT:CalculateEnemyHealth with both of its roundings. The
integer rounding is half to even, as measured in the game client: at +7
the multiplier is exactly 1.5, and most base healths are odd, so
Math.round would be off by one on half the pool.

Tyrannical follows MDT's isBoss rather than the card's rank, because
the number is MDT's; AGENTS.md now records that exception.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: `formatHealth`, and the health string in both languages

**Files:**
- Modify: `src/lib/i18n/format.ts`, after `formatPercent`
- Modify: `src/lib/i18n/context.tsx`, the `I18n` interface, its import from `./format`, and the
  memoised value
- Modify: `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`, after `'common.units.other'`
- Modify: `.claude/skills/i18n/SKILL.md`, the `format.ts` row of the table in section 1
- Test: `src/lib/i18n/format.test.ts`

**Interfaces:**
- Produces:
  - `formatHealth(locale: Locale, value: number): string` in `format.ts`;
  - `formatHealth: (value: number) => string` on `useI18n()`;
  - the key `'common.health'`: `'{n} HP'` in English, `'{n} PV'` in French.

- [ ] **Step 1: Write the failing tests**

In `src/lib/i18n/format.test.ts`, add `formatHealth` to the import from `./format`, then add:

```ts
describe('formatHealth', () => {
  /*
   * MDT's FormatEnemyHealth (MythicDungeonTools.lua:172-183) prints one decimal in thousands, two
   * in millions and three in billions: 973.0k, 17.20m, 1.235b. The digits here must be the same;
   * the separator and the suffix are the reader's language's.
   */
  it('prints MDT’s digits at each magnitude, in English', () => {
    expect(formatHealth('en', 850)).toBe('850')
    expect(formatHealth('en', 972_977)).toBe('973.0K')
    expect(formatHealth('en', 17_202_225)).toBe('17.20M')
    expect(formatHealth('en', 1_234_567_890)).toBe('1.235B')
  })

  it('writes the decimal comma and the French suffix', () => {
    // `\s` rather than a literal space: fr-FR puts a no-break space before the suffix.
    expect(formatHealth('fr', 972_977)).toMatch(/^973,0\sk$/)
    expect(formatHealth('fr', 17_202_225)).toMatch(/^17,20\sM$/)
    expect(formatHealth('fr', 1_234_567_890)).toMatch(/^1,235\sMd$/)
  })

  it('names the unit in each language', () => {
    expect(translate(en, 'common.health', { n: '17.20M' })).toBe('17.20M HP')
    expect(translate(fr, 'common.health', { n: '17,20 M' })).toBe('17,20 M PV')
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/i18n/format.test.ts`
Expected: FAIL, because `formatHealth` is not exported and `common.health` does not exist.

- [ ] **Step 3: Implement**

In `src/lib/i18n/format.ts`, after `formatPercent`:

```ts
/**
 * A health, with MDT's digits (`FormatEnemyHealth`, `MythicDungeonTools.lua:172-183`): none
 * below a thousand, one decimal in thousands, two in millions, three from a billion. The
 * separator and the suffix are the reader's language's: `17.20M`, `17,20 M`. One edge differs
 * from MDT: between 999,950 and 999,999, `Intl` reads `1.0M` where MDT writes `1000.0k`.
 */
export const formatHealth = (locale: Locale, value: number): string => {
  const digits = value >= 1e9 ? 3 : value >= 1e6 ? 2 : value >= 1e3 ? 1 : 0
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}
```

In `src/lib/i18n/context.tsx`:
- add `formatHealth` to the import from `./format`;
- add to `interface I18n`, after `formatPercent`:

```ts
  /** A health, with MDT's digits and the reader's separator. */
  formatHealth: (value: number) => string
```

- add to the memoised value, after `formatPercent: …`:

```ts
      formatHealth: (v) => formatHealth(locale, v),
```

In `src/lib/i18n/en.ts`, after `'common.units.other': '{n} units',`:

```ts
  'common.health': '{n} HP',
```

In `src/lib/i18n/fr.ts`, after `'common.units.other'`:

```ts
  'common.health': '{n} PV',
```

In `.claude/skills/i18n/SKILL.md`, change the `format.ts` row's role from
`` `translate`, `pluralize`, `formatNumber`, `formatPercent` `` to
`` `translate`, `pluralize`, `formatNumber`, `formatPercent`, `formatHealth` ``.

- [ ] **Step 4: Run the tests and typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/i18n/format.test.ts`
Then: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: PASS, and no errors. The typecheck is what proves `fr.ts` matches `en.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/i18n/format.ts src/lib/i18n/format.test.ts src/lib/i18n/context.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts .claude/skills/i18n/SKILL.md
git commit -F - <<'EOF'
Format a health with MDT's digits, in the reader's language

A reader comparing a number here with MDT's should see the same digits,
so the decimals per magnitude are MDT's; the separator and the suffix
follow the language, as every other number in the app does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: The key-level context, and health on the mob card

**Files:**
- Create: `src/lib/keyLevel.tsx`
- Modify: `src/components/codex/MobCard.tsx`, its imports, the `useI18n()` destructuring, and
  the header's second line (the `<div className="mt-0.5 text-xs text-ink-400">`)
- Test: `src/components/codex/MobCard.test.tsx`

**Interfaces:**
- Consumes: `enemyHealth`, `DEFAULT_KEY_LEVEL` (Task 2); `formatHealth` on `useI18n()` and
  `'common.health'` (Task 3).
- Produces: `KeyLevelProvider({ level, children })` and `useKeyLevel(): number` from
  `src/lib/keyLevel.tsx`; `data-testid="mob-health"` on the card's health.

- [ ] **Step 1: Write the failing tests**

In `src/components/codex/MobCard.test.tsx`, add `import { KeyLevelProvider } from '../../lib/keyLevel'`
next to the other `lib` imports, then add a new block:

```tsx
describe('Health', () => {
  it('shows one unit’s health at +10 when the page provides no level', () => {
    renderEn(<MobCard slug={SLUG} enemy={chieftain} />)
    // 5,189,208 × 2.21 (+10, Fortified) = 11,468,149.68 → 11,468,150
    expect(screen.getByTestId('mob-health').textContent).toBe('11.47M HP')
  })

  it('follows the level the page provides', () => {
    renderEn(
      <KeyLevelProvider level={12}>
        <MobCard slug={SLUG} enemy={chieftain} />
      </KeyLevelProvider>,
    )
    // 1.2 × 1.07^9 × 1.1^2 = 2.669443 → 2.67; 5,189,208 × 2.67 = 13,855,185.36 → 13,855,185
    expect(screen.getByTestId('mob-health').textContent).toBe('13.86M HP')
  })

  it('writes it in the reader’s language', () => {
    renderFr(<MobCard slug={SLUG} enemy={chieftain} />)
    expect(screen.getByTestId('mob-health').textContent).toMatch(/^11,47\sM PV$/)
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/codex/MobCard.test.tsx -t Health`
Expected: FAIL, because `../../lib/keyLevel` does not exist.

- [ ] **Step 3: Create the context**

Create `src/lib/keyLevel.tsx`:

```tsx
// ABOUTME: The key level every health is shown at, as page-wide state the dungeon page provides.
// ABOUTME: Read through useKeyLevel; with no provider it is MDT's default, +10.

import { createContext, useContext, type ReactNode } from 'react'
import { DEFAULT_KEY_LEVEL } from './health'

const KeyLevelContext = createContext(DEFAULT_KEY_LEVEL)

/**
 * The level every health below it is computed at. The dungeon page provides its route's level;
 * a component mounted with no provider, in a test or on a page with no route, reads +10.
 */
export function KeyLevelProvider({ level, children }: { level: number; children: ReactNode }) {
  return <KeyLevelContext.Provider value={level}>{children}</KeyLevelContext.Provider>
}

export const useKeyLevel = (): number => useContext(KeyLevelContext)
```

- [ ] **Step 4: Show the health on the card**

In `src/components/codex/MobCard.tsx`:
- import `enemyHealth` from `'../../lib/health'` and `useKeyLevel` from `'../../lib/keyLevel'`;
- change `const { t, plural, locale } = useI18n()` to
  `const { t, plural, locale, formatHealth } = useI18n()`;
- add `const level = useKeyLevel()` right below that line;
- in the header's second line, replace

```tsx
            {plural('common.units', enemy.clones.length)}
            {label.type ? ` · ${label.type}` : ''}
```

with

```tsx
            {plural('common.units', enemy.clones.length)}
            {' · '}
            <span data-testid="mob-health" className="tabular-nums">
              {t('common.health', { n: formatHealth(enemyHealth(enemy, level)) })}
            </span>
            {label.type ? ` · ${label.type}` : ''}
```

- [ ] **Step 5: Run the whole card file**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/codex/MobCard.test.tsx --reporter=verbose`
Expected: all green, with no console output. An existing assertion on the header's exact text
may now fail because of the added segment. If it does, update that assertion to include the
health, and say so in your report. Never delete an assertion.

- [ ] **Step 6: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`

```bash
git add src/lib/keyLevel.tsx src/components/codex/MobCard.tsx src/components/codex/MobCard.test.tsx
git commit -F - <<'EOF'
Show a unit's health at the key level on the mob card

The level reaches the card through a context rather than a prop: it is
page-wide state, like the language, and every panel that mounts a card
would otherwise have to pass it along. With no provider yet, the card
reads +10, MDT's own default.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: Health in the map tooltip, and `showForces` becomes `cardBelow`

**Files:**
- Modify: `src/components/codex/MobStats.tsx`, the whole component
- Modify: `src/components/route/MobPanel.tsx`, the `MobStats` line and the comment above it
- Test: `src/components/codex/MobStats.test.tsx`

**Interfaces:**
- Consumes: `enemyHealth` (Task 2), `formatHealth` and `'common.health'` (Task 3),
  `useKeyLevel` and `KeyLevelProvider` (Task 4).
- Produces: `MobStats` takes `cardBelow?: boolean` (default `false`) in place of
  `showForces?: boolean` (default `true`), and shows `data-testid="mob-health"` unless
  `cardBelow` is set.

`DungeonMap.tsx` mounts `<MobStats enemy={enemy} dungeon={lookup.dungeon} />` with neither prop,
so it is not touched.

- [ ] **Step 1: Write the failing tests**

In `src/components/codex/MobStats.test.tsx`:
- add `import { KeyLevelProvider } from '../../lib/keyLevel'`;
- replace the two `showForces={false}` usages with `cardBelow`, and rename those two tests to:
  - `'leaves the forces count to the card below, keeping the share and the score'`;
  - `'shows nothing for a forceless mob with a card below, rather than repeating what its header already says'`;
- in the first of those two, add `expect(screen.queryByTestId('mob-health')).toBeNull()`;
- add:

```tsx
  it('shows one unit’s health at +10 when the page provides no level', () => {
    renderEn(<MobStats enemy={byName('Bribed Captain')} dungeon={dungeon} />)
    // 7,783,812 × 2.21 = 17,202,224.52 → 17,202,225
    expect(screen.getByTestId('mob-health').textContent).toBe('17.20M HP')
  })

  it('shows a boss’s health, though it gives no forces', () => {
    renderEn(<MobStats enemy={byName('Xathuux the Annihilator')} dungeon={dungeon} />)
    expect(screen.getByText('no forces')).toBeDefined()
    // 23,648,734 × 2.30 = 54,392,088.2 → 54,392,088
    expect(screen.getByTestId('mob-health').textContent).toBe('54.39M HP')
  })

  it('follows the level the page provides', () => {
    renderEn(
      <KeyLevelProvider level={20}>
        <MobStats enemy={byName('Bribed Captain')} dungeon={dungeon} />
      </KeyLevelProvider>,
    )
    // 7,783,812 × 5.72 = 44,523,404.64 → 44,523,405
    expect(screen.getByTestId('mob-health').textContent).toBe('44.52M HP')
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/codex/MobStats.test.tsx`
Expected: FAIL. The new health tests find no `mob-health`, and the `cardBelow` tests still see
the forces count, since the prop does not exist yet.

- [ ] **Step 3: Rewrite `MobStats`**

Replace the body of `src/components/codex/MobStats.tsx`, keeping its ABOUTME lines, with:

```tsx
import { contribution, scoreColor } from '../../lib/contribution'
import { enemyHealth } from '../../lib/health'
import { useI18n } from '../../lib/i18n/context'
import { useKeyLevel } from '../../lib/keyLevel'
import type { Dungeon, Enemy } from '../../lib/types'

export default function MobStats({
  enemy,
  dungeon,
  cardBelow = false,
}: {
  enemy: Enemy
  dungeon: Dungeon
  /**
   * True where `MobCard` is mounted right below, as in the route's mob panel: its header already
   * gives the forces count and one unit's health, so this block keeps the share and the score
   * alone. False in the map tooltip, the default, where there is no `MobCard` beneath and the
   * forces count is the primary number.
   */
  cardBelow?: boolean
}) {
  const { t, plural, formatPercent, formatHealth } = useI18n()
  const level = useKeyLevel()
  const { count, share, score } = contribution(enemy, dungeon)

  // `MobCard`'s header says `common.noForce` and the health whenever it is mounted right below:
  // printing either again here would be the duplication `cardBelow` exists to avoid. A forceless
  // mob has no share and no score either, so nothing is left to show.
  if (cardBelow && count === 0) return null

  return (
    <div className="flex items-baseline gap-2 text-xs">
      {!cardBelow &&
        (count > 0 ? (
          <span className="font-semibold text-ink-100 tabular-nums">{plural('common.forces', count)}</span>
        ) : (
          <span className="text-ink-400">{t('common.noForce')}</span>
        ))}
      {count > 0 && (
        <span data-testid="mob-share" className="text-ink-400 tabular-nums">
          {formatPercent(share, 2)} {t('map.share')}
        </span>
      )}
      {!cardBelow && (
        <span data-testid="mob-health" className="text-ink-400 tabular-nums">
          {t('common.health', { n: formatHealth(enemyHealth(enemy, level)) })}
        </span>
      )}
      {score != null && (
        <span className="ml-auto text-ink-400">
          {t('map.score')}{' '}
          <span
            data-testid="mob-score"
            className="font-semibold tabular-nums"
            style={{ color: scoreColor(score) }}
          >
            {score.toFixed(1)}
          </span>
        </span>
      )}
    </div>
  )
}
```

Update the ABOUTME's first line to name the health:
`// ABOUTME: A mob's forces, its share of the dungeon's requirement, its health and MDT's efficiency score.`

In `src/components/route/MobPanel.tsx`, replace

```tsx
      {/* `showForces` is false here: `MobCard`'s own header, mounted right below, already
          gives the forces count — this block is only for the share and the score. */}
      <MobStats enemy={enemy} dungeon={dungeon} showForces={false} />
```

with

```tsx
      {/* `cardBelow`: `MobCard`'s own header, mounted right below, already gives the forces
          count and the health — this block is only for the share and the score. */}
      <MobStats enemy={enemy} dungeon={dungeon} cardBelow />
```

- [ ] **Step 4: Run the tests that mount `MobStats`**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/codex/MobStats.test.tsx src/components/route/MobPanel.test.tsx src/components/map/DungeonMap.test.tsx --reporter=verbose`
Expected: all green, with no console output.

Then grep the tree for `showForces`, for example with the Grep tool on `src/`. Expected: no
match left.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`

```bash
git add src/components/codex/MobStats.tsx src/components/codex/MobStats.test.tsx src/components/route/MobPanel.tsx
git commit -F - <<'EOF'
Show a unit's health in the map tooltip

The tooltip is the codex's equivalent of MDT's enemy card. A boss gives
no forces, yet its health is the one a group most wants, so the health
shows whether the mob counts or not.

showForces becomes cardBelow: the mob panel hides both the count and the
health for the same reason, the card mounted right below says them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: Each pull's total health in the route panel

**Files:**
- Modify: `src/components/route/RoutePanel.tsx`, its imports, the `useI18n()` destructuring, and
  the pull row's footer (the `<div className="flex items-center gap-1 px-2 pb-1.5 text-[10px]">`
  that holds the briefing button)
- Test: `src/components/route/RoutePanel.test.tsx`, `describe('Pull list', …)`

**Interfaces:**
- Consumes: `pullHealth`, `DEFAULT_KEY_LEVEL` (Task 2); `formatHealth` and `'common.health'`
  (Task 3); `useKeyLevel`, `KeyLevelProvider` (Task 4).
- Produces: `data-testid="pull-health"` in each non-empty pull's footer.

- [ ] **Step 1: Write the failing tests**

In `src/components/route/RoutePanel.test.tsx`, add these imports:

```tsx
import { DEFAULT_KEY_LEVEL, pullHealth } from '../../lib/health'
import { formatHealth } from '../../lib/i18n/format'
import { KeyLevelProvider } from '../../lib/keyLevel'
```

Then add to `describe('Pull list', …)`:

```tsx
  it('gives each pull its total health at the level on the page', () => {
    const { container } = mount()
    const rows = container.querySelectorAll('ol > li')
    packs.slice(0, 2).forEach((pack, i) => {
      // `pullHealth` is pinned against MDT's numbers in health.test.ts; this proves the row sums
      // its own pull's clones, at the page's level, and names the unit.
      const total = pullHealth(pack.members, lookup, DEFAULT_KEY_LEVEL)
      expect(total).toBeGreaterThan(0)
      expect(within(rows[i] as HTMLElement).getByTestId('pull-health').textContent).toBe(
        `${formatHealth('en', total)} HP`,
      )
    })
  })

  it('recomputes the totals at the level the page provides', () => {
    const { container } = mount({}, (ui) => renderEn(<KeyLevelProvider level={18}>{ui}</KeyLevelProvider>))
    const first = container.querySelector('ol > li') as HTMLElement
    expect(within(first).getByTestId('pull-health').textContent).toBe(
      `${formatHealth('en', pullHealth(packs[0].members, lookup, 18))} HP`,
    )
  })

  it('shows no health on an empty pull', () => {
    const { container } = mount({ route: emptyRoute(SLUG, MDT_INDEX) })
    expect(container.querySelector('[data-testid="pull-health"]')).toBeNull()
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx -t "health"`
Expected: FAIL, because no `pull-health` element exists.

- [ ] **Step 3: Implement**

In `src/components/route/RoutePanel.tsx`:
- import `pullHealth` from `'../../lib/health'` and `useKeyLevel` from `'../../lib/keyLevel'`;
- add `formatHealth` to the panel's `useI18n()` destructuring, the one that already yields
  `formatPercent`;
- add `const level = useKeyLevel()` right below it;
- in the pull row's footer, replace

```tsx
                    {isOpen ? t('route.hide') : t('route.briefing')}
                  </button>
                  <span className="flex-1" />
```

with

```tsx
                    {isOpen ? t('route.hide') : t('route.briefing')}
                  </button>
                  {/* The footer rather than the top line, which already carries the mob list
                      and the forces and is where a long pull truncates. */}
                  {mobs.length > 0 && (
                    <span data-testid="pull-health" className="text-ink-500 tabular-nums">
                      {t('common.health', { n: formatHealth(pullHealth(pull.clones, lookup, level)) })}
                    </span>
                  )}
                  <span className="flex-1" />
```

- [ ] **Step 4: Run the panel's tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RoutePanel.test.tsx --reporter=verbose`
Expected: all green, with no console output.

- [ ] **Step 5: Typecheck, then commit**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`

```bash
git add src/components/route/RoutePanel.tsx src/components/route/RoutePanel.test.tsx
git commit -F - <<'EOF'
Show each pull's total health at the key level

Summed clone by clone, as MDT's own pull total is. It sits in the row's
footer, which had room, rather than on the top line, where the mob list
already truncates on a long pull.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: The key-level field, built but not yet wired in

**Files:**
- Create: `src/components/KeyLevelField.tsx`
- Test: `src/components/KeyLevelField.test.tsx`
- Modify: `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`, in the `// Dungeon page` section,
  after `'dungeon.route'`
- Modify: `.claude/skills/testing/SKILL.md`, the Integration row: add `KeyLevelField` after
  `` `DungeonGrid`, ``

**Interfaces:**
- Consumes: `MIN_KEY_LEVEL`, `MAX_KEY_LEVEL` (Task 2).
- Produces: `KeyLevelField({ level: number, onChange: (level: number) => void })`, labelled by
  `'dungeon.keyLevel'` (`'Key level'` in English, `'Niveau de clé'` in French).

- [ ] **Step 1: Write the failing tests**

Create `src/components/KeyLevelField.test.tsx`:

```tsx
// ABOUTME: Tests the key-level field: the level it shows, the levels it offers, the one it reports.
// ABOUTME: Controlled, so a recorded onChange is the whole of its effect.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderEn, renderFr } from '../test/render'
import KeyLevelField from './KeyLevelField'

afterEach(cleanup)

describe('KeyLevelField', () => {
  it('shows the level it is given', () => {
    renderEn(<KeyLevelField level={12} onChange={() => {}} />)
    expect((screen.getByLabelText('Key level') as HTMLSelectElement).value).toBe('12')
  })

  it('offers MDT’s levels, +1 to +35', () => {
    renderEn(<KeyLevelField level={10} onChange={() => {}} />)
    const options = [...(screen.getByLabelText('Key level') as HTMLSelectElement).options]
    expect(options).toHaveLength(35)
    expect(options[0].textContent).toBe('+1')
    expect(options[34].textContent).toBe('+35')
  })

  it('reports the level picked, as a number', () => {
    const picked: number[] = []
    renderEn(<KeyLevelField level={10} onChange={(n) => picked.push(n)} />)
    fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '15' } })
    expect(picked).toEqual([15])
  })

  it('is labelled in French', () => {
    renderFr(<KeyLevelField level={10} onChange={() => {}} />)
    expect(screen.getByLabelText('Niveau de clé')).toBeDefined()
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/KeyLevelField.test.tsx`
Expected: FAIL, because `./KeyLevelField` does not exist.

- [ ] **Step 3: Implement**

Add to `src/lib/i18n/en.ts`, after `'dungeon.route'`:

```ts
  'dungeon.keyLevel': 'Key level',
```

Add to `src/lib/i18n/fr.ts`, after `'dungeon.route'`:

```ts
  'dungeon.keyLevel': 'Niveau de clé',
```

Create `src/components/KeyLevelField.tsx`:

```tsx
// ABOUTME: The key level a route is read at: a select of MDT's levels, +1 to +35.
// ABOUTME: Controlled — it shows the level it is given and reports the one picked.

import { MAX_KEY_LEVEL, MIN_KEY_LEVEL } from '../lib/health'
import { useI18n } from '../lib/i18n/context'

const LEVELS = Array.from({ length: MAX_KEY_LEVEL - MIN_KEY_LEVEL + 1 }, (_, i) => MIN_KEY_LEVEL + i)

/**
 * A select rather than a typed number. A level typed digit by digit passes through every
 * intermediate value, 1 on the way to 12, and in a session each one would reach every
 * participant. A select commits one level per choice, and offers no level MDT does not.
 */
export default function KeyLevelField({
  level,
  onChange,
}: {
  level: number
  onChange: (level: number) => void
}) {
  const { t } = useI18n()
  return (
    <label className="flex items-center gap-1.5 text-[11px] text-ink-400">
      {t('dungeon.keyLevel')}
      <select
        value={level}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rounded border border-ink-700 bg-ink-900 px-1.5 py-1 text-xs text-ink-100 tabular-nums focus:border-gold-500 focus:outline-none"
      >
        {LEVELS.map((n) => (
          <option key={n} value={n}>
            +{n}
          </option>
        ))}
      </select>
    </label>
  )
}
```

In `.claude/skills/testing/SKILL.md`, in the Integration row, change `` `DungeonGrid`, `` to
`` `DungeonGrid`, `KeyLevelField`, ``.

- [ ] **Step 4: Run the tests and typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/KeyLevelField.test.tsx --reporter=verbose`
Then: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: PASS, and no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/KeyLevelField.tsx src/components/KeyLevelField.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts .claude/skills/testing/SKILL.md
git commit -F - <<'EOF'
Add a field to pick the key level, from MDT's +1 to +35

A select rather than a typed number: in a session, typing 12 would
broadcast 1 on the way. Not mounted yet: the level belongs to the route
document, which the raid-marker work (#88) is rewriting.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

- [ ] **Step 6: Run the whole gate for tasks 1 to 7**

Run, one at a time:
- `export PATH="/c/Program Files/nodejs:$PATH"; npm test -- --reporter=verbose > "C:/Users/damien/AppData/Local/Temp/claude/s/052559916614/scratchpad/test-1-7.txt" 2>&1`
- `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
- `export PATH="/c/Program Files/nodejs:$PATH"; npm run build`

Expected: all green. In the saved output, no console line belongs to a passing test, apart from
the known lines `.claude/skills/testing/SKILL.md` documents.

---

### Task 8: The level in the route document, wired into the page (after #88 merges)

**Do not start this task until #88 is merged.** Check with:
`export PATH="/c/Program Files/GitHub CLI:$PATH"; gh pr list --search "Closes #88" --state merged`

If it lists nothing, stop and report that the task waits on #88.

**Files:**
- Modify: `src/lib/mdt/useRouteDoc.ts`: `readRoute`, `RouteActions`, the actions object
  (`setName`'s neighbour), `importRoute` and `reset`
- Test: `src/lib/mdt/useRouteDoc.test.tsx`
- Modify: `src/components/route/RoutePanel.test.tsx`: the `recorder()` actions gain
  `setDifficulty: log('setDifficulty')`
- Modify: `src/routes/DungeonPage.tsx`: the provider and the field
- Test: `src/routes/DungeonPage.test.tsx`
- Create: `e2e/key-level.spec.ts`
- Modify: `.claude/skills/testing/SKILL.md`, the end-to-end list and table row
- Modify: `README.md`, the `## Routes` bullet list

**Interfaces:**
- Consumes: `keyLevel`, `enemyHealth` (Task 2); `formatHealth` (Task 3); `KeyLevelProvider`
  (Task 4); `KeyLevelField` (Task 7).
- Produces: `RouteActions.setDifficulty(level: number): void`, and `Route.difficulty` filled in
  by `useRouteDoc`.

- [ ] **Step 1: Rebase on `main`, which now holds #88**

Run `git fetch origin main`, then `git rebase origin/main`.

This branch has never been pushed, so no force push will follow. Expect conflicts only in
`src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`, where #88 added strings: keep both sides. Then
run `npm test` and `npm run typecheck`, and expect green before going on.

- [ ] **Step 2: Read how #88 stores its state**

Run `git log --oneline origin/main -5`, find #88's squash commit, and read
`git show <sha> -- src/lib/mdt/useRouteDoc.ts`.

The steps below follow the document as it stood before #88: a route-level value is a key of
`doc.getMap('route')`, written by a bare `doc.transact`, like `setName`. If #88 introduced a
different convention for route-level state, follow it instead, and say so in your report.

- [ ] **Step 3: Write the failing route-document tests**

Add to `src/lib/mdt/useRouteDoc.test.tsx`. `mount`, `SLUG` and `MDT_INDEX` already exist there;
import `emptyRoute` and `routeToLua` from `./route`, and `encodeMdtString` and
`decodeMdtString` from `./string`, if they are not imported yet.

```tsx
describe('Key level', () => {
  /** A real MDT string for this dungeon, carrying `difficulty` when given one. */
  const withDifficulty = (difficulty?: number) =>
    encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, 'Levelled'), difficulty }))
  const exportedDifficulty = (route: Route) => decodeMdtString(encodeMdtString(routeToLua(route))).table.get('difficulty')

  it('reads an imported route’s difficulty', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(result.current.route.difficulty).toBe(17)
  })

  it('leaves a fresh route without one, and exports none', () => {
    const { result } = mount()
    expect(result.current.route.difficulty).toBeUndefined()
    expect(exportedDifficulty(result.current.route)).toBeUndefined()
  })

  it('exports an untouched import’s difficulty unchanged', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(exportedDifficulty(result.current.route)).toBe(17)
  })

  it('exports the level set here', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    act(() => result.current.actions.setDifficulty(12))
    expect(result.current.route.difficulty).toBe(12)
    expect(exportedDifficulty(result.current.route)).toBe(12)
  })

  it('lets a new import replace the level set here', () => {
    const { result } = mount()
    act(() => result.current.actions.setDifficulty(12))
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(result.current.route.difficulty).toBe(17)
    act(() => result.current.actions.setDifficulty(12))
    act(() => void result.current.actions.importRoute(withDifficulty()))
    expect(result.current.route.difficulty).toBeUndefined()
  })

  it('drops the level on reset', () => {
    const { result } = mount()
    act(() => result.current.actions.setDifficulty(12))
    act(() => result.current.actions.reset())
    expect(result.current.route.difficulty).toBeUndefined()
  })

  it('keeps the level across a reload', () => {
    const first = mount()
    act(() => first.result.current.actions.setDifficulty(14))
    first.unmount()
    const { result } = mount()
    expect(result.current.route.difficulty).toBe(14)
  })

  it('shares the level with the session', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('LEVEL1', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('LEVEL1', 'guest'))
    act(() => host.result.current.actions.setDifficulty(16))
    await waitFor(() => expect(guest.result.current.route.difficulty).toBe(16))
  })
})
```

Before relying on `'LEVEL1'`, check that the file's own note on room codes allows it: the
comment near line 40 warns about stale peers bleeding between tests that share a code. Pick a
code no other test in the file uses.

- [ ] **Step 4: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx -t "Key level"`
Expected: FAIL. `difficulty` is undefined after an import, and `setDifficulty` is not a
function.

- [ ] **Step 5: Implement in `useRouteDoc.ts`**

In `readRoute`, after `const source = decodeSource(…)`:

```ts
  // Set here once somebody picks a level; until then, the level the imported preset came with,
  // which `source` carries and `routeToLua` writes back unchanged.
  const stored = root.get('difficulty')
  const fromSource = source?.get('difficulty')
  const difficulty = typeof stored === 'number' ? stored : typeof fromSource === 'number' ? fromSource : undefined
```

Add `difficulty,` to the object `readRoute` returns.

If the name `stored` collides with the existing `const stored = root.get('objects')`, name this
one `storedDifficulty`.

In `interface RouteActions`, after `setName`:

```ts
  /**
   * The key level health is shown at: MDT's `difficulty`, shared with the session and written on
   * export. Outside the undo history, like the name.
   */
  setDifficulty(level: number): void
```

In the actions object, after `setName`:

```ts
      setDifficulty: (level) => doc.transact(() => doc.getMap('route').set('difficulty', level)),
```

In `importRoute`'s transaction, after `root.set('source', mdtString)`:

```ts
          // The level set for the route this replaces is not this preset's: its own, from
          // `source`, takes over, or none.
          root.delete('difficulty')
```

In `reset`'s transaction, after `root.delete('source')`:

```ts
          root.delete('difficulty')
```

In `src/components/route/RoutePanel.test.tsx`'s `recorder()`, add
`setDifficulty: log('setDifficulty'),` after `setName`.

- [ ] **Step 6: Run the route-document tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`
Expected: all green, with no console output.

- [ ] **Step 7: Write the failing page test**

Add to `src/routes/DungeonPage.test.tsx`. `openEn`, `at`, `loaded`, `SLUG` (`altar-of-fangs`)
and `lookup` already exist there. Import `enemyHealth` from `'../lib/health'` and `formatHealth`
from `'../lib/i18n/format'`, plus `act` and `fireEvent` from `@testing-library/react` if the file
lacks them.

```tsx
describe('Key level', () => {
  it('shows the level in the header, +10 for a fresh route', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect((screen.getByLabelText('Key level') as HTMLSelectElement).value).toBe('10')
  })

  it('recomputes the health on the cards when the level changes', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Key level'), { target: { value: '15' } })
    })
    const card = container.querySelector<HTMLElement>('article[data-npc]')!
    const enemy = lookup.enemyById.get(Number(card.dataset.npc))!
    // `enemyHealth` and `formatHealth` are pinned against MDT in their own tests; this proves the
    // page hands its cards the level picked in its header.
    expect(within(card).getByTestId('mob-health').textContent).toBe(
      `${formatHealth('en', enemyHealth(enemy, 15))} HP`,
    )
  })
})
```

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx -t "Key level"`
Expected: FAIL. There is no field labelled "Key level".

- [ ] **Step 8: Write the end-to-end scenarios, and watch them fail**

Create `e2e/key-level.spec.ts`. It imports nothing from `src/`: the expected health is worked
out by hand, like the unit tests', so the suite needs no bundler to read the app's modules.

```ts
// ABOUTME: The key level in real browsers: a link carries it, a session shares it, health follows it.
// ABOUTME: The expected health is worked out by hand from MDT's function, as the unit tests' are.

import { expect, test } from '@playwright/test'
import { acceptInvitation, newParticipant, openSession } from './fixtures'

const SLUG = 'murder-row'
/** Bribed Captain: 7,783,812 base health, no `isBoss`. */
const CAPTAIN = 252529

test('a link carries the key level, and the codex shows health at it', async ({ page, browser }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await page.getByLabel('Key level').selectOption('14')
  await page.getByRole('button', { name: 'Copy a link to this route' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const context = await newParticipant(browser)
  const second = await context.newPage()
  try {
    await second.goto(link)
    await second.getByRole('button', { name: 'Load this route' }).click()
    await expect(second.getByLabel('Key level')).toHaveValue('14')

    await second.goto(`./#/d/${SLUG}/codex/mob/${CAPTAIN}`)
    // +14: 1.2 × 1.07^9 × 1.1^4 = 3.230026 → 3.23; 7,783,812 × 3.23 = 25,141,712.76 → 25,141,713
    const card = second.locator(`article[data-npc="${CAPTAIN}"]`).first()
    await expect(card.getByTestId('mob-health')).toHaveText('25.14M HP')
  } finally {
    await context.close()
  }
})

test('a session shares the key level', async ({ page, browser }) => {
  await openSession(page, SLUG, 'Host')
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)

  const guest = await newParticipant(browser)
  const guestPage = await guest.newPage()
  try {
    await acceptInvitation(guestPage, SLUG, room, 'Guest')
    await page.getByLabel('Key level').selectOption('22')
    await expect(guestPage.getByLabel('Key level')).toHaveValue('22')
  } finally {
    await guest.close()
  }
})
```

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/key-level.spec.ts`
Expected: both FAIL. No field is labelled "Key level" yet: the page is wired in Step 9. The
Playwright web server builds the app itself, so this run tests the current code.

- [ ] **Step 9: Wire the page**

In `src/routes/DungeonPage.tsx`:
- import `KeyLevelField` from `'../components/KeyLevelField'`, `KeyLevelProvider` from
  `'../lib/keyLevel'`, and `keyLevel` from `'../lib/health'`;
- compute `const level = keyLevel(route.difficulty)` next to the other values derived from
  `route`;
- wrap the returned `<div className="flex h-full flex-col">…</div>` in
  `<KeyLevelProvider level={level}>…</KeyLevelProvider>`;
- add the field as the first child of `DungeonHeader`, before the collaboration badge:

```tsx
        <KeyLevelField level={level} onChange={actions.setDifficulty} />
```

- [ ] **Step 10: Run the page and end-to-end tests**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: all green, with no console output.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/key-level.spec.ts`
Expected: both scenarios pass.

Then run the whole end-to-end suite, keeping its output:
`export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > "C:/Users/damien/AppData/Local/Temp/claude/s/052559916614/scratchpad/e2e.txt" 2>&1`

Expected: green. A relay `internal error` line is the intermittent the testing skill
documents; it is not yours to chase.

- [ ] **Step 11: Documentation**

In `README.md`, in `## Routes`'s bullet list, after the bullet on the cumulative forces, add:

```
- pick the **key level**, +1 to +35 (+10 until you pick one): every health on the page — a
  mob's on its card and on the map, a pull's total in its row — is the one MDT shows at that
  level. The level belongs to the route, as MDT's `difficulty`: a session shares it, and an
  export carries it;
```

In `.claude/skills/testing/SKILL.md`:
- add `e2e/key-level.spec.ts` to the list of specs under "The end-to-end suite", in
  alphabetical order;
- add to the End-to-end row's text, before "plus one smoke test": "a key level chosen in one
  browser arriving through a route link and through a session, and a card's health following
  it;".

- [ ] **Step 12: Full gate, then commit**

Run `npm test -- --reporter=verbose`, `npm run typecheck`, `npm run build`, and
`npm run test:e2e`. Expect all green, with pristine output.

```bash
git add src/lib/mdt/useRouteDoc.ts src/lib/mdt/useRouteDoc.test.tsx src/components/route/RoutePanel.test.tsx src/routes/DungeonPage.tsx src/routes/DungeonPage.test.tsx e2e/key-level.spec.ts README.md .claude/skills/testing/SKILL.md
git commit -F - <<'EOF'
Keep the key level in the route, and pick it from the dungeon header

The level is MDT's difficulty: an import shows its own, a session shares
it, and an export carries it. An import nobody changes re-exports its
difficulty unchanged, and a route made here gains the key only once a
level is picked. The field sits in the header so the level the health is
computed at is on screen in both the Codex and the Route view.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

## After the last task

The controller opens the pull request against `main`. Its body:
- says what changed;
- carries the rulings (Tyrannical, the tie rule, `ignoreFortified`);
- ends with `Closes #90` and the Claude Code attribution line.

Damien merges every PR himself.
