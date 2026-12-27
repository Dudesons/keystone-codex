# Page head Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pasted link to the site shows a description and an image in Discord, the browser tab has an icon, and every page has a title of its own.

**Architecture:** Static tags in `index.html` carry what a crawler that runs no code can read. A Vite plugin, `siteHead`, renders the site's mark to `icon.png` and adds the tags that need the site's absolute address, which the deploy workflow hands the build as `SITE_URL`. A pure `pageTitle` and a hook `usePageTitle` give each page its title, called by the page itself.

**Tech Stack:** Vite 6 plugin API (`transformIndexHtml`, `generateBundle`), `sharp`, React 19, react-router-dom 7, Vitest 4 (node and jsdom), Playwright (Chromium) on the production build, GitHub Actions.

**Spec:** [`docs/plans/2026-12-27-page-head-design.md`](2026-12-27-page-head-design.md) — read it first. Issue: #141.

## Global Constraints

- Read `AGENTS.md`, then `.claude/skills/testing/SKILL.md` before writing or running a test.
- English everywhere in code, comments and commits. Every code file starts with two `// ABOUTME: ` lines. Comments are evergreen: they describe the code as it is, never how it changed. Never remove a comment unless it is false.
- **No UI string is added.** The titles reuse `tab.overview`, `tab.codex`, `tab.route`, `view.briefing` and `tipsIndex.title`. `src/lib/i18n/en.ts` and `fr.ts` are not edited.
- `src/App.tsx` is **not edited**: another branch is changing it. Titles are set by the pages.
- TDD for every task: the failing test first, seen failing for the right reason, then the code.
- Test output must be pristine.
- Nothing names the site's address in the repository: not `index.html`, not the plugin, not a test outside `e2e/` (which uses `APP` from `e2e/urls.ts`).
- Never `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. Stage files by name, never `git add -u` or `-A`. No `--force`, `--amend`, `reset --hard` or `clean -f` without the maintainer's permission.
- On this machine: `rm` is denied (leave no scratch file inside the repository — use your session's scratchpad); `node` and `npm` need `export PATH="/c/Program Files/nodejs:$PATH"` at the start of a Bash call; one action per Bash call, no `cd` inside a compound command.
- **The end-to-end suite binds ports 4173 and 8787 and reuses no server.** Another session may be running it. If the web server fails to start because a port is taken, wait and run again later; never change a port, and never stop a process you did not start.
- **Do not edit `.claude/skills/testing/SKILL.md`**, and put that edit in no subagent's brief. The session that wrote this plan makes it after verifying the branch; the replacements are at the end of this plan.
- Do not push, and do not open a pull request. Stop after Task 5 and report.
- `<scratchpad>` in a command stands for your session's scratchpad directory: long outputs go there, never into the repository.

## What was measured before this plan

- `sharp` renders the mark below from an SVG buffer at `density: 576` to a 512 × 512 PNG of about 16 KB, with the keystone gold and the corners transparent. At the default density (72) the same SVG renders at 64 × 64: the density is what sets the size.
- A minimal Vite build with `base: './'` and a plugin shaped like Task 3's (`apply: 'build'`, tags from `transformIndexHtml`, a PNG from `this.emitFile` with a `fileName`) writes `icon.png` at the root of the output under that exact name, puts the injected tags in the `<head>` untouched — `./icon.png` stays `./icon.png`, the absolute address stays absolute — and rewrites `<link rel="icon" href="/favicon.svg">` to `./favicon.svg`, so the icon follows the site under a sub-path. The probe is `.superpowers/sdd/2026-12-27-page-head-plan/probe.mjs`, git-ignored.
- Rav'i, the first boss of Altar of Fangs, has the id `259445` in `src/data/generated/altar-of-fangs.json`.
- `actions/configure-pages` declares the output `base_url`, "GitHub Pages site full base URL", with no trailing slash in its examples (read in its `action.yml`). Its latest release is `v6.0.0`.
- Discord's rules are in the design, with their source.

## File Structure

| File | Role |
| --- | --- |
| `src/lib/pageTitle.ts` (create) | Pure: the site's name, and `pageTitle`, which composes a page's title. |
| `src/lib/pageTitle.test.ts` (create) | Its tests. |
| `src/lib/usePageTitle.ts` (create) | The hook that writes a page's title to `document.title`. |
| `src/routes/Home.tsx`, `TipsIndex.tsx`, `HighlightsPage.tsx`, `DungeonPage.tsx`, `src/components/UnknownDungeon.tsx` (modify) | Each calls the hook with its own name. |
| `src/App.test.tsx`, `src/routes/DungeonPage.test.tsx` (modify) | The title of each route. |
| `public/favicon.svg` (create) | The mark. |
| `src/build/siteHead.ts` (create) | The plugin: `icon.png` and the tags that need it. |
| `src/build/siteHead.test.ts` (create) | Its tests. |
| `index.html` (modify) | The static tags and the icon link. |
| `vite.config.ts` (modify) | Registers the plugin. |
| `playwright.config.ts` (modify) | Gives the suite's build a `SITE_URL`. |
| `e2e/head.spec.ts` (create) | Four scenarios on the production build. |
| `.github/workflows/deploy.yml` (modify) | Hands the build the site's address. |
| `README.md` (modify) | One paragraph in the deployment section. |

---

### Task 1: Compose a page's title

**Files:**
- Create: `src/lib/pageTitle.ts`
- Test: `src/lib/pageTitle.test.ts`

**Interfaces:**
- Produces: `SITE_NAME: 'Keystone Codex'`; `interface PageName { page?: string[]; focus?: string }`; `pageTitle(name?: PageName): string`.

- [ ] **Step 1: Write the failing test**

`src/lib/pageTitle.test.ts`:

```ts
// ABOUTME: Tests how a page's title is composed: what the page is focused on, the page's own words, then the site's name.
// ABOUTME: The home page and any page with nothing to say carry the site's name alone.

import { describe, expect, it } from 'vitest'
import { SITE_NAME, pageTitle } from './pageTitle'

describe('pageTitle', () => {
  it('is the site’s name alone for a page with nothing of its own to say', () => {
    expect(SITE_NAME).toBe('Keystone Codex')
    expect(pageTitle()).toBe('Keystone Codex')
    expect(pageTitle({})).toBe('Keystone Codex')
    expect(pageTitle({ page: [] })).toBe('Keystone Codex')
  })

  it('puts a page’s own word before the site’s name', () => {
    expect(pageTitle({ page: ['Tips'] })).toBe('Tips — Keystone Codex')
  })

  it('joins a dungeon and its tab', () => {
    expect(pageTitle({ page: ['Altar of Fangs', 'Codex'] })).toBe('Altar of Fangs · Codex — Keystone Codex')
  })

  it('puts what the page is focused on first, so a tab cut short still names it', () => {
    expect(pageTitle({ focus: "Rav'i", page: ['Altar of Fangs', 'Codex'] })).toBe(
      "Rav'i — Altar of Fangs · Codex — Keystone Codex",
    )
  })

  it('leaves out an empty focus and empty words', () => {
    expect(pageTitle({ focus: '', page: ['Altar of Fangs', ''] })).toBe('Altar of Fangs — Keystone Codex')
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run --project app src/lib/pageTitle.test.ts`
Expected: FAIL — `./pageTitle` does not resolve.

- [ ] **Step 3: Implement**

`src/lib/pageTitle.ts`:

```ts
// ABOUTME: The title of a page, for the browser's tab and history: what it is focused on, its own words, the site's name.
// ABOUTME: Pure and free of React; usePageTitle writes the result to the document.

/** The site's name. A name, not a string to translate. */
export const SITE_NAME = 'Keystone Codex'

export interface PageName {
  /** The page's own words, widest first: a dungeon's name and its tab, or a page's title. */
  page?: string[]
  /** What the page is focused on — a mob. Shown first, so a tab cut short still names it. */
  focus?: string
}

/** `focus — page · words — site`, each part left out when it is empty. */
export function pageTitle({ focus, page = [] }: PageName = {}): string {
  return [focus, page.filter(Boolean).join(' · '), SITE_NAME].filter(Boolean).join(' — ')
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run --project app src/lib/pageTitle.test.ts`
Expected: 1 file, 5 tests passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pageTitle.ts src/lib/pageTitle.test.ts
git commit -m "Compose a page's title" -m "Every tab and history entry reads the site's name, whichever page it holds. This is the pure half of a title per page: what the page is focused on, its own words, then the site's name." -m "Part of #141."
```

---

### Task 2: Give every page its title

**Files:**
- Create: `src/lib/usePageTitle.ts`
- Modify: `src/routes/Home.tsx`, `src/routes/TipsIndex.tsx`, `src/routes/HighlightsPage.tsx`, `src/routes/DungeonPage.tsx`, `src/components/UnknownDungeon.tsx`
- Test: `src/App.test.tsx`, `src/routes/DungeonPage.test.tsx`

**Interfaces:**
- Consumes: `pageTitle`, `PageName` (Task 1); `dungeonName(slug, locale)` and `getNpcLabel(enemy, locale)` from `src/lib/data.ts`; `lookup.dungeon.enemies` (each with an `id`).
- Produces: `usePageTitle(name?: PageName): void` from `src/lib/usePageTitle.ts`.

The titles, as the design lists them:

| Address | Title |
| --- | --- |
| `/` | `Keystone Codex` |
| `/tips` | `Tips — Keystone Codex` |
| `/d/<slug>` | `<dungeon> · Overview — Keystone Codex` |
| `/d/<slug>/codex` | `<dungeon> · Codex — Keystone Codex` |
| `/d/<slug>/codex/mob/<npcId>` | `<mob> — <dungeon> · Codex — Keystone Codex` |
| `/d/<slug>/route` | `<dungeon> · Route — Keystone Codex` |
| `/d/<slug>/route/briefing` | `<dungeon> · Briefing — Keystone Codex` |
| an unknown dungeon | `Keystone Codex` |

The tests are split in two files because of what each can mount. `App.test.tsx` mounts the real `App`, and covers the pages that need no map: the home page, the tips, a dungeon's Overview, an unknown dungeon. A dungeon page mounts the map, which needs the jsdom stand-ins `DungeonPage.test.tsx` already installs (`ResizeObserver`, `matchMedia`, a silent socket), so the four addresses of `DungeonPage` are covered there, behind the route table that file already mirrors from `App.tsx`.

- [ ] **Step 1: Write the failing tests in `src/App.test.tsx`**

Change the imports at the top of the file to:

```tsx
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { loadDungeon } from './lib/codex'
import { dungeonList, dungeonName } from './lib/data'
import { fr } from './lib/i18n/fr'
import { FIRST_LOAD, openEn, openFr } from './test/render'
```

Replace the existing `beforeAll` line with one that also loads the French bundle, keeping its comment and adding to it:

```tsx
// The one dungeon these tests open, loaded up front: a first load can outlast a `findBy`'s one
// second while the whole suite runs at once. The briefing still waits for it through its own `use()`.
// In French too, for the one test that reads a title in that language.
beforeAll(() => Promise.all([loadDungeon(dungeonList[0].slug, 'en'), loadDungeon(dungeonList[0].slug, 'fr')]))
```

Add at the end of the file:

```tsx
describe('The title of each page', () => {
  const SLUG = dungeonList[0].slug

  // jsdom keeps one document for the whole file: a title left by an earlier test would answer for this one.
  beforeEach(() => {
    document.title = 'a title from before'
  })

  it('is the site’s name on the home page', async () => {
    await home()
    expect(document.title).toBe('Keystone Codex')
  })

  it('names the tips', async () => {
    await mountAt('/tips')
    // The tips wait for every dungeon of the season: a first load, on purpose.
    await waitFor(() => expect(document.title).toBe('Tips — Keystone Codex'), FIRST_LOAD)
  })

  it('names a dungeon and its Overview', async () => {
    await mountAt(`/d/${SLUG}`)
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Overview — Keystone Codex`))
  })

  it('names them in the reader’s language', async () => {
    await openFr(
      <MemoryRouter initialEntries={[`/d/${SLUG}`]}>
        <App />
      </MemoryRouter>,
    )
    await waitFor(() =>
      expect(document.title).toBe(`${dungeonName(SLUG, 'fr')} · ${fr['tab.overview']} — Keystone Codex`),
    )
  })

  it('falls back to the site’s name for a dungeon that does not exist', async () => {
    await mountAt('/d/no-such-dungeon')
    await waitFor(() => expect(document.title).toBe('Keystone Codex'))
  })

  it('falls back to the site’s name for an address the route table sends home', async () => {
    await mountAt('/nowhere')
    await screen.findByRole('heading', { level: 1 })
    expect(document.title).toBe('Keystone Codex')
  })

  it('follows the reader from a dungeon back to the home page', async () => {
    await mountAt(`/d/${SLUG}`)
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Overview — Keystone Codex`))
    // The header's arrow leads home, to the dungeon's own season, as a reader would go.
    fireEvent.click(screen.getByRole('link', { name: '←' }))
    await waitFor(() => expect(document.title).toBe('Keystone Codex'))
  })
})
```

The arrow is the first link of `src/components/DungeonHeader.tsx`: its text is `←` and it leads to `/`, with the dungeon's season in the query when that season is not the current one.

- [ ] **Step 2: Write the failing tests in `src/routes/DungeonPage.test.tsx`**

Add `getNpcLabel` to the import from `'../lib/data'`, and `import { fr } from '../lib/i18n/fr'` among the imports. Then add, at the end of the file:

```tsx
describe('The title of a dungeon page', () => {
  /** Rav'i, the first boss of Altar of Fangs. */
  const RAVI = 259445
  const mobName = (locale: 'en' | 'fr') =>
    getNpcLabel(lookup.dungeon.enemies.find((enemy) => enemy.id === RAVI)!, locale).name

  // jsdom keeps one document for the whole file: a title left by an earlier test would answer for this one.
  beforeEach(() => {
    document.title = 'a title from before'
  })

  it('names the dungeon and the codex', async () => {
    await openEn(at(`/d/${SLUG}/codex`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`))
  })

  it('names the mob whose card is open, first', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/${RAVI}`))
    await waitFor(() =>
      expect(document.title).toBe(`${mobName('en')} — ${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`),
    )
  })

  it('names the mob and the dungeon in the reader’s language', async () => {
    await openFr(at(`/d/${SLUG}/codex/mob/${RAVI}`))
    await waitFor(() =>
      expect(document.title).toBe(
        `${mobName('fr')} — ${dungeonName(SLUG, 'fr')} · ${fr['tab.codex']} — Keystone Codex`,
      ),
    )
  })

  it('names the codex alone for a mob the dungeon does not hold', async () => {
    await openEn(at(`/d/${SLUG}/codex/mob/1`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Codex — Keystone Codex`))
  })

  it('names the route', async () => {
    await openEn(at(`/d/${SLUG}/route`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Route — Keystone Codex`))
  })

  it('names a route’s briefing', async () => {
    await openEn(at(`/d/${SLUG}/route/briefing`))
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Briefing — Keystone Codex`))
  })
})
```

`SLUG`, `lookup`, `at`, `openEn`, `openFr`, `waitFor`, `dungeonName` and `beforeEach` are already in that file.

- [ ] **Step 3: Run both files to see the new tests fail**

Run: `npx vitest run --project app src/App.test.tsx src/routes/DungeonPage.test.tsx -t "title"`
Expected: the 13 new tests FAIL, each on its title (`'a title from before'` received). Any other failure is not the one this step is for: stop and look.

- [ ] **Step 4: Write the hook**

`src/lib/usePageTitle.ts`:

```ts
// ABOUTME: Writes a page's title to the browser's tab and history, and again whenever it changes.
// ABOUTME: Called by each page with its own name, so a change of language or of mob retitles it.

import { useEffect } from 'react'
import { pageTitle, type PageName } from './pageTitle'

/**
 * Nothing is restored when the page leaves: the next page writes its own title. While a page
 * loads, or while a failure's screen stands in for it, the tab keeps the title of the page before.
 */
export function usePageTitle(name?: PageName): void {
  const title = pageTitle(name)
  useEffect(() => {
    document.title = title
  }, [title])
}
```

- [ ] **Step 5: Call it from each page**

A hook must run on every render of its component, so each call below stands **before** any early `return`.

`src/routes/Home.tsx` — add `import { usePageTitle } from '../lib/usePageTitle'` and, right after `const season = seasonFromParam(params.get('season'), seasons)`:

```tsx
  usePageTitle()
```

`src/routes/TipsIndex.tsx` — add the same import and, right after `const season = seasonFromParam(params.get('season'), seasons)` (before the `use(...)` line):

```tsx
  usePageTitle({ page: [t('tipsIndex.title')] })
```

`src/routes/HighlightsPage.tsx` — add the same import, add `dungeonName` to the import from `'../lib/data'`, and right after `const { level } = useKeystone()` (before the `if (!isDungeon(slug))` line):

```tsx
  // Before the early return: a hook runs on every render. An unknown dungeon has the site's name alone.
  usePageTitle(isDungeon(slug) ? { page: [dungeonName(slug, locale), t('tab.overview')] } : undefined)
```

`src/components/UnknownDungeon.tsx` — add `import { usePageTitle } from '../lib/usePageTitle'` and, right after `const { t } = useI18n()`:

```tsx
  usePageTitle()
```

`src/routes/DungeonPage.tsx`, in `DungeonView` — add `import { usePageTitle } from '../lib/usePageTitle'`, add `dungeonName` and `getNpcLabel` to the import from `'../lib/data'`, change `const { t } = useI18n()` to `const { t, locale } = useI18n()`, and right after the line `const selectedMob = npcId ? Number(npcId) : null` add:

```tsx
  // The tab and the history name the page as its header does; a mob's card names the mob first.
  const titledMob = selectedMob == null ? undefined : lookup.dungeon.enemies.find((enemy) => enemy.id === selectedMob)
  usePageTitle({
    focus: titledMob && getNpcLabel(titledMob, locale).name,
    page: [
      dungeonName(slug, locale),
      mode === 'codex' ? t('tab.codex') : view === 'briefing' ? t('view.briefing') : t('tab.route'),
    ],
  })
```

Check that nothing between the top of `DungeonView` and that line returns early; if something does, move the call above it and say so in your report.

- [ ] **Step 6: Run both files to see them pass**

Run: `npx vitest run --project app src/App.test.tsx src/routes/DungeonPage.test.tsx`
Expected: every test of both files passes, the 13 new ones included, with no `stderr` block.

Run: `npx vitest run --project app src/routes src/components/UnknownDungeon.test.tsx`
Expected: every test passes — the pages render as before. If `UnknownDungeon` has no test file, drop that path from the command.

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 7: Commit**

```bash
git add src/lib/usePageTitle.ts src/routes/Home.tsx src/routes/TipsIndex.tsx src/routes/HighlightsPage.tsx src/routes/DungeonPage.tsx src/components/UnknownDungeon.tsx src/App.test.tsx src/routes/DungeonPage.test.tsx
git commit -m "Give every page a title of its own" -m "A tab and a history entry now name the dungeon and its tab in the reader's language, and a mob's card names the mob first, so ten cards visited are ten entries a reader can tell apart. Each page sets its own title: the route table is not touched." -m "Part of #141."
```

---

### Task 3: The mark, and the plugin that renders it and writes its tags

**Files:**
- Create: `public/favicon.svg`
- Create: `src/build/siteHead.ts`
- Test: `src/build/siteHead.test.ts`

**Interfaces:**
- Produces, from `src/build/siteHead.ts`: `ICON_SIZE = 512`, `ICON_FILE = 'icon.png'`, `iconPng(root: string): Promise<Buffer>`, `headTags(siteUrl: string | undefined): HtmlTagDescriptor[]`, `siteHead(root?: string, siteUrl?: string): Plugin`.

- [ ] **Step 1: Write the failing tests**

`src/build/siteHead.test.ts`:

```ts
// ABOUTME: Tests the siteHead plugin: the PNG it renders from the site's mark, and the tags it adds to the page.
// ABOUTME: The tags that need the site's absolute address exist only when the build is told that address.

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { ICON_FILE, ICON_SIZE, headTags, iconPng } from './siteHead'

/** A tag's attributes, by the property or the relation it carries. */
const attrsOf = (siteUrl: string | undefined) =>
  Object.fromEntries(
    headTags(siteUrl).map((tag) => {
      const attrs = tag.attrs as Record<string, string>
      return [attrs.property ?? attrs.rel, attrs.content ?? attrs.href]
    }),
  )

describe('headTags', () => {
  it('adds the touch icon alone when the build is not told the site’s address', () => {
    expect(attrsOf(undefined)).toEqual({ 'apple-touch-icon': './icon.png' })
    expect(attrsOf('')).toEqual({ 'apple-touch-icon': './icon.png' })
  })

  it('gives the preview image an absolute address, with its size, when it is', () => {
    expect(attrsOf('https://example.test/codex')).toEqual({
      'apple-touch-icon': './icon.png',
      'og:url': 'https://example.test/codex/',
      'og:image': 'https://example.test/codex/icon.png',
      'og:image:width': '512',
      'og:image:height': '512',
    })
  })

  it('reads an address the same with or without its trailing slash', () => {
    expect(headTags('https://example.test/codex/')).toEqual(headTags('https://example.test/codex'))
    expect(attrsOf('https://example.test/')['og:image']).toBe('https://example.test/icon.png')
  })

  it('puts every tag in the head', () => {
    expect(headTags('https://example.test/').every((tag) => tag.injectTo === 'head')).toBe(true)
  })
})

describe('iconPng', () => {
  it('renders the committed mark as a square PNG of the size its tags announce', async () => {
    const metadata = await sharp(await iconPng(process.cwd())).metadata()
    expect(ICON_FILE).toBe('icon.png')
    expect(metadata.format).toBe('png')
    expect(metadata.width).toBe(ICON_SIZE)
    expect(metadata.height).toBe(ICON_SIZE)
  })

  it('draws the mark, not a blank square: gold on the keystone, nothing outside the rounded corner', async () => {
    const pixel = async (left: number, top: number) => [
      ...(await sharp(await iconPng(process.cwd()))
        .extract({ left, top, width: 1, height: 1 })
        .raw()
        .toBuffer()),
    ]
    // The keystone's upper band, above the keyhole: `#e0b552`.
    expect(await pixel(256, 120)).toEqual([224, 181, 82, 255])
    // The corner the rounded square leaves out.
    expect((await pixel(0, 0))[3]).toBe(0)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run --project app src/build/siteHead.test.ts`
Expected: FAIL — `./siteHead` does not resolve.

- [ ] **Step 3: Commit the mark's source**

`public/favicon.svg` — exactly this, shapes only, no text:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#111520"/>
  <polygon points="16,12 48,12 41,52 23,52" fill="#e0b552"/>
  <circle cx="32" cy="27" r="5" fill="#111520"/>
  <polygon points="29.5,30 34.5,30 36,42 28,42" fill="#111520"/>
</svg>
```

An SVG carries no `ABOUTME` lines: it is an image, served as it is.

- [ ] **Step 4: Write the plugin**

`src/build/siteHead.ts`:

```ts
// ABOUTME: The Vite plugin for what a page's head cannot hold statically: the icon's PNG, rendered from the site's mark, and the tags that point at it.
// ABOUTME: A chat's preview wants an absolute image address, so those tags exist only when the build is told the site's address.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import type { HtmlTagDescriptor, Plugin } from 'vite'

/** The PNG's side, in pixels. */
export const ICON_SIZE = 512
/** A fixed name, with no content hash: its address is written in a tag a chat reads. */
export const ICON_FILE = 'icon.png'

/** The mark is 64 units square, and at 72 dpi a unit is a pixel: this density renders it at `ICON_SIZE`. */
const MARK_UNITS = 64
const DENSITY = (72 * ICON_SIZE) / MARK_UNITS

/**
 * The site's mark as a PNG. A chat's preview takes no SVG, and neither does a phone's home screen.
 * The mark is shapes only, so the image does not depend on the fonts of the machine that builds.
 */
export async function iconPng(root: string): Promise<Buffer> {
  const mark = readFileSync(join(root, 'public', 'favicon.svg'))
  return sharp(mark, { density: DENSITY }).resize(ICON_SIZE, ICON_SIZE).png().toBuffer()
}

const meta = (property: string, content: string): HtmlTagDescriptor => ({
  tag: 'meta',
  attrs: { property, content },
  injectTo: 'head',
})

/**
 * The tags that point at the PNG. The touch icon is relative, as every asset of the build is. The
 * preview's tags are not: a chat resolves a relative image against the host's root, which is
 * outside a site served under a sub-path. Without the site's address they are left out, and a
 * pasted link shows a title and a description with no image.
 */
export function headTags(siteUrl: string | undefined): HtmlTagDescriptor[] {
  const touchIcon: HtmlTagDescriptor = {
    tag: 'link',
    attrs: { rel: 'apple-touch-icon', href: `./${ICON_FILE}` },
    injectTo: 'head',
  }
  if (!siteUrl) return [touchIcon]
  const site = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`
  return [
    touchIcon,
    meta('og:url', site),
    meta('og:image', `${site}${ICON_FILE}`),
    meta('og:image:width', String(ICON_SIZE)),
    meta('og:image:height', String(ICON_SIZE)),
  ]
}

/**
 * `siteUrl` is the address the site is published at, read from `SITE_URL` in the build's
 * environment: the deploy workflow sets it, and nothing in the repository names it.
 */
export function siteHead(root: string = process.cwd(), siteUrl: string | undefined = process.env.SITE_URL): Plugin {
  return {
    name: 'site-head',
    // The PNG exists in a build only, so its tags do too: the development server would link an image it does not serve.
    apply: 'build',
    transformIndexHtml: () => headTags(siteUrl),
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: ICON_FILE, source: await iconPng(root) })
    },
  }
}
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run --project app src/build/siteHead.test.ts`
Expected: 1 file, 6 tests passed.

If the gold pixel differs by a unit or two on your machine, the renderer anti-aliased differently than measured: report the values you got before changing the test, and never loosen it to "any colour".

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 6: Commit**

```bash
git add public/favicon.svg src/build/siteHead.ts src/build/siteHead.test.ts
git commit -m "Draw the site's mark, and render it for a chat's preview" -m "Nothing in the repository was ours to use as a logo. The mark is a keystone pierced by a keyhole, in shapes only, so its PNG is the same on every machine that builds. The tags that point at it with an absolute address exist only when the build is told where the site lives." -m "Part of #141."
```

---

### Task 4: Put the head on the page, and prove it in a real browser

**Files:**
- Create: `e2e/head.spec.ts`
- Modify: `index.html`, `vite.config.ts`, `playwright.config.ts`, `.github/workflows/deploy.yml`

**Interfaces:**
- Consumes: `siteHead` (Task 3); the titles of Task 2; `APP` from `e2e/urls.ts`.

- [ ] **Step 1: Write the failing scenarios**

`e2e/head.spec.ts`:

```ts
// ABOUTME: The page's head on the production build: what a chat's crawler reads without running code, the icons, and a title per page.
// ABOUTME: The suite's build is told the site's address, as a deploy is, so the preview image's absolute address is exercised.

import { expect, test, type Page } from '@playwright/test'
import { APP } from './urls'

const SLUG = 'altar-of-fangs'
/** Rav'i, the first boss. */
const RAVI = 259445

const content = (page: Page, selector: string) => page.locator(selector).getAttribute('content')

test.describe('to a reader that runs no code, as a chat’s crawler does', () => {
  test.use({ javaScriptEnabled: false })

  test('the page says what the site is', async ({ page }) => {
    await page.goto('./')
    expect(await content(page, 'meta[property="og:site_name"]')).toBe('Keystone Codex')
    expect(await content(page, 'meta[property="og:title"]')).toBe('Mythic+ dungeons: maps, mobs and routes')
    const description = await content(page, 'meta[name="description"]')
    expect(description).toContain('Mythic+ dungeon codex for World of Warcraft')
    expect(await content(page, 'meta[property="og:description"]')).toBe(description)
    expect(await content(page, 'meta[property="og:type"]')).toBe('website')
    expect(await content(page, 'meta[name="theme-color"]')).toBe('#e0b552')
    await expect(page).toHaveTitle('Keystone Codex')
  })

  test('the preview image has an absolute address, and answers there as a PNG', async ({ page }) => {
    await page.goto('./')
    expect(await content(page, 'meta[property="og:url"]')).toBe(APP)
    const image = await content(page, 'meta[property="og:image"]')
    expect(image).toBe(`${APP}icon.png`)
    expect(await content(page, 'meta[property="og:image:width"]')).toBe('512')
    expect(await content(page, 'meta[property="og:image:height"]')).toBe('512')

    const answer = await page.request.get(image!)
    expect(answer.status()).toBe(200)
    expect(answer.headers()['content-type']).toContain('image/png')
  })

  test('the tab’s icon and the touch icon both answer', async ({ page }) => {
    await page.goto('./')
    const fetched = async (selector: string) => {
      const href = await page.locator(selector).getAttribute('href')
      return page.request.get(new URL(href!, page.url()).href)
    }
    const icon = await fetched('link[rel="icon"]')
    expect(icon.status()).toBe(200)
    expect(icon.headers()['content-type']).toContain('image/svg+xml')
    const touch = await fetched('link[rel="apple-touch-icon"]')
    expect(touch.status()).toBe(200)
    expect(touch.headers()['content-type']).toContain('image/png')
  })
})

test('the tab’s title follows the reader from the home page to a dungeon, a mob’s card and a route', async ({
  page,
}) => {
  await page.goto('./')
  await expect(page).toHaveTitle('Keystone Codex')

  await page.locator(`a[href="#/d/${SLUG}"]`).first().click()
  await expect(page).toHaveTitle('Altar of Fangs · Overview — Keystone Codex')

  await page.goto(`./#/d/${SLUG}/codex/mob/${RAVI}`)
  // The mob's name carries an apostrophe, whichever one the data writes.
  await expect(page).toHaveTitle(/^Rav.i — Altar of Fangs · Codex — Keystone Codex$/)

  await page.goto(`./#/d/${SLUG}/route`)
  await expect(page).toHaveTitle('Altar of Fangs · Route — Keystone Codex')

  await page.goto(`./#/d/${SLUG}/route/briefing`)
  await expect(page).toHaveTitle('Altar of Fangs · Briefing — Keystone Codex')
})
```

- [ ] **Step 2: Run them to see them fail**

```bash
npm run test:e2e -- e2e/head.spec.ts > <scratchpad>/e2e-head-red.txt 2>&1
```

Expected: the three scenarios of the `describe` FAIL — no `og:site_name`, no `og:image`, no icon link on the page. The fourth, the titles, PASSES already: Task 2 built them, and this is their first run in a real browser. If the fourth fails, the fault is Task 2's: fix it there, test first.

- [ ] **Step 3: Write the static head**

`index.html` — replace the `<head>` with:

```html
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Keystone Codex</title>
    <!-- Read by a search engine, and by a chat's preview when it finds no Open Graph text. English: the default language, and the only one a static page can carry. -->
    <meta
      name="description"
      content="Mythic+ dungeon codex for World of Warcraft: every pack on the map, what each mob does, and a route editor that imports and exports Mythic Dungeon Tools routes."
    />
    <!-- A chat's crawler runs no code and never sees what follows the hash: these tags are the one preview every link to the site gets. The image's tags need the site's address, and are added by the siteHead plugin. -->
    <meta property="og:site_name" content="Keystone Codex" />
    <meta property="og:title" content="Mythic+ dungeons: maps, mobs and routes" />
    <meta
      property="og:description"
      content="Mythic+ dungeon codex for World of Warcraft: every pack on the map, what each mob does, and a route editor that imports and exports Mythic Dungeon Tools routes."
    />
    <meta property="og:type" content="website" />
    <!-- --color-gold-400, the accent of the preview's card. -->
    <meta name="theme-color" content="#e0b552" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  </head>
```

The comment above `<html lang="en">` and the `<body>` are unchanged. The two descriptions are the same sentence, character for character: the scenario compares them.

- [ ] **Step 4: Register the plugin**

`vite.config.ts` — add `import { siteHead } from './src/build/siteHead'` after the import of `mapCards`, and change the plugins line to:

```ts
  plugins: [react(), tailwindcss(), codexData(), mapCards(), siteHead()],
```

- [ ] **Step 5: Tell the suite's build where it is served**

`playwright.config.ts` — in the second `webServer` entry, the comment above `command` says that one string is the only difference between this bundle and the deployed one. That stops being true, so the comment is corrected, not removed. Replace its two lines with:

```ts
      // `VITE_COLLAB_URL` is substituted at build time, so the relay has to be chosen here. That
      // string and `SITE_URL` are the only differences between this bundle and the deployed one:
      // a deploy is told the site's address by GitHub Pages, this build by the address it is served at.
```

and the `env` line with:

```ts
      env: { VITE_COLLAB_URL: 'ws://localhost:8787', SITE_URL: APP },
```

`APP` is already imported in that file.

- [ ] **Step 6: Hand a deploy the site's address**

`.github/workflows/deploy.yml` — in the `build` job, between the *Tests* step and the comment that begins `# No extraction script runs here`, add the first step below, and give the *Build* step its `env`. The existing comment stays word for word, directly above `- name: Build`:

```yaml
      # The site's own address, for the tags a chat's preview reads: nothing in the repository
      # names it, so a fork that deploys gets its own.
      - id: pages
        uses: actions/configure-pages@v6

      # No extraction script runs here: they need a WoW installation. The data and assets
      # are versioned, so the build stands on its own.
      - name: Build
        run: npm run build
        env:
          SITE_URL: ${{ steps.pages.outputs.base_url }}
```

Nothing else in the workflow changes: no permission is added (`pages: write` is already there), and no other step moves.

This workflow runs on a manual deploy only: nothing in this plan can run it. Say so in your report.

- [ ] **Step 7: Run the scenarios to see them pass**

```bash
npm run test:e2e -- e2e/head.spec.ts > <scratchpad>/e2e-head-green.txt 2>&1
```

Expected: 4 passed.

Run: `npx vitest run --project app src/build`
Expected: every test of `src/build` passes — the config still loads with the plugin registered.

- [ ] **Step 8: Commit**

```bash
git add e2e/head.spec.ts index.html vite.config.ts playwright.config.ts .github/workflows/deploy.yml
git commit -m "Describe the site to a chat's preview, and give the tab an icon" -m "A pasted link showed nothing and the tab had no icon. The page now carries a description and Open Graph tags a crawler reads without running code, and the mark as its icon. The preview image needs an absolute address, so the deploy workflow hands the build the site's address rather than the repository naming it." -m "Part of #141."
```

---

### Task 5: Document it, verify the whole branch, and stop

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Say where the build learns the site's address**

In `README.md`, in the section `## Continuous integration and deployment`, after the paragraph that ends `able to publish a broken build.`, add a blank line and:

```markdown
The deployment also tells the build the address the site is published at, which it asks GitHub
Pages for: a link pasted in a chat shows a preview image only when that image has an absolute
address. No file in the repository names that address, so a fork that deploys gets its own. A
build that is not told — `npm run build` on your machine, or CI — carries the description and
the title, and no preview image.
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "Say where the build learns the site's address" -m "Part of #141."
```

- [ ] **Step 3: Types**

Run: `npm run typecheck`
Expected: no diagnostics.

- [ ] **Step 4: The whole Vitest suite, verbose**

```bash
npx vitest run --reporter=verbose > <scratchpad>/vitest-head.txt 2>&1
```

Expected: every test passed, with two test files more than `main` has (`pageTitle.test.ts`, `siteHead.test.ts`) — 116 if `main` still has 114. Then search the output for `stderr |` and `stdout |` at the start of a line: none may come from this branch's tests. The testing skill lists the lines that are known and not yours.

- [ ] **Step 5: The whole end-to-end suite**

```bash
npm run test:e2e > <scratchpad>/e2e-head-full.txt 2>&1
```

Expected: four scenarios more than `main` has, all passed — 131 passed and 1 skipped (`seasons.spec.ts`, the documented skip) if `main` still has 127 and 1. No `flaky`, no `failed`, no `[WebServer]` line. Every other scenario now runs on a build that was given `SITE_URL`: a failure elsewhere is this branch's to explain.

- [ ] **Step 6: Report, and stop**

Report: the commits made, the three results above with the numbers you measured, every departure from this plan with its reason, and what was left unverified — at the least, that `deploy.yml` was not run and that no chat was shown a link. Do not push, do not open a pull request, do not edit the testing skill.

---

## Where this plan was wrong

The tasks above are kept as they were written. The implementation departed from them on these points, and the code is right:

- **"Nothing in the repository names the site's address" is false.** The plan said so in the README paragraph, in the comment of `deploy.yml` and in the doc comment of `siteHead`, without a search. `relay/src/index.js` lists the deployed origin in its allowlist, its test uses it, and documents under `docs/plans/` cite the address. What holds is narrower: no file gives the *build* that address, which it reads from `SITE_URL`. The three sentences say that.
- **The French title test could not fail.** It read Rav'i's name, which is the same in both languages. The test uses a mob whose French name differs.
- **Nothing proved a title follows a change.** Two tests were added: a mob's card opening on a page already shown, and the reader switching language on it.
- **The title finds its mob through `lookup.enemyById`**, the lookup the rest of the page uses, not a `find` over the enemies.

## For the session that wrote this plan, after it has verified the branch

Not for the implementing session.

`.claude/skills/testing/SKILL.md`:

1. Unit row: add `` `pageTitle` `` to the list of `src/lib/` modules.
2. Integration row: say that `App.test.tsx` and `DungeonPage.test.tsx` cover the title of each route.
3. The build's suites: add `siteHead` beside `mapCards`, wherever that row names `src/build/`.
4. End-to-end row: before ` — plus one smoke test`, add `; the page's head as a chat's crawler reads it, with no code run — the description and the Open Graph tags, the preview image answering as a PNG at its absolute address, the tab's icon and the touch icon — and the tab's title following the reader from the home page to a dungeon, a mob's card, a route and its briefing`.
5. The list of spec files: add `` `e2e/head.spec.ts` `` in its alphabetical place.

Then the pull request, with the maintainer's go-ahead: title `Give the site a description, an icon and a title per page`, body ending with `Closes #141`.

After the deploy, the maintainer checks the one thing no test can: a link pasted in Discord shows the site's name, the title, the description and the mark. Discord keeps a preview for about thirty minutes; `?v=2` after the address has it read again.
