# Dungeon names in the reader's language — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Name every dungeon in the reader's language, from MDT's own string table, and keep the English name beside the title on the dungeon's page.

**Architecture:** `parseDungeon` reads the key a dungeon file names itself by (`MDT.dungeonList[dungeonIndex] = L["…"]`) and writes `text.<lang>.name` from the strings `readMdtStrings` already reads; `summaryRow` copies it into `dungeons.json`. The app reads it through one function, `dungeonName(slug, locale)`, in every view that names a dungeon.

**Tech Stack:** Node ESM scripts, React 19, TypeScript, Vitest 4, Playwright.

**Spec:** `docs/plans/2026-12-13-dungeon-names-design.md`

## Global Constraints

- Slugs, URLs, `content/` folders, `localStorage` keys and `englishName` do not change.
- No game term is typed into `en.ts` or `fr.ts`.
- `text` is optional in `Dungeon` and `DungeonSummary`: an archived dungeon's file is never re-extracted.
- What the `codexData` plugin reaches in `src/lib/` runs in Node: no `import.meta.glob`, no module-scope `import.meta.env`.
- Re-extract with `npm run extract` only (never `npm run data`, never `FORCE`), with `MDT_PATH` resolved by `scripts/config.mjs` and `MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2`, which is never pulled, checked out or edited.
- Every test output pristine; run the suite with `--reporter=verbose` to see console output of passing tests.
- Bash on this machine: `export PATH="/c/Program Files/nodejs:$PATH";` before `node`/`npm`/`npx`.

---

### Task 1: Extract each dungeon's name in every language

**Files:**
- Modify: `scripts/mdt-dungeon.mjs` (`parseDungeon`, new `dungeonText`)
- Modify: `scripts/season-index.mjs` (`summaryRow`)
- Test: `scripts/mdt-dungeon.test.mjs`, `scripts/season-index.test.mjs`

**Interfaces:**
- Produces: `parseDungeon(src, file, onWarn, strings)` returns `{ slug, file, mdtIndex, englishName, text?, mapID, … }` with `text: { [lang]: { name: string } }` when `strings` is given; `summaryRow(dungeon)` returns `{ slug, englishName, text?, mdtIndex, … }`.

- [ ] **Step 1: Write the failing extraction tests** — in `scripts/mdt-dungeon.test.mjs`, after the `MDT’s strings` describe (which defines `strings` from the committed 6.3.35 locale files):

```js
describe('The dungeon’s own name', () => {
  const named = parseDungeon(source, 'AltarOfFangs', () => {}, strings)

  it('reads it in every language from the key MDT’s dungeon menu names it by', () => {
    // MDT.dungeonList[dungeonIndex] = L["AltarOfFangs"]
    expect(named.text).toEqual({ en: { name: 'Altar of Fangs' }, fr: { name: 'Autel des crochets' } })
  })

  it('writes it beside englishName, which stays the dungeon’s identity', () => {
    expect(Object.keys(named).slice(0, 5)).toEqual(['slug', 'file', 'mdtIndex', 'englishName', 'text'])
    expect(named.englishName).toBe('Altar of Fangs')
  })

  it('writes no name when it is given no strings to read it from', () => {
    expect(dungeon.text).toBeUndefined()
  })

  it('keeps englishName in every language for a key no locale file holds, and reports it', () => {
    // Thraegar's Stand reached ptr-12.2 after 6.3.35, whose locale files these are.
    const warned = []
    const thraegar = parseDungeon(
      fs.readFileSync(fileURLToPath(new URL('./__fixtures__/ThraegarsStand.lua', import.meta.url)), 'utf8'),
      'ThraegarsStand',
      (w) => warned.push(w),
      strings,
    )
    expect(thraegar.text).toEqual({ en: { name: "Thraegar's Stand" }, fr: { name: "Thraegar's Stand" } })
    expect(warned).toEqual([
      `  ! MDT's locale files have no string for "ThraegarsStand": Thraegar's Stand keeps its English name`,
    ])
  })
})
```

- [ ] **Step 2: Run them and watch them fail** — `npx vitest run scripts/mdt-dungeon.test.mjs -t "own name"`: `named.text` is undefined.

- [ ] **Step 3: Implement** — in `scripts/mdt-dungeon.mjs`, before `parseDungeon`:

```js
/**
 * A dungeon's name in every language of `strings`, read from the key MDT's own dungeon menu names it
 * by: `MDT.dungeonList[dungeonIndex] = L["DenOfNalorakk"]`. That name can differ from `englishName`
 * in English too — "Kings' Rest" against "King's Rest" — and it is the one the game shows. A key no
 * string table holds is reported, and the dungeon keeps `englishName` in every language.
 */
function dungeonText(key, englishName, strings, onWarn) {
  if (typeof key !== 'string') return undefined
  if (Object.values(strings).some((table) => !table.has(key))) {
    onWarn(`  ! MDT's locale files have no string for "${key}": ${englishName} keeps its English name`)
  }
  return Object.fromEntries(
    Object.entries(strings).map(([lang, table]) => [lang, { name: table.get(key) ?? englishName }]),
  )
}
```

In `parseDungeon`, after `slug`: `const text = strings && dungeonText(unwrap(parseAssignment(src, 'dungeonList')), englishName, strings, onWarn)`, and in the returned object, right after `englishName,`: `...(text && { text }),`. Extend the doc comment: `strings` also give the dungeon its name.

- [ ] **Step 4: Run them and watch them pass**, with the whole file: `npx vitest run scripts/mdt-dungeon.test.mjs`.

- [ ] **Step 5: Write the failing index tests** — in `scripts/season-index.test.mjs`, replace the `summaryRow` describe with:

```js
describe('summaryRow', () => {
  /** A dungeon as an archived season froze it, before names were read from MDT's locale files. */
  const frozen = { ...dungeons[0], text: undefined }
  const named = { ...dungeons[0], text: { en: { name: 'Named' }, fr: { name: 'Nommé' } } }

  it('summarises a dungeon in the shape dungeons.json has always had', () => {
    const row = summaryRow(frozen)
    expect(Object.keys(row)).toEqual([
      'slug',
      'englishName',
      'mdtIndex',
      'mapID',
      'totalCount',
      'bosses',
      'mobCount',
      'packCount',
      'textureFolder',
    ])
    expect(row.mobCount).toBe(dungeons[0].enemies.length)
  })

  it('carries the dungeon’s name in every language beside englishName', () => {
    const row = summaryRow(named)
    expect(Object.keys(row).slice(0, 3)).toEqual(['slug', 'englishName', 'text'])
    expect(row.text).toEqual(named.text)
  })
})
```

- [ ] **Step 6: Watch the second fail**, then implement — in `summaryRow`, after `englishName`:

```js
    // An archived dungeon frozen before names were read from MDT's locale files has none.
    ...(dungeon.text && { text: dungeon.text }),
```

- [ ] **Step 7: Run `scripts/`'s tests** — `npx vitest run scripts`: all pass, including `generated-index.test.mjs` (the committed `<slug>.json` files carry no `text` yet, and neither does `dungeons.json`).

- [ ] **Step 8: Commit** — `scripts/mdt-dungeon.mjs`, `scripts/mdt-dungeon.test.mjs`, `scripts/season-index.mjs`, `scripts/season-index.test.mjs`: "Read each dungeon's name in every language from MDT's string table".

### Task 2: Re-extract, and pin the committed names

**Files:**
- Modify: `src/data/generated/*.json` (by `npm run extract`)
- Test: `scripts/mdt-dungeon.test.mjs` (`The committed data`)

- [ ] **Step 1: Write the failing committed-data tests** — in the `The committed data` describe; import `CURRENT_SEASON`, `PREVIEW_SEASON` and `SEASONS` from `./config.mjs`:

```js
  /** The dungeons MDT is read for: an archived season's files are frozen and may predate names. */
  const read = new Set(
    SEASONS.filter((s) => s.id === CURRENT_SEASON || s.id === PREVIEW_SEASON).flatMap((s) => s.dungeons),
  )

  it('names every dungeon MDT is read for in every language', () => {
    const live = committed.filter((d) => read.has(d.file))
    expect(live.length).toBeGreaterThan(0)
    for (const d of live) {
      for (const { lang } of WOWHEAD_LOCALES) expect(d.text?.[lang]?.name, `${d.slug} (${lang})`).toBeTruthy()
    }
  })

  it('shows the name MDT’s menu gives, which can differ from englishName in English too', () => {
    const kings = committed.find((d) => d.slug === 'kings-rest')
    expect(kings.englishName).toBe("King's Rest")
    expect(kings.text.en.name).toBe("Kings' Rest")
    expect(kings.text.fr.name).toBe('Repos des rois')
  })
```

- [ ] **Step 2: Watch them fail** — `npx vitest run scripts/mdt-dungeon.test.mjs -t "committed data"`.

- [ ] **Step 3: Re-extract** — `MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2 npm run extract`. Expect sixteen extraction lines, no new warning (the installed and `ptr-12.2` locale files hold every key).

- [ ] **Step 4: Read the diff** — `git diff --stat src/data/generated` and `git diff src/data/generated/dungeons.json`: every dungeon file and every row gains `text`, and nothing else moves. Any other change is an MDT change, which the `mdt-update` skill handles, not this task: stop and report it.

- [ ] **Step 5: Run `npx vitest run scripts`** — all pass, `generated-index.test.mjs` included.

- [ ] **Step 6: Commit** — the two tests and `src/data/generated/`: "Extract the dungeons' names from MDT 6.3.35 and ptr-12.2".

### Task 3: One reader for a dungeon's name

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/data.ts`
- Test: `src/lib/data.test.ts`

**Interfaces:**
- Produces: `dungeonName(slug: string, locale?: Locale, list?: DungeonSummary[]): string`; `interface DungeonText { name: string }`; `text?: Partial<Record<Locale, DungeonText>>` on `Dungeon` and `DungeonSummary`.

- [ ] **Step 1: Write the failing tests** — in `src/lib/data.test.ts`:

```ts
describe('dungeonName', () => {
  it('names a dungeon in the reader’s language', () => {
    expect(dungeonName('den-of-nalorakk', 'fr')).toBe('Antre de Nalorakk')
    expect(dungeonName('den-of-nalorakk', 'en')).toBe('Den of Nalorakk')
  })

  it('shows the name MDT’s menu gives rather than englishName where the two differ', () => {
    expect(dungeonName('kings-rest', 'en')).toBe("Kings' Rest")
  })

  it('falls back to English for a language a dungeon has no name in', () => {
    const englishOnly = dungeonList.map((row) => ({ ...row, text: { en: row.text!.en } }))
    expect(dungeonName('den-of-nalorakk', 'fr', englishOnly)).toBe('Den of Nalorakk')
  })

  it('falls back to englishName for a dungeon archived before names were extracted', () => {
    const frozen = dungeonList.map((row) => ({ ...row, text: undefined }))
    expect(dungeonName('kings-rest', 'fr', frozen)).toBe("King's Rest")
  })

  it('names a folder that is no dungeon by its slug', () => {
    expect(dungeonName('__fixtures__', 'fr')).toBe('__fixtures__')
  })
})
```

- [ ] **Step 2: Watch them fail** (`dungeonName` is not exported).

- [ ] **Step 3: Implement** — in `types.ts`, the `DungeonText` interface and the optional `text` on both types, each documented: the name per language from MDT's string table; `englishName` stays the identity and can differ. In `data.ts`, after `isDungeon`:

```ts
/**
 * A dungeon's name in the reader's language, as MDT's own dungeon menu shows it.
 *
 * Read from `dungeons.json`, which the main chunk holds, so a name never waits for its dungeon to
 * load. Falls back to English, then to `englishName` for a dungeon archived before names were
 * extracted, then to the slug for a folder that is no dungeon. `list` is the real index everywhere
 * but in tests.
 */
export function dungeonName(slug: string, locale: Locale = DEFAULT_LOCALE, list: DungeonSummary[] = dungeonList): string {
  const summary = list.find((d) => d.slug === slug)
  return summary?.text?.[locale]?.name ?? summary?.text?.[DEFAULT_LOCALE]?.name ?? summary?.englishName ?? slug
}
```

Fix the two comments that call a dungeon's name English: `Season.expansion` in `types.ts` ("like a dungeon's `englishName`") and `SEASONS` in `scripts/config.mjs` ("as dungeon names are").

- [ ] **Step 4: Watch them pass; `npm run typecheck`.**

- [ ] **Step 5: Commit** — "Read a dungeon's name in the reader's language".

### Task 4: Name the dungeon in every view

**Files:**
- Modify: `src/components/DungeonGrid.tsx`, `src/components/DungeonHeader.tsx`, `src/lib/search.ts`, `src/lib/tipIndex.ts`, `src/lib/mdt/useRouteDoc.ts`, `src/lib/mdt/errors.ts`, `src/components/route/RoutePanel.tsx`
- Create: `e2e/names.spec.ts`; modify `e2e/loading.spec.ts`
- Test: `src/routes/DungeonPage.test.tsx`, `src/routes/HighlightsPage.test.tsx`, `src/routes/Home.test.tsx`, `src/components/DungeonGrid.test.tsx`, `src/components/SearchPalette.test.tsx`, `src/components/SeasonBanner.test.tsx`, `src/App.test.tsx`, `src/lib/search.test.ts`, `src/lib/tipIndex.test.ts`, `src/routes/TipsIndex.test.tsx`, `src/components/route/RoutePanel.test.tsx`, `src/lib/mdt/useRouteDoc.test.tsx`

**Interfaces:**
- Consumes: `dungeonName` (Task 3).
- Produces: `MdtUserError('wrongDungeon', { slug })`; `RoutePanel` names `slug` as `{dungeon}`. The header's English line is the one element in `<header>` carrying `lang="en"`.

- [ ] **Step 1: Write the failing tests.**
  - `DungeonPage.test.tsx`: replace "translates the chrome without touching the dungeon name" with "names the dungeon in French, with its English name beside it" — `findByRole('heading', { level: 1, name: 'Autel des crochets' })`, then `header.querySelector('[lang="en"]')!.textContent` is `'Altar of Fangs'`, and the `Codex` link is still there. Add "shows one name to an English reader": no `[lang="en"]` in the header. Add "names a dungeon as MDT's menu does" on `kings-rest` in English: the `h1` reads `Kings' Rest`. In "Remounting per dungeon", compare each `h1` with `dungeonName(slug, 'en')`.
  - `HighlightsPage.test.tsx` "speaks French when the reader does": the heading is `dungeonName(SLUG, 'fr')`.
  - `Home.test.tsx`: "names every dungeon" uses `dungeonName(d.slug, 'en')`; add "names every dungeon in French" through a French mount (`renderFr`).
  - `search.test.ts`: the English hit's `dungeonName` is `dungeonName(slug, 'en')`; add "names the dungeon in the reader’s language" — the French hit reads `dungeonName(slug, 'fr')`, which differs from the English one.
  - `tipIndex.test.ts`: "names each dungeon as the rest of the app does" compares with `dungeonName(group.slug, 'en')`; add the French counterpart, asserting at least one French name differs from its English one.
  - `RoutePanel.test.tsx`: throw `new MdtUserError('wrongDungeon', { slug: 'murder-row' })`, expect `/Murder Row/`; add the same in French, expecting `/Allée du meurtre/`.
  - `useRouteDoc.test.tsx`: the refusal carries `params` `{ slug: <the string's dungeon> }`.
  - `DungeonGrid.test.tsx`, `SearchPalette.test.tsx`, `SeasonBanner.test.tsx`, `App.test.tsx`, `TipsIndex.test.tsx`: assert `dungeonName(slug, 'en')` where they read `englishName`.
  - Create `e2e/names.spec.ts`, against Den of Nalorakk: a French reader (`test.use({ locale: 'fr-FR' })`) finds the home card headed `Antre de Nalorakk`, follows it, meets an `h1` reading `Antre de Nalorakk` with a visible `header [lang="en"]` reading `Den of Nalorakk`, and a search for one of its mobs' ids shows a row naming `Antre de Nalorakk`; an English reader's header has no `[lang="en"]`. In `e2e/loading.spec.ts`, the French reader's heading is `Autel des crochets`.

- [ ] **Step 2: Watch the new ones fail**: `npm test`, then `npx playwright test e2e/names.spec.ts e2e/loading.spec.ts` (Playwright builds the app itself).

- [ ] **Step 3: Implement.**
  - `DungeonGrid`: `{dungeonName(summary.slug, locale)}`.
  - `DungeonHeader`: `const name = dungeonName(slug, locale)` and `const english = dungeonName(slug, DEFAULT_LOCALE)`; the `h1` and, when `english !== name`, `<span lang="en" className="truncate text-xs text-ink-400">{english}</span>`, side by side in a `flex min-w-0 items-baseline gap-2` row.
  - `search.ts` `buildIndex`: `dungeonName: dungeonName(summary.slug, locale)`.
  - `tipIndex.ts`: `name: dungeonName(slug, locale)`, and its field comment says the reader's language.
  - `useRouteDoc.ts`: `throw new MdtUserError('wrongDungeon', { slug: imported.slug })`; drop the `dungeonList` import if nothing else uses it.
  - `errors.ts`: document that `wrongDungeon` carries the slug, which the panel names.
  - `RoutePanel.tsx` `errorText(err, t, locale)`: a `slug` param becomes `dungeon: dungeonName(slug, locale)`.

- [ ] **Step 4: `npm test -- --reporter=verbose`, `npm run typecheck`, and the two e2e files again**: green, pristine.

- [ ] **Step 5: Commit** — "Name each dungeon in the reader's language, keeping the English name in its header".

### Task 5: Documentation

**Files:**
- Modify: `.claude/skills/i18n/SKILL.md`, `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md`

- [ ] **Step 1: Write it.**
  - `i18n` skill: dungeon names join the game terms (table, and a paragraph beside the map points': `text.<lang>.name`, `dungeonName`, `englishName` as identity, the header's English line).
  - `mdt-pipeline` skill: the extraction reads the dungeon's name key from `dungeonList` through `readMdtStrings`, falling back to `englishName` with a warning; `summaryRow` copies it.
  - `testing` skill: `e2e/names.spec.ts` in the list and the table.

- [ ] **Step 2: Commit** — "Document where a dungeon's name comes from".

### Task 6: Verify and ship

- [ ] `npm test -- --reporter=verbose`, `npm run typecheck`, `npm run build`, `npm run test:e2e`.
- [ ] In the browser, French and English: the home page, a dungeon header, search, `/tips`.
- [ ] PR against `main` with `Closes #61` in its body; CI green.
