# The efficiency score's colour — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `MobStats` paints a mob's efficiency score the colour MDT paints it, rated against the
dungeon's typical score on MDT's ratio scale.

**Architecture:** `src/lib/contribution.ts` gains `typicalScore(dungeon)`, MDT's median, and
`scoreColor` takes that typical value as a second argument. `MobStats` passes it.

**Tech Stack:** React 19, TypeScript, Vitest 4 (node and jsdom).

**Spec:** `docs/plans/2026-12-14-score-colour-design.md`

## Global Constraints

- Expected colours and medians are hand-derived from the raw `count`, `health` and
  `totalCount` with MDT's formula, never copied from our own output.
- Every test output pristine; run the suite with `--reporter=verbose` to see console output of
  passing tests.
- Bash on this machine: `export PATH="/c/Program Files/nodejs:$PATH";` before `node`/`npm`/`npx`.

---

### Task 1: MDT's typical score and ratio scale

**Files:**
- Modify: `src/lib/contribution.ts`, `src/lib/contribution.test.ts`

**Interfaces:**
- Produces: `typicalScore(dungeon: Dungeon): number | null`;
  `scoreColor(score: number, typical: number | null): string`.

- [ ] **Step 1: Write the failing tests.** In `contribution.test.ts`, load
  `ruby-life-pools` beside `murder-row`, then:
  - `scoreColor(x, x)` is `#ffff00`, `scoreColor(2x, x)` `#00ff00`, `scoreColor(x / 2, x)`
    `#ff0000`; `4x` stays green and `x / 10` red; `scoreColor(3, 4)` is `#ff9500` and
    `scoreColor(7, 4)` `#31ff00`; `scoreColor(0, 4)` and a negative score are `#ff0000`.
  - The existing ramp tests keep their colours, called with `null`.
  - `typicalScore` on a dungeon built from `dungeon` with `totalCount: 650` and enemies of
    1,000,000 health, so a mob's score equals its forces: `[8, 1, 3]` gives 3, `[8, 1, 5, 3]`
    gives 4, an `isBoss` mob of 100 forces, a zero-force mob and a no-health mob change
    nothing, and a dungeon of only those gives `null`.
  - Murder Row: `typicalScore` is 2.5283 to four places, and Bribed Captain's colour is
    `#2eff00`.
  - Ruby Life Pools: the dungeon has an `isBoss` mob with forces (a guard, so the next assertion
    means what it says), and `typicalScore` is 2.5718 to four places, not 3.2330.

- [ ] **Step 2: Run them and watch them fail.**
  `npx vitest run src/lib/contribution.test.ts`. Expected: `typicalScore` is not exported, and
  `scoreColor` ignores its second argument.

- [ ] **Step 3: Implement.**

```ts
export function typicalScore(dungeon: Dungeon): number | null {
  const scores = dungeon.enemies
    .filter((e) => !e.isBoss)
    .map((e) => contribution(e, dungeon).score)
    .filter((s): s is number => s !== null)
    .sort((a, b) => a - b)
  if (scores.length === 0) return null
  const middle = (scores.length - 1) / 2
  return (scores[Math.floor(middle)] + scores[Math.ceil(middle)]) / 2
}

export function scoreColor(score: number, typical: number | null): string {
  const v = typical === null ? score / 10 : score <= 0 ? 0 : 0.5 + 0.5 * Math.log2(score / typical)
  return `#${channel(2 * (1 - v))}${channel(2 * v)}00`
}
```

  Doc comments transcribe MDT's lines and say why `isBoss` is read here.

- [ ] **Step 4: Run the file again.** Expected: green.

### Task 2: `MobStats` passes the typical score

**Files:**
- Modify: `src/components/codex/MobStats.tsx`, `src/components/codex/MobStats.test.tsx`

- [ ] **Step 1: Change the colour test** to expect
  `scoreColor(exact, typicalScore(dungeon))`, and add the hand-derived `#2eff00` so the test
  fails if `MobStats` passes no typical value. Correct its comment's stale unrounded score:
  4.4622, displayed 4.5.
- [ ] **Step 2: Watch it fail**, then pass `typicalScore(dungeon)` in `MobStats`.
- [ ] **Step 3: Run the file again.** Expected: green.

### Task 3: The rank invariant

**Files:**
- Modify: `AGENTS.md`

- [ ] **Step 1:** Reword the rank bullet: what a mob is shown as follows its rank, and a number
  MDT computes from its `isBoss` follows its `isBoss`, naming `typicalScore`.

### Task 4: Verify

- [ ] `npm test -- --reporter=verbose`: green and pristine.
- [ ] `npm run typecheck` and `npm run build`: green.
