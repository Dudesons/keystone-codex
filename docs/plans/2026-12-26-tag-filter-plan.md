# Tag pick Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reader picks spell tags on a dungeon's Overview or a route's briefing, and the chips outside the pick dim where they stand.

**Architecture:** A pure module (`src/lib/tagFilter.ts`) says what a chip counts as and whether a pick dims it. A provider mounted once at the root (`src/lib/tagPick.tsx`) holds the pick and keeps it in `localStorage`. A row of buttons (`TagFilter`) changes it, and `SpellChip` reads it and dims itself.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Vitest 4 with Testing Library (jsdom), Playwright.

**Spec:** `docs/plans/2026-12-26-tag-filter-design.md`. Read it before the first task.

## Global Constraints

- Code, comments, commit messages and test names are in English. Every UI string exists in both `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`.
- Every new code file starts with two comment lines, each beginning `// ABOUTME: `.
- Comments are evergreen: they describe the code as it is, never how it changed. Never remove an existing comment.
- Test-driven: write the test, watch it fail for the reason given, then write the code.
- Tests run on real cards and real MDT data. A hand-built `HighlightSpell` is allowed only as the input of a pure function or of a component that takes chips as a prop.
- Test output is pristine: no `stderr` or `stdout` block in `--reporter=verbose` output.
- Change nothing outside the task's files. `MobTable.tsx` and `BossStrip.tsx` are not touched.
- The pick is written to `localStorage` under `keystone-tags` and nowhere else: not the address, not the route, not a session.
- Shell: prefix Node commands with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied: never try to delete a file, by any means. One action per Bash call, no `cd` in a compound command.
- Git: stage files by name, never `git add -A` or `-u`. Never `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. Never `--force`, `reset --hard` or `clean -f` without the maintainer's permission. Commit with `git commit -F <message file>`, the file written outside the repository; the message is imperative, has no `feat:` prefix, its body says why, and it ends with a `Co-Authored-By:` line naming the model that wrote the commit.
- Do not push, and do not open a pull request: Task 8 stops before both and asks.

## File Structure

| File | Role |
| --- | --- |
| `src/lib/tagFilter.ts` (create) | Pure: the pickable tags, what a chip counts as, whether it dims, which buttons a page offers, the stored form of a pick. |
| `src/lib/tagFilter.test.ts` (create) | Its unit tests. |
| `src/lib/tagPick.tsx` (create) | `TagPickProvider` and `useTagPick`: the pick as app-wide state, kept by the browser. |
| `src/lib/tagPick.test.tsx` (create) | Its tests. |
| `src/main.tsx` (modify) | Mounts the provider. |
| `src/test/render.tsx` (modify) | Mounts the provider in every test rendered through the helper. |
| `src/components/highlights/SpellChip.tsx` (modify) | Dims itself. |
| `src/components/highlights/TagFilter.tsx` (create) | The row of buttons. |
| `src/components/highlights/TagFilter.test.tsx` (create) | Its tests. |
| `src/routes/HighlightsPage.tsx` (modify) | Draws the row above the mob table. |
| `src/components/route/RouteBriefing.tsx` (modify) | Draws the row under the route's name. |
| `e2e/tag-pick.spec.ts` (create) | The pick in a real browser. |
| `README.md`, `.claude/skills/testing/SKILL.md` (modify) | Documentation. |

Facts the tests rely on, all from committed files:

- Altar of Fangs' Twinfang Harrower (`content/altar-of-fangs/261554-twinfang-harrower.md`) has two `prio: 1` spells: **Duostrike**, `tag: tank`, and **Paralyzing Shots** (id 1294567), `tag: dispel`, which MDT types `magic`.
- Its boss Rav'i (`content/altar-of-fangs/259445-ravi.md`) has two `prio: 1` spells: **Hydrastrike**, `tag: tank`, and **Ssscavenging**, `tag: dodge`.
- Pull 1 of `src/lib/mdt/__fixtures__/real-export.txt` holds one Twinfang Harrower (`src/lib/routeBriefing.test.ts:18`).
- No `prio: 1` spell of the current season is tagged `frontal`.

---

### Task 1: What a chip counts as

**Files:**
- Create: `src/lib/tagFilter.ts`
- Test: `src/lib/tagFilter.test.ts`

**Interfaces:**
- Consumes: `SpellTag` from `src/lib/content.ts`, `HighlightSpell` from `src/lib/highlights.ts` (types only).
- Produces:
  - `PICKABLE: readonly ['kick', 'frontal', 'dispel', 'tank', 'dodge', 'soak']`
  - `type PickableTag`, `type TagPick = ReadonlySet<PickableTag>`
  - `type Chip = Pick<HighlightSpell, 'tags' | 'interruptible' | 'dispel'>`
  - `countsAs(spell: Chip): PickableTag[]`
  - `isDimmed(spell: Chip, pick: TagPick): boolean`
  - `tagsToOffer(spells: Chip[], pick: TagPick): PickableTag[]`
  - `parsePick(stored: string | null): TagPick`
  - `formatPick(pick: TagPick): string`

- [ ] **Step 1: Write the failing test**

Create `src/lib/tagFilter.test.ts`:

```ts
// ABOUTME: Tests what a spell chip counts as for a reader's pick of tags, and which chips a pick dims.
// ABOUTME: Also the buttons a page offers and the form the pick takes in the browser's storage.

import { describe, expect, it } from 'vitest'
import type { SpellTag } from './content'
import { countsAs, formatPick, isDimmed, parsePick, PICKABLE, tagsToOffer, type Chip, type PickableTag } from './tagFilter'

const chip = (tags: SpellTag[], over: Partial<Chip> = {}): Chip => ({ tags, interruptible: false, dispel: [], ...over })
const pickOf = (...tags: PickableTag[]) => new Set(tags)

describe('countsAs', () => {
  it('counts a chip as the tag its card wrote', () => {
    expect(countsAs(chip(['tank']))).toEqual(['tank'])
  })

  it('counts a chip that merges several ids as each of their tags, in the order of the buttons', () => {
    expect(countsAs(chip(['dodge', 'kick']))).toEqual(['kick', 'dodge'])
  })

  it('counts a chip as a dispel when MDT types it, whatever its card wrote', () => {
    expect(countsAs(chip(['dodge'], { dispel: ['magic'] }))).toEqual(['dispel', 'dodge'])
  })

  it('counts an untagged spell MDT flags interruptible as a kick', () => {
    expect(countsAs(chip([], { interruptible: true }))).toEqual(['kick'])
  })

  it('leaves a tagged spell MDT flags interruptible to its own tag', () => {
    expect(countsAs(chip(['dodge'], { interruptible: true }))).toEqual(['dodge'])
  })

  it('counts an ignored spell, a spell not looked at and a bare one as nothing', () => {
    expect(countsAs(chip(['ignore']))).toEqual([])
    expect(countsAs(chip(['todo']))).toEqual([])
    expect(countsAs(chip([]))).toEqual([])
  })
})

describe('isDimmed', () => {
  it('dims nothing while nothing is picked', () => {
    expect(isDimmed(chip(['dodge']), pickOf())).toBe(false)
    expect(isDimmed(chip(['ignore']), pickOf())).toBe(false)
  })

  it('leaves lit a chip that counts as a picked tag', () => {
    expect(isDimmed(chip(['tank']), pickOf('tank'))).toBe(false)
    expect(isDimmed(chip(['dodge'], { dispel: ['magic'] }), pickOf('dispel'))).toBe(false)
    expect(isDimmed(chip(['dodge', 'kick']), pickOf('soak', 'kick'))).toBe(false)
  })

  it('dims a chip that counts as none of the picked tags', () => {
    expect(isDimmed(chip(['dodge']), pickOf('tank'))).toBe(true)
    expect(isDimmed(chip(['tank']), pickOf('dispel', 'kick'))).toBe(true)
  })

  it('dims an ignored spell as soon as anything is picked', () => {
    expect(isDimmed(chip(['ignore']), pickOf('dodge'))).toBe(true)
  })
})

describe('tagsToOffer', () => {
  it('offers the tags the page’s chips count as, in the order of the buttons', () => {
    const page = [chip(['dodge']), chip(['tank']), chip(['dodge'], { dispel: ['poison'] })]
    expect(tagsToOffer(page, pickOf())).toEqual(['dispel', 'tank', 'dodge'])
  })

  it('offers a picked tag no chip of the page counts as, so it can be taken back', () => {
    expect(tagsToOffer([chip(['tank'])], pickOf('soak'))).toEqual(['tank', 'soak'])
  })

  it('offers nothing for a page with no chip and no pick', () => {
    expect(tagsToOffer([], pickOf())).toEqual([])
    expect(tagsToOffer([chip(['ignore'])], pickOf())).toEqual([])
  })
})

describe('the pick in storage', () => {
  it('reads nothing stored as no pick', () => {
    expect(parsePick(null).size).toBe(0)
    expect(parsePick('').size).toBe(0)
  })

  it('reads back what it wrote, in the order of the buttons', () => {
    const stored = formatPick(pickOf('soak', 'kick'))
    expect(stored).toBe('kick,soak')
    expect([...parsePick(stored)]).toEqual(['kick', 'soak'])
  })

  it('drops what is no pickable tag, and keeps the rest', () => {
    expect([...parsePick('tank,ignore,healer,,dodge')]).toEqual(['tank', 'dodge'])
    expect(parsePick('{"tags":["tank"]}').size).toBe(0)
  })

  it('holds six pickable tags, with neither ignore nor todo', () => {
    expect([...PICKABLE]).toEqual(['kick', 'frontal', 'dispel', 'tank', 'dodge', 'soak'])
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/tagFilter.test.ts`
Expected: the file fails to load, with `Failed to resolve import "./tagFilter"` or `Cannot find module`.

- [ ] **Step 3: Write the module**

Create `src/lib/tagFilter.ts`:

```ts
// ABOUTME: Which spell chips a reader's pick of tags puts forward: what a chip counts as, and whether it dims.
// ABOUTME: Pure and free of React; also the buttons a page offers and the form the pick takes in storage.

import type { SpellTag } from './content'
import type { HighlightSpell } from './highlights'

/**
 * The tags a reader can pick, in the order of their buttons: the order a mob's card sorts its
 * spells in. `ignore` is left out — a spell nobody handles is nobody's to put forward — and so is
 * `todo`, which never reaches a chip.
 */
export const PICKABLE = ['kick', 'frontal', 'dispel', 'tank', 'dodge', 'soak'] as const satisfies readonly SpellTag[]

export type PickableTag = (typeof PICKABLE)[number]

/** The tags a reader picked. Empty, it dims nothing: the pages read as they do with no pick at all. */
export type TagPick = ReadonlySet<PickableTag>

/** What of a chip the pick reads. */
export type Chip = Pick<HighlightSpell, 'tags' | 'interruptible' | 'dispel'>

/**
 * The tags a chip answers to, in the order of the buttons.
 *
 * It follows what the chip prints. A chip names its dispel type beside whatever tag its card wrote,
 * so a healer who picked `dispel` has to see a dispellable spell tagged `dodge`. A chip with no
 * written tag prints `kick` when MDT flags it interruptible, so it counts as one.
 */
export function countsAs(spell: Chip): PickableTag[] {
  const tags = new Set<SpellTag>(spell.tags)
  if (spell.dispel.length) tags.add('dispel')
  if (!spell.tags.length && spell.interruptible) tags.add('kick')
  return PICKABLE.filter((tag) => tags.has(tag))
}

/** Whether a pick leaves a chip aside. A chip that counts as nothing dims with any pick. */
export const isDimmed = (spell: Chip, pick: TagPick): boolean =>
  pick.size > 0 && !countsAs(spell).some((tag) => pick.has(tag))

/**
 * The buttons a page draws: a tag one of its chips counts as, or a tag in the pick.
 *
 * The second half is what lets a reader take a pick back: a tag picked on one dungeon and absent
 * from the next dims that whole page, and with no button for it nothing there would undo it.
 */
export function tagsToOffer(spells: Chip[], pick: TagPick): PickableTag[] {
  const onPage = new Set(spells.flatMap(countsAs))
  return PICKABLE.filter((tag) => onPage.has(tag) || pick.has(tag))
}

/**
 * A pick as the browser's storage holds it: its tags, comma-separated.
 *
 * Anything that is no pickable tag is dropped, so a value written by hand or by another version
 * of the site reads as a smaller pick, never as an error.
 */
export function parsePick(stored: string | null): TagPick {
  const held = new Set((stored ?? '').split(','))
  return new Set(PICKABLE.filter((tag) => held.has(tag)))
}

export const formatPick = (pick: TagPick): string => PICKABLE.filter((tag) => pick.has(tag)).join(',')
```

- [ ] **Step 4: Run it and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/tagFilter.test.ts`
Expected: 1 file, 17 tests passed.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no output after the `tsc -b` line.

- [ ] **Step 5: Commit**

Stage `src/lib/tagFilter.ts` and `src/lib/tagFilter.test.ts` by name. Subject: `Say what a spell chip counts as for a reader's pick of tags`. Body: why the rule follows what the chip prints (the 24 dispellable spells tagged otherwise). End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 2: The pick, kept by the browser

**Files:**
- Create: `src/lib/tagPick.tsx`
- Test: `src/lib/tagPick.test.tsx`
- Modify: `src/main.tsx`, `src/test/render.tsx`

**Interfaces:**
- Consumes: `parsePick`, `formatPick`, `PickableTag`, `TagPick` from Task 1.
- Produces:
  - `TagPickProvider({ children }: { children: ReactNode })`
  - `useTagPick(): { pick: TagPick; toggle: (tag: PickableTag) => void }`
  - The storage key `keystone-tags`.
  - `renderEn`, `renderFr`, `openEn`, `openFr` (`src/test/render.tsx`) mount the provider, so a test sets a pick by writing `keystone-tags` before it renders.

- [ ] **Step 1: Write the failing test**

Create `src/lib/tagPick.test.tsx`:

```tsx
// ABOUTME: Tests the reader's pick of tags as the app holds it: empty first, toggled, and remembered.
// ABOUTME: Mounts a probe twice, since each page of the site mounts anew and the pick has to reach the next.

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatPick } from './tagFilter'
import { TagPickProvider, useTagPick } from './tagPick'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Probe() {
  const { pick, toggle } = useTagPick()
  return (
    <>
      <output>{formatPick(pick) || 'none'}</output>
      <button onClick={() => toggle('tank')}>tank</button>
      <button onClick={() => toggle('dispel')}>dispel</button>
    </>
  )
}

const mount = () =>
  render(
    <TagPickProvider>
      <Probe />
    </TagPickProvider>,
  )
const shown = () => screen.getByRole('status').textContent
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('useTagPick', () => {
  it('starts with nothing picked', () => {
    mount()
    expect(shown()).toBe('none')
  })

  it('picks a tag, and takes it back on a second press', () => {
    mount()
    press('tank')
    expect(shown()).toBe('tank')
    press('tank')
    expect(shown()).toBe('none')
  })

  it('holds several tags at once', () => {
    mount()
    press('tank')
    press('dispel')
    expect(shown()).toBe('dispel,tank')
  })

  it('keeps the pick for the next page', () => {
    mount()
    press('dispel')
    expect(localStorage.getItem('keystone-tags')).toBe('dispel')

    cleanup()
    mount()
    expect(shown()).toBe('dispel')
  })

  it('forgets a pick taken back', () => {
    mount()
    press('dispel')
    press('dispel')

    cleanup()
    mount()
    expect(shown()).toBe('none')
  })

  it('starts from the tags it knows in what it kept', () => {
    localStorage.setItem('keystone-tags', 'healer,tank')
    mount()
    expect(shown()).toBe('tank')
  })

  it('still takes a pick when the browser refuses to store anything', () => {
    const refuse = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    mount()
    press('tank')
    expect(shown()).toBe('tank')
  })

  it('reads no pick, and takes none, with no provider', () => {
    localStorage.setItem('keystone-tags', 'tank')
    render(<Probe />)
    expect(shown()).toBe('none')
    press('dispel')
    expect(shown()).toBe('none')
    expect(localStorage.getItem('keystone-tags')).toBe('tank')
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/tagPick.test.tsx`
Expected: the file fails to load, with `Failed to resolve import "./tagPick"`.

- [ ] **Step 3: Write the provider**

Create `src/lib/tagPick.tsx`:

```tsx
// ABOUTME: The spell tags a reader picked to put forward, as app-wide state the browser keeps between visits.
// ABOUTME: Read through useTagPick; with no provider the pick is empty and stays empty.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { formatPick, parsePick, type PickableTag, type TagPick } from './tagFilter'

const PICK_KEY = 'keystone-tags'

interface TagPickState {
  pick: TagPick
  /** Adds a tag to the pick, or takes it out. */
  toggle: (tag: PickableTag) => void
}

const TagPickContext = createContext<TagPickState>({ pick: new Set(), toggle: () => {} })

function storedPick(): TagPick {
  try {
    return parsePick(localStorage.getItem(PICK_KEY))
  } catch {
    // Private browsing and blocked storage: as on a first visit.
    return parsePick(null)
  }
}

/**
 * Holds the reader's pick for every page under it. The Overview and a route's briefing each mount a
 * page of their own, and what a reader plays is the same on all of them: one provider at the root
 * lets a pick made on one show on the next without a reload.
 *
 * It is the reader's, never the route's. Nothing here reaches the address, a route, a session or an
 * MDT string: the pick goes to this state and to the browser's storage, and nowhere else.
 */
export function TagPickProvider({ children }: { children: ReactNode }) {
  const [pick, setPick] = useState(storedPick)
  const toggle = useCallback(
    (tag: PickableTag) => {
      const next = new Set(pick)
      if (!next.delete(tag)) next.add(tag)
      setPick(next)
      try {
        localStorage.setItem(PICK_KEY, formatPick(next))
      } catch {
        // The pick still holds on this page, it just will not reach the next visit.
      }
    },
    [pick],
  )
  const state = useMemo(() => ({ pick, toggle }), [pick, toggle])
  return <TagPickContext.Provider value={state}>{children}</TagPickContext.Provider>
}

export const useTagPick = (): TagPickState => useContext(TagPickContext)
```

- [ ] **Step 4: Run it and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/lib/tagPick.test.tsx`
Expected: 1 file, 8 tests passed.

- [ ] **Step 5: Mount the provider at the root**

In `src/main.tsx`, add the import after the `LocaleProvider` import:

```tsx
import { TagPickProvider } from './lib/tagPick'
```

and wrap the router:

```tsx
    <LocaleProvider>
      <TagPickProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </TagPickProvider>
    </LocaleProvider>
```

Change the file's first `ABOUTME` line to:

```tsx
// ABOUTME: The entry point: mounts React under the locale provider, the reader's pick of tags and a hash router.
```

- [ ] **Step 6: Mount the provider in the test helper**

In `src/test/render.tsx`, add the import after the `LocaleProvider` import:

```tsx
import { TagPickProvider } from '../lib/tagPick'
```

Replace the wrapper inside `renderIn`:

```tsx
    wrapper: ({ children }: { children: ReactNode }) => (
      <LocaleProvider initialLocale={locale}>
        <TagPickProvider>{Inner ? <Inner>{children}</Inner> : children}</TagPickProvider>
      </LocaleProvider>
    ),
```

Add this paragraph at the end of the file's opening doc comment (the one that begins `Rendering a component in a chosen language.`), before its closing `*/`:

```tsx
 *
 * The reader's pick of tags is provided here too, as `main.tsx` provides it: a test sets a pick by
 * writing `keystone-tags` to `localStorage` before it renders, and clears the storage after.
```

- [ ] **Step 7: Run every test rendered through the helper**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app`
Expected: every file passes, with the two new files among them. No test of the suite writes `keystone-tags` yet, so nothing else changes.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 8: Commit**

Stage `src/lib/tagPick.tsx`, `src/lib/tagPick.test.tsx`, `src/main.tsx` and `src/test/render.tsx` by name. Subject: `Keep a reader's pick of tags in the browser, for every page`. Body: why one provider at the root (a pick made on the Overview has to show on a route's briefing), and that it never reaches a route. End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 3: A chip dims itself

**Files:**
- Modify: `src/components/highlights/SpellChip.tsx`
- Test: `src/components/highlights/MobTable.test.tsx`, `src/components/highlights/BossStrip.test.tsx`

**Interfaces:**
- Consumes: `isDimmed` (Task 1), `useTagPick` (Task 2).
- Produces: every chip's root element carries `data-chip`, and `data-dimmed` when the pick leaves it aside. A dimmed chip is drawn with the class `opacity-40`.

- [ ] **Step 1: Write the failing tests**

In `src/components/highlights/MobTable.test.tsx`, change the vitest import to include `beforeEach`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
```

and add this block at the end of the file:

```tsx
describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  /** The chip that holds a spell's name, in a mob's row. */
  const chipOf = (row: Element, name: string) =>
    within(row as HTMLElement).getByRole('link', { name }).closest('[data-chip]')!

  it('dims no chip while nothing is picked', () => {
    const { container } = mount()
    expect(container.querySelectorAll('[data-chip]').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-dimmed]')).toBeNull()
  })

  it('leaves the chips of a picked tag lit, and dims the others in place', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = mount()
    // Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    // Dimmed, not removed: the table keeps every row and every chip.
    expect(container.querySelectorAll('[data-mob]')).toHaveLength(mobs.length)
  })

  it('follows the pick to another tag', () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('keeps a dimmed chip a link into the codex', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    const shots = chipOf(twinfang, 'Paralyzing Shots')
    expect(shots.querySelector(`a[href="/d/${SLUG}/codex/mob/261554#spell-1294567"]`)).not.toBeNull()
  })
})
```

In `src/components/highlights/BossStrip.test.tsx`, change two imports:

```tsx
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, within } from '@testing-library/react'
```

and add this block at the end of the file:

```tsx
describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('dims the spells of a boss card outside the pick, and leaves the picked ones lit', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = mount(SLUG)
    // Rav'i: Hydrastrike is `tag: tank`, Ssscavenging `tag: dodge`.
    const ravi = container.querySelector<HTMLElement>('[data-boss="259445"]')!
    const chipOf = (name: string) => within(ravi).getByRole('link', { name }).closest('[data-chip]')!
    expect(chipOf('Hydrastrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf('Ssscavenging').hasAttribute('data-dimmed')).toBe(true)
  })

  it('dims no spell of a boss card while nothing is picked', () => {
    const { container } = mount(SLUG)
    expect(container.querySelectorAll('[data-chip]').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-dimmed]')).toBeNull()
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/highlights/MobTable.test.tsx src/components/highlights/BossStrip.test.tsx -t "pick of tags"`
Expected: the six new tests fail. The two "dims no chip" tests fail on `toBeGreaterThan(0)` (received 0). The others fail with a `TypeError`: no element carries `data-chip` yet, so `closest('[data-chip]')` gives `null` and the test reads `hasAttribute` or `querySelector` of it.

- [ ] **Step 3: Dim the chip**

In `src/components/highlights/SpellChip.tsx`:

Add the imports after the `iconUrl` import:

```tsx
import { isDimmed } from '../../lib/tagFilter'
import { useTagPick } from '../../lib/tagPick'
```

Add this paragraph at the end of the component's doc comment (the one that begins `The chip's name opens the codex card`), before its closing `*/`:

```tsx
 *
 * A chip the reader's pick of tags leaves aside is dimmed where it stands, never removed: its
 * row keeps its shape, and the name is still a link.
```

Add as the first lines of the component's body, before `const icon`:

```tsx
  const { pick } = useTagPick()
  const dimmed = isDimmed(spell, pick)
```

Replace the two `return` statements at the end of the component with:

```tsx
  if (variant === 'row') {
    return (
      <span
        data-chip
        data-dimmed={dimmed || undefined}
        className={`flex items-center gap-1.5 rounded border border-ink-700 bg-ink-900 py-0.5 pl-0.5 pr-1.5 ${
          dimmed ? 'opacity-40' : ''
        }`}
      >
        {content}
      </span>
    )
  }

  return (
    <li
      data-chip
      data-dimmed={dimmed || undefined}
      className={`flex flex-wrap items-center gap-1.5 ${dimmed ? 'opacity-40' : ''}`}
    >
      {content}
    </li>
  )
```

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/highlights`
Expected: every file of the folder passes, the six new tests among them.

- [ ] **Step 5: Commit**

Stage `src/components/highlights/SpellChip.tsx`, `src/components/highlights/MobTable.test.tsx` and `src/components/highlights/BossStrip.test.tsx` by name. Subject: `Dim a spell chip the reader's pick of tags leaves aside`. Body: why dimmed and not hidden (no row, trap or mob leaves the page). End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 4: The row of buttons

**Files:**
- Create: `src/components/highlights/TagFilter.tsx`
- Test: `src/components/highlights/TagFilter.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces:**
- Consumes: `tagsToOffer`, `Chip` (Task 1); `useTagPick` (Task 2); `TagBadge` from `src/components/codex/Badges.tsx`; `useI18n`.
- Produces: `TagFilter({ spells, className }: { spells: Chip[]; className?: string })`, default export. It draws a `role="group"` named by `tagFilter.label` (`Put forward` / `Mettre en avant`) holding one `button` per offered tag, each with `aria-pressed`, named by the tag's label (`TANK`, `DISPEL`…). It draws nothing when no tag is offered.

- [ ] **Step 1: Write the failing test**

Create `src/components/highlights/TagFilter.test.tsx`:

```tsx
// ABOUTME: Tests the row of buttons a reader picks spell tags with: which tags it offers, in which order,
// ABOUTME: what a press does and keeps, and its labels in both languages.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SpellTag } from '../../lib/content'
import type { Chip } from '../../lib/tagFilter'
import { renderEn, renderFr } from '../../test/render'
import TagFilter from './TagFilter'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  localStorage.clear()
})

const chip = (tags: SpellTag[], over: Partial<Chip> = {}): Chip => ({ tags, interruptible: false, dispel: [], ...over })
/** A page with a dodge, a tank buster and a dispellable dodge. */
const PAGE = [chip(['dodge']), chip(['tank']), chip(['dodge'], { dispel: ['magic'] })]

const group = () => screen.getByRole('group', { name: 'Put forward' })
const buttons = () => within(group()).getAllByRole('button')
const button = (name: string) => within(group()).getByRole('button', { name })

describe('TagFilter', () => {
  it('offers a button per tag the page’s chips count as, in the order of the buttons', () => {
    renderEn(<TagFilter spells={PAGE} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['DISPEL', 'TANK', 'DODGE'])
  })

  it('starts with no button pressed', () => {
    renderEn(<TagFilter spells={PAGE} />)
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false'])
  })

  it('presses a tag, keeps it for the next page, and takes it back on a second press', () => {
    renderEn(<TagFilter spells={PAGE} />)
    fireEvent.click(button('TANK'))
    expect(button('TANK').getAttribute('aria-pressed')).toBe('true')
    expect(button('DODGE').getAttribute('aria-pressed')).toBe('false')
    expect(localStorage.getItem('keystone-tags')).toBe('tank')

    fireEvent.click(button('TANK'))
    expect(button('TANK').getAttribute('aria-pressed')).toBe('false')
    expect(localStorage.getItem('keystone-tags')).toBe('')
  })

  it('shows as pressed what an earlier page picked', () => {
    localStorage.setItem('keystone-tags', 'dodge')
    renderEn(<TagFilter spells={PAGE} />)
    expect(button('DODGE').getAttribute('aria-pressed')).toBe('true')
  })

  it('offers a picked tag no chip of the page counts as, so it can be taken back', () => {
    localStorage.setItem('keystone-tags', 'soak')
    renderEn(<TagFilter spells={[chip(['tank'])]} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK', 'SOAK'])
    fireEvent.click(button('SOAK'))
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK'])
  })

  it('offers no button for an ignored spell', () => {
    renderEn(<TagFilter spells={[chip(['ignore']), chip(['tank'])]} />)
    expect(buttons().map((b) => b.textContent)).toEqual(['TANK'])
  })

  it('draws nothing on a page with no chip and no pick', () => {
    const { container } = renderEn(<TagFilter spells={[]} />)
    expect(container.textContent).toBe('')
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('names itself and its tags in French', () => {
    renderFr(<TagFilter spells={PAGE} />)
    const fr = screen.getByRole('group', { name: 'Mettre en avant' })
    expect(within(fr).getAllByRole('button').map((b) => b.textContent)).toEqual(['DISPEL', 'TANK', 'ESQUIVE'])
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/highlights/TagFilter.test.tsx`
Expected: the file fails to load, with `Failed to resolve import "./TagFilter"`.

- [ ] **Step 3: Add the label in both languages**

In `src/lib/i18n/en.ts`, after the line `'tag.todo': '—',`:

```ts
  'tagFilter.label': 'Put forward',
```

In `src/lib/i18n/fr.ts`, after the line `'tag.todo': '—',`:

```ts
  'tagFilter.label': 'Mettre en avant',
```

- [ ] **Step 4: Write the component**

Create `src/components/highlights/TagFilter.tsx`:

```tsx
// ABOUTME: The row of buttons a reader picks spell tags with, above a page's spell chips.
// ABOUTME: One button per tag the page shows or the pick holds; the chips outside the pick dim themselves.

import { useI18n } from '../../lib/i18n/context'
import { tagsToOffer, type Chip } from '../../lib/tagFilter'
import { useTagPick } from '../../lib/tagPick'
import { TagBadge } from '../codex/Badges'

/**
 * A button is the tag's own badge, so the row reads as a key to the chips under it. With nothing
 * picked every badge is drawn as on a chip; once a tag is picked it is ringed and the others dim,
 * as the chips do.
 */
export default function TagFilter({ spells, className = '' }: { spells: Chip[]; className?: string }) {
  const { t } = useI18n()
  const { pick, toggle } = useTagPick()
  const tags = tagsToOffer(spells, pick)
  if (!tags.length) return null

  return (
    <div
      role="group"
      aria-label={t('tagFilter.label')}
      className={`flex flex-wrap items-center gap-1.5 ${className}`}
    >
      <span className="text-[11px] text-ink-400">{t('tagFilter.label')}</span>
      {tags.map((tag) => {
        const pressed = pick.has(tag)
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={pressed}
            onClick={() => toggle(tag)}
            className={`flex rounded ${
              pressed ? 'ring-1 ring-ink-200' : pick.size ? 'opacity-40 hover:opacity-100' : 'hover:opacity-80'
            }`}
          >
            <TagBadge tag={tag} />
          </button>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 5: Run it and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/highlights/TagFilter.test.tsx`
Expected: 1 file, 8 tests passed.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no diagnostics. A key added to one dictionary only fails here.

- [ ] **Step 6: Commit**

Stage `src/components/highlights/TagFilter.tsx`, `src/components/highlights/TagFilter.test.tsx`, `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts` by name. Subject: `Draw the buttons a reader picks spell tags with`. Body: why a picked tag keeps its button on a page that shows none of it. End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 5: The Overview

**Files:**
- Modify: `src/routes/HighlightsPage.tsx`
- Test: `src/routes/HighlightsPage.test.tsx`

**Interfaces:**
- Consumes: `TagFilter` (Task 4); chips carrying `data-chip` and `data-dimmed` (Task 3).
- Produces: the Overview draws the row above the mob table; it governs the mob table and the boss cards.

- [ ] **Step 1: Write the failing tests**

In `src/routes/HighlightsPage.test.tsx`, change the vitest import to include `beforeEach`:

```tsx
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
```

and add this block at the end of the file:

```tsx
describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  const chipOf = (scope: Element, name: string) =>
    within(scope as HTMLElement).getByRole('link', { name }).closest('[data-chip]')!

  it('offers the tags of the page above the mob table, and dims nothing until one is picked', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'TANK' }).getAttribute('aria-pressed')).toBe('false')
    // No `prio: 1` spell is a frontal, and an ignored spell is nobody's to pick.
    expect(within(group).queryByRole('button', { name: 'FRONTAL' })).toBeNull()
    expect(within(group).queryByRole('button', { name: 'IGNORE' })).toBeNull()
    expect(container.querySelector('[data-dimmed]')).toBeNull()
    // Above the table it governs.
    const table = container.querySelector('[data-mob]')!
    expect(group.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('dims the chips outside a picked tag, in the mob table and on the boss cards, and removes nothing', async () => {
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    const rows = container.querySelectorAll('[data-mob]').length
    const bosses = container.querySelectorAll('[data-boss]').length

    fireEvent.click(within(group).getByRole('button', { name: 'TANK' }))

    // Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    // Rav'i: Hydrastrike is `tag: tank`, Ssscavenging `tag: dodge`.
    const ravi = container.querySelector('[data-boss="259445"]')!
    expect(chipOf(ravi, 'Hydrastrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(ravi, 'Ssscavenging').hasAttribute('data-dimmed')).toBe(true)

    expect(container.querySelectorAll('[data-mob]')).toHaveLength(rows)
    expect(container.querySelectorAll('[data-boss]')).toHaveLength(bosses)

    // Taken back, the page reads as it did.
    fireEvent.click(within(group).getByRole('button', { name: 'TANK' }))
    expect(container.querySelector('[data-dimmed]')).toBeNull()
  })

  it('opens on the pick an earlier page made', async () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = await openEn(at(`/d/${SLUG}`))
    const group = await screen.findByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'DISPEL' }).getAttribute('aria-pressed')).toBe('true')
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('names the row in French', async () => {
    await openFr(at(`/d/${SLUG}`))
    expect(await screen.findByRole('group', { name: 'Mettre en avant' }, FIRST_LOAD)).toBeDefined()
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/HighlightsPage.test.tsx -t "pick of tags"`
Expected: the four tests fail on `findByRole('group', …)`: `Unable to find role="group"`.

- [ ] **Step 3: Draw the row**

In `src/routes/HighlightsPage.tsx`:

Add the import after the `BossStrip` import:

```tsx
import TagFilter from '../components/highlights/TagFilter'
```

After the `givesDamage` constant, add:

```tsx
  // One pick governs the mob table and the boss cards, so the row offers the tags of both.
  const chips = [...highlights.mobs, ...highlights.bosses].flatMap((mob) => mob.spells)
```

Between `<NoMobsYet dungeon={lookup.dungeon} />` and the `{givesDamage && (` block, add:

```tsx
          <TagFilter spells={chips} className="mb-4" />
```

Change the file's two `ABOUTME` lines to:

```tsx
// ABOUTME: A dungeon's briefing page: the shared header, the dungeon's written summary if it has one,
// ABOUTME: the reader's pick of spell tags, its mobs table, its trap list, and its boss cards.
```

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/routes/HighlightsPage.test.tsx`
Expected: the whole file passes, the four new tests among them.

- [ ] **Step 5: Commit**

Stage `src/routes/HighlightsPage.tsx` and `src/routes/HighlightsPage.test.tsx` by name. Subject: `Let a reader put their spell tags forward on a dungeon's Overview`. Body: why one row governs both the table and the boss cards. End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 6: A route's briefing

**Files:**
- Modify: `src/components/route/RouteBriefing.tsx`
- Test: `src/components/route/RouteBriefing.test.tsx`

**Interfaces:**
- Consumes: `TagFilter` (Task 4); chips carrying `data-chip` and `data-dimmed` (Task 3).
- Produces: the briefing draws the row under the route's name when the route holds a mob.

- [ ] **Step 1: Write the failing tests**

In `src/components/route/RouteBriefing.test.tsx`, change the vitest import to include `beforeEach`:

```tsx
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
```

and add this block at the end of the file:

```tsx
describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  /** Twinfang Harrower's row in pull 1 of the export: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`. */
  const twinfang = (container: HTMLElement) => blocks(container)[0].querySelector<HTMLElement>('[data-mob="261554"]')!
  const chipOf = (row: HTMLElement, name: string) => within(row).getByRole('link', { name }).closest('[data-chip]')!

  it('offers the tags of the route under its name, and dims nothing until one is picked', () => {
    const { container } = mount()
    const group = screen.getByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'TANK' }).getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('[data-dimmed]')).toBeNull()
    // Under the title, above the first pull.
    const title = screen.getByRole('heading', { level: 2, name: 'weekly route' })
    expect(title.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(group.compareDocumentPosition(blocks(container)[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('dims the chips outside a picked tag, and keeps every pull and every mob', () => {
    const { container } = mount()
    const rows = container.querySelectorAll('[data-mob]').length

    fireEvent.click(within(screen.getByRole('group', { name: 'Put forward' })).getByRole('button', { name: 'TANK' }))

    expect(chipOf(twinfang(container), 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang(container), 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    expect(blocks(container)).toHaveLength(route.pulls.length)
    expect(container.querySelectorAll('[data-mob]')).toHaveLength(rows)
  })

  it('opens on the pick the Overview made', () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = mount()
    const group = screen.getByRole('group', { name: 'Put forward' })
    expect(within(group).getByRole('button', { name: 'DISPEL' }).getAttribute('aria-pressed')).toBe('true')
    expect(chipOf(twinfang(container), 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang(container), 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('draws no button on a route that holds no mob, whatever was picked', () => {
    localStorage.setItem('keystone-tags', 'tank')
    mount(emptyRoute(SLUG, lookup.dungeon.mdtIndex, 'Fresh route'))
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('names the row in French', () => {
    renderFr(briefingOf(route), { wrapper: MemoryRouter })
    expect(screen.getByRole('group', { name: 'Mettre en avant' })).toBeDefined()
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteBriefing.test.tsx -t "pick of tags"`
Expected: four tests fail on `getByRole('group', …)`: `Unable to find an accessible element with the role "group"`. The fifth, `draws no button on a route that holds no mob`, passes already: there is no row yet. It is kept as the guard for Step 3's `hasMobs &&`.

- [ ] **Step 3: Draw the row**

In `src/components/route/RouteBriefing.tsx`:

Add the import after the `MobTable` import:

```tsx
import TagFilter from '../highlights/TagFilter'
```

After the `givesDamage` constant, add:

```tsx
  const chips = useMemo(() => pulls.flatMap((pull) => pull.mobs.flatMap((mob) => mob.spells)), [pulls])
```

Between the `{!hasMobs && …}` line and the `{hasMobs && givesDamage && (` block, add:

```tsx
        {/* With no mob there is no chip to put forward: a pick made elsewhere draws no button here. */}
        {hasMobs && <TagFilter spells={chips} className="mb-3" />}
```

- [ ] **Step 4: Run them and watch them pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --project app src/components/route/RouteBriefing.test.tsx`
Expected: the whole file passes, the five new tests among them.

To see the fifth test fail for its own reason, remove `hasMobs &&` from the line added in Step 3, run the same command, and expect `draws no button on a route that holds no mob` to fail with a `group` found. Put `hasMobs &&` back and run again: all pass.

- [ ] **Step 5: Run the whole Vitest suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --reporter=verbose > <a file outside the repository> 2>&1`
Expected: the last lines say every file and every test passed. Search the output for lines beginning `stderr |` or `stdout |`: there are none.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 6: Commit**

Stage `src/components/route/RouteBriefing.tsx` and `src/components/route/RouteBriefing.test.tsx` by name. Subject: `Let a reader put their spell tags forward on a route's briefing`. Body: why the pick made on the Overview is the one the briefing reads. End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 7: The pick in a real browser

**Files:**
- Create: `e2e/tag-pick.spec.ts`

**Interfaces:**
- Consumes: `EXPORT`, `PULLS`, `SLUG`, `importString` from `e2e/pulls.ts`; the row of buttons (`role="group"`, `Put forward`), chips carrying `data-chip`.
- Produces: two scenarios.

Read `.claude/skills/testing/SKILL.md`, section on the end-to-end suite, before this task: the suite builds the site and starts the relay itself, on ports 4173 and 8787, and an end-to-end test is watched failing before it is trusted.

- [ ] **Step 1: Write the spec**

Create `e2e/tag-pick.spec.ts`:

```ts
// ABOUTME: A reader's pick of spell tags in a real browser: the chips outside it dim on the Overview, the pick
// ABOUTME: outlasts a reload and follows the reader to a route's briefing, and the route's link carries none of it.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { EXPORT, PULLS, SLUG, importString } from './pulls'

/** Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`. */
const TWINFANG = '[data-mob="261554"]'

const tagButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Put forward' }).getByRole('button', { name, exact: true })
/** The chip that holds a spell's name, within a row. */
const chip = (row: Locator, name: string) =>
  row.locator('[data-chip]').filter({ has: row.page().getByRole('link', { name, exact: true }) })
/** Exact, and a link: each pull's "▸ Briefing" button and "Copy a link to this briefing" hold the word too. */
const toBriefing = (page: Page) => page.getByRole('link', { name: 'Briefing', exact: true })

test('a tag picked on the Overview dims the other chips, outlasts a reload and follows to a route’s briefing', async ({
  page,
}) => {
  await page.goto(`./#/d/${SLUG}`)
  const row = page.locator(TWINFANG)
  await expect(chip(row, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(row, 'Paralyzing Shots')).toHaveCSS('opacity', '1')
  const rows = await page.locator('[data-mob]').count()

  await tagButton(page, 'TANK').click()
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(row, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(row, 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')
  // Dimmed where it stands: no row left the table, and the name is still a link into the codex.
  await expect(page.locator('[data-mob]')).toHaveCount(rows)
  await expect(chip(row, 'Paralyzing Shots').getByRole('link')).toHaveAttribute(
    'href',
    `#/d/${SLUG}/codex/mob/261554#spell-1294567`,
  )

  // The browser kept it.
  await page.reload()
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page.locator(TWINFANG), 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')

  // And a route's briefing reads the same pick: pull 1 of the export holds a Twinfang Harrower.
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(page.locator('[data-pull-block]')).toHaveCount(PULLS)
  const inPull = page.locator('[data-pull-block]').first().locator(TWINFANG)
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(inPull, 'Duostrike')).toHaveCSS('opacity', '1')
  await expect(chip(inPull, 'Paralyzing Shots')).toHaveCSS('opacity', '0.4')

  // Taken back there, it is taken back everywhere.
  await tagButton(page, 'TANK').click()
  await expect(chip(inPull, 'Paralyzing Shots')).toHaveCSS('opacity', '1')
  await page.goto(`./#/d/${SLUG}`)
  await expect(tagButton(page, 'TANK')).toHaveAttribute('aria-pressed', 'false')
  await expect(chip(page.locator(TWINFANG), 'Paralyzing Shots')).toHaveCSS('opacity', '1')
})

test('a pick stays out of the address and out of the link a briefing copies', async ({ page }) => {
  await page.goto(`./#/d/${SLUG}/route`)
  await importString(page, EXPORT)
  await toBriefing(page).click()
  await expect(page.locator('[data-pull-block]')).toHaveCount(PULLS)

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  /**
   * The link the briefing's button copies. The clipboard is emptied of any link first, and read until
   * it holds one again: "Link copied." may still be on screen from an earlier copy, so it proves nothing
   * about this one.
   */
  const copyLink = async () => {
    await page.evaluate(() => navigator.clipboard.writeText('nothing copied yet'))
    await page.getByRole('button', { name: 'Copy a link to this briefing' }).click()
    await expect.poll(clipboard).toContain(`#/d/${SLUG}/route/briefing`)
    return clipboard()
  }
  const address = page.url()
  const before = await copyLink()

  await tagButton(page, 'DISPEL').click()
  await expect(tagButton(page, 'DISPEL')).toHaveAttribute('aria-pressed', 'true')

  expect(page.url()).toBe(address)
  expect(await copyLink()).toBe(before)
})
```

- [ ] **Step 2: Watch the first scenario fail for the right reason**

In `src/components/highlights/SpellChip.tsx`, change `const dimmed = isDimmed(spell, pick)` to `const dimmed = false && isDimmed(spell, pick)`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/tag-pick.spec.ts > <a file outside the repository> 2>&1`
Expected: the first scenario fails on `toHaveCSS('opacity', '0.4')` for Paralyzing Shots, received `1`. The second passes: nothing in it depends on dimming.

Restore the line to `const dimmed = isDimmed(spell, pick)`. Confirm with `git status --short` that `SpellChip.tsx` is not listed.

- [ ] **Step 3: Run the spec and watch it pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/tag-pick.spec.ts > <a file outside the repository> 2>&1`
Expected: `2 passed`.

If a copied link differs between the two readings in the second scenario for a reason other than the pick (the export gaining a uid on its first copy, say), read the two strings, say what differs, and stop: do not weaken the assertion.

- [ ] **Step 4: Commit**

Stage `e2e/tag-pick.spec.ts` by name. Subject: `Prove a reader's pick of tags in a real browser`. Body: what only a browser shows (the real opacity, the reload, the pick crossing two pages). End with `Part of #139.` and the `Co-Authored-By:` line.

---

### Task 8: Documentation and the whole suite

**Files:**
- Modify: `README.md`, `.claude/skills/testing/SKILL.md`

- [ ] **Step 1: Describe it in the README**

In `README.md`, section *Reading the briefing*, add this paragraph after the paragraph that ends `Tips are the exception and are listed for every mob that carries one, rated or not.`:

```markdown
Above the table, *Put forward* holds a button per spell tag the page shows. Press `DISPEL` and every
spell that is not a dispel dims, in the table and on the boss cards; press it again and the page
reads as before. Nothing is removed: a dimmed spell keeps its place and its link. Several tags can be
pressed at once. A spell counts as a dispel whenever it names a dispel type, whatever tag its card
wrote. The browser remembers the pick, for every dungeon and for a route's briefing; it is yours
alone, and no link, route or session carries it.
```

In the same file, section *Routes*, in the bullet that begins `- read the route's **briefing**`, replace

```markdown
  and dispel types, and its trap sentence, open. A `low` or unrated mob has its row too: the
```

with

```markdown
  and dispel types, and its trap sentence, open. *Put forward*, under the route's name, dims the
  spells outside the tags you press, as on the Overview. A `low` or unrated mob has its row too: the
```

- [ ] **Step 2: List the suites in the testing skill**

In `.claude/skills/testing/SKILL.md`, three replacements, each of a string that occurs once:

1. In the Unit row, replace `` `routeAddress`, `` with `` `routeAddress`, `tagFilter`, ``.
2. In the Integration row, replace `` `RoutePanel`, `RouteBriefing`, `RouteImportDialog` `` with `` `RoutePanel`, `RouteBriefing`, `TagFilter`, `RouteImportDialog` `` and replace `` `useWeeklyAffix` (`src/lib/keyLevel.tsx`), `` with `` `useWeeklyAffix` (`src/lib/keyLevel.tsx`), `useTagPick` (`src/lib/tagPick.tsx`), ``.
3. In the End-to-end row, replace ` — plus one smoke test` with `; a reader's pick of spell tags dimming the chips outside it at their real opacity, outlasting a reload, following the reader from the Overview to a route's briefing, and staying out of the address and of the link a briefing copies — plus one smoke test`. In the list of specs further down, replace `` `e2e/smoke.spec.ts`, `e2e/text-icons.spec.ts` `` with `` `e2e/smoke.spec.ts`, `e2e/tag-pick.spec.ts`, `e2e/text-icons.spec.ts` ``.

If the permission mode refuses an edit to this file, do not get it done another way: leave the file as it is, finish the task, and report the three replacements as not made.

- [ ] **Step 3: Run everything**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no diagnostics.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --reporter=verbose > <a file outside the repository> 2>&1`
Expected: every file and every test passed; no line beginning `stderr |` or `stdout |`.

Run, in the background: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > <a file outside the repository> 2>&1`
Expected: every scenario passed and one skipped (`seasons.spec.ts`, the documented skip); no `flaky` or `failed` line. The run builds the site first, so it also proves `npm run build`.

Any failure is yours to resolve or to report with its output, whether or not this branch caused it. The testing skill lists the known intermittents.

- [ ] **Step 4: Commit**

Stage `README.md` and `.claude/skills/testing/SKILL.md` by name (the second only if it changed). Subject: `Describe the pick of spell tags, and list its suites`. End with `Part of #139.` and the `Co-Authored-By:` line.

- [ ] **Step 5: Stop, and report**

Do not push and do not open a pull request. Report to the maintainer:

- the commits made, with `git log --oneline origin/main..HEAD`;
- the three results of Step 3, with their counts;
- anything left undone or unverified — in particular that nobody has looked at the dimmed chips and the row of buttons in a visible window, at a desktop and a phone width;
- the files changed, with `git diff --stat origin/main...HEAD` after `git fetch origin`.

With the maintainer's go-ahead, the branch is pushed with `git push -u origin tag-filter` and the pull request opened against `main`, titled `Let a reader put their spell tags forward on the Overview and a route's briefing`, its body ending with `Closes #139` and the Claude Code line.
