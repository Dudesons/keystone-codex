# A dungeon page that fits tablets and phones — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** below the width where a side panel fits beside the map, fold it into a drawer over the
map, with a switch above the map saying which view is in front, so the map never shrinks to nothing.

**Architecture:** a small module, `src/lib/docking.ts`, decides from `matchMedia` which panels
dock beside the map and which view is in front. `DungeonPage` lays each panel out docked or as a
drawer from that answer, and renders a `ViewSwitch` bar above the map. Four rules move a view to
the front on their own. The shared header learns to wrap.

**Tech Stack:** React 19, React Router 7 (hash routing), Tailwind 4, Vitest 4 with jsdom and
Testing Library, Playwright on Chromium.

**Spec:** [`docs/plans/2026-12-13-responsive-dungeon-page-design.md`](2026-12-13-responsive-dungeon-page-design.md).
Read it before any task: it says why each rule exists.

## Global Constraints

- **Nothing changes at 1280 px and above.** Every existing end-to-end scenario runs at 1280 × 720.
- The right panel (`CodexPanel` or `RoutePanel`) docks from **1024 px**; the route page's left
  column docks from **1280 px**. Those two numbers live in `DOCK_FROM` in `src/lib/docking.ts` and
  nowhere else in script.
- A drawer carries no `transform`, `filter` or `backdrop-filter`: `ArrivalDialog`, inside the route
  panel, is `position: fixed` and must stay positioned on the viewport.
- A closed drawer stays mounted, with the `hidden` attribute.
- Every new UI string has an entry in `src/lib/i18n/en.ts` **and** `src/lib/i18n/fr.ts`
  (`npm run typecheck` fails otherwise).
- Every new code file starts with two `// ABOUTME: ` lines.
- Component and hook tests carry `// @vitest-environment jsdom` at the top, declare
  `afterEach(cleanup)`, and mount through `src/test/render.tsx` (`renderEn`, `openEn`, …).
- Test output must be pristine: run Vitest with `--reporter=verbose` to see console output of
  passing tests.
- Shell on this machine (Git Bash): prefix node and npm commands with
  `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied: use
  `node -e "require('fs').unlinkSync('<path>')"`. Run commands from the worktree root.
- Commits: stage files **by name** (never `git add -u` or `-A`), write the message to a scratch
  file and commit with `git -c user.name="Damien Goldenberg" commit -F <file>`. Imperative subject,
  no `feat:` prefix, a body saying why, and the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`.
- The end-to-end suite builds the app itself: `npm run test:e2e -- e2e/<file>.spec.ts` runs one
  file, and takes a minute or two. Redirect a full run to a file (`npm run test:e2e > out.txt 2>&1`)
  to read it afterwards; the testing skill explains why.

---

### Task 1: Decide which panels dock, and what is in front

**Files:**
- Create: `src/lib/docking.ts`
- Create: `src/test/viewport.ts`
- Test: `src/lib/docking.test.tsx`

**Interfaces:**
- Produces, from `src/lib/docking.ts`:
  - `type PageMode = 'codex' | 'route'`
  - `type View = 'tools' | 'map' | 'panel'`
  - `interface Docked { panel: boolean; tools: boolean }`
  - `const DOCK_FROM = { panel: 1024, tools: 1280 } as const`
  - `function useDocked(): Docked`
  - `function switchViews(mode: PageMode, docked: Docked): View[]`
  - `function inFront(chosen: View, mode: PageMode, docked: Docked): View`
- Produces, from `src/test/viewport.ts`:
  - `function installMatchMedia(): void`
  - `function layOutAt(px: number): void`

- [ ] **Step 1: Write the test viewport helper**

jsdom implements no `matchMedia`. This helper is an environment stub, the same kind as the
`ResizeObserver` stub `DungeonPage.test.tsx` already installs: it answers the one query form the
app asks against a width the test sets.

Create `src/test/viewport.ts`:

```ts
// ABOUTME: Lays a jsdom test out at a chosen window width, through the `matchMedia` jsdom lacks.
// ABOUTME: Answers the one query form the app asks, `(min-width: Npx)`, and announces a change of width.

let width = 1280
const listeners = new Set<() => void>()

function minWidthOf(query: string): number {
  const match = /^\(min-width: (\d+)px\)$/.exec(query)
  if (!match) throw new Error(`the test viewport answers (min-width: Npx) only, not ${query}`)
  return Number(match[1])
}

/**
 * Installs `window.matchMedia`, answering against the width `layOutAt` last set — 1280 px until
 * then, wide enough to dock every panel, which is the layout every test written before narrow
 * screens were supported assumes.
 */
export function installMatchMedia() {
  window.matchMedia = (query: string) => {
    const min = minWidthOf(query)
    return {
      media: query,
      get matches() {
        return width >= min
      },
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => {
        listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener)
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList
  }
}

/**
 * Sets the width the page lays out at, and tells every query listening. Once a page is mounted,
 * call it inside an awaited `act`.
 */
export function layOutAt(px: number) {
  width = px
  for (const listener of [...listeners]) listener()
}
```

- [ ] **Step 2: Write the failing tests**

Create `src/lib/docking.test.tsx`:

```tsx
// ABOUTME: Tests which side panels dock at which width, and what is in front once some have folded.
// ABOUTME: Widths go through the test viewport's `matchMedia`; the hook through a real render.

// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia, layOutAt } from '../test/viewport'
import { DOCK_FROM, inFront, switchViews, useDocked } from './docking'

afterEach(cleanup)
beforeAll(installMatchMedia)
beforeEach(() => layOutAt(1280))

const NONE = { panel: false, tools: false }
const PANEL = { panel: true, tools: false }
const BOTH = { panel: true, tools: true }

describe('useDocked', () => {
  it.each([
    [375, NONE],
    [768, NONE],
    [1023, NONE],
    [1024, PANEL],
    [1279, PANEL],
    [1280, BOTH],
  ])('at %i px docks %o', (width, docked) => {
    layOutAt(width)
    expect(renderHook(() => useDocked()).result.current).toEqual(docked)
  })

  it('follows the window as it narrows', () => {
    const { result } = renderHook(() => useDocked())
    expect(result.current).toEqual(BOTH)
    act(() => layOutAt(DOCK_FROM.panel))
    expect(result.current).toEqual(PANEL)
    act(() => layOutAt(375))
    expect(result.current).toEqual(NONE)
  })
})

describe('switchViews', () => {
  it('offers the map and the codex while the codex is not docked', () => {
    expect(switchViews('codex', NONE)).toEqual(['map', 'panel'])
  })

  it('offers nothing on the codex page once its panel docks', () => {
    expect(switchViews('codex', PANEL)).toEqual([])
    expect(switchViews('codex', BOTH)).toEqual([])
  })

  it('offers the left column, the map and the route panel, in the order they sit', () => {
    expect(switchViews('route', NONE)).toEqual(['tools', 'map', 'panel'])
  })

  it('offers only the left column and the map once the route panel docks', () => {
    expect(switchViews('route', PANEL)).toEqual(['tools', 'map'])
  })

  it('offers nothing on the route page once both dock', () => {
    expect(switchViews('route', BOTH)).toEqual([])
  })
})

describe('inFront', () => {
  it('shows a chosen panel that is folded', () => {
    expect(inFront('panel', 'codex', NONE)).toBe('panel')
    expect(inFront('tools', 'route', PANEL)).toBe('tools')
  })

  it('shows the map when the chosen panel is docked beside it', () => {
    expect(inFront('panel', 'route', PANEL)).toBe('map')
    expect(inFront('tools', 'route', BOTH)).toBe('map')
  })

  it('shows the map when the codex page is asked for a left column it does not have', () => {
    expect(inFront('tools', 'codex', NONE)).toBe('map')
  })

  it('shows the map when the map is chosen', () => {
    expect(inFront('map', 'route', NONE)).toBe('map')
  })
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/docking.test.tsx`
Expected: FAIL — `Failed to resolve import "./docking"`.

- [ ] **Step 4: Write the module**

Create `src/lib/docking.ts`:

```ts
// ABOUTME: Which of a dungeon page's side panels dock beside the map at the window's width, and
// ABOUTME: which view is in front once the narrow ones have folded into drawers over it.

import { useCallback, useSyncExternalStore } from 'react'

/** The page a dungeon is shown on: its codex, or its route editor. */
export type PageMode = 'codex' | 'route'

/**
 * What a reader can bring to the front below a docking width: the route page's left column
 * (`tools` — the drawing tools, then the mob card or the object editor), the map, or the right
 * panel (`panel` — the codex or the route panel).
 */
export type View = 'tools' | 'map' | 'panel'

/** Which side panels sit beside the map rather than in a drawer over it. */
export interface Docked {
  panel: boolean
  tools: boolean
}

/**
 * The window width, in CSS pixels, from which each panel docks: Tailwind's `lg` and `xl`. At those
 * widths the map keeps 624 px beside the right panel, and 520 px between both.
 */
export const DOCK_FROM = { panel: 1024, tools: 1280 } as const

function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Which panels dock at the window's current width, kept current as the width changes. */
export function useDocked(): Docked {
  return { panel: useMinWidth(DOCK_FROM.panel), tools: useMinWidth(DOCK_FROM.tools) }
}

/**
 * The views the switch offers, in the order they sit on screen: the map, and each panel this page
 * has that is not docked. Empty once every panel docks, since there is nothing to switch between.
 */
export function switchViews(mode: PageMode, docked: Docked): View[] {
  const views: View[] = []
  if (mode === 'route' && !docked.tools) views.push('tools')
  views.push('map')
  if (!docked.panel) views.push('panel')
  return views.length > 1 ? views : []
}

/**
 * What is in front, given what the reader chose. A docked panel sits beside the map rather than
 * over it, and the codex page has no left column, so choosing either leaves the map in front.
 */
export function inFront(chosen: View, mode: PageMode, docked: Docked): View {
  if (chosen === 'map') return 'map'
  if (chosen === 'tools' && mode !== 'route') return 'map'
  return docked[chosen] ? 'map' : chosen
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/docking.test.tsx --reporter=verbose`
Expected: PASS, every test, no console output.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 7: Commit**

Stage `src/lib/docking.ts`, `src/lib/docking.test.tsx` and `src/test/viewport.ts` by name.
Subject: `Decide which dungeon page panels dock at the window's width`. Body: below the width where a
side panel leaves the map room beside it, the panel will fold into a drawer; the page and its
switch both need to know which, so one module answers from `matchMedia`.

---

### Task 2: A switch that says which view is in front

**Files:**
- Create: `src/components/ViewSwitch.tsx`
- Modify: `src/lib/i18n/en.ts` (after `'tab.route': 'Route',`)
- Modify: `src/lib/i18n/fr.ts` (after `'tab.route': 'Route',`)
- Test: `src/components/ViewSwitch.test.tsx`

**Interfaces:**
- Consumes: `PageMode`, `View` from `src/lib/docking.ts` (Task 1).
- Produces: default export `ViewSwitch({ mode, views, front, onChoose }: { mode: PageMode; views: View[]; front: View; onChoose: (view: View) => void })`,
  rendering a `role="group"` named by `view.label`, one `aria-pressed` button per view, or nothing
  when `views` is empty.

- [ ] **Step 1: Add the strings**

In `src/lib/i18n/en.ts`, right after `'tab.route': 'Route',`:

```ts
  // The bar that brings a view to the front on a screen too narrow to dock the side panels.
  'view.label': 'Show',
  'view.map': 'Map',
  'view.tools': 'Mob & tools',
```

In `src/lib/i18n/fr.ts`, right after `'tab.route': 'Route',`:

```ts
  // La barre qui fait passer une vue devant, sur un écran trop étroit pour ranger les panneaux à côté de la carte.
  'view.label': 'Afficher',
  'view.map': 'Carte',
  'view.tools': 'Fiche & outils',
```

- [ ] **Step 2: Write the failing tests**

Create `src/components/ViewSwitch.test.tsx`:

```tsx
// ABOUTME: Tests the narrow-screen view switch: what it offers, what it marks as in front, and
// ABOUTME: what a press reports, in both languages.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { View } from '../lib/docking'
import { renderEn, renderFr } from '../test/render'
import ViewSwitch from './ViewSwitch'

afterEach(cleanup)

const labels = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent)
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('ViewSwitch', () => {
  it('offers the views it is given, in order, the right panel named after its page', () => {
    renderEn(<ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="panel" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Mob & tools', 'Map', 'Route'])
  })

  it('names the codex page’s panel after its tab', () => {
    renderEn(<ViewSwitch mode="codex" views={['map', 'panel']} front="panel" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Show' }))).toEqual(['Map', 'Codex'])
  })

  it('marks what is in front as pressed, and nothing else', () => {
    renderEn(<ViewSwitch mode="codex" views={['map', 'panel']} front="map" onChoose={() => {}} />)
    expect(pressed('Map')).toBe('true')
    expect(pressed('Codex')).toBe('false')
  })

  it('reports each view pressed', () => {
    const chosen: View[] = []
    renderEn(
      <ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="panel" onChoose={(v) => chosen.push(v)} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mob & tools' }))
    fireEvent.click(screen.getByRole('button', { name: 'Map' }))
    expect(chosen).toEqual(['tools', 'map'])
  })

  it('renders nothing when there is nothing to switch between', () => {
    const { container } = renderEn(<ViewSwitch mode="codex" views={[]} front="map" onChoose={() => {}} />)
    expect(container.innerHTML).toBe('')
  })

  it('speaks French', () => {
    renderFr(<ViewSwitch mode="route" views={['tools', 'map', 'panel']} front="map" onChoose={() => {}} />)
    expect(labels(screen.getByRole('group', { name: 'Afficher' }))).toEqual(['Fiche & outils', 'Carte', 'Route'])
  })
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/ViewSwitch.test.tsx`
Expected: FAIL — `Failed to resolve import "./ViewSwitch"`.

- [ ] **Step 4: Write the component**

Create `src/components/ViewSwitch.tsx`. The pressed style is the header tabs' own
(`DungeonHeader.tsx`), so the two bars read as one family:

```tsx
// ABOUTME: The bar that says which view of a dungeon page is in front on a narrow screen: the map,
// ABOUTME: or a side panel folded into a drawer over it. Renders nothing once every panel docks.

import type { PageMode, View } from '../lib/docking'
import { useI18n } from '../lib/i18n/context'

export default function ViewSwitch({
  mode,
  views,
  front,
  onChoose,
}: {
  mode: PageMode
  /** What to offer, from `switchViews`. Empty once every panel docks. */
  views: View[]
  /** What is in front, from `inFront`. */
  front: View
  onChoose: (view: View) => void
}) {
  const { t } = useI18n()
  if (!views.length) return null

  const label: Record<View, string> = {
    tools: t('view.tools'),
    map: t('view.map'),
    // The right panel takes its page's tab name, the word the header already uses for it.
    panel: t(mode === 'codex' ? 'tab.codex' : 'tab.route'),
  }

  // Buttons that stay pressed rather than a tab list: on a wide screen the panels sit side by
  // side, and a tab list would claim only one of them shows.
  return (
    <div
      role="group"
      aria-label={t('view.label')}
      className="flex shrink-0 gap-1 border-b border-ink-800 bg-ink-900 p-1"
    >
      {views.map((view) => (
        <button
          key={view}
          type="button"
          aria-pressed={view === front}
          onClick={() => onChoose(view)}
          className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold transition ${
            view === front ? 'bg-gold-500/15 text-gold-400' : 'text-ink-400 hover:text-ink-100'
          }`}
        >
          {label[view]}
        </button>
      ))}
    </div>
  )
}
```

If `t(mode === 'codex' ? 'tab.codex' : 'tab.route')` does not typecheck against `t`'s key type,
read `t`'s signature in `src/lib/i18n/context.tsx` and write the two calls out in a ternary instead
(`mode === 'codex' ? t('tab.codex') : t('tab.route')`).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/ViewSwitch.test.tsx --reporter=verbose`
Expected: PASS, no console output.

- [ ] **Step 6: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0 — this is also what proves `fr.ts` carries exactly `en.ts`'s keys.

- [ ] **Step 7: Commit**

Stage the component, its test, `en.ts` and `fr.ts` by name. Subject:
`Add a switch that brings a dungeon page's view to the front`. Body: on a narrow screen only one of
the map and its folded panels can be in front; the switch offers them and says which one is.

---

### Task 3: The dungeon header wraps instead of crushing its title

**Files:**
- Create: `e2e/layout.spec.ts`
- Modify: `src/components/DungeonHeader.tsx` (the `<header>` and the `ml-auto` group)

**Interfaces:**
- Produces, inside `e2e/layout.spec.ts` (Tasks 4 and 5 extend this file): the constants `PHONE`
  and `SIZES`, and the helpers `fits(page)` and `titleWidth(page)` below.

The header can only be tested in a real browser: jsdom lays everything out at zero.

- [ ] **Step 1: Write the failing end-to-end test**

Create `e2e/layout.spec.ts`:

```ts
// ABOUTME: The dungeon pages at phone, tablet and laptop widths in a real browser: a title that
// ABOUTME: keeps its room, nothing wider than the screen, the map's width, and the view switch.

import { test, expect, type Page } from '@playwright/test'
import { firstDungeonSlug } from './fixtures'

/** A phone, touch and all: a phone browser zooms out to show content wider than its screen. */
const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }

const SIZES = [
  { name: 'a phone', use: PHONE },
  { name: 'a portrait tablet', use: { viewport: { width: 768, height: 1024 } } },
  { name: 'a landscape tablet', use: { viewport: { width: 1024, height: 768 } } },
  { name: 'a laptop', use: { viewport: { width: 1280, height: 720 } } },
]

/**
 * The window's width and its content's. Content wider than the screen shows twice: in the
 * document's `scrollWidth`, and — on a phone, which zooms out to fit it — in `innerWidth` itself.
 */
const fits = (page: Page) =>
  page.evaluate(() => ({ window: window.innerWidth, content: document.documentElement.scrollWidth }))

const titleWidth = async (page: Page) =>
  (await page.getByRole('heading', { level: 1 }).boundingBox())?.width ?? 0

for (const size of SIZES) {
  test.describe(`on ${size.name}`, () => {
    test.use(size.use)
    const width = size.use.viewport.width

    test('the briefing keeps its title and fits the screen', async ({ page }) => {
      const slug = await firstDungeonSlug(page)
      await page.goto(`./#/d/${slug}`)
      await expect.poll(() => titleWidth(page)).toBeGreaterThan(0)
      expect(await fits(page)).toEqual({ window: width, content: width })
    })
  })
}
```

- [ ] **Step 2: Run it to verify the phone case fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/layout.spec.ts`
Expected: the phone case FAILS — the title's width stays 0 until the poll times out (on `main` the
page lays out 414 px wide at 375). The three wider cases pass.

- [ ] **Step 3: Let the header wrap**

In `src/components/DungeonHeader.tsx`, change the header's class from
`flex shrink-0 items-center gap-4 border-b border-ink-800 px-4 py-2.5` to:

```tsx
      {/* Wraps rather than crushing the title: on a narrow screen the controls drop under the
          dungeon's name, and wrap among themselves when a session badge joins them. */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-800 px-4 py-2.5">
```

and the right-hand group's class from `ml-auto flex items-center gap-2` to
`ml-auto flex flex-wrap items-center justify-end gap-2`. Touch nothing else in this file: another
change in flight edits the title itself.

- [ ] **Step 4: Run it to verify it passes**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/layout.spec.ts`
Expected: 4 passed.

- [ ] **Step 5: Check the unit and integration suites still pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes`
Expected: PASS.

- [ ] **Step 6: Commit**

Stage `e2e/layout.spec.ts` and `src/components/DungeonHeader.tsx` by name. Subject:
`Let the dungeon header wrap on a narrow screen`. Body: its controls kept their width, so on a phone
the dungeon's title shrank to nothing and the page overflowed the screen; wrapping puts them under
the title instead.

---

### Task 4: Fold the side panels into drawers over the map

**Files:**
- Modify: `src/routes/DungeonPage.tsx` (imports; `DungeonView`'s state, `handleCloneClick`, and its JSX from line ~492)
- Modify: `src/routes/DungeonPage.test.tsx` (setup at the top; new `describe` blocks at the end)
- Modify: `e2e/layout.spec.ts`

**Interfaces:**
- Consumes: `useDocked`, `switchViews`, `inFront`, `View` (Task 1); `ViewSwitch` (Task 2);
  `installMatchMedia`, `layOutAt` (Task 1); `PHONE`, `SIZES`, `fits`, `titleWidth` (Task 3).
- Produces, in `DungeonView`: `const [chosen, setChosen] = useState<View>('panel')`, which Task 5
  adjusts.

- [ ] **Step 1: Give the page test a width**

In `src/routes/DungeonPage.test.tsx`:
- add `import { installMatchMedia, layOutAt } from '../test/viewport'`, and `cloneKey` to the
  existing `import { getLookup } from '../lib/data'`;
- at the end of the existing `beforeAll`, add `installMatchMedia()` with this comment:
  `// jsdom implements no media queries. The page asks which panels dock; 1280 px docks both, the layout every test above was written against.`
- in the existing `beforeEach`, add `layOutAt(1280)` after `localStorage.clear()`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx`
Expected: PASS — nothing reads the width yet.

- [ ] **Step 2: Write the failing integration tests**

Append to `src/routes/DungeonPage.test.tsx`:

```tsx
/** The view switch, once the page has loaded. Absent while every panel docks. */
const viewSwitch = () => screen.findByRole('group', { name: 'Show' })
const pressed = (group: HTMLElement, name: string) =>
  within(group).getByRole('button', { name }).getAttribute('aria-pressed')
const labelsOf = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent)

describe('On a phone', () => {
  beforeEach(() => layOutAt(375))

  it('opens the codex in front of the map', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Map', 'Codex'])
    expect(pressed(group, 'Codex')).toBe('true')
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })

  it('puts the map in front when it is chosen, keeping the codex mounted behind it', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    expect(pressed(group, 'Map')).toBe('true')
    // Out of the accessibility tree, but still mounted: its scroll and its state survive.
    expect(screen.queryByRole('heading', { name: 'BOSSES' })).toBeNull()
    expect(container.querySelector('aside')!.hidden).toBe(true)
    expect(container.querySelectorAll('aside article').length).toBeGreaterThan(0)
  })

  it('brings the codex back at the entry of a mob clicked on the map', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    const blip = container.querySelector('[data-clone]')!
    const [enemyIdx, cloneIdx] = blip.getAttribute('data-clone')!.split(':').map(Number)
    const npc = lookup.cloneByKey.get(cloneKey(enemyIdx, cloneIdx))!.enemy.id
    fireEvent.click(blip)

    expect(pressed(group, 'Codex')).toBe('true')
    expect(container.querySelector('aside')!.hidden).toBe(false)
    expect(container.querySelector(`aside [data-npc="${npc}"]`)).not.toBeNull()
  })

  it('offers the mob column, the map and the route panel, with the route panel in front', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Mob & tools', 'Map', 'Route'])
    expect(pressed(group, 'Route')).toBe('true')
    expect(screen.getByTestId('mob-panel').hidden).toBe(true)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(false)
  })

  it('swaps the route panel for the mob column when that is chosen', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    fireEvent.click(within(await viewSwitch()).getByRole('button', { name: 'Mob & tools' }))
    expect(screen.getByTestId('mob-panel').hidden).toBe(false)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(true)
  })

  it('keeps a half-typed import across a trip to the map and back', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    fireEvent.change(screen.getByPlaceholderText(/Paste an MDT string here/), { target: { value: '!half' } })

    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
    fireEvent.click(within(group).getByRole('button', { name: 'Route' }))

    expect((screen.getByPlaceholderText(/Paste an MDT string here/) as HTMLTextAreaElement).value).toBe('!half')
  })
})

describe('At 1024 px', () => {
  beforeEach(() => layOutAt(1024))

  it('docks the codex beside the map, with no switch', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await loaded()
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'BOSSES' })).toBeDefined()
  })

  it('docks the route panel and folds only the mob column, the map in front', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    const group = await viewSwitch()
    expect(labelsOf(group)).toEqual(['Mob & tools', 'Map'])
    // The route panel is "in front" by default, but docked beside the map: what is in front is the map.
    expect(pressed(group, 'Map')).toBe('true')
    expect(screen.getByTestId('mob-panel').hidden).toBe(true)
    expect(container.querySelectorAll('aside')[1].hidden).toBe(false)
  })
})

describe('At 1280 px', () => {
  it('docks both panels, with no switch', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route`))
    await loaded()
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()
    expect([...container.querySelectorAll('aside')].map((a) => a.hidden)).toEqual([false, false])
  })
})

describe('A window that changes width', () => {
  it('docks the codex as it widens past 1024 px, and folds it back as it narrows', async () => {
    layOutAt(375)
    const { container } = await openEn(at(`/d/${SLUG}/codex`))
    fireEvent.click(within(await viewSwitch()).getByRole('button', { name: 'Map' }))
    expect(container.querySelector('aside')!.hidden).toBe(true)

    await act(async () => layOutAt(1024))
    expect(container.querySelector('aside')!.hidden).toBe(false)
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull()

    await act(async () => layOutAt(375))
    // The reader's choice outlives the trip: the map is still what they asked to have in front.
    expect(container.querySelector('aside')!.hidden).toBe(true)
  })
})
```

- [ ] **Step 3: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx`
Expected: the new tests FAIL — `Unable to find role="group" and name "Show"`, and in "At 1280 px"
it is the existing layout that passes. Every test that existed before passes.

- [ ] **Step 4: Write the failing end-to-end tests**

In `e2e/layout.spec.ts`, add the codex and route pages, with the map's width, to each size. Give
each entry of `SIZES` the map widths it must reach — the window less every docked panel (400 px
on the right from 1024 px, 360 px on the left from 1280 px):

```ts
const SIZES = [
  { name: 'a phone', use: PHONE, map: { codex: 375, route: 375 } },
  { name: 'a portrait tablet', use: { viewport: { width: 768, height: 1024 } }, map: { codex: 768, route: 768 } },
  { name: 'a landscape tablet', use: { viewport: { width: 1024, height: 768 } }, map: { codex: 624, route: 624 } },
  { name: 'a laptop', use: { viewport: { width: 1280, height: 720 } }, map: { codex: 880, route: 520 } },
]

/** The map's box, which a drawer laid over it leaves at its full width. */
const mapWidth = async (page: Page) =>
  Math.round((await page.locator('[data-map-viewport]').boundingBox())?.width ?? 0)
```

and, inside the `for (const size of SIZES)` describe, after the briefing test:

```ts
    for (const mode of ['codex', 'route'] as const) {
      test(`the ${mode} page keeps its title, fits the screen and gives the map its width`, async ({ page }) => {
        const slug = await firstDungeonSlug(page)
        await page.goto(`./#/d/${slug}/${mode}`)
        await expect.poll(() => mapWidth(page)).toBe(size.map[mode])
        expect(await titleWidth(page)).toBeGreaterThan(0)
        expect(await fits(page)).toEqual({ window: width, content: width })
      })
    }
```

After the loop, add the phone journey:

```ts
test.describe('reading on a phone', () => {
  test.use(PHONE)

  test('a mob tapped on the map brings the codex back, at its pack', async ({ page }) => {
    const slug = await firstDungeonSlug(page)
    await page.goto(`./#/d/${slug}/codex`)
    const show = page.getByRole('group', { name: 'Show' })
    await expect(show.getByRole('button', { name: 'Codex' })).toHaveAttribute('aria-pressed', 'true')

    await show.getByRole('button', { name: 'Map' }).tap()
    await expect(page.getByRole('heading', { name: 'BOSSES', exact: true })).toBeHidden()

    // `tap` waits until the blip itself would receive the touch: a drawer left over the map fails here.
    await page.locator('[data-clone]').first().tap()
    await expect(show.getByRole('button', { name: 'Codex' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('aside article[data-npc]').first()).toBeInViewport()
  })
})
```

If the first blip sits under one of the map's own buttons, Playwright reports that another element
intercepts the tap: pick a blip nearer the middle of the map instead (sort the `[data-clone]`
bounding boxes by distance to the centre of `[data-map-viewport]`), and say so in a comment.

- [ ] **Step 5: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/layout.spec.ts`
Expected: FAIL at the phone, 768 and 1024 sizes (map widths 0, 8 and 264 on the route page;
0 and 368 on the codex page), and the phone journey fails on the missing group. The laptop cases
and the briefing tests pass.

- [ ] **Step 6: Lay the panels out**

In `src/routes/DungeonPage.tsx`:

Imports — add:

```ts
import ViewSwitch from '../components/ViewSwitch'
import { inFront, switchViews, useDocked, type View } from '../lib/docking'
```

Above `export default function DungeonPage`, add:

```ts
/**
 * A side panel folded into a drawer over the map: on its own side, at its docked width, and across
 * the whole map under 640 px, where it is a tab. No `transform`, and nothing else that would make
 * it the containing block of a fixed descendant: `ArrivalDialog`, inside the route panel, is
 * positioned on the viewport and must stay so. `z-10` lifts it over the map's own overlays, which
 * carry no z-index.
 */
const DRAWER = {
  left: 'absolute inset-y-0 left-0 z-10 w-full sm:w-[360px]',
  right: 'absolute inset-y-0 right-0 z-10 w-full sm:w-[400px]',
}
```

In `DungeonView`, right after the `focus` `useMemo`:

```ts
  const docked = useDocked()
  /**
   * Which view the reader brought to the front, on a screen too narrow to dock every panel. The
   * right panel to begin with: on a phone, reading the codex or the route comes before the map.
   */
  const [chosen, setChosen] = useState<View>('panel')
  const front = inFront(chosen, mode, docked)
```

In `handleCloneClick`, inside `if (mode === 'codex') {`, after `setFocusNpc(entry.enemy.id)`:

```ts
        // Folded into a drawer, the codex has to come to the front, or the click changes a list
        // nobody can see. Docked beside the map, choosing it changes nothing on screen.
        setChosen('panel')
```

In the returned JSX:
- between `</DungeonHeader>` and the row, add
  `<ViewSwitch mode={mode} views={switchViews(mode, docked)} front={front} onChoose={setChosen} />`;
- the row `<div className="flex min-h-0 flex-1">` becomes `<div className="relative flex min-h-0 flex-1">`;
- the left `<aside data-testid="mob-panel" …>` becomes:

```tsx
          <aside
            data-testid="mob-panel"
            hidden={!docked.tools && front !== 'tools'}
            className={`thin-scroll space-y-2 overflow-y-auto border-r border-ink-800 bg-ink-900 p-3 ${
              docked.tools ? 'w-[360px] shrink-0' : DRAWER.left
            }`}
          >
```

- the right `<aside className="thin-scroll w-[400px] shrink-0 overflow-y-auto border-l border-ink-800 bg-ink-900 p-3">` becomes:

```tsx
        <aside
          hidden={!docked.panel && front !== 'panel'}
          className={`thin-scroll overflow-y-auto border-l border-ink-800 bg-ink-900 p-3 ${
            docked.panel ? 'w-[400px] shrink-0' : DRAWER.right
          }`}
        >
```

Keep every existing comment in place. Update the file's `ABOUTME` lines to:

```ts
// ABOUTME: A dungeon's page: the map beside, or under, either the codex panel or the route panel.
// ABOUTME: Holds the selection and hover state that ties them together, and which of them is in front.
```

- [ ] **Step 7: Run the integration tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, every test old and new, no console output.

- [ ] **Step 8: Run the end-to-end tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/layout.spec.ts`
Expected: all pass.

- [ ] **Step 9: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 10: Commit**

Stage `src/routes/DungeonPage.tsx`, `src/routes/DungeonPage.test.tsx` and `e2e/layout.spec.ts` by
name. Subject: `Fold a dungeon page's side panels into drawers over the map`. Body: the panels kept
their widths at every size, so the map measured 264 px at 1024 and nothing on a phone; each now docks
only from the width that leaves the map room beside it, and lies over the map below that. Add a line
`Part of #59` — not `Closes`, which goes in the pull request.

---

### Task 5: Bring the map or the route panel to the front when the address asks

**Files:**
- Modify: `src/routes/DungeonPage.tsx` (`DungeonView`, right after the `chosen` state from Task 4)
- Modify: `src/routes/DungeonPage.test.tsx` (new `describe` at the end)
- Modify: `e2e/layout.spec.ts`
- Modify: `e2e/session.spec.ts`

**Interfaces:**
- Consumes: `chosen`, `setChosen` in `DungeonView` (Task 4); `focus` (`MapFocus | null`, with a
  `token` string), `pendingRoom` and `pendingRoute` (`string | null`), all already in `DungeonView`;
  `viewSwitch`, `pressed` from Task 4's tests; `PHONE` from Task 3.

Two rules, from the spec: a new `?focus=` brings the map to the front, and a new invitation or
shared route brings the route panel. Both react to a *change* of value, which includes arriving
with one, and both adjust state **while rendering**, not in an effect.

- [ ] **Step 1: Write the failing integration tests**

Append to `src/routes/DungeonPage.test.tsx`:

```tsx
/** A button that navigates without remounting the page, the way a pasted link changes only the hash. */
function FollowLink({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button onClick={() => navigate(to)}>follow link</button>
}

/** The page at `start`, beside a button that follows `to`. */
const withLink = (start: string, to: string) => (
  <MemoryRouter initialEntries={[start]}>
    <SearchProvider>
      <Routes>
        <Route path="/d/:slug/codex" element={<><FollowLink to={to} />{page('codex')}</>} />
        <Route path="/d/:slug/codex/mob/:npcId" element={<><FollowLink to={to} />{page('codex')}</>} />
        <Route path="/d/:slug/route" element={<><FollowLink to={to} />{page('route')}</>} />
      </Routes>
    </SearchProvider>
  </MemoryRouter>
)

describe('On a phone, what comes to the front on its own', () => {
  beforeEach(() => layOutAt(375))

  // The same pull of the same dungeon `Focusing the map from the URL` uses.
  const FOCUS_AT = '/d/the-blinding-vale/codex/mob/254850'

  it('opens on the map when the address asks for a place on it', async () => {
    await openEn(at(`${FOCUS_AT}?focus=44`))
    expect(pressed(await viewSwitch(), 'Map')).toBe('true')
  })

  it('brings the map to the front when a link asks for a place on it', async () => {
    await openEn(withLink(FOCUS_AT, `${FOCUS_AT}?focus=44`))
    const group = await viewSwitch()
    expect(pressed(group, 'Codex')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'follow link' }))
    expect(pressed(group, 'Map')).toBe('true')
  })

  it('opens the route panel for an invitation, even with a place asked of the map', async () => {
    await openEn(at(`/d/${SLUG}/route?room=ABC123&focus=1`))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(pressed(await viewSwitch(), 'Route')).toBe('true')
  })

  it('brings the route panel back for an invitation followed while the map is in front', async () => {
    await openEn(withLink(`/d/${SLUG}/route`, `/d/${SLUG}/route?room=PASTED`))
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))

    fireEvent.click(screen.getByRole('button', { name: 'follow link' }))
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(pressed(group, 'Route')).toBe('true')
  })

  it('lets the reader go to the map once in the session a link opened', async () => {
    const { container } = await openEn(at(`/d/${SLUG}/route?room=ABC123`))
    fireEvent.change(within(await screen.findByRole('dialog')).getByLabelText(/your name/i), {
      target: { value: 'Rwl' },
    })
    fireEvent.click(screen.getByRole('button', { name: /join room abc123/i }))

    // `?room=` stays in the address for the whole session; only a new value may pull the panel forward.
    const group = await viewSwitch()
    fireEvent.click(within(group).getByRole('button', { name: 'Map' }))
    expect(pressed(group, 'Map')).toBe('true')
    expect(container.querySelectorAll('aside')[1].hidden).toBe(true)
  })
})
```

Check `?focus=1` names a pull Altar of Fangs has (`lookup.packs.get(1)`); if it does not, use the
first key of `lookup.packs` and build the address from it.

- [ ] **Step 2: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx -t "what comes to the front"`
Expected: the two `?focus=` tests FAIL (Codex pressed, not Map) and "brings the route panel back"
FAILS (Map pressed). The other two pass already, from Task 4's default; they guard the rule's
"change only" half.

- [ ] **Step 3: Write the two rules**

In `DungeonView`, right after `const front = inFront(chosen, mode, docked)`:

```ts
  // A new place asked of the map brings the map to the front: a pull chip in a card jumps it, and
  // on a phone the jump would otherwise happen behind the codex. Compared with the last token seen
  // rather than run in an effect, so arriving with `?focus=` counts as a change too.
  const [focusSeen, setFocusSeen] = useState<string | undefined>(undefined)
  if (focus?.token !== focusSeen) {
    setFocusSeen(focus?.token)
    if (focus) setChosen('map')
  }

  // A new invitation or shared route brings the route panel to the front, since the dialog that
  // offers it lives inside that panel. Adjusted while rendering, not in an effect: `ArrivalDialog`
  // places focus once, when its offer appears, and an effect would let it appear first inside a
  // hidden panel, where `focus()` lands nowhere. On a change of value only: a room stays in the
  // address for the whole session, and must not pin the panel in front. Checked after the focus,
  // so an address carrying both opens on the invitation.
  const offer = pendingRoom ?? pendingRoute
  const [offerSeen, setOfferSeen] = useState<string | null>(null)
  if (offer !== offerSeen) {
    setOfferSeen(offer)
    if (offer) setChosen('panel')
  }
```

- [ ] **Step 4: Run them to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/DungeonPage.test.tsx --reporter=verbose`
Expected: PASS, every test, no console output — in particular no React warning about updates
during render.

- [ ] **Step 5: Write the end-to-end tests**

The render-time rule only shows its worth in a real browser, where `focus()` on an element inside a
hidden panel does nothing. Append to `e2e/layout.spec.ts` (add `roomCode` to the `./fixtures`
import):

```ts
test.describe('following a join link on a phone', () => {
  test.use(PHONE)

  test('a link followed while the map is in front shows the invitation, ready to type in', async ({ page }) => {
    const slug = await firstDungeonSlug(page)
    await page.goto(`./#/d/${slug}/route`)
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).tap()

    // Only the hash changes, as when a link is pasted into a tab already on this dungeon.
    await page.evaluate((hash) => {
      location.hash = hash
    }, `#/d/${slug}/route?room=${roomCode()}`)

    await expect(page.getByRole('dialog').getByLabel('Your name')).toBeFocused()
  })
})
```

And in `e2e/session.spec.ts`, after the test `a join link carries the sub-path, and opens the
invitation in another browser`:

```ts
test('on a phone too, the invitation lands in the viewport', async ({ page, browser }) => {
  const slug = await firstDungeonSlug(page)
  await openSession(page, slug, 'Host')
  await page.getByRole('button', { name: 'Copy the link' }).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const room = link.slice(link.indexOf('?room=') + '?room='.length)

  // The invitation lives inside the route panel, which a phone folds into a drawer over the map:
  // this is what notices the drawer hiding it.
  const guest = await browser.newContext({
    baseURL: APP,
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  })
  const guestPage = await guest.newPage()
  await guestPage.goto(link)
  const invitation = guestPage.getByRole('dialog').getByRole('button', { name: `Join room ${room}` })
  await expect(invitation).toBeInViewport()
  await guest.close()
})
```

- [ ] **Step 6: Watch each end-to-end test fail, then pass**

Both pass against the code of Step 3, so make each fail on purpose first, then restore:

1. Move the offer rule into an effect — replace the `offerSeen` block with
   `useEffect(() => { if (offer) setChosen('panel') }, [offer])`. Run
   `npm run test:e2e -- e2e/layout.spec.ts -g "ready to type in"`: it must FAIL on `toBeFocused`.
   Restore the Step 3 block.
2. Change `useState<View>('panel')` to `useState<View>('map')` and delete the line
   `if (offer) setChosen('panel')`. Run `npm run test:e2e -- e2e/session.spec.ts -g "on a phone"`:
   it must FAIL on `toBeInViewport`. Restore both.

Then run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e -- e2e/layout.spec.ts e2e/session.spec.ts`
Expected: all pass. Run `git diff src/routes/DungeonPage.tsx` and check only the Step 3 change
remains.

- [ ] **Step 7: Typecheck**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: exit 0.

- [ ] **Step 8: Commit**

Stage `src/routes/DungeonPage.tsx`, `src/routes/DungeonPage.test.tsx`, `e2e/layout.spec.ts` and
`e2e/session.spec.ts` by name. Subject: `Bring the map or the route panel forward when a link asks
for it`. Body: on a phone a jump to a pull happened behind the codex, and an invitation followed
while the map was in front mounted inside a hidden panel, where its focus landed nowhere. `Part of #59`.

---

### Task 6: Document it, and verify everything together

**Files:**
- Modify: `.claude/skills/testing/SKILL.md`
- Modify: `README.md` (section `## Reading the map`)

- [ ] **Step 1: Update the testing skill**

In `.claude/skills/testing/SKILL.md`:
- In the coverage table's **Unit** row, add `docking` to the list of `src/lib/` modules.
- In the **Integration** row, add `ViewSwitch` to the components, and say `DungeonPage` is also
  laid out at phone, 1024 px and 1280 px widths.
- In the **End-to-end** row, add: the briefing, codex and route pages at 375 × 812 with touch,
  768 × 1024, 1024 × 768 and 1280 × 720 — the title wider than zero, no content wider than the
  window (a phone widens `innerWidth` to fit it), and the map at its width beside or under the
  panels; a mob tapped on the map on a phone bringing the codex back; a join link followed on a
  phone while the map is in front showing the invitation with its name field focused; and the
  invitation in the viewport on a phone too.
- In "The end-to-end suite", add `e2e/layout.spec.ts` to the list of files.
- After the paragraph on `scrollIntoView` and `ResizeObserver`, add:

```md
jsdom implements no `matchMedia` either, and `DungeonPage` asks it which panels dock beside the
map. `installMatchMedia()` and `layOutAt(px)` in `src/test/viewport.ts` answer the one query form
the app asks, `(min-width: Npx)`, against a width the test sets — 1280 px until a test says
otherwise, which docks every panel. Change the width of a mounted page inside an awaited `act`.
Only a real browser proves the layout itself: the drawers, the widths and the overflow are
`e2e/layout.spec.ts`'s.
```

- [ ] **Step 2: Update the README**

In `README.md`, at the end of `## Reading the map` (after the paragraph beginning "Hovering a mob
in the codex"), add:

```md
On a screen narrower than 1024 px, the codex and the route panel fold into a drawer over the map,
and a bar above the map says which is in front; the route page's left column folds the same way
under 1280 px. On a phone a drawer covers the whole map, and the codex is what opens first.
Clicking a mob on the map brings the codex back at its entry, and a link to a pull brings the map.
```

- [ ] **Step 3: Run everything**

Run each, in this order, and read the whole output. `<out>` is a folder outside the repository —
your session's scratchpad — so the output files never land in the worktree:

1. `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck` — exit 0.
2. `export PATH="/c/Program Files/nodejs:$PATH"; npm test -- --reporter=verbose > <out>/vitest.txt 2>&1` —
   every test passes, and no console output appears that the testing skill does not already
   document.
3. `export PATH="/c/Program Files/nodejs:$PATH"; npm run build` — exit 0, no new warning.
4. `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > <out>/e2e.txt 2>&1` — every
   scenario passes; the only tolerated stray line is the relay's documented `internal error`.

- [ ] **Step 4: Commit**

Stage `.claude/skills/testing/SKILL.md` and `README.md` by name. Subject:
`Document the dungeon page on narrow screens`. Body: the testing skill has to name the new
`matchMedia` stub and scenarios, and the README says how the page folds. `Part of #59`.
