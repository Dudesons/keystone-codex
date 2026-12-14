# The map's legend on small screens — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the map's legend opens by itself only in a window at least 640 px wide and 500 px tall,
follows the window until the reader presses *Legend*, and says its state with `aria-pressed`.

**Architecture:** `src/lib/media.ts` holds two `matchMedia` hooks, `useMinWidth` (moved from
`docking.ts`) and `useMinHeight`. `DungeonMap` reads both against `LEGEND_OPENS_FROM` and keeps the
reader's choice as `boolean | null`: `showLegend = legendChoice ?? roomy`. The jsdom stub in
`src/test/viewport.ts` learns `(min-height: Npx)`.

**Tech Stack:** React 19, TypeScript, Vitest 4 (jsdom), Playwright.

**Spec:** `docs/plans/2026-12-14-legend-on-small-screens-design.md`

## Global Constraints

- Nothing changes at 768 × 1024, 1024 × 768 or 1280 × 720: the legend opens there as today.
- Nothing is stored: no `localStorage` key.
- Every test output pristine; run the suite with `--reporter=verbose` to see console output of passing tests.
- Every new end-to-end assertion is watched failing before it passes.
- Bash on this machine: `export PATH="/c/Program Files/nodejs:$PATH";` before `node`/`npm`/`npx`.

---

### Task 1: The window-size hooks

**Files:**
- Create: `src/lib/media.ts`, `src/lib/media.test.tsx`
- Modify: `src/lib/docking.ts` (drop its private `useMinWidth`, import it)
- Modify: `src/test/viewport.ts` (answer `(min-height: Npx)`, `layOutAt(width, height = 720)`)

**Interfaces:**
- Produces: `useMinWidth(px: number): boolean`, `useMinHeight(px: number): boolean`; `layOutAt(width: number, height?: number): void`.

- [ ] **Step 1: Write the failing tests** — `src/lib/media.test.tsx`:

```tsx
// ABOUTME: Tests the hooks that say whether the window is at least so wide, or so tall.
// ABOUTME: Sizes go through the test viewport's `matchMedia`; the hooks through a real render.

// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia, layOutAt } from '../test/viewport'
import { useMinHeight, useMinWidth } from './media'

afterEach(cleanup)
beforeAll(installMatchMedia)
beforeEach(() => layOutAt(1280))

describe('useMinHeight', () => {
  it.each([
    [499, false],
    [500, true],
  ])('at %i px tall says %s for 500', (height, tall) => {
    layOutAt(1280, height)
    expect(renderHook(() => useMinHeight(500)).result.current).toBe(tall)
  })

  it('follows the window as it shortens', () => {
    const { result } = renderHook(() => useMinHeight(500))
    expect(result.current).toBe(true)
    act(() => layOutAt(1280, 375))
    expect(result.current).toBe(false)
  })

  it('answers to the height alone', () => {
    layOutAt(375, 812)
    expect(renderHook(() => useMinHeight(500)).result.current).toBe(true)
  })
})

describe('useMinWidth', () => {
  it('answers to the width alone', () => {
    layOutAt(812, 375)
    expect(renderHook(() => useMinWidth(640)).result.current).toBe(true)
  })
})
```

- [ ] **Step 2: Run them and watch them fail** — `npx vitest run src/lib/media.test.tsx`. Expected: the file fails to load, since `./media` does not exist.

- [ ] **Step 3: Teach the stub the height** — in `src/test/viewport.ts`, the window becomes `{ width: 1280, height: 720 }`; the query parser accepts `^\(min-(width|height): (\d+)px\)$` and still throws on anything else; `matches` compares the named side; `layOutAt(width: number, height = 720)` sets both and tells every listener. Update both `ABOUTME` lines and the doc comments: 1280 × 720 until a test says otherwise, the height of Playwright's "Desktop Chrome".

- [ ] **Step 4: Write `src/lib/media.ts`** — move `useMinWidth` out of `docking.ts`, its body becoming a private `useMatches(query)`; add `useMinHeight(px)` as `useMatches(\`(min-height: ${px}px)\`)`. `docking.ts` imports `useMinWidth` from `./media` and drops `useCallback`/`useSyncExternalStore` from its imports.

- [ ] **Step 5: Run and watch them pass** — `npx vitest run src/lib/media.test.tsx src/lib/docking.test.tsx src/routes/DungeonPage.test.tsx`. Expected: all pass; `docking` and `DungeonPage` prove the move changed nothing.

- [ ] **Step 6: Commit** — `Read the window's height as well as its width`. Part of #85.

### Task 2: End-to-end — the legend on arrival, at every size

**Files:**
- Modify: `e2e/layout.spec.ts`

- [ ] **Step 1: Write the failing scenarios.**
  - Each entry of `SIZES` gains `legend: boolean`: `false` for the phone, `true` for the two tablets and the laptop.
  - The codex and route test adds, after the map width:
    ```ts
    await expect(page.getByRole('button', { name: 'Legend', exact: true })).toHaveAttribute(
      'aria-pressed',
      String(size.legend),
    )
    await expect(page.getByText('PIPS', { exact: true })).toBeVisible({ visible: size.legend })
    ```
  - In `reading on a phone`: open the codex page, tap *Map* in the *Show* group, assert `PIPS` hidden, tap *Legend*, assert `PIPS` visible.
  - A new `describe` for a phone held sideways, `{ viewport: { width: 812, height: 375 }, isMobile: true, hasTouch: true }`: on the codex page, with the map in front, `PIPS` hidden and *Legend* `aria-pressed="false"`.

- [ ] **Step 2: Run and watch them fail** — `npx playwright test e2e/layout.spec.ts`. Expected: every size fails on `aria-pressed` (the button has none yet); the phone and sideways scenarios fail on `PIPS` being visible.

- [ ] **Step 3: Leave them failing** — they pass at the end of Task 3. No commit yet.

### Task 3: The legend's rule in `DungeonMap`

**Files:**
- Modify: `src/components/map/DungeonMap.tsx`
- Modify: `src/components/map/DungeonMap.test.tsx`
- Modify: `src/components/SiteFooter.tsx` (its comment only)

**Interfaces:**
- Consumes: `useMinWidth`, `useMinHeight` (Task 1); `installMatchMedia`, `layOutAt` (Task 1).
- Produces: `export const LEGEND_OPENS_FROM = { width: 640, height: 500 } as const`.

- [ ] **Step 1: Write the failing jsdom tests** — in `DungeonMap.test.tsx`:
  - `installMatchMedia()` at the end of the existing `beforeAll`, and `beforeEach(() => layOutAt(1280))`.
  - A `describe('The legend and the window')`, reading the legend's presence by its `PIPS` heading and the button by `getByRole('button', { name: en['map.legend'] })`:
    - closed, `aria-pressed="false"`, at 375 × 812, 812 × 375, 639 × 500 and 640 × 499;
    - open, `aria-pressed="true"`, at 640 × 500, 768 × 1024, 1024 × 768 and 1280 × 720;
    - at 375 × 812 the button still opens it;
    - mounted at 1280, it closes at `act(() => layOutAt(375, 812))` and opens again at `layOutAt(1280)`;
    - opened by the reader at 375 × 812, it stays open across 1280 and back;
    - closed by the reader at 1280, it stays closed across 375 × 812 and back.

- [ ] **Step 2: Run and watch them fail** — `npx vitest run src/components/map/DungeonMap.test.tsx`. Expected: the closed cases and `aria-pressed` fail; the existing legend tests still pass.

- [ ] **Step 3: Implement.**
  - `LEGEND_OPENS_FROM`, with a doc comment saying why each number.
  - `const wide = useMinWidth(LEGEND_OPENS_FROM.width)` and `const tall = useMinHeight(LEGEND_OPENS_FROM.height)`, both called unconditionally.
  - `const [legendChoice, setLegendChoice] = useState<boolean | null>(null)` and `const showLegend = legendChoice ?? (wide && tall)`; `onToggleLegend={() => setLegendChoice(!showLegend)}`.
  - `aria-pressed={legendOpen}` on the HUD's *Legend* button.
  - The doc comment over `showLegend` keeps its reasoning and says it holds where the window has room; a second comment says what the choice is and why it is not stored. The `pointer-events-none` comment in `Legend` says "open from the start where there is room". `SiteFooter`'s comment notes that on a phone the credit is one tap away.

- [ ] **Step 4: Run and watch them pass** — the jsdom file, then `npx playwright test e2e/layout.spec.ts`. Expected: all pass.

- [ ] **Step 5: Commit** — `Keep the map's legend closed on a phone until it is asked for`, with the e2e changes. Part of #85.

### Task 4: Docs

**Files:**
- Modify: `README.md` (the narrow-screen paragraph)
- Modify: `.claude/skills/testing/SKILL.md` (the `matchMedia` paragraph, the end-to-end row)

- [ ] **Step 1:** README: one sentence — the map's *Legend* opens by itself only in a window at least 640 px wide and 500 px tall; on a phone it waits for its button.
- [ ] **Step 2:** Testing skill: the stub answers `(min-width: Npx)` and `(min-height: Npx)`, at 1280 × 720 until a test says otherwise; `DungeonMap` asks it too. The end-to-end row names the legend's state on arrival at each size and the phone held sideways. The unit row names `media`.
- [ ] **Step 3: Commit** — `Document the legend on small screens`. Part of #85.

### Task 5: Verify

- [ ] `npm run typecheck` — exit 0.
- [ ] `npx vitest run --reporter=verbose` — all pass, no stray output.
- [ ] `npm run build` — exit 0, no warnings.
- [ ] `npm run test:e2e` — all pass.
