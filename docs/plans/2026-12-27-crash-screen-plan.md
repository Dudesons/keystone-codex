# Crash screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A component that throws while rendering shows a screen that names the error and offers a reload and a way home, instead of a blank page.

**Architecture:** A second error boundary, `CrashBoundary`, wraps `LoadBoundary` in `src/App.tsx`. `LoadBoundary` keeps the load failures and is not edited; everything it throws again stops at the new boundary. The boundary is told by `App` whether the address is a route page, through a pure `isRoutePage` in `src/lib/routeAddress.ts`, and a new address clears it.

**Tech Stack:** React 19 class component, react-router-dom (`Link`), the typed i18n dictionaries, Vitest 4 (jsdom) with Testing Library, Playwright (Chromium) on the production build.

**Spec:** [`docs/plans/2026-12-27-crash-screen-design.md`](2026-12-27-crash-screen-design.md) — read it first. Issue: #142.

## Global Constraints

- Read `AGENTS.md`, then `.claude/skills/testing/SKILL.md` before writing or running a test, and `.claude/skills/i18n/SKILL.md` before adding a string.
- English everywhere in code, comments and commits. Every code file starts with two `// ABOUTME: ` lines. Comments are evergreen: they describe the code as it is, never how it changed. Never remove a comment unless it is false.
- Every UI string exists in `src/lib/i18n/en.ts` and `src/lib/i18n/fr.ts`. The French dictionary says *tu*.
- TDD for every task: the failing test first, seen failing for the right reason, then the code.
- Test output must be pristine. An error a boundary catches is logged by React: every test that makes a boundary catch one goes through `reporting`, which silences that line and asserts it.
- `src/components/LoadBoundary.tsx` is **not edited**.
- Never `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. Stage files by name, never `git add -u` or `-A`. No `--force`, `--amend`, `reset --hard` or `clean -f` without the maintainer's permission.
- On this machine: `rm` is denied (leave no scratch file inside the repository — use the session's scratchpad); `node` and `npm` need `export PATH="/c/Program Files/nodejs:$PATH"` at the start of a Bash call; one action per Bash call, no `cd` inside a compound command.
- **The end-to-end suite binds ports 4173 and 8787 and reuses no server.** Another session may be running it. If the web server fails to start because a port is taken, wait and run again later; never change a port, and never kill a process you did not start.
- **Do not edit `.claude/skills/testing/SKILL.md`**, and put that edit in no subagent's brief. The session that wrote this plan makes it after verifying the branch; the replacements are at the end of this plan.
- Do not push, and do not open a pull request. Stop after Task 5 and report.
- `<scratchpad>` in a command stands for your session's scratchpad directory: long outputs go there, never into the repository.

## What was measured before this plan

A throwaway probe ran against the production build in Chromium, with the dungeon's base chunk answered by `export default {}`:

- on `/d/altar-of-fangs`, `/d/altar-of-fangs/codex`, `/d/altar-of-fangs/route` and `/d/altar-of-fangs/route/briefing` alike: the page is blank (`#root` is empty), no `role="alert"` is shown, the browser reports an uncaught `TypeError: Cannot convert undefined or null to object`, and the console holds no error line of its own. After the chunk is restored, a reload shows the page, with `Altar of Fangs` as its level-1 heading.

So the trigger of Task 4's scenarios is real: a chunk that *imports* and holds the wrong shape fails in `registerBundle`, outside `asLoadError`, and reaches render through `use()` as a plain error. Nothing in production code has to change for the test to throw.

The message itself depends on how the build is minified and on what `registerBundle` reads first, so the scenarios never assert its exact words.

## File Structure

| File | Role |
| --- | --- |
| `src/test/reporting.ts` (create) | The helper that runs a test body whose error a boundary catches: silences React's line and asserts it. Moved out of `LoadBoundary.test.tsx` so two test files share it. |
| `src/components/LoadBoundary.test.tsx` (modify) | Imports `reporting` instead of defining it. |
| `src/lib/routeAddress.ts` (modify) | Gains `isRoutePage(pathname)`. |
| `src/lib/routeAddress.test.ts` (modify) | Tests it. |
| `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts` (modify) | Three strings: `crash.failed`, `crash.route`, `crash.detail`. |
| `src/components/CrashBoundary.tsx` (create) | The boundary and its screen. |
| `src/components/CrashBoundary.test.tsx` (create) | Its tests, alone and above `LoadBoundary`. |
| `src/App.tsx` (modify) | Wraps `LoadBoundary` in `CrashBoundary`. |
| `e2e/crash.spec.ts` (create) | Two scenarios in a real browser. |

---

### Task 1: Share the helper that checks React's log of a caught error

A refactor: structure changes, behaviour does not. The tests of `LoadBoundary` exist and are the safety net.

**Files:**
- Create: `src/test/reporting.ts`
- Modify: `src/components/LoadBoundary.test.tsx`

**Interfaces:**
- Produces: `reporting(error: unknown, body: () => void): void` from `src/test/reporting.ts`.

- [ ] **Step 1: Run the existing tests, to see them green before touching anything**

Run: `npx vitest run --project app src/components/LoadBoundary.test.tsx`
Expected: 1 file, 4 tests passed.

- [ ] **Step 2: Create the shared helper**

`src/test/reporting.ts`:

```ts
// ABOUTME: Runs a test body in which an error boundary catches an error, with React's report of it silenced and checked.
// ABOUTME: Keeps the test output pristine without hiding an error nobody expected.

import { expect, vi } from 'vitest'

/**
 * Runs `body` with `console.error` silenced, and checks that React reported `error` there: it
 * logs every error a boundary catches, so that line is expected. Restored even when the body
 * fails, so a later test's errors are never hidden.
 */
export function reporting(error: unknown, body: () => void) {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    body()
    expect(logged.mock.calls.flat()).toContain(error)
  } finally {
    logged.mockRestore()
  }
}
```

- [ ] **Step 3: Use it from `LoadBoundary.test.tsx`**

In `src/components/LoadBoundary.test.tsx`:

- delete the local `reporting` function **and its doc comment** (the comment moves with the function: it is not removed, it lives in `src/test/reporting.ts` now);
- change the Vitest import from `import { afterEach, describe, expect, it, vi } from 'vitest'` to `import { afterEach, describe, expect, it } from 'vitest'`;
- add `import { reporting } from '../test/reporting'` after the import of `../test/render`.

Nothing else in the file changes.

- [ ] **Step 4: Run the tests again**

Run: `npx vitest run --project app src/components/LoadBoundary.test.tsx`
Expected: 1 file, 4 tests passed, no `stderr` block.

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 5: Commit**

```bash
git add src/test/reporting.ts src/components/LoadBoundary.test.tsx
git commit -m "Share the helper that checks React's log of a caught error" -m "A second boundary is about to need it: every test that makes a boundary catch an error has to silence the line React logs, and assert it, to keep the output pristine." -m "Part of #142."
```

---

### Task 2: Say whether an address is a route page

**Files:**
- Modify: `src/lib/routeAddress.ts`
- Test: `src/lib/routeAddress.test.ts`

**Interfaces:**
- Produces: `isRoutePage(pathname: string): boolean` from `src/lib/routeAddress.ts`. `pathname` is what `useLocation()` gives: no hash, no query.

- [ ] **Step 1: Write the failing test**

In `src/lib/routeAddress.test.ts`, change the import to:

```ts
import { isRoutePage, routeViewPath } from './routeAddress'
```

and add at the end of the file:

```ts
describe('isRoutePage', () => {
  it('holds for a route’s map and for its briefing', () => {
    expect(isRoutePage('/d/altar-of-fangs/route')).toBe(true)
    expect(isRoutePage('/d/altar-of-fangs/route/briefing')).toBe(true)
  })

  it('fails for every other page', () => {
    expect(isRoutePage('/')).toBe(false)
    expect(isRoutePage('/tips')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/codex')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/codex/mob/259445')).toBe(false)
  })

  it('is not fooled by an address that only starts like one', () => {
    expect(isRoutePage('/d/altar-of-fangs/routes')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/route/elsewhere')).toBe(false)
    expect(isRoutePage('/d/route')).toBe(false)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run --project app src/lib/routeAddress.test.ts`
Expected: FAIL — `isRoutePage is not a function` (or a failed import).

- [ ] **Step 3: Implement**

At the end of `src/lib/routeAddress.ts`:

```ts
/**
 * Whether `pathname` is a route page: a dungeon's route on its map, or that route's briefing.
 * These are the pages where a reader may be in the middle of a route.
 */
export const isRoutePage = (pathname: string): boolean => /^\/d\/[^/]+\/route(\/briefing)?$/.test(pathname)
```

Update the file's first `ABOUTME` line so it still describes the whole file:

```ts
// ABOUTME: The address of a view of the route page — its map, or the briefing of the route that is open — and whether an address is one.
```

The second `ABOUTME` line is unchanged.

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run --project app src/lib/routeAddress.test.ts`
Expected: 1 file, 7 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/routeAddress.ts src/lib/routeAddress.test.ts
git commit -m "Say whether an address is a route page" -m "The screen a thrown error shows says where a route is kept, and only there. The boundary that draws it stands above every page and knows the address alone." -m "Part of #142."
```

---

### Task 3: The boundary and its screen

**Files:**
- Create: `src/components/CrashBoundary.tsx`
- Create: `src/components/CrashBoundary.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces:**
- Consumes: `reporting` (Task 1); `ReloadButton` (`src/components/ReloadButton.tsx`, prop `onReload?: () => void`); the existing key `dungeon.backHome` (`Back to home` / `Retour à l’accueil`).
- Produces: `CrashBoundary`, default export of `src/components/CrashBoundary.tsx`, with props `resetKey: string`, `onRoutePage: boolean`, `onReload?: () => void`, `children: ReactNode`. Its screen is a `role="alert"`; the error's words stand in an element carrying `data-crash-detail`.

- [ ] **Step 1: Write the failing tests**

`src/components/CrashBoundary.test.tsx`:

```tsx
// ABOUTME: Tests the boundary above every page: whatever a page throws in render shows a screen with a way out.
// ABOUTME: Pages are stood in for by a component that throws; every test checks the line React logs for it.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { CodexLoadError } from '../lib/codex'
import { renderEn, renderFr } from '../test/render'
import { reporting } from '../test/reporting'
import CrashBoundary from './CrashBoundary'
import LoadBoundary from './LoadBoundary'

afterEach(cleanup)

function Throws({ error }: { error: unknown }): never {
  throw error
}

/** The screen links to the home page, so it needs a router around it, as `main.tsx` gives it. */
const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

describe('CrashBoundary', () => {
  it('shows what broke and offers a reload', () => {
    const error = new TypeError('pulls is not iterable')
    reporting(error, () => {
      let reloads = 0
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => reloads++}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Something broke while showing this page. That is a bug in the codex.')
      expect(alert.textContent).toContain('If it happens again, pass this on:')
      expect(alert.querySelector('[data-crash-detail]')!.textContent).toBe('TypeError: pulls is not iterable')
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reloads).toBe(1)
    })
  })

  it('says where a route is kept on a route page', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs/route" onRoutePage onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').textContent).toContain(
        'A route of yours is saved in this browser as you edit it. A session’s route stays with those still in it: reload to join them again.',
      )
    })
  })

  it('says nothing of a route on any other page', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').textContent).not.toContain('A route of yours')
    })
  })

  it('shows a thrown value that is no Error as its string', () => {
    const thrown = 'out of pulls'
    reporting(thrown, () => {
      renderEn(
        <CrashBoundary resetKey="/" onRoutePage={false} onReload={() => {}}>
          <Throws error={thrown} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').querySelector('[data-crash-detail]')!.textContent).toBe('out of pulls')
    })
  })

  it('links to the home page, for a page that throws on every load', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/')
    })
  })

  it('says all of it in French', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderFr(
        <CrashBoundary resetKey="/d/altar-of-fangs/route" onRoutePage onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Quelque chose a cassé pendant l’affichage de cette page. C’est un bug du codex.')
      expect(alert.textContent).toContain(
        'Une route à toi est enregistrée dans ce navigateur au fil de tes modifications. Celle d’une session reste chez ceux qui y sont encore : recharge pour les rejoindre.',
      )
      expect(alert.textContent).toContain('Si cela se reproduit, transmets ceci :')
      expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy()
      expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toBeTruthy()
    })
  })

  it('clears when the address changes', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      const { rerender } = renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      rerender(
        <CrashBoundary resetKey="/" onRoutePage={false} onReload={() => {}}>
          <p>the next page</p>
        </CrashBoundary>,
      )
      expect(screen.getByText('the next page')).toBeTruthy()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

describe('CrashBoundary above LoadBoundary, as the app stacks them', () => {
  it('leaves a load failure to the boundary below it', () => {
    const error = new CodexLoadError('kings-rest')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/kings-rest" onRoutePage={false} onReload={() => {}}>
          <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
            <Throws error={error} />
          </LoadBoundary>
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('A new version may have been published')
      expect(alert.textContent).not.toContain('Something broke')
    })
  })

  it('takes what the boundary below it lets through', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/kings-rest" onRoutePage={false} onReload={() => {}}>
          <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
            <Throws error={error} />
          </LoadBoundary>
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Something broke while showing this page')
      expect(alert.querySelector('[data-crash-detail]')!.textContent).toBe('Error: a bug')
    })
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/components/CrashBoundary.test.tsx`
Expected: FAIL — the import of `./CrashBoundary` does not resolve.

- [ ] **Step 3: Add the three strings, in both dictionaries**

In `src/lib/i18n/en.ts`, right after the `// Loading` block (after `'load.reload': 'Reload',` and before the blank line that precedes `// Language switcher`), add a blank line and:

```ts
  // A page that threw
  'crash.failed': 'Something broke while showing this page. That is a bug in the codex.',
  'crash.route':
    'A route of yours is saved in this browser as you edit it. A session’s route stays with those still in it: reload to join them again.',
  'crash.detail': 'If it happens again, pass this on:',
```

In `src/lib/i18n/fr.ts`, at the same place (after `'load.reload': 'Recharger',`):

```ts
  // A page that threw
  'crash.failed': 'Quelque chose a cassé pendant l’affichage de cette page. C’est un bug du codex.',
  'crash.route':
    'Une route à toi est enregistrée dans ce navigateur au fil de tes modifications. Celle d’une session reste chez ceux qui y sont encore : recharge pour les rejoindre.',
  'crash.detail': 'Si cela se reproduit, transmets ceci :',
```

The apostrophes are typographic (`’`), as everywhere in both files. The French colon keeps its space before it.

- [ ] **Step 4: Write the boundary**

`src/components/CrashBoundary.tsx`:

```tsx
// ABOUTME: Catches whatever a page throws while rendering, and shows what broke with a way out instead of a blank screen.
// ABOUTME: Stands above LoadBoundary, which keeps the load failures; a new address clears it.

import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n/context'
import ReloadButton from './ReloadButton'

interface Props {
  /** The page's address: a new one clears the screen, so the reader can leave the page that broke. */
  resetKey: string
  /** Whether that address is a route page: the screen then says where a route is kept. */
  onRoutePage: boolean
  /** What the button does. Reloads the window unless a test hands it a recorder. */
  onReload?: () => void
  children: ReactNode
}

interface State {
  /** Kept apart from `error`: anything can be thrown, `undefined` included. */
  failed: boolean
  error: unknown
}

export default class CrashBoundary extends Component<Props, State> {
  state: State = { failed: false, error: undefined }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, error: undefined })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <Crashed error={this.state.error} onRoutePage={this.props.onRoutePage} onReload={this.props.onReload} />
  }
}

/** An error's name and message; anything else that was thrown, as its string. */
const errorWords = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

/**
 * The screen promises nothing about a route. A save that fails is swallowed so that it never
 * interrupts editing, and a guest alone in a room holds its only copy: the sentence says how a
 * route is kept, not that this one is safe.
 */
function Crashed({ error, onRoutePage, onReload }: { error: unknown; onRoutePage: boolean; onReload?: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-sm text-ink-300">{t('crash.failed')}</p>
      {onRoutePage && <p className="mt-3 text-sm text-ink-400">{t('crash.route')}</p>}
      <ReloadButton onReload={onReload} />
      <p className="mt-4 text-sm">
        <Link to="/" className="text-gold-400 hover:underline">
          {t('dungeon.backHome')}
        </Link>
      </p>
      {/* The app reports its errors to nobody: these words are what a reader can pass on. */}
      <p className="mt-8 text-[11px] text-ink-500">{t('crash.detail')}</p>
      <p data-crash-detail className="mt-1 font-mono text-[11px] break-words text-ink-400">
        {errorWords(error)}
      </p>
    </div>
  )
}
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run --project app src/components/CrashBoundary.test.tsx src/components/LoadBoundary.test.tsx`
Expected: 2 files, 13 tests passed (9 and 4), no `stderr` block.

If `shows a thrown value that is no Error as its string` fails on `reporting`'s own assertion, React did not log the string as one of its arguments. Do not loosen the helper blindly: print `logged.mock.calls` once, report what React logged for a thrown string, and make the assertion match exactly that.

Run: `npm run typecheck`
Expected: no diagnostics. A key missing from `fr.ts` fails here.

- [ ] **Step 6: Commit**

```bash
git add src/components/CrashBoundary.tsx src/components/CrashBoundary.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git commit -m "Catch what a page throws, and show what broke with a way out" -m "The screen names the error, since the app reports its errors to nobody and a reader can only pass on what they see. On a route page it says how a route is kept, and promises nothing: a save that fails is swallowed, and a guest alone in a room holds its only copy." -m "Part of #142."
```

---

### Task 4: Put the boundary above every page, and prove it in a real browser

**Files:**
- Create: `e2e/crash.spec.ts`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `CrashBoundary` (Task 3), `isRoutePage` (Task 2).

- [ ] **Step 1: Write the failing scenarios**

`e2e/crash.spec.ts`:

```ts
// ABOUTME: A page that throws, in a real browser: a dungeon chunk that imports but holds the wrong shape shows the crash screen, not a blank page.
// ABOUTME: Runs on the production build: the screen names the error, the console keeps it, and a new address or a reload leads out.

import { expect, test, type Page } from '@playwright/test'

const SLUG = 'altar-of-fangs'
const NAME = 'Altar of Fangs'

/**
 * What a deploy out of step with an open tab can serve: a chunk that imports, and is not the
 * bundle the running code expects. A chunk that fails to import is a load failure, and belongs to
 * `loading.spec.ts`.
 */
const WRONG = `**/assets/codex-base-${SLUG}-*.js`
const serveWrongChunk = (page: Page) =>
  page.route(WRONG, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: 'export default {}' }),
  )

/** Every error the console prints from here on. */
function consoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}

test('a page that throws shows what broke, keeps the error in the console, and lets the reader leave', async ({
  page,
}) => {
  const errors = consoleErrors(page)
  await serveWrongChunk(page)
  await page.goto(`./#/d/${SLUG}`)

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Something broke while showing this page')
  // Not the load failure's screen: the chunk arrived.
  await expect(alert).not.toContainText('A new version may have been published')
  // The Overview is no route page.
  await expect(alert).not.toContainText('A route of yours')

  // The error's own words, whatever this build's minifier made of them: a name, then a message.
  const detail = alert.locator('[data-crash-detail]')
  await expect(detail).toHaveText(/^TypeError: .+/)
  const message = (await detail.innerText()).replace(/^TypeError: /, '')
  // A bug stays loud: the screen shows the error, and the console still holds it.
  expect(errors.some((line) => line.includes(message))).toBe(true)

  // The home page loads no dungeon, so the way out works while the chunk is still wrong.
  await alert.getByRole('link', { name: 'Back to home' }).click()
  await expect(page.getByText('Something broke while showing this page')).toHaveCount(0)
  await expect(page.locator(`a[href="#/d/${SLUG}"]`).first()).toBeVisible()
})

test('on a route page the screen says where a route is kept, and a reload brings the page back', async ({
  page,
}) => {
  await serveWrongChunk(page)
  await page.goto(`./#/d/${SLUG}/route`)

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Something broke while showing this page')
  await expect(alert).toContainText('A route of yours is saved in this browser')

  await page.unroute(WRONG)
  await alert.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  await expect(page.getByText('Something broke while showing this page')).toHaveCount(0)
})
```

- [ ] **Step 2: Run them to see them fail**

Run (it builds the site first; about a minute before the first scenario):

```bash
npm run test:e2e -- e2e/crash.spec.ts > <scratchpad>/e2e-crash-red.txt 2>&1
```

Expected: both scenarios FAIL on their first assertion — no `role="alert"` on the page, which is blank. That is the bug of issue #142, seen in a real browser. If instead an alert shows `A new version may have been published`, the chunk was treated as a load failure: stop and report, the trigger no longer holds.

- [ ] **Step 3: Wire the boundary in `src/App.tsx`**

Replace the file's second `ABOUTME` line:

```tsx
// ABOUTME: Wrapped in the search palette, a loading line, a boundary that offers a reload when a page will not load, and one above it for a page that throws.
```

Add the two imports, each in its alphabetical place among the others:

```tsx
import CrashBoundary from './components/CrashBoundary'
```

```tsx
import { isRoutePage } from './lib/routeAddress'
```

And wrap the tree:

```tsx
export default function App() {
  const { pathname } = useLocation()
  return (
    <CrashBoundary resetKey={pathname} onRoutePage={isRoutePage(pathname)}>
      <LoadBoundary resetKey={pathname}>
        <SearchProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/tips" element={<TipsIndex />} />
              <Route path="/d/:slug" element={<HighlightsPage />} />
              <Route path="/d/:slug/codex" element={<DungeonPage mode="codex" />} />
              <Route path="/d/:slug/codex/mob/:npcId" element={<DungeonPage mode="codex" />} />
              <Route path="/d/:slug/route" element={<DungeonPage mode="route" />} />
              <Route path="/d/:slug/route/briefing" element={<DungeonPage mode="route" view="briefing" />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </SearchProvider>
      </LoadBoundary>
    </CrashBoundary>
  )
}
```

The route table itself does not change: only the wrapper and the indentation do.

- [ ] **Step 4: Run the app's own tests**

Run: `npx vitest run --project app src/App.test.tsx`
Expected: 1 file, 7 tests passed — the route table renders as before under the added boundary.

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 5: Run the scenarios to see them pass**

```bash
npm run test:e2e -- e2e/crash.spec.ts > <scratchpad>/e2e-crash-green.txt 2>&1
```

Expected: 2 passed.

**If only the console assertion fails** (`errors.some(...)` is `false`, everything before it passed): React did not print the caught error in the production build. Then the boundary prints it itself. Add to the class in `src/components/CrashBoundary.tsx`, after `getDerivedStateFromError`:

```tsx
  /** React prints a caught error in development only: a bug has to stay loud in production too. */
  componentDidCatch(error: unknown) {
    if (import.meta.env.PROD) console.error(error)
  }
```

Run the scenarios again, and `npx vitest run --project app src/components/CrashBoundary.test.tsx` (still 9 passed). If the console assertion passes without this method, do **not** add it.

- [ ] **Step 6: Commit**

```bash
git add e2e/crash.spec.ts src/App.tsx
git commit -m "Show the crash screen above every page, and prove it in a real browser" -m "A dungeon chunk that imports and holds the wrong shape fails outside the load's own error, which is what a deploy out of step with an open tab can serve. The page used to go blank; it now names the error, keeps it in the console, and lets the reader leave or reload." -m "Part of #142."
```

If Step 5 needed `componentDidCatch`, stage `src/components/CrashBoundary.tsx` too and say so in the commit's body.

---

### Task 5: Verify the whole branch, and stop

**Files:** none.

- [ ] **Step 1: Types**

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 2: The whole Vitest suite, verbose**

```bash
npx vitest run --reporter=verbose > <scratchpad>/vitest-crash.txt 2>&1
```

Expected: 115 test files passed (114 before this branch, plus `CrashBoundary.test.tsx`), every test passed. Then search the output for `stderr |` and `stdout |` at the start of a line: none may come from this branch's tests. The testing skill lists the lines that are known and not yours.

- [ ] **Step 3: The whole end-to-end suite**

```bash
npm run test:e2e > <scratchpad>/e2e-crash-full.txt 2>&1
```

Expected: 129 passed, 1 skipped (`seasons.spec.ts`, the documented skip) — 127 before this branch, plus two. No `flaky`, no `failed`, no `[WebServer]` line.

- [ ] **Step 4: Report, and stop**

Report: the commits made, the three results above with their numbers, whether Step 5 of Task 4 needed `componentDidCatch`, anything that departed from this plan and why, and anything left unverified. Do not push, do not open a pull request, do not edit the testing skill.

---

## For the session that wrote this plan, after it has verified the branch

Not for the implementing session. `.claude/skills/testing/SKILL.md`:

1. Integration row: `` `MapImage`, `LoadBoundary` and `NoMobsYet` `` → `` `MapImage`, `LoadBoundary`, `CrashBoundary` and `NoMobsYet` ``.
2. End-to-end row: before ` — plus one smoke test`, add `; a page that throws — a dungeon chunk that imports and holds the wrong shape — showing the crash screen in place of a blank page, with the error's words on it and in the console, a way home that works while the chunk is still wrong, and on a route page the sentence about where a route is kept, then the page back after a reload`.
3. The list of spec files: `` `e2e/briefing.spec.ts`, `e2e/drawing.spec.ts` `` → `` `e2e/briefing.spec.ts`, `e2e/crash.spec.ts`, `e2e/drawing.spec.ts` ``.

Then the pull request, with the maintainer's go-ahead: title `Show a screen instead of a blank page when a component throws`, body ending with `Closes #142`.
