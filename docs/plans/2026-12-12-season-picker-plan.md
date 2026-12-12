# Pick the season, and publish the next one as a preview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a season is `current`, `preview` or `archived`; the reader picks which one the home page and `/tips` show, the address carries the pick, and the pipeline can publish the next season from MDT's development branch — all landing with no preview configured, so the site looks exactly as it does today.

**Architecture:** `seasons.json` trades `current: boolean` for `status`. `scripts/season-index.mjs` gains the preview: two refusals in `validateSeasons`, the order current → preview → archived, a pure `seasonSources` that says which season is read from `MDT_PATH`, `MDT_PREVIEW_PATH` or the committed files, and `extractedRows` in place of `currentRows`; `scripts/map-cache.mjs` gains the pure `missingTiles` decision. In the app, `src/lib/seasons.ts` answers "which season does this dungeon belong to" (`seasonOf`) and "which season does this address show" (`seasonFromParam`, `seasonSearch`); a native `<select>` (`SeasonPicker`) replaces the folds; `SeasonBanner` replaces `ArchiveBanner`; `MapImage` and `NoMobsYet` carry the "coming" states. Every function and page that shows season behaviour keeps taking the season list as a parameter, so `withSeasonAs(status)` can test previews and archives on the real Season 2.

**Tech Stack:** Node ESM scripts (`scripts/*.mjs`), React 19 + TypeScript + Vite + Tailwind 4, react-router-dom 7.18.2 (`HashRouter`, `useSearchParams`), Vitest 4 (`app` project, node and jsdom), Playwright.

**Spec:** [`docs/plans/2026-12-12-season-picker-design.md`](2026-12-12-season-picker-design.md). Read it first: this plan argues from it and does not repeat its reasons. It builds on #63 ([`2026-12-12-multi-season-plan.md`](2026-12-12-multi-season-plan.md)), which this branch is cut from.

## Global Constraints

- Code, comments, commit messages and developer-facing errors in **English**. Every new code file starts with a two-line `// ABOUTME: ` header; a changed file whose `ABOUTME` stops being true gets it fixed in the same task.
- Commits: imperative subject, no `feat:`/`fix:` prefix, body says **why**. Every message ends with a `Co-Authored-By:` line naming the model that actually writes the commit, as the harness's attribution reminder gives it: the heredocs below show it as `Co-Authored-By: <model writing this commit> <noreply@anthropic.com>`, and `<model writing this commit>` is replaced by that name. Stage files **by name**, never `git add -u` / `-A`. **Never** `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. State any git flag and why before using it. Delete a tracked file with `git rm <path>`.
- Commit identity: `git config user.name` in this checkout reads `Damien`; the identity is `Damien Goldenberg <damdam.gold@gmail.com>`. Unless `git config user.name` already prints `Damien Goldenberg`, commit with `git -c user.name="Damien Goldenberg" commit -F - <<'EOF' … EOF` (`-c` sets it for that one command only).
- **TDD, no mocks.** Tests read the real generated data and the real `content/`. Two built objects are allowed: a season list, through `withSeasonAs()` (Task 5; `withCurrentArchived()` until then) — a season is our own format, not an external input — and the doctored lookup or dungeon (a real one with one field overridden), as `DungeonMap.test.tsx` already does. Watch every new test fail before making it pass.
- Component tests: `// @vitest-environment jsdom` pragma, their own `afterEach(cleanup)`, mount through `renderEn` / `renderFr` from `src/test/render.tsx`. jsdom loads no image: an image's failure is dispatched with `fireEvent.error(img)`.
- i18n: every key goes into both `src/lib/i18n/en.ts` and `fr.ts` in the same task — `npm run typecheck` fails otherwise. **No game term is typed into a dictionary**: the expansion's name comes from the season data. Do not write a test that checks the key sets match: `tsc` already does.
- **Season 2 must not change on screen.** With one season, the home page's eyebrow stays text and `src/routes/Home.test.tsx`'s `'MIDNIGHT · SEASON 2'` assertion stays exactly as it is; `/tips` gains nothing; no dungeon wears a banner; no "coming" placeholder shows.
- Season status names are `'current' | 'preview' | 'archived'`, typed `SeasonStatus`. The config names are exactly `PREVIEW_SEASON` and `MDT_PREVIEW_PATH`.
- **Data runs:** Task 3 runs `npm run extract` once; Task 4 runs `npm run mdt:report` twice, `npm run build:maps` and `npm run scaffold` once each. Run no `npm run data` and no `npm run fetch:assets` anywhere. Task 13 (the controller's) declares a preview temporarily and restores everything.
- Shell, on this machine: prefix node and npm with `export PATH="/c/Program Files/nodejs:$PATH";`, and gh with `export PATH="/c/Program Files/GitHub CLI:$PATH";`. `rm` is denied — delete an untracked file with `node -e "require('fs').unlinkSync('<path>')"`. Edit code with the Edit/Write tools, never with inline `sed` or `node -e`. One action per Bash call, no `cd` inside a compound command.
- Run one test file with `npx vitest run <path>`; the whole suite with `npm test`; types with `npm run typecheck`.
- "Output pristine" means no line beyond the known non-pristine lines `.claude/skills/testing/SKILL.md` lists. A stray line it does not list is reported to the controller with its exact text — never silenced, and never chased outside the task at hand.
- `$SCRATCH` stands for the scratchpad directory the implementing session's environment names (always an absolute Windows path; never `/tmp`). Scratch files go there, never into the repository.
- Work happens on branch `season-picker`, cut from `multi-season-design` (#63, PR #67, not merged yet). It already holds the design and this plan.

---

## File map

| File | Responsibility |
| --- | --- |
| `scripts/season-index.mjs` | `validateSeasons` and `orderSeasons` take the preview; new `seasonSources`; `buildSeasonIndex` writes `status`; `extractedRows` replaces `currentRows`. |
| `scripts/config.mjs` | `PREVIEW_SEASON`, `MDT_PREVIEW_PATH`. |
| `scripts/extract-mdt.mjs` | Reads each season from the source `seasonSources` names; logs "no mobs yet". |
| `scripts/map-cache.mjs` | New `missingTiles`: skip a preview dungeon without tiles, throw for any other. |
| `scripts/build-maps.mjs`, `scripts/scaffold-content.mjs`, `scripts/mdt-report.mjs` | Cover the current season and the preview (`extractedRows`); `build:maps` reads each season's tiles from its own root. |
| `scripts/__fixtures__/ThraegarsStand.lua` (new) | MDT `ptr-12.2`'s Thraegar's Stand, verbatim: a dungeon listed before it is populated. |
| `src/data/generated/seasons.json` (generated) | `"current": true` becomes `"status": "current"`. |
| `src/lib/types.ts` | `SeasonStatus`; `Season.status`. |
| `src/lib/seasons.ts` | `seasonOf`, `seasonFromParam`, `seasonSearch`; `archivedSeasons`, `isArchived`, `archivedSeasonOf` go. |
| `src/test/seasons.ts` | `withSeasonAs(status, season)` replaces `withCurrentArchived(season)`. |
| `src/lib/search.ts`, `src/components/SearchPalette.tsx` | A hit's season carries its status; the preview's tag. |
| `src/components/SeasonBanner.tsx` (new, replaces `ArchiveBanner.tsx`) | The strip on a dungeon's pages outside the current season. |
| `src/components/DungeonHeader.tsx` | Mounts `SeasonBanner`; "←" leads to the dungeon's season. |
| `src/components/SeasonPicker.tsx` (new) | The `<select>`: one `<optgroup>` per expansion; picking writes `?season=`. |
| `src/components/SeasonNote.tsx` (new) | The line above the grid or the tips for a preview or an archive. |
| `src/routes/Home.tsx`, `src/routes/TipsIndex.tsx`, `src/lib/tipIndex.ts` | One season at a time; `ArchivedSeason.tsx` and `getTipsBySeason` go. |
| `src/components/MapImage.tsx` (new) | A map image, or "Map coming" once it fails to load. |
| `src/components/DungeonGrid.tsx` | `DungeonCard` split out; "Data coming"; `MapImage`. |
| `src/components/NoMobsYet.tsx` (new) | "no mobs yet" on the overview and in the codex. |
| `src/components/map/DungeonMap.tsx`, `src/routes/HighlightsPage.tsx`, `src/components/codex/CodexPanel.tsx` | Mount `MapImage` / `NoMobsYet`. |
| `CLAUDE.md`, `README.md`, `NOTICE.md`, `scripts/__fixtures__/README.md`, `.claude/skills/{mdt-pipeline,mdt-update,testing}/SKILL.md` | Documentation. |

Ledger items this plan touches, to leave as they are unless a step says otherwise: `extract-mdt.mjs` still runs `fs.mkdirSync(GENERATED_DIR)` before building the index (parked); the banner test's `currentSlug` is `undefined` when the current season lists no dungeon (parked, carried into `SeasonBanner.test.tsx` unchanged); `Dungeon.mdtVersion` is typed `string` though `readAddonVersion` can return `null` (deferred — a preview checkout with an unreadable `.toc` would print `null` in its banner).

---

### Task 1: The season index knows a preview

**Files:**
- Modify: `scripts/season-index.mjs` (`validateSeasons`, `orderSeasons`; add `seasonSources`)
- Test: `scripts/season-index.test.mjs`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `validateSeasons(seasons, currentId, previewId = null): void` — also throws `PREVIEW_SEASON is "<id>", which names no season in SEASONS.` and `PREVIEW_SEASON and CURRENT_SEASON are both "<id>": a season is current or a preview, not both.`
  - `orderSeasons(seasons, currentId, previewId = null): Season[]` — current, preview, then the rest most recent first.
  - `seasonSources(seasons, currentId, previewId, { previewPath, committedFiles }): { id: string, source: 'MDT_PATH' | 'MDT_PREVIEW_PATH' | 'committed', files: string[] }[]` — one entry per season, in `orderSeasons` order; `files` is what is read from MDT for it. `committedFiles` is a `Set` of MDT file names `src/data/generated/` holds a dungeon for. Throws an error naming `MDT_PREVIEW_PATH` when the preview has neither a checkout nor a committed file for a file it lists.

The new parameters default to `null` so every existing caller keeps working until Task 3 passes them.

- [ ] **Step 1: Write the failing tests**

In `scripts/season-index.test.mjs`, change the import block to:

```js
import {
  buildSeasonIndex,
  currentRows,
  findOrphans,
  orderSeasons,
  seasonSources,
  summaryRow,
  validateSeasons,
} from './season-index.mjs'
```

Inside `describe('validateSeasons', …)`, after the test `'refuses a season listing one file twice'`, add:

```js
  it('accepts a list with no preview', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', null)).not.toThrow()
  })

  it('refuses a preview season that names no season', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', 'b')).toThrow(/PREVIEW_SEASON is "b"/)
  })

  it('refuses a preview season that is the current one', () => {
    expect(() => validateSeasons([season('a', 1, files)], 'a', 'a')).toThrow(
      /PREVIEW_SEASON and CURRENT_SEASON are both "a"/,
    )
  })
```

Inside `describe('orderSeasons', …)`, after its existing test, add:

```js
  it('puts the preview right after the current season, wherever the list declares it', () => {
    const list = [season('s1', 1, []), season('s2', 2, []), season('s3', 3, [])]
    expect(orderSeasons(list, 's3', 's1').map((s) => s.id)).toEqual(['s3', 's1', 's2'])
  })
```

After `describe('orderSeasons', …)`, add:

```js
describe('seasonSources', () => {
  const [a, b, c] = files
  const list = [season('old', 1, [c]), season('now', 2, [a]), season('next', 3, [b])]
  const committedFiles = new Set(files)

  it('reads the current season from MDT_PATH and every other season from its committed files', () => {
    expect(seasonSources(list, 'now', null, { previewPath: null, committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a] },
      { id: 'next', source: 'committed', files: [] },
      { id: 'old', source: 'committed', files: [] },
    ])
  })

  it('reads the preview from MDT_PREVIEW_PATH when a checkout is given', () => {
    expect(seasonSources(list, 'now', 'next', { previewPath: '/checkout', committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a] },
      { id: 'next', source: 'MDT_PREVIEW_PATH', files: [b] },
      { id: 'old', source: 'committed', files: [] },
    ])
  })

  it('rebuilds the preview from its committed files when no checkout is given', () => {
    expect(seasonSources(list, 'now', 'next', { previewPath: null, committedFiles })[1]).toEqual({
      id: 'next',
      source: 'committed',
      files: [],
    })
  })

  it('names MDT_PREVIEW_PATH when the preview has neither a checkout nor a committed file', () => {
    const withNew = [season('now', 2, [a]), season('next', 3, [b, 'NoSuchDungeon'])]
    expect(() => seasonSources(withNew, 'now', 'next', { previewPath: null, committedFiles })).toThrow(
      /lists NoSuchDungeon[\s\S]*MDT_PREVIEW_PATH/,
    )
  })

  /** Preview data never replaces current data: a file both list is read once, from MDT_PATH. */
  it('reads a file the current season and the preview share from MDT_PATH only', () => {
    const sharing = [season('now', 2, [a, b]), season('next', 3, [b, c])]
    expect(seasonSources(sharing, 'now', 'next', { previewPath: '/checkout', committedFiles })).toEqual([
      { id: 'now', source: 'MDT_PATH', files: [a, b] },
      { id: 'next', source: 'MDT_PREVIEW_PATH', files: [c] },
    ])
  })

  it('asks no committed file of a dungeon the current season reads anyway', () => {
    const sharing = [season('now', 2, [a, 'Fresh']), season('next', 3, ['Fresh'])]
    expect(() =>
      seasonSources(sharing, 'now', 'next', { previewPath: null, committedFiles }),
    ).not.toThrow()
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: FAIL — the two refusal tests do not throw, the preview order test gets `['s3', 's2', 's1']`, and every `seasonSources` test fails with `seasonSources is not a function`.

- [ ] **Step 3: Implement**

In `scripts/season-index.mjs`, replace `validateSeasons` and `orderSeasons` (from the `/**` above `export function validateSeasons` down to the closing `}` of `orderSeasons`) with:

```js
/**
 * Refuses a season list the rest of the pipeline could only misread.
 *
 * Checked before anything is written, so a typo in `scripts/config.mjs` costs an error message
 * rather than half an extraction. `previewId` is `PREVIEW_SEASON`, null when there is none.
 */
export function validateSeasons(seasons, currentId, previewId = null) {
  const ids = new Set()
  for (const season of seasons) {
    if (ids.has(season.id)) throw new Error(`Two seasons share the id "${season.id}".`)
    ids.add(season.id)
    const files = new Set()
    for (const file of season.dungeons) {
      if (files.has(file)) throw new Error(`Season "${season.id}" lists ${file} twice.`)
      files.add(file)
    }
  }
  if (!ids.has(currentId)) {
    throw new Error(`CURRENT_SEASON is "${currentId}", which names no season in SEASONS.`)
  }
  if (previewId === null) return
  if (!ids.has(previewId)) {
    throw new Error(`PREVIEW_SEASON is "${previewId}", which names no season in SEASONS.`)
  }
  if (previewId === currentId) {
    throw new Error(
      `PREVIEW_SEASON and CURRENT_SEASON are both "${previewId}": a season is current or a preview, not both.`,
    )
  }
}

/**
 * The current season first, then the preview, then the others most recent first. `seasons` is
 * written oldest first; the preview is placed by its status, not by where the list declares it.
 */
export function orderSeasons(seasons, currentId, previewId = null) {
  const byId = (id) => seasons.filter((s) => s.id === id)
  const others = seasons.filter((s) => s.id !== currentId && s.id !== previewId).reverse()
  return [...byId(currentId), ...byId(previewId), ...others]
}

/**
 * Where each season is read from, in index order, and which of its files MDT is read for.
 *
 * The current season comes from `MDT_PATH`. The preview comes from `MDT_PREVIEW_PATH` when a
 * checkout is given, and is otherwise rebuilt from its committed files like an archived season —
 * which needs a committed dungeon for every file it lists, or the only way to get one is a
 * checkout, and the error says so. Every other season is rebuilt from its committed files and
 * never read from MDT.
 *
 * **Preview data never replaces current data:** a file the current season also lists is read
 * once, from `MDT_PATH`, and left out of the preview's `files`.
 *
 * Its own function because extract-mdt.mjs runs `main()` on import and cannot be tested.
 * `committedFiles` holds the MDT file names src/data/generated/ already has a dungeon for.
 */
export function seasonSources(seasons, currentId, previewId, { previewPath, committedFiles }) {
  const currentFiles = new Set(seasons.find((s) => s.id === currentId).dungeons)
  return orderSeasons(seasons, currentId, previewId).map((season) => {
    if (season.id === currentId) return { id: season.id, source: 'MDT_PATH', files: season.dungeons }
    if (season.id !== previewId) return { id: season.id, source: 'committed', files: [] }

    const own = season.dungeons.filter((file) => !currentFiles.has(file))
    if (previewPath) return { id: season.id, source: 'MDT_PREVIEW_PATH', files: own }

    const missing = own.filter((file) => !committedFiles.has(file))
    if (missing.length) {
      throw new Error(
        `PREVIEW_SEASON "${season.id}" lists ${missing.join(', ')}, but src/data/generated/ holds ` +
          `no dungeon extracted from ${missing.length === 1 ? 'it' : 'them'}.\n` +
          `Set MDT_PREVIEW_PATH to a checkout of MDT's development branch to extract the preview.`,
      )
    }
    return { id: season.id, source: 'committed', files: [] }
  })
}
```

Change the second `ABOUTME` line of the file to:

```js
// ABOUTME: Pure: extract-mdt.mjs reads and writes, this decides where each season is read from and what the indexes hold.
```

- [ ] **Step 4: Run them and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs scripts/generated-index.test.mjs`
Expected: PASS, both files — the defaults leave every existing caller as it was.

- [ ] **Step 5: Commit**

```bash
git add scripts/season-index.mjs scripts/season-index.test.mjs
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Let the season index place and source a preview season

A preview season sits between the current season and the archived ones,
and is the only season read from a checkout of MDT's development branch.
Deciding which season reads from where in a pure function keeps that
rule testable, since extract-mdt.mjs runs its job at import. A file the
current season also lists stays the current season's to read, so alpha
data can never replace live data.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 2: A dungeon MDT lists before populating it, as a fixture

**Files:**
- Create: `scripts/__fixtures__/ThraegarsStand.lua` (fetched, verbatim)
- Test: `scripts/mdt-dungeon.test.mjs`
- Modify: `scripts/__fixtures__/README.md`, `NOTICE.md`, `.claude/skills/testing/SKILL.md` (fixture table)

**Interfaces:**
- Consumes: `parseDungeon(src, file, onWarn)` and `summarise(dungeon)` from `scripts/mdt-dungeon.mjs`, unchanged.
- Produces: the fixture `scripts/__fixtures__/ThraegarsStand.lua`. Nothing in the parser changes: the design checked that it already reads this file into an empty dungeon without a warning; this task pins it.

- [ ] **Step 1: Write the failing test**

Append to `scripts/mdt-dungeon.test.mjs`:

```js
/**
 * A dungeon MDT's development branch lists before populating it — Thraegar's Stand on `ptr-12.2`,
 * committed verbatim (see __fixtures__/README.md). A preview season carries dungeons in exactly
 * this state, and the extraction has to write them rather than stop on them.
 */
describe('A dungeon MDT has not populated yet', () => {
  const emptyWarnings = []
  const empty = parseDungeon(
    fs.readFileSync(fileURLToPath(new URL('./__fixtures__/ThraegarsStand.lua', import.meta.url)), 'utf8'),
    'ThraegarsStand',
    (w) => emptyWarnings.push(w),
  )

  it('keeps its identity', () => {
    expect(empty.slug).toBe('thraegars-stand')
    expect(empty.mdtIndex).toBe(170)
    expect(empty.englishName).toBe("Thraegar's Stand")
  })

  it('reads into an empty enemy list and no forces, without a warning', () => {
    expect(empty.enemies).toEqual([])
    expect(empty.totalCount).toBe(0)
    expect(summarise(empty)).toEqual({ clones: 0, packs: 0, bosses: 0, forces: 0 })
    expect(emptyWarnings).toEqual([])
  })

  it('names no texture folder and no map id, which build:maps has to skip', () => {
    expect(empty.textureFolder).toBeNull()
    expect(empty.mapID).toBeUndefined()
    expect(empty.pois).toEqual([])
  })
})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: FAIL — `ENOENT: no such file or directory` naming `__fixtures__/ThraegarsStand.lua`.

- [ ] **Step 3: Fetch the fixture**

Run: `export PATH="/c/Program Files/GitHub CLI:$PATH"; gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/ThraegarsStand.lua?ref=ptr-12.2" -H "Accept: application/vnd.github.raw" > /c/Users/damien/claude_perso/keystone-codex/scripts/__fixtures__/ThraegarsStand.lua`

Run: `git hash-object /c/Users/damien/claude_perso/keystone-codex/scripts/__fixtures__/ThraegarsStand.lua`
Expected: `ba068a8eda03377312b343eae933740fcc33c539` — the blob GitHub served for this file on 2026-12-12 (561 bytes; last changed on the branch by commit `6dfeb38278b162fbabf294341915dccca0ff219e`, "Add the Midnight Season 3 dungeons for patch 12.2"). **If it prints anything else, STOP and report:** the branch has moved, and the assertions above may no longer describe the file.

- [ ] **Step 4: Run it and make sure it passes**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: PASS, output pristine.

- [ ] **Step 5: Document the fixture**

Append to `scripts/__fixtures__/README.md` (the block is fenced with four backticks because it holds a fence of its own):

````markdown

## ThraegarsStand.lua

Thraegar's Stand as MDT's `ptr-12.2` branch carries it, committed **verbatim** — GPL-2.0 like
`AltarOfFangs.lua` above. It is the state MDT's development branch ships a dungeon in before
populating it: an index and a name, no map, no forces, an empty enemy list. A preview season
carries dungeons in exactly that state, and the extraction has to write them rather than stop on
them. A hand-written empty file would be our guess at that shape.

It was fetched with:

```
gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/ThraegarsStand.lua?ref=ptr-12.2" -H "Accept: application/vnd.github.raw"
```

Do not refresh it when the branch fills the dungeon in: its whole value is being empty. The
populated file belongs to Season 3's own data, not here.
````

In `NOTICE.md`, after the table row for `scripts/__fixtures__/TheBlindingVale-6.2.2.lua`, add:

```markdown
| `scripts/__fixtures__/ThraegarsStand.lua` | one of MDT's development-branch dungeon files (`ptr-12.2`), copied **verbatim** as a test fixture |
```

In `.claude/skills/testing/SKILL.md`, in the fixture table, after the row for `scripts/__fixtures__/AltarOfFangs.lua`, add:

```markdown
| `scripts/__fixtures__/ThraegarsStand.lua` | `mdt-dungeon.mjs` | the one shape a dungeon takes on MDT's development branch before it is populated — an empty file we wrote would be our guess at it |
```

- [ ] **Step 6: Commit**

```bash
git add scripts/__fixtures__/ThraegarsStand.lua scripts/__fixtures__/README.md scripts/mdt-dungeon.test.mjs NOTICE.md .claude/skills/testing/SKILL.md
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Pin how the parser reads a dungeon MDT has not populated yet

MDT's development branch lists Season 3's dungeons before it fills them
in, and a preview season publishes them in that state. Thraegar's Stand
on ptr-12.2 is the real example: committed verbatim, it holds the parser
to an empty enemy list, no forces and no texture folder, with no warning.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 3: `seasons.json` says each season's status, and `extract` reads the preview

`seasons.json` is generated, and the app reads its `current` field: the index builder, the extraction, the regenerated file and the app's readers of that field change in one commit, or the suite is red in between.

**Files:**
- Modify: `scripts/season-index.mjs` (`buildSeasonIndex`, `currentRows`)
- Test: `scripts/season-index.test.mjs`
- Modify: `scripts/config.mjs` (`PREVIEW_SEASON`, `MDT_PREVIEW_PATH`)
- Modify: `scripts/extract-mdt.mjs` (whole file)
- Modify: `scripts/generated-dungeons.mjs` (second `ABOUTME` line only: a preview with no `MDT_PREVIEW_PATH` is rebuilt from these files too. Write it as `// ABOUTME: An archived season, or a preview with no checkout to read, is rebuilt from these instead of MDT.`)
- Modify: `scripts/generated-index.test.mjs`
- Regenerate: `src/data/generated/seasons.json`
- Modify: `src/lib/types.ts` (`SeasonStatus`, `Season`), `src/lib/seasons.ts`, `src/lib/tipIndex.ts`, `src/test/seasons.ts`
- Test: `src/lib/seasons.test.ts`, `src/lib/tipIndex.test.ts`

**Interfaces:**
- Consumes: `validateSeasons`, `orderSeasons`, `seasonSources` from Task 1.
- Produces:
  - `buildSeasonIndex(seasons, currentId, previewId, byFile): { index, seasons }` — each season row is `{ id, expansion, number, status, dungeons }`, `status` in the position `current` held.
  - `currentRows(index, seasonRows)` reads `status === 'current'` (Task 4 replaces it).
  - `scripts/config.mjs` exports `PREVIEW_SEASON` (`null`) and `MDT_PREVIEW_PATH` (`process.env.MDT_PREVIEW_PATH || null`).
  - `src/lib/types.ts`: `export type SeasonStatus = 'current' | 'preview' | 'archived'`; `Season.status: SeasonStatus` replaces `Season.current`.
  - `withCurrentArchived()` still exists, now writing `status` (Task 5 replaces it).

- [ ] **Step 1: Write the failing tests**

In `scripts/season-index.test.mjs`, replace the whole `describe('buildSeasonIndex', …)` block (down to its closing `})`, just above `describe('findOrphans', …)`) with:

```js
describe('buildSeasonIndex', () => {
  const [a, b, c, ...rest] = files

  it('lists the current season first, in its own order', () => {
    const { index } = buildSeasonIndex(
      [season('old', 1, [c, ...rest]), season('new', 2, [b, a])],
      'new',
      null,
      byFile,
    )
    expect(index.map((r) => r.slug).slice(0, 2)).toEqual([slugOf(b), slugOf(a)])
    expect(index).toHaveLength(files.length)
  })

  it('writes one row per season, current first, naming dungeons by slug', () => {
    const { seasons } = buildSeasonIndex([season('old', 1, [c]), season('new', 2, [a, b])], 'new', null, byFile)
    expect(seasons).toEqual([
      { id: 'new', expansion: 'Midnight', number: 2, status: 'current', dungeons: [slugOf(a), slugOf(b)] },
      { id: 'old', expansion: 'Midnight', number: 1, status: 'archived', dungeons: [slugOf(c)] },
    ])
  })

  it('writes the preview right after the current season, rows and dungeons alike', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [c]), season('now', 2, [a]), season('next', 3, [b])],
      'now',
      'next',
      byFile,
    )
    expect(seasons.map((s) => [s.id, s.status])).toEqual([
      ['now', 'current'],
      ['next', 'preview'],
      ['old', 'archived'],
    ])
    expect(index.map((r) => r.slug)).toEqual([slugOf(a), slugOf(b), slugOf(c)])
  })

  it('indexes a file the current season and the preview share once, where the current season lists it', () => {
    const built = buildSeasonIndex([season('now', 2, [a, b]), season('next', 3, [b, c])], 'now', 'next', byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(a), slugOf(b), slugOf(c)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(b), slugOf(c)])
  })

  it('keeps one entry for a dungeon two seasons share, and lists it in both', () => {
    const built = buildSeasonIndex([season('old', 1, [a, b]), season('new', 2, [b, c])], 'new', null, byFile)
    expect(built.index.map((r) => r.slug)).toEqual([slugOf(b), slugOf(c), slugOf(a)])
    expect(built.seasons[1].dungeons).toEqual([slugOf(a), slugOf(b)])
  })

  it('refuses an archived season whose dungeon file is gone', () => {
    expect(() =>
      buildSeasonIndex([season('old', 1, ['NoSuchDungeon']), season('new', 2, [a])], 'new', null, byFile),
    ).toThrow(/Season "old" lists NoSuchDungeon/)
  })

  it('refuses two dungeons that share an MDT index', () => {
    const original = byFile.get(a)
    const withTwin = new Map([...byFile, ['Twin', { ...original, slug: 'twin', file: 'Twin' }]])
    expect(() => buildSeasonIndex([season('s', 1, [a, 'Twin'])], 's', null, withTwin)).toThrow(
      new RegExp(`share MDT index ${original.mdtIndex}`),
    )
  })

  it('validates the season list before reading it', () => {
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'nope', null, byFile)).toThrow(/CURRENT_SEASON/)
    expect(() => buildSeasonIndex([season('a', 1, [a])], 'a', 'nope', byFile)).toThrow(/PREVIEW_SEASON/)
  })
})
```

and replace the whole `describe('currentRows', …)` block with:

```js
describe('currentRows', () => {
  it('keeps the current season’s rows only, in index order', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('new', 2, [files[0], files[1]])],
      'new',
      null,
      byFile,
    )
    expect(currentRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })
})
```

In `src/lib/seasons.test.ts`, replace:

```ts
  it('has exactly one current season, and leads with it', () => {
    expect(seasonList.filter((s) => s.current)).toHaveLength(1)
    expect(seasonList[0].current).toBe(true)
  })
```

with:

```ts
  it('has exactly one current season, and leads with it', () => {
    expect(seasonList.filter((s) => s.status === 'current')).toHaveLength(1)
    expect(seasonList[0].status).toBe('current')
  })

  it('has at most one preview, right after the current season', () => {
    expect(seasonList.filter((s) => s.status === 'preview').length).toBeLessThanOrEqual(1)
    // -1 when there is none, 0 when it sits right after the current season.
    expect(seasonList.slice(1).findIndex((s) => s.status === 'preview')).toBeLessThanOrEqual(0)
  })
```

and replace `expect(currentSeason().current).toBe(true)` with `expect(currentSeason().status).toBe('current')`.

In `src/lib/tipIndex.test.ts`, replace `expect(first.season.current).toBe(true)` with `expect(first.season.status).toBe('current')`, and `expect(current.season.current).toBe(true)` with `expect(current.season.status).toBe('current')`.

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs src/lib/seasons.test.ts src/lib/tipIndex.test.ts`
Expected: FAIL — in `season-index.test.mjs`, `Cannot read properties of null (reading 'get')` (the old `buildSeasonIndex` takes `null` for `byFile`); in the two app files, `status` is `undefined`.

- [ ] **Step 3: Write `status` into the index**

In `scripts/season-index.mjs`, replace `buildSeasonIndex` (from its `/**` down to its closing `}`) with:

```js
/**
 * The contents of `dungeons.json` and `seasons.json`.
 *
 * `byFile` maps an MDT file name to its extracted dungeon: fresh from MDT for the current season
 * and for a preview read from its checkout, read back from `src/data/generated/` otherwise. A
 * dungeon two seasons share gets one row, written where its first season puts it — the current
 * season comes first, then the preview, so a returning dungeon sits with the current season and
 * carries its newest data.
 */
export function buildSeasonIndex(seasons, currentId, previewId, byFile) {
  validateSeasons(seasons, currentId, previewId)

  const index = []
  const indexed = new Set()
  const slugByMdtIndex = new Map()
  const statusOf = (id) => (id === currentId ? 'current' : id === previewId ? 'preview' : 'archived')

  const seasonRows = orderSeasons(seasons, currentId, previewId).map((season) => {
    const slugs = season.dungeons.map((file) => {
      const dungeon = byFile.get(file)
      if (!dungeon) {
        throw new Error(
          `Season "${season.id}" lists ${file}, but src/data/generated/ holds no dungeon extracted from it.\n` +
            `An archived season is never re-extracted: restore the file from git history rather than ` +
            `dropping it from the list.`,
        )
      }
      if (!indexed.has(dungeon.slug)) {
        // `slugForMdtIndex` in src/lib/mdt/route.ts takes the first match: a shared index would
        // silently import a route into the wrong dungeon.
        const other = slugByMdtIndex.get(dungeon.mdtIndex)
        if (other) {
          throw new Error(
            `${other} and ${dungeon.slug} share MDT index ${dungeon.mdtIndex}: ` +
              `a route naming it could only ever import into one of them.`,
          )
        }
        slugByMdtIndex.set(dungeon.mdtIndex, dungeon.slug)
        indexed.add(dungeon.slug)
        index.push(summaryRow(dungeon))
      }
      return dungeon.slug
    })
    return {
      id: season.id,
      expansion: season.expansion,
      number: season.number,
      status: statusOf(season.id),
      dungeons: slugs,
    }
  })

  return { index, seasons: seasonRows }
}
```

and in `currentRows`, replace `seasonRows.find((s) => s.current)` with `seasonRows.find((s) => s.status === 'current')`.

- [ ] **Step 4: Run the index tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: PASS. (`scripts/generated-index.test.mjs` is red from here until Step 11: the committed `seasons.json` still says `current`.)

- [ ] **Step 5: Declare the preview in the config**

In `scripts/config.mjs`, change the second `ABOUTME` line to:

```js
// ABOUTME: Holds MDT_CANDIDATES, SEASONS with CURRENT_SEASON and PREVIEW_SEASON, WOWHEAD_LOCALES and MDT's geometry.
```

In the `SEASONS` doc comment, replace:

```js
 * Only the current season is ever read from MDT. Every other season is archived: rebuilt from
 * its committed src/data/generated/<slug>.json, and never re-extracted.
```

with:

```js
 * The current season is read from MDT, and the preview from MDT_PREVIEW_PATH when it is set.
 * Every other season is archived: rebuilt from its committed src/data/generated/<slug>.json, and
 * never re-extracted.
```

Replace:

```js
/** The season the app leads with, and the only one `npm run data` reads from MDT. */
export const CURRENT_SEASON = 'midnight-2'
```

with (the design's §1, verbatim):

```js
/** The season the app leads with. */
export const CURRENT_SEASON = 'midnight-2'

/** The next season, published before it goes live; null when there is none. */
export const PREVIEW_SEASON = null

/** A checkout of MDT's development branch: the only source a preview season is read from. */
export const MDT_PREVIEW_PATH = process.env.MDT_PREVIEW_PATH || null
```

In the `MDT_FOLDER` doc comment, replace:

```js
 * The folder inside MDT the current season is read from. The MDT_EXPANSION environment variable
 * overrides it, and only it: an archived season is never read from MDT at all. `extract-mdt.mjs`
 * validates CURRENT_SEASON before using this.
```

with:

```js
 * The folder inside MDT the current season is read from. The MDT_EXPANSION environment variable
 * overrides it, and only it: a preview is read from its own `mdtFolder` under MDT_PREVIEW_PATH, and
 * an archived season is never read from MDT at all. `extract-mdt.mjs` validates CURRENT_SEASON
 * before using this.
```

- [ ] **Step 6: Read each season from the source `seasonSources` names**

Replace the whole of `scripts/extract-mdt.mjs` with:

```js
// ABOUTME: Extracts MDT's dungeon .lua files into versioned JSON under src/data/generated/.
// ABOUTME: Reads and writes only; the parsing lives in mdt-dungeon.mjs, the indexes in season-index.mjs.

/**
 * Extracts MDT's dungeon data into versioned JSON.
 *
 * The app never reads the WoW install at runtime: this script is the only bridge between
 * `D:\jeux\...\MythicDungeonTools\Midnight\*.lua` and `src/data/generated/`. Re-run it when
 * MDT is updated (`npm run extract`).
 *
 * The current season is read from the installed MDT. A preview season is read from a checkout of
 * MDT's development branch, named by `MDT_PREVIEW_PATH`, and never from the installed addon;
 * without one it is rebuilt from its committed files. Every other season is archived: its
 * dungeons are rebuilt into the indexes from their committed `<slug>.json` and never re-extracted
 * — the MDT that knew them may not know them any more. `seasonSources` in season-index.mjs
 * decides which season reads from where.
 *
 * Reading and writing live here; the parsing lives in mdt-dungeon.mjs, where it can be tested
 * against a committed fixture without a WoW install.
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  CURRENT_SEASON,
  GENERATED_DIR,
  MDT_FOLDER,
  MDT_PATH,
  MDT_PREVIEW_PATH,
  PREVIEW_SEASON,
  SEASONS,
} from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { parseDungeon, summarise } from './mdt-dungeon.mjs'
import { parseTocVersion } from './mdt-version.mjs'
import { buildSeasonIndex, findOrphans, seasonSources, validateSeasons } from './season-index.mjs'

/** Where each MDT source sits on this machine, and what to check when a file is not there. */
const MDT_SOURCES = {
  MDT_PATH: () => ({
    root: MDT_PATH,
    folder: MDT_FOLDER,
    hint: 'Check that MDT is installed, or override MDT_PATH / MDT_EXPANSION.',
  }),
  MDT_PREVIEW_PATH: (season) => ({
    root: MDT_PREVIEW_PATH,
    folder: season.mdtFolder,
    hint: "Check that MDT_PREVIEW_PATH names a checkout of MDT's development branch.",
  }),
}

function readDungeonSource({ root, folder, hint }, file) {
  const full = path.join(root, folder, `${file}.lua`)
  if (!fs.existsSync(full)) {
    throw new Error(`MDT file not found: ${full}\n${hint}`)
  }
  return fs.readFileSync(full, 'utf8')
}

/**
 * The addon version, for the record.
 *
 * Nothing else in the repository says which MDT produced the generated files, which is what
 * makes an update impossible to name afterwards. A `.toc` we cannot read costs a warning, never
 * the extraction: this is provenance, not data.
 */
function readAddonVersion(root) {
  const toc = path.join(root, 'MythicDungeonTools.toc')
  if (!fs.existsSync(toc)) {
    console.warn(`  ! ${toc} not found: MDT version recorded as null`)
    return null
  }
  const version = parseTocVersion(fs.readFileSync(toc, 'utf8'))
  if (!version) console.warn(`  ! no "## Version:" line in ${toc}: recorded as null`)
  return version
}

/**
 * One line per extracted dungeon. The reachable force total must cover the required total,
 * otherwise extraction missed something — unless MDT lists no mob at all yet, which a preview's
 * development data does: a gap to wait out, not a miss.
 */
function logDungeon(dungeon) {
  const head = `${dungeon.englishName.padEnd(22)} idx=${String(dungeon.mdtIndex).padEnd(4)} `
  if (dungeon.enemies.length === 0) {
    console.log(`${head}no mobs yet`)
    return
  }
  const stats = summarise(dungeon)
  const coverage = dungeon.totalCount ? Math.round((stats.forces / dungeon.totalCount) * 100) : 0
  const flag = coverage < 100 ? '  <-- not enough forces' : ''
  console.log(
    `${head}mobs=${String(dungeon.enemies.length).padStart(3)} clones=${String(stats.clones).padStart(4)} ` +
      `packs=${String(stats.packs).padStart(3)} boss=${stats.bosses} ` +
      `forces=${stats.forces}/${dungeon.totalCount} (${coverage}%)${flag}`,
  )
}

function main() {
  // Before anything is written: a malformed season list must not leave half an extraction.
  validateSeasons(SEASONS, CURRENT_SEASON, PREVIEW_SEASON)
  fs.mkdirSync(GENERATED_DIR, { recursive: true })

  // Read before the sources are decided: a preview without a checkout is rebuilt from these.
  const generated = readGeneratedDungeons()
  const sources = seasonSources(SEASONS, CURRENT_SEASON, PREVIEW_SEASON, {
    previewPath: MDT_PREVIEW_PATH,
    committedFiles: new Set(generated.map((d) => d.file)),
  })

  // Everything is parsed and indexed in memory first: the index throws on a missing archived
  // file or a colliding `mdtIndex`, and nothing may have been written by then.
  const byFile = new Map()
  const versions = {}
  for (const { id, source, files } of sources) {
    if (source === 'committed') {
      if (id === PREVIEW_SEASON) {
        console.warn(`  ! MDT_PREVIEW_PATH is not set: preview season "${id}" rebuilt from its committed files`)
      }
      continue
    }
    const from = MDT_SOURCES[source](SEASONS.find((s) => s.id === id))
    // Read first, because every dungeon file written below records it.
    const version = readAddonVersion(from.root)
    versions[source] = version
    for (const file of files) {
      const { slug, file: name, ...rest } = parseDungeon(readDungeonSource(from, file), file)
      // Beside the identity rather than after a thousand lines of enemies, where nobody would look.
      const dungeon = { slug, file: name, mdtVersion: version, ...rest }
      logDungeon(dungeon)
      byFile.set(file, dungeon)
    }
  }

  // Every other season is rebuilt from what was committed, never from MDT.
  const extracted = new Map(byFile)
  for (const dungeon of generated) {
    if (!byFile.has(dungeon.file)) byFile.set(dungeon.file, dungeon)
  }
  for (const slug of findOrphans(generated, SEASONS)) {
    console.warn(`  ! src/data/generated/${slug}.json belongs to no season: left in place, not indexed`)
  }

  const { index, seasons } = buildSeasonIndex(SEASONS, CURRENT_SEASON, PREVIEW_SEASON, byFile)

  for (const dungeon of extracted.values()) {
    fs.writeFileSync(
      path.join(GENERATED_DIR, `${dungeon.slug}.json`),
      JSON.stringify(dungeon, null, 1),
      'utf8',
    )
  }
  fs.writeFileSync(path.join(GENERATED_DIR, 'dungeons.json'), JSON.stringify(index, null, 2), 'utf8')
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'seasons.json'),
    `${JSON.stringify(seasons, null, 2)}\n`,
    'utf8',
  )
  // The current season's extraction only: the site footer cites it, and a preview's development
  // version is not the release anyone plays.
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'mdt.json'),
    `${JSON.stringify({ version: versions.MDT_PATH, expansion: MDT_FOLDER }, null, 2)}\n`,
    'utf8',
  )
  console.log(
    `\n${extracted.size} dungeons extracted, ${index.length} indexed, in ` +
      `${path.relative(process.cwd(), GENERATED_DIR)}`,
  )
  console.log(`MDT ${versions.MDT_PATH ?? 'version unknown'} / ${MDT_FOLDER}`)
  if ('MDT_PREVIEW_PATH' in versions) {
    console.log(`Preview: MDT ${versions.MDT_PREVIEW_PATH ?? 'version unknown'}, from ${MDT_PREVIEW_PATH}`)
  }
}

main()
```

The `fs.mkdirSync(GENERATED_DIR)` before the index is built is a parked ledger item: leave it where it is.

- [ ] **Step 7: Rebuild the committed index with the preview too**

In `scripts/generated-index.test.mjs`, change the config import to:

```js
import { CURRENT_SEASON, GENERATED_DIR, PREVIEW_SEASON, SEASONS } from './config.mjs'
```

and the `buildSeasonIndex` call to:

```js
    const built = buildSeasonIndex(
      SEASONS,
      CURRENT_SEASON,
      PREVIEW_SEASON,
      new Map(dungeons.map((d) => [d.file, d])),
    )
```

- [ ] **Step 8: Read `status` in the app**

In `src/lib/types.ts`, replace the `Season` interface and its doc comment with:

```ts
/** Where a season stands: the one being played, the next one published early, or one that is over. */
export type SeasonStatus = 'current' | 'preview' | 'archived'

/** One row of seasons.json. `dungeons` are slugs, in the order the season lists them. */
export interface Season {
  id: string
  /** The expansion's English name, shown as written — like a dungeon's `englishName`. */
  expansion: string
  number: number
  status: SeasonStatus
  dungeons: string[]
}
```

In `src/lib/seasons.ts`:
- in the module comment, replace `` `scripts/extract-mdt.mjs`: current season first, then the archived ones, most recent first. `` with `` `scripts/extract-mdt.mjs`: the current season first, then the preview, then the archived ones, most recent first. `` (re-wrap the paragraph to the file's width);
- in `currentSeason`, replace `seasons.find((s) => s.current)` with `seasons.find((s) => s.status === 'current')`;
- replace `archivedSeasons` and its comment with:

```ts
/** The archived seasons, in the order given — most recent first, from seasons.json. */
export function archivedSeasons(seasons: Season[] = seasonList): Season[] {
  return seasons.filter((s) => s.status === 'archived')
}
```

In `src/lib/tipIndex.ts`, replace `.filter(({ season, groups }) => season.current || groups.length > 0)` with `.filter(({ season, groups }) => season.status === 'current' || groups.length > 0)`.

In `src/test/seasons.ts`, replace the body of `withCurrentArchived` with:

```ts
  return [
    { id: 'next', expansion: archive.expansion, number: archive.number + 1, status: 'current', dungeons: [] },
    { ...archive, status: 'archived' },
  ]
```

- [ ] **Step 9: Check the installed MDT is the release Season 2 was extracted from**

Run: `grep '^## Version' "/d/jeux/World of Warcraft/_retail_/Interface/AddOns/MythicDungeonTools/MythicDungeonTools.toc"`
Expected: `## Version: 6.3.35` — the version in `src/data/generated/mdt.json`.
**If it prints anything else, STOP and report.** MDT has been updated since Season 2's last extraction; running `extract` now would fold an MDT update into this change, which the `mdt-update` skill forbids.

Run: `git status --short src/data/generated/`
Expected: empty. If not, STOP and report: the `mdt-update` skill calls an uncommitted `src/data/generated/` a one-way door.

- [ ] **Step 10: Re-extract**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run extract`
Expected: eight dungeon lines, each at 100% or more (the committed files give 109% for King's Rest up to 212% for The Blinding Vale and Voidscar Arena), none flagged `<-- not enough forces` and none reading `no mobs yet`, then `8 dungeons extracted, 8 indexed, in src/data/generated` and `MDT 6.3.35 / Midnight`. No `Preview:` line, no `MDT_PREVIEW_PATH is not set` warning (no preview is declared), no `belongs to no season` warning.

- [ ] **Step 11: Check the extraction changed nothing but the status**

Run: `git status --short src/data/generated/`
Expected: exactly ` M src/data/generated/seasons.json`. **Any other file listed means the extraction is not reproducing Season 2: STOP and report.**

Run: `git diff src/data/generated/seasons.json`
Expected: one line removed, `"current": true,`, and one added in its place, `"status": "current",`. Nothing else.

- [ ] **Step 12: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/generated-index.test.mjs scripts/season-index.test.mjs src/lib/seasons.test.ts src/lib/tipIndex.test.ts`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, whole suite, output pristine.

- [ ] **Step 13: Commit**

```bash
git add scripts/season-index.mjs scripts/season-index.test.mjs scripts/config.mjs scripts/extract-mdt.mjs scripts/generated-dungeons.mjs scripts/generated-index.test.mjs src/data/generated/seasons.json src/lib/types.ts src/lib/seasons.ts src/lib/seasons.test.ts src/lib/tipIndex.ts src/lib/tipIndex.test.ts src/test/seasons.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Give each season a status, and read a preview from MDT's dev branch

A boolean could only say current or archived, so a Season 3 published
before its release would have read as archived. seasons.json now says
current, preview or archived, and the extraction reads a preview from
the checkout MDT_PREVIEW_PATH names, never from the installed addon,
falling back to its committed files without one. A dungeon MDT has not
populated yet logs "no mobs yet" rather than a failed force coverage.

With no preview configured, re-extracting Season 2 against the same MDT
6.3.35 changes one line of seasons.json and nothing else.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 4: Maps, cards and reports cover the preview too

**Files:**
- Modify: `scripts/map-cache.mjs` (add `missingTiles`)
- Test: `scripts/map-cache.test.mjs`
- Modify: `scripts/season-index.mjs` (`extractedRows` replaces `currentRows`)
- Test: `scripts/season-index.test.mjs`
- Modify: `scripts/build-maps.mjs` (whole file), `scripts/scaffold-content.mjs` (`main`), `scripts/mdt-report.mjs` (`main`)

**Interfaces:**
- Consumes: `seasons.json` rows with `status` (Task 3); `MDT_PREVIEW_PATH`, `SEASONS` from `scripts/config.mjs`.
- Produces:
  - `missingTiles({ status, textureFolder, folderExists }): null | 'skip' | 'throw'` — `null` when `textureFolder` is set and its folder exists; otherwise `'skip'` for `status === 'preview'` and `'throw'` for any other status.
  - `extractedRows(index, seasonRows): DungeonSummary[]` — the rows of `dungeons.json` that a `current` or `preview` season lists, in index order. `currentRows` is removed.

- [ ] **Step 1: Record the report as it stands, before touching anything**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run mdt:report`
Expected: the warning `HEAD and the working tree both report MDT 6.3.35` (true, and harmless here: nothing was updated), a table of eight dungeons, then `<n> findings written to docs/mdt-updates/<file>.md`. Keep the printed table for Step 9. Copy that file byte for byte — never by reading and rewriting it: `cp "C:/Users/damien/claude_perso/keystone-codex/<path it printed>" "<SCRATCH>/report-before.md"`, where `<SCRATCH>` is `$SCRATCH` written with forward slashes — then delete the original with `export PATH="/c/Program Files/nodejs:$PATH"; node -e "require('fs').unlinkSync('C:/Users/damien/claude_perso/keystone-codex/<path it printed>')"`. **If the command refuses because the file already exists, STOP and report:** a committed report would be overwritten.

Run: `git status --short docs/`
Expected: empty.

- [ ] **Step 2: Write the failing tests**

In `scripts/map-cache.test.mjs`, change the import to:

```js
import { carryDigests, missingTiles, rebuildReason, sourceDigest } from './map-cache.mjs'
```

and append:

```js
describe('missingTiles', () => {
  it('has nothing to say when the tile folder is there', () => {
    for (const status of ['current', 'preview']) {
      expect(missingTiles({ status, textureFolder: 'AltarOfFangs', folderExists: true }), status).toBeNull()
    }
  })

  /** MDT's development branch lists a dungeon before it ships its art: Thraegar's Stand on ptr-12.2. */
  it('skips a preview dungeon MDT names no texture folder for', () => {
    expect(missingTiles({ status: 'preview', textureFolder: null, folderExists: false })).toBe('skip')
  })

  it('skips a preview dungeon whose folder the checkout lacks', () => {
    expect(missingTiles({ status: 'preview', textureFolder: 'AltarOfFangs', folderExists: false })).toBe('skip')
  })

  /** A map silently missing from the season players run is the failure this guards against. */
  it('stops the run on a current dungeon without tiles, folder named or not', () => {
    expect(missingTiles({ status: 'current', textureFolder: null, folderExists: false })).toBe('throw')
    expect(missingTiles({ status: 'current', textureFolder: 'AltarOfFangs', folderExists: false })).toBe('throw')
  })

  it('stops the run for an archived dungeon too, which build:maps never asks about', () => {
    expect(missingTiles({ status: 'archived', textureFolder: null, folderExists: false })).toBe('throw')
  })
})
```

In `scripts/season-index.test.mjs`, in the import block replace `currentRows,` with `extractedRows,`, and replace the whole `describe('currentRows', …)` block with:

```js
describe('extractedRows', () => {
  it('keeps the current season’s and the preview’s rows, in index order, and no archived one', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('now', 2, [files[0]]), season('next', 3, [files[1]])],
      'now',
      'next',
      byFile,
    )
    expect(extractedRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })

  it('keeps the current season’s rows alone when there is no preview', () => {
    const { index, seasons } = buildSeasonIndex(
      [season('old', 1, [files[2]]), season('new', 2, [files[0], files[1]])],
      'new',
      null,
      byFile,
    )
    expect(extractedRows(index, seasons).map((r) => r.slug)).toEqual([slugOf(files[0]), slugOf(files[1])])
  })
})
```

- [ ] **Step 3: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/map-cache.test.mjs scripts/season-index.test.mjs`
Expected: FAIL — `missingTiles is not a function` and `extractedRows is not a function`.

- [ ] **Step 4: Implement**

Append to `scripts/map-cache.mjs`:

```js
/**
 * What a map whose tiles are missing means for the run, or null when its tile folder is there.
 *
 * A preview dungeon is skipped: MDT's development branch lists dungeons before it ships their
 * art, and the app shows "Map coming" rather than the run failing over it. For any other season
 * it stops the run: a current dungeon without tiles is an extraction gone wrong, and a map
 * silently missing from the season players run is worse than a failed build.
 */
export function missingTiles({ status, textureFolder, folderExists }) {
  if (textureFolder && folderExists) return null
  return status === 'preview' ? 'skip' : 'throw'
}
```

and change its first `ABOUTME` line to:

```js
// ABOUTME: Decides whether a dungeon's map has to be re-encoded, and what missing tiles mean for it.
```

In `scripts/season-index.mjs`, replace `currentRows` and its comment with:

```js
/**
 * The rows of `dungeons.json` that the current season and the preview list, in index order: the
 * dungeons read from MDT, which build:maps, scaffold and mdt:report work on. An archived season's
 * are frozen with its data.
 */
export function extractedRows(index, seasonRows) {
  const extracted = new Set(seasonRows.filter((s) => s.status !== 'archived').flatMap((s) => s.dungeons))
  return index.filter((row) => extracted.has(row.slug))
}
```

- [ ] **Step 5: Run them and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/map-cache.test.mjs scripts/season-index.test.mjs`
Expected: PASS.

- [ ] **Step 6: Build each season's maps from its own tiles**

Replace the whole of `scripts/build-maps.mjs` with:

```js
// ABOUTME: Assembles MDT's 150 map tiles per floor into one WebP image per dungeon.
// ABOUTME: Reads and writes; placement lives in tile-layout.mjs, the skip rules in map-cache.mjs.

/**
 * Assembles MDT's map tiles into one image per dungeon.
 *
 * MDT slices each floor into 150 PNGs of 128×128 laid out on a 15×10 grid (see
 * tile-layout.mjs for the placement arithmetic). We recompose them at 1920×1280 and emit
 * WebP: ~16 MB of raw PNG becomes ~5 MB, which is what makes the build deployable.
 *
 * **A dungeon whose tiles have not moved is left alone.** The WebP encoder is not byte-stable,
 * so re-encoding every map on every run rewrote most of them for nothing — six of eight on one
 * measured run, two of those at identical size — and left someone to sort real artwork from
 * encoder noise by hand. The digest of each map's tiles is committed beside the maps, and
 * map-cache.mjs decides from it. `FORCE=1` re-encodes regardless, for a new encoder.
 *
 * **Each season's tiles come from where its data did.** The current season's from the installed
 * MDT; a preview's from the checkout `MDT_PREVIEW_PATH` names, and when that is not set its
 * digests are carried forward like an archived season's. A preview dungeon MDT ships before its
 * art gets no map, and the app shows "Map coming"; a current dungeon without tiles is an error.
 */

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {
  GENERATED_DIR,
  MDT_FOLDER,
  MDT_GEOMETRY,
  MDT_PATH,
  MDT_PREVIEW_PATH,
  PUBLIC_DIR,
  SEASONS,
} from './config.mjs'
import { carryDigests, missingTiles, rebuildReason, sourceDigest } from './map-cache.mjs'
import { extractedRows } from './season-index.mjs'
import { tileLayout } from './tile-layout.mjs'

const { pixelWidth, pixelHeight } = MDT_GEOMETRY
const QUALITY = Number(process.env.MAP_QUALITY || 82)
const FORCE = process.env.FORCE === '1'
const MAP_DIR = path.join(PUBLIC_DIR, 'maps')
/**
 * The digest of the tiles each committed map was built from, beside the maps themselves so the
 * two cannot drift apart in a checkout. Committed: without it every clone rebuilds everything
 * once, which is the churn this file exists to avoid.
 */
const DIGEST_FILE = path.join(MAP_DIR, 'source-digests.json')

function loadDigests() {
  return fs.existsSync(DIGEST_FILE) ? JSON.parse(fs.readFileSync(DIGEST_FILE, 'utf8')) : {}
}

/** What this dungeon's map would be built from, and the digest that identifies it. */
function mapSource(dungeon, tileDir) {
  const tileFile = (n) => path.join(tileDir, `1_${n}.png`)
  const { placements, missing } = tileLayout((n) => fs.existsSync(tileFile(n)))
  const composites = placements.map(({ n, left, top }) => ({ input: tileFile(n), left, top }))

  // The tiles' own bytes, not their names or timestamps: a re-export that rewrote every file
  // without changing a pixel must not read as new artwork, and a touched mtime is not a change.
  const tiles = placements.map(({ n }) => ({
    n,
    hash: createHash('sha256').update(fs.readFileSync(tileFile(n))).digest('hex'),
  }))

  return {
    composites,
    missing,
    outFile: path.join(MAP_DIR, `${dungeon.slug}.webp`),
    digest: sourceDigest({ quality: QUALITY, width: pixelWidth, height: pixelHeight, tiles }),
  }
}

async function encodeMap(dungeon, { composites, missing, outFile }) {
  if (missing.length) {
    console.warn(`  ! ${dungeon.englishName}: ${missing.length} missing tiles (${missing.slice(0, 8).join(', ')}…)`)
  }

  fs.mkdirSync(MAP_DIR, { recursive: true })

  await sharp({
    create: {
      width: pixelWidth,
      height: pixelHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .webp({ quality: QUALITY })
    .toFile(outFile)
}

/** What the report line needs about a map, whether this run encoded it or left it alone. */
async function describeMap(outFile, tiles) {
  const meta = await sharp(outFile).metadata()
  return { size: fs.statSync(outFile).size, width: meta.width, height: meta.height, tiles }
}

async function main() {
  const indexFile = path.join(GENERATED_DIR, 'dungeons.json')
  const seasonFile = path.join(GENERATED_DIR, 'seasons.json')
  if (!fs.existsSync(indexFile) || !fs.existsSync(seasonFile)) {
    throw new Error(
      'Run `npm run extract` first: src/data/generated/dungeons.json or seasons.json is missing.',
    )
  }
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'))
  const seasonRows = JSON.parse(fs.readFileSync(seasonFile, 'utf8'))
  const current = new Set(seasonRows.find((s) => s.status === 'current').dungeons)
  const preview = seasonRows.find((s) => s.status === 'preview')

  // Where each extracted season's tiles are. A preview with no checkout on this machine has
  // none, and an archived dungeon's may no longer be in MDT: both are carried, never rebuilt.
  const tileRoots = {
    current: path.join(MDT_PATH, MDT_FOLDER, 'Textures'),
    preview:
      preview && MDT_PREVIEW_PATH
        ? path.join(MDT_PREVIEW_PATH, SEASONS.find((s) => s.id === preview.id).mdtFolder, 'Textures')
        : null,
  }
  const statusOf = (slug) => (current.has(slug) ? 'current' : 'preview')
  const dungeons = extractedRows(index, seasonRows).filter((row) => tileRoots[statusOf(row.slug)])
  const carried = index.filter((row) => !dungeons.includes(row)).map((row) => row.slug)

  const previous = loadDigests()
  const digests = {}
  let total = 0
  let built = 0
  let skipped = 0

  for (const dungeon of dungeons) {
    const status = statusOf(dungeon.slug)
    const tileDir = dungeon.textureFolder ? path.join(tileRoots[status], dungeon.textureFolder) : null
    const gap = missingTiles({
      status,
      textureFolder: dungeon.textureFolder,
      folderExists: tileDir !== null && fs.existsSync(tileDir),
    })
    if (gap === 'throw') {
      throw new Error(`No tiles found for ${dungeon.englishName}: ${tileDir ?? 'MDT names no texture folder'}`)
    }
    if (gap === 'skip') {
      console.warn(`  ! ${dungeon.englishName}: no tiles in the preview checkout, so no map — the app shows "Map coming"`)
      skipped++
      continue
    }

    const source = mapSource(dungeon, tileDir)
    digests[dungeon.slug] = source.digest

    const reason = rebuildReason({
      digest: source.digest,
      previous: previous[dungeon.slug],
      outputExists: fs.existsSync(source.outFile),
      force: FORCE,
    })
    if (reason) {
      await encodeMap(dungeon, source)
      built++
    }

    const r = await describeMap(source.outFile, source.composites.length)
    total += r.size
    const ok = r.width === pixelWidth && r.height === pixelHeight ? '' : '  <-- unexpected dimensions'
    console.log(
      `${dungeon.englishName.padEnd(22)} ${r.width}×${r.height}  ` +
        `${String(r.tiles).padStart(3)} tiles  ${(r.size / 1024).toFixed(0).padStart(4)} KB  ` +
        `${reason ? `rebuilt: ${reason}` : 'unchanged'}${ok}`,
    )
  }

  // Carried, not measured: an archived map is never rebuilt, nor a preview's without its checkout.
  Object.assign(digests, carryDigests(previous, carried))

  // Written whatever happened, so a run that changed nothing still records the digests it
  // measured — otherwise a first run after this landed would re-encode on every invocation.
  fs.writeFileSync(DIGEST_FILE, `${JSON.stringify(digests, null, 2)}\n`, 'utf8')

  console.log(
    `\nMaps total: ${(total / 1024 / 1024).toFixed(1)} MB — ` +
      `${built} rebuilt, ${dungeons.length - built - skipped} left alone` +
      `${skipped ? `, ${skipped} without tiles` : ''}`,
  )
  if (built && !FORCE) {
    console.log('Commit public/maps/ together with source-digests.json: they are one fact.')
  }
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
```

- [ ] **Step 7: Scaffold cards for the preview too**

In `scripts/scaffold-content.mjs`, replace `import { currentRows } from './season-index.mjs'` with `import { extractedRows } from './season-index.mjs'`, and replace:

```js
  // Only the current season gets new stubs: an archived season's cards are frozen with its data.
  const dungeons = currentRows(
```

with:

```js
  // The current season and the preview get new stubs, so cards can be written while a preview is
  // published; an archived season's cards are frozen with its data.
  const dungeons = extractedRows(
```

- [ ] **Step 8: Report on the preview too**

In `scripts/mdt-report.mjs`, replace `import { currentRows } from './season-index.mjs'` with `import { extractedRows } from './season-index.mjs'`, replace:

```js
  // An archived season is never re-extracted, so an MDT update cannot have changed it, and its
  // cards are frozen with it: the report covers the current season only.
  const current = currentRows(
```

with:

```js
  // An archived season is never re-extracted, so an MDT update cannot have changed it, and its
  // cards are frozen with it. The report covers the current season and the preview, which moves
  // each time MDT's development branch does.
  const extracted = extractedRows(
```

and `for (const summary of current) {` with `for (const summary of extracted) {`.

Then Grep for `currentRows` over `scripts/`, `src/`, `.claude/`. Expected: no match.

- [ ] **Step 9: Run each script and check it does what it did before**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build:maps`
Expected: eight dungeons listed `unchanged`, no `no tiles` warning, then `0 rebuilt, 8 left alone` (no `without tiles` part). Then `git status --short public/maps/` — expected empty: `source-digests.json` is byte-identical.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run scaffold`
Expected: eight dungeon lines, then `0 files created, … kept (never overwritten).` Then `git status --short content/` — expected empty.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run mdt:report`
Then compare the printed table with Step 1's, and the new report with the copy: `git diff --no-index --exit-code "<SCRATCH>/report-before.md" "C:/Users/damien/claude_perso/keystone-codex/<path it printed>"` (`--no-index` compares two files outside the index; it is not a forbidden flag). Expected: exit code 0, identical — with no preview declared, `extractedRows` keeps exactly the rows `currentRows` did. The report's header carries the date it was generated on: Step 1 and this step must run the same day, and if they did not, that header line is the only difference allowed. Delete the new report with `export PATH="/c/Program Files/nodejs:$PATH"; node -e "require('fs').unlinkSync('C:/Users/damien/claude_perso/keystone-codex/<path it printed>')"`, then `git status --short docs/` — expected empty.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 10: Commit**

```bash
git add scripts/map-cache.mjs scripts/map-cache.test.mjs scripts/season-index.mjs scripts/season-index.test.mjs scripts/build-maps.mjs scripts/scaffold-content.mjs scripts/mdt-report.mjs
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Build maps, stubs and reports for the preview season too

Cards for Season 3 can be written while it is a preview, and the report
should show what moved each time MDT's development branch does, so the
three steps now cover the preview alongside the current season. A
preview's tiles come from its own checkout; a dungeon the branch ships
before its art is skipped with a warning rather than failing the run,
while a current dungeon without tiles still stops it.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 5: A dungeon's season, the address's season, and `withSeasonAs`

**Files:**
- Modify: `src/lib/seasons.ts` (whole file)
- Modify: `src/test/seasons.ts` (whole file)
- Test: `src/lib/seasons.test.ts` (whole file)
- Modify (rename of the test helper only): `src/components/ArchiveBanner.test.tsx`, `src/components/SearchPalette.test.tsx`, `src/lib/search.test.ts`, `src/lib/tipIndex.test.ts`, `src/routes/Home.test.tsx`, `src/routes/TipsIndex.test.tsx`
- Modify: `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: `Season`, `SeasonStatus` from Task 3.
- Produces:
  - `seasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined` — the current season if it lists the dungeon, else the preview if it does, else the most recent archived season listing it.
  - `seasonFromParam(id: string | null, seasons: Season[] = seasonList): Season` — the season `?season=` names, the current season otherwise.
  - `seasonSearch(season: Season): string` — `''` for the current season, `?season=<id>` for any other.
  - `withSeasonAs(status: Exclude<SeasonStatus, 'current'>, season: Season = currentSeason()): Season[]` — `[standIn, { ...season, status }]`, where `standIn` is `{ id: 'stand-in', expansion: season.expansion, number: season.number - 1 for a preview / + 1 for an archive, status: 'current', dungeons: [] }`. `withCurrentArchived` is removed.
  - `archivedSeasons`, `isArchived`, `archivedSeasonOf` stay until their last caller moves (Tasks 7 and 8).

- [ ] **Step 1: Write the failing tests**

Replace the whole of `src/lib/seasons.test.ts` with:

```ts
// ABOUTME: Tests which season is current, which one a dungeon belongs to and which one an address shows.
// ABOUTME: Preview and archive cases run on withSeasonAs(), since no real preview or archive exists before Season 3.

import { describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from './data'
import {
  archivedSeasonOf,
  archivedSeasons,
  currentSeason,
  isArchived,
  seasonFromParam,
  seasonList,
  seasonOf,
  seasonSearch,
} from './seasons'
import { withSeasonAs } from '../test/seasons'

describe('The real season list', () => {
  it('has exactly one current season, and leads with it', () => {
    expect(seasonList.filter((s) => s.status === 'current')).toHaveLength(1)
    expect(seasonList[0].status).toBe('current')
  })

  it('has at most one preview, right after the current season', () => {
    expect(seasonList.filter((s) => s.status === 'preview').length).toBeLessThanOrEqual(1)
    // -1 when there is none, 0 when it sits right after the current season.
    expect(seasonList.slice(1).findIndex((s) => s.status === 'preview')).toBeLessThanOrEqual(0)
  })

  it('lists only dungeons the app carries', () => {
    for (const season of seasonList) {
      for (const slug of season.dungeons) expect(getDungeon(slug), slug).toBeDefined()
    }
  })

  it('accounts for every dungeon in the index', () => {
    const listed = new Set(seasonList.flatMap((s) => s.dungeons))
    for (const d of dungeonList) expect(listed.has(d.slug), d.slug).toBe(true)
  })
})

describe('currentSeason', () => {
  it('is the season marked current', () => {
    expect(currentSeason().status).toBe('current')
  })

  it('refuses a list with no current season', () => {
    expect(() => currentSeason(withSeasonAs('archived').slice(1))).toThrow(/no current season/)
  })
})

describe('Archived dungeons', () => {
  const seasons = withSeasonAs('archived')
  const slug = currentSeason().dungeons[0]

  it('reads no dungeon of the real current season as archived', () => {
    for (const s of currentSeason().dungeons) expect(isArchived(s), s).toBe(false)
    expect(archivedSeasonOf(slug)).toBeUndefined()
  })

  it('reads a dungeon no current season lists as archived, under its season', () => {
    expect(isArchived(slug, seasons)).toBe(true)
    expect(archivedSeasonOf(slug, seasons)?.id).toBe(seasons[1].id)
  })

  it('reads a returning dungeon as current again', () => {
    const returning = [{ ...seasons[0], dungeons: [slug] }, seasons[1]]
    expect(isArchived(slug, returning)).toBe(false)
    expect(archivedSeasonOf(slug, returning)).toBeUndefined()
  })

  it('names the most recent archived season a dungeon belonged to', () => {
    const older = { ...seasons[1], id: 'older', number: seasons[1].number - 1 }
    expect(archivedSeasonOf(slug, [seasons[0], seasons[1], older])?.id).toBe(seasons[1].id)
  })

  it('lists the archived seasons in the order given, without the current one', () => {
    expect(archivedSeasons(seasons).map((s) => s.id)).toEqual([seasons[1].id])
  })
})

describe('seasonOf', () => {
  const slug = currentSeason().dungeons[0]

  it('reads a dungeon of the real current season as current', () => {
    expect(seasonOf(slug)).toBe(currentSeason())
  })

  it('reads a dungeon only the preview lists as the preview’s', () => {
    const seasons = withSeasonAs('preview')
    expect(seasonOf(slug, seasons)).toBe(seasons[1])
  })

  it('reads a dungeon only an archived season lists as that season’s', () => {
    const seasons = withSeasonAs('archived')
    expect(seasonOf(slug, seasons)).toBe(seasons[1])
  })

  it('reads a returning dungeon as the current season’s, whatever else lists it', () => {
    for (const status of ['preview', 'archived'] as const) {
      const [standIn, other] = withSeasonAs(status)
      const returning = { ...standIn, dungeons: [slug] }
      expect(seasonOf(slug, [returning, other]), status).toBe(returning)
    }
  })

  it('prefers the preview to an archived season listing the same dungeon', () => {
    const [standIn, archived] = withSeasonAs('archived')
    const preview = { ...archived, id: 'preview', number: standIn.number + 1, status: 'preview' as const }
    expect(seasonOf(slug, [standIn, preview, archived])).toBe(preview)
  })

  it('names the most recent archived season a dungeon belonged to', () => {
    const [standIn, archived] = withSeasonAs('archived')
    const older = { ...archived, id: 'older', number: archived.number - 1 }
    expect(seasonOf(slug, [standIn, archived, older])).toBe(archived)
  })

  it('names no season for a dungeon no season lists', () => {
    expect(seasonOf('no-such-dungeon')).toBeUndefined()
  })
})

describe('seasonFromParam', () => {
  const seasons = withSeasonAs('archived')

  it('shows the current season without a parameter', () => {
    expect(seasonFromParam(null, seasons)).toBe(seasons[0])
  })

  it('shows the season the parameter names', () => {
    expect(seasonFromParam(seasons[1].id, seasons)).toBe(seasons[1])
  })

  it('falls back to the current season on an id that names none', () => {
    expect(seasonFromParam('no-such-season', seasons)).toBe(seasons[0])
  })
})

describe('seasonSearch', () => {
  it('leaves the current season’s address bare, so older links keep working', () => {
    expect(seasonSearch(currentSeason())).toBe('')
  })

  it('names any other season in the address', () => {
    for (const status of ['preview', 'archived'] as const) {
      const season = withSeasonAs(status)[1]
      expect(seasonSearch(season), status).toBe(`?season=${season.id}`)
    }
  })
})

describe('withSeasonAs', () => {
  it('puts an archived season behind an empty current season numbered after it', () => {
    const [standIn, archived] = withSeasonAs('archived')
    expect(standIn).toMatchObject({ status: 'current', dungeons: [], number: currentSeason().number + 1 })
    expect(archived).toEqual({ ...currentSeason(), status: 'archived' })
  })

  it('puts a preview behind an empty current season numbered before it', () => {
    const [standIn, preview] = withSeasonAs('preview')
    expect(standIn).toMatchObject({ status: 'current', dungeons: [], number: currentSeason().number - 1 })
    expect(preview).toEqual({ ...currentSeason(), status: 'preview' })
  })
})

describe('Provenance', () => {
  it('names the MDT release every dungeon was extracted from', () => {
    for (const d of dungeonList) expect(getDungeon(d.slug)!.mdtVersion, d.slug).toMatch(/^\d+\.\d+/)
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/seasons.test.ts`
Expected: FAIL — `withSeasonAs` is not exported by `src/test/seasons.ts` (the file fails to load, or every test calling it throws `withSeasonAs is not a function`).

- [ ] **Step 3: Implement**

Replace the whole of `src/lib/seasons.ts` with:

```ts
// ABOUTME: The seasons the codex carries, read from seasons.json: current, preview or archived, and which one a page shows.
// ABOUTME: Every function takes the season list, defaulting to the real one, so each status is testable.

/**
 * Seasons.
 *
 * A season is **current**, the **preview** of the next one, or **archived**: exactly one is
 * current, at most one is a preview. `seasons.json` is written by `scripts/extract-mdt.mjs` in that
 * order — the current season, the preview, then the archived ones, most recent first.
 *
 * A dungeon belongs to the first season listing it in that order, so a dungeon that comes back in
 * a later season is current again with nothing else to do.
 *
 * Each function takes the list as a parameter only so that tests can give the real season another
 * status before a real preview or archive exists; the app always passes nothing.
 */

import seasonData from '../data/generated/seasons.json'
import type { Season } from './types'

export const seasonList = seasonData as Season[]

export function currentSeason(seasons: Season[] = seasonList): Season {
  const current = seasons.find((s) => s.status === 'current')
  if (!current) throw new Error('The season list has no current season.')
  return current
}

/** The archived seasons, in the order given — most recent first, from seasons.json. */
export function archivedSeasons(seasons: Season[] = seasonList): Season[] {
  return seasons.filter((s) => s.status === 'archived')
}

export function isArchived(slug: string, seasons: Season[] = seasonList): boolean {
  return !currentSeason(seasons).dungeons.includes(slug)
}

/** The most recent archived season listing this dungeon; nothing when the dungeon is current. */
export function archivedSeasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined {
  if (!isArchived(slug, seasons)) return undefined
  return archivedSeasons(seasons).find((s) => s.dungeons.includes(slug))
}

/**
 * The season a dungeon belongs to, for its banner and its way back: the current season if it
 * lists the dungeon, otherwise the preview if that lists it, otherwise the most recent archived
 * season listing it.
 */
export function seasonOf(slug: string, seasons: Season[] = seasonList): Season | undefined {
  const listing = seasons.filter((s) => s.dungeons.includes(slug))
  return (
    listing.find((s) => s.status === 'current') ??
    listing.find((s) => s.status === 'preview') ??
    // seasons.json lists the archived seasons most recent first.
    listing.find((s) => s.status === 'archived')
  )
}

/**
 * The season a page shows for its `?season=` parameter. Without one, or with an id that names no
 * season — a typo, a link to a season since dropped — the page shows the current season.
 */
export function seasonFromParam(id: string | null, seasons: Season[] = seasonList): Season {
  return seasons.find((s) => s.id === id) ?? currentSeason(seasons)
}

/**
 * The search part of an address showing this season. The current season never carries the
 * parameter, so every link written before the picker existed still leads where it did.
 */
export function seasonSearch(season: Season): string {
  return season.status === 'current' ? '' : `?season=${season.id}`
}
```

Replace the whole of `src/test/seasons.ts` with:

```ts
// ABOUTME: A season list with a real season given another status, to test previews and archives before real ones exist.
// ABOUTME: Only the season wrapped around the dungeons is built here; dungeons, cards and versions are real.

import { currentSeason } from '../lib/seasons'
import type { Season, SeasonStatus } from '../lib/types'

/**
 * A real season, given `status`, behind an empty current season. It defaults to the real current
 * season; a test about content that lives in a particular season (the written tips, say) passes
 * that season, so it keeps finding it once another season has become current.
 *
 * The empty current season is numbered where it would really sit: after an archived season,
 * before a preview. It is the only season list a test builds.
 *
 * No real preview or archived season exists until Season 3 is extracted. A season is our own
 * format — not an external input like MDT's files or Wowhead's pages, which is what the no-fakes
 * rule guards — so wrapping one around the real dungeons tests the real code on real data. The
 * end-to-end proofs on a real preview and a real archive land with Season 3 (#64).
 */
export function withSeasonAs(
  status: Exclude<SeasonStatus, 'current'>,
  season: Season = currentSeason(),
): Season[] {
  return [
    {
      id: 'stand-in',
      expansion: season.expansion,
      number: status === 'preview' ? season.number - 1 : season.number + 1,
      status: 'current',
      dungeons: [],
    },
    { ...season, status },
  ]
}
```

- [ ] **Step 4: Move every caller to `withSeasonAs`**

The behaviour of `withSeasonAs('archived', s)` is exactly that of the old `withCurrentArchived(s)`, so these are renames only. In each file, change the import `import { withCurrentArchived } from '../test/seasons'` (or `'../../test/seasons'`) to import `withSeasonAs` instead, then:

| File | Replace | With |
| --- | --- | --- |
| `src/components/ArchiveBanner.test.tsx` | `withCurrentArchived(real)` (four times) | `withSeasonAs('archived', real)` |
| `src/components/ArchiveBanner.test.tsx` | the second `ABOUTME` line's `withCurrentArchived()` | `withSeasonAs('archived')` |
| `src/components/SearchPalette.test.tsx` | `withCurrentArchived()` | `withSeasonAs('archived')` |
| `src/lib/search.test.ts` | `withCurrentArchived()` (twice) | `withSeasonAs('archived')` |
| `src/lib/tipIndex.test.ts` | `withCurrentArchived(tipped)` | `withSeasonAs('archived', tipped)` |
| `src/lib/tipIndex.test.ts` | `withCurrentArchived()` | `withSeasonAs('archived')` |
| `src/routes/Home.test.tsx` | `withCurrentArchived()` (three times) | `withSeasonAs('archived')` |
| `src/routes/TipsIndex.test.tsx` | `withCurrentArchived(tipped)` | `withSeasonAs('archived', tipped)` |
| `src/components/ArchiveBanner.test.tsx` | the comment `archived by withCurrentArchived` (line 22) | `archived by withSeasonAs` |

Then Grep for `withCurrentArchived` over the whole tree. Expected: matches only under `docs/plans/` (the #63 plan and design, which are history) and in `.claude/skills/testing/SKILL.md`, which the next step fixes.

- [ ] **Step 5: Run the suite and make sure it passes**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/seasons.test.ts`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 6: Name the helper in the testing skill**

In `.claude/skills/testing/SKILL.md`, in the integration row of the coverage table, replace:

```markdown
The home page and `TipsIndex` are also tested with the current season archived (`withCurrentArchived()` in `src/test/seasons.ts`)
```

with:

```markdown
The home page and `TipsIndex` are also tested with the real season given another status (`withSeasonAs()` in `src/test/seasons.ts`)
```

and replace the paragraph that begins `Archive behaviour — the folded past seasons, the banner, the search tag —` (six lines, ending `lands with Season 3 (#64).`) with:

```markdown
Season behaviour — which season a page shows, the banners, the search tag — is tested before a
real preview or archived season exists by passing `withSeasonAs(status)` from
`src/test/seasons.ts` wherever a function or page takes a `seasons` parameter. It gives a real
season, dungeons and all, the status `'preview'` or `'archived'`, behind an empty current season
numbered where it would really sit. A season is our own format, not an external input, so this is
not the kind of fake the Test Quality rules forbid; the end-to-end proofs on a real preview and a
real archive land with Season 3 (#64).
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/seasons.ts src/lib/seasons.test.ts src/test/seasons.ts src/components/ArchiveBanner.test.tsx src/components/SearchPalette.test.tsx src/lib/search.test.ts src/lib/tipIndex.test.ts src/routes/Home.test.tsx src/routes/TipsIndex.test.tsx .claude/skills/testing/SKILL.md
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Answer which season a dungeon and an address belong to

A dungeon's banner and its way back need its season, now that it can be
a preview as well as current or archived; a page needs the season its
?season= parameter names, falling back to the current one. The current
season never writes the parameter, so links from before keep working.

The test season list takes the status to give a real season, so preview
behaviour is testable on Season 2 the way archive behaviour already was.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 6: A search hit says it comes from the preview

**Files:**
- Modify: `src/lib/search.ts` (`SearchHit`, `toHit`, imports)
- Test: `src/lib/search.test.ts`
- Modify: `src/components/SearchPalette.tsx` (`HitWhere`)
- Test: `src/components/SearchPalette.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces:**
- Consumes: `seasonOf` (Task 5); `withSeasonAs` (Task 5).
- Produces: `SearchHit.season?: { expansion: string; number: number; status: SeasonStatus }`, set for a hit outside the current season. i18n key `'season.shortPreview'`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/search.test.ts`, replace the whole `describe('Archived seasons', …)` block with:

```ts
describe('Seasons outside the current one', () => {
  it('ranks a current dungeon before an archived one at equal tier', () => {
    const [next, archived] = withSeasonAs('archived')
    const later = dungeonList[dungeonList.length - 1].slug
    const seasons = [{ ...next, dungeons: [later] }, archived]
    expect(search('a', 'en', undefined, seasons).hits[0].slug).toBe(later)
  })

  it('ranks a current dungeon before a preview one at equal tier', () => {
    const [next, preview] = withSeasonAs('preview')
    const later = dungeonList[dungeonList.length - 1].slug
    const seasons = [{ ...next, dungeons: [later] }, preview]
    expect(search('a', 'en', undefined, seasons).hits[0].slug).toBe(later)
  })

  it('marks a hit in an archived dungeon with its season', () => {
    const seasons = withSeasonAs('archived')
    const { enemy } = anyMob()
    const hit = search(String(enemy.id), 'en', undefined, seasons).hits[0]
    expect(hit.season).toEqual({ expansion: seasons[1].expansion, number: seasons[1].number, status: 'archived' })
  })

  it('marks a hit in a preview dungeon with its season, as a preview', () => {
    const seasons = withSeasonAs('preview')
    const { enemy } = anyMob()
    const hit = search(String(enemy.id), 'en', undefined, seasons).hits[0]
    expect(hit.season).toEqual({ expansion: seasons[1].expansion, number: seasons[1].number, status: 'preview' })
  })

  it('leaves a hit in the current season unmarked', () => {
    const { enemy } = anyMob()
    expect(search(String(enemy.id), 'en').hits[0].season).toBeUndefined()
  })
})
```

In `src/components/SearchPalette.test.tsx`, inside `describe('Where a hit lives', …)`, after `'names the season of a hit in an archived dungeon'`, add:

```tsx
  it('names the season of a hit in a preview dungeon, as a preview', () => {
    const seasons = withSeasonAs('preview')
    const hit = search(id, 'en', undefined, seasons).hits[0]
    renderEn(<HitWhere hit={hit} />)
    expect(screen.getByText(`${seasons[1].expansion} S${seasons[1].number} · preview`)).toBeDefined()
  })
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/search.test.ts src/components/SearchPalette.test.tsx`
Expected: FAIL — the archived hit carries no `status`; the preview hit carries no `season` at all (`archivedSeasonOf` finds no archived season listing it), so no tag renders. The two ranking tests already pass: they pin a ranking this task must not change.

- [ ] **Step 3: Implement**

In `src/lib/search.ts`, replace the imports:

```ts
import { archivedSeasonOf, currentSeason, seasonList } from './seasons'
import type { Enemy, Season } from './types'
```

with:

```ts
import { currentSeason, seasonList, seasonOf } from './seasons'
import type { Enemy, Season, SeasonStatus } from './types'
```

replace the `season` field of `SearchHit` and its comment with:

```ts
  /** Set only for a dungeon outside the current season, so a global list can say where a hit lives. */
  season?: { expansion: string; number: number; status: SeasonStatus }
```

and replace `toHit` with:

```ts
const toHit =
  (seasons: Season[]) =>
  ({ entry, viaSpell }: Scored): SearchHit => {
    const of = seasonOf(entry.slug, seasons)
    const outside = of && of.status !== 'current' ? of : undefined
    return {
      slug: entry.slug,
      dungeonName: entry.dungeonName,
      npcId: entry.enemy.id,
      name: entry.label,
      displayId: entry.enemy.displayId,
      threat: entry.threat,
      rank: entry.rank,
      viaSpell,
      ...(outside && { season: { expansion: outside.expansion, number: outside.number, status: outside.status } }),
    }
  }
```

Replace the comment just above `export function search(` with:

```ts
/**
 * `seasons` is the real list everywhere but in tests, which give the current season another status
 * to see how a preview or archived hit ranks and reads.
 */
```

In `src/components/SearchPalette.tsx`, replace `HitWhere` and its comment with:

```tsx
/** Where a hit lives: its season when that is not the current one, its dungeon, and the spell that matched. */
export function HitWhere({ hit }: { hit: SearchHit }) {
  const { t } = useI18n()

  return (
    <span className="block truncate text-[11px] text-ink-400">
      {hit.season && (
        <span className="mr-1.5 rounded border border-ink-700 px-1 text-[10px] text-ink-500">
          {t(hit.season.status === 'preview' ? 'season.shortPreview' : 'season.short', {
            expansion: hit.season.expansion,
            n: hit.season.number,
          })}
        </span>
      )}
      {hit.dungeonName}
      {hit.viaSpell ? ` · ${t('search.viaSpell', { spell: hit.viaSpell })}` : ''}
    </span>
  )
}
```

In `src/lib/i18n/en.ts`, after `'season.short': '{expansion} S{n}',` add:

```ts
  'season.shortPreview': '{expansion} S{n} · preview',
```

In `src/lib/i18n/fr.ts`, after `'season.short': '{expansion} S{n}',` add:

```ts
  'season.shortPreview': '{expansion} S{n} · aperçu',
```

- [ ] **Step 4: Run them and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/search.test.ts src/components/SearchPalette.test.tsx`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 5: Commit**

```bash
git add src/lib/search.ts src/lib/search.test.ts src/components/SearchPalette.tsx src/components/SearchPalette.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Tag a search hit from the preview season as a preview

The palette searches every dungeon the codex carries, and a hit from the
next season would otherwise read as live data. A hit outside the current
season now carries its status, and the preview's tag says so. Ranking is
unchanged: the current season still comes before any other.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 7: A dungeon's pages say its season, and lead back to it

**Files:**
- Create: `src/components/SeasonBanner.tsx`
- Create: `src/components/SeasonBanner.test.tsx`
- Delete: `src/components/ArchiveBanner.tsx`, `src/components/ArchiveBanner.test.tsx`
- Modify: `src/components/DungeonHeader.tsx` (banner, "←")
- Modify: `src/lib/seasons.ts` (remove `isArchived`, `archivedSeasonOf`)
- Test: `src/lib/seasons.test.ts`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`, `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: `seasonOf`, `seasonSearch`, `withSeasonAs` (Task 5).
- Produces: `SeasonBanner({ slug: string, version: string, seasons?: Season[] })` (default export) — nothing for a current dungeon, `season.banner` for an archived one, `season.bannerPreview` for a preview one. i18n key `'season.bannerPreview'`. `DungeonHeader`'s "←" links to `/` + `seasonSearch(seasonOf(slug))`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/SeasonBanner.test.tsx`:

```tsx
// ABOUTME: Tests the strip a dungeon's pages wear outside the current season, and the way back to that season.
// ABOUTME: Preview and archive cases run on withSeasonAs(); a dungeon's own MDT version is told apart from the global one.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { getDungeon, getLookup, mdtRelease, type DungeonLookup } from '../lib/data'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { renderEn, renderFr } from '../test/render'
import { withSeasonAs } from '../test/seasons'
import DungeonHeader from './DungeonHeader'
import SeasonBanner from './SeasonBanner'
import { SearchProvider } from './SearchPalette'

afterEach(cleanup)

// A dungeon of the current season, which wears no banner.
const currentSlug = currentSeason().dungeons[0]

// The season the real dungeons live in, given another status by withSeasonAs: today the current
// season, later a past one — so these tests keep a season that has dungeons.
const real = seasonList.find((s) => s.dungeons.length > 0)!
const slug = real.dungeons[0]

// Every dungeon carries the release installed today, so a banner reading the global release
// instead of its own dungeon's would still pass. An archived dungeon froze at an older one; a
// preview dungeon came out of MDT's development branch.
const frozenVersion = '0.0.1-frozen'
const devVersion = '0.0.2-alpha'

const header = (headerSlug: string, seasons?: Season[], lookup: DungeonLookup = getLookup(headerSlug)!) =>
  renderEn(
    <MemoryRouter>
      <SearchProvider>
        <DungeonHeader slug={headerSlug} lookup={lookup} view="overview" seasons={seasons} />
      </SearchProvider>
    </MemoryRouter>,
  )

/** Where the header's way back leads: it is the one link reading "←". */
const backTo = () => screen.getByText('←').closest('a')!.getAttribute('href')

describe('SeasonBanner', () => {
  it('stays out of the way on a dungeon of the current season', () => {
    renderEn(<SeasonBanner slug={currentSlug} version={frozenVersion} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names an archived dungeon’s season and the MDT release it froze at, not the installed one', () => {
    expect(frozenVersion).not.toBe(mdtRelease.version)
    const seasons = withSeasonAs('archived', real)
    renderEn(<SeasonBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — archived · MDT data ${frozenVersion}`,
    )
  })

  it('says a preview dungeon is not live yet, and runs on MDT’s development data', () => {
    expect(devVersion).not.toBe(mdtRelease.version)
    const seasons = withSeasonAs('preview', real)
    renderEn(<SeasonBanner slug={slug} version={devVersion} seasons={seasons} />)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — preview, not live yet · MDT dev data ${devVersion} · ` +
        `routes target MDT’s development version`,
    )
  })

  it('says an archive in French too', () => {
    const seasons = withSeasonAs('archived', real)
    renderFr(<SeasonBanner slug={slug} version={frozenVersion} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — archivée`)
  })

  it('says a preview in French too', () => {
    const seasons = withSeasonAs('preview', real)
    renderFr(<SeasonBanner slug={slug} version={devVersion} seasons={seasons} />)
    expect(screen.getByRole('note').textContent).toContain(`Saison ${seasons[1].number} — aperçu, pas encore en jeu`)
  })
})

describe('DungeonHeader', () => {
  it('wears no banner on a dungeon of the current season, and leads back to the home page', () => {
    header(currentSlug)
    expect(screen.queryByRole('note')).toBeNull()
    expect(backTo()).toBe('/')
  })

  it('wears the banner on every tab of an archived dungeon', () => {
    header(slug, withSeasonAs('archived', real))
    expect(screen.getByRole('note')).toBeDefined()
    expect(screen.getByRole('heading', { name: getDungeon(slug)!.englishName })).toBeDefined()
  })

  it('leads an archived dungeon back to its own season', () => {
    const seasons = withSeasonAs('archived', real)
    header(slug, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('leads a preview dungeon back to the preview', () => {
    const seasons = withSeasonAs('preview', real)
    header(slug, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('reads the release from the dungeon it was handed', () => {
    // Same dungeon, same everything, one field overridden — the doctored-lookup pattern of
    // DungeonMap.test.tsx, since no committed dungeon froze at a release other than today's.
    const lookupOf = getLookup(slug)!
    const doctored: DungeonLookup = { ...lookupOf, dungeon: { ...lookupOf.dungeon, mdtVersion: frozenVersion } }
    header(slug, withSeasonAs('archived', real), doctored)
    const note = screen.getByRole('note').textContent
    expect(note).toContain(frozenVersion)
    expect(note).not.toContain(mdtRelease.version)
  })
})
```

(`currentSlug` is `undefined` when the current season lists no dungeon: a parked ledger item, carried over from `ArchiveBanner.test.tsx` as it was.)

- [ ] **Step 2: Run it to make sure it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/SeasonBanner.test.tsx`
Expected: FAIL — `Failed to resolve import "./SeasonBanner"`.

- [ ] **Step 3: Implement the banner and the way back**

Create `src/components/SeasonBanner.tsx`:

```tsx
// ABOUTME: The strip across a dungeon's pages when its season is not the current one.
// ABOUTME: A preview names MDT's development data, an archive the release it froze at; a current dungeon wears none.

import { useI18n } from '../lib/i18n/context'
import { seasonList, seasonOf } from '../lib/seasons'
import type { Season } from '../lib/types'

/**
 * `version` is the MDT release the dungeon itself was extracted from, which the caller reads from
 * the dungeon: it is not the release currently installed. `seasons` is the real list everywhere
 * but in tests, which give the real season another status to see the strip.
 */
export default function SeasonBanner({
  slug,
  version,
  seasons = seasonList,
}: {
  slug: string
  version: string
  seasons?: Season[]
}) {
  const { t } = useI18n()
  const season = seasonOf(slug, seasons)
  if (!season || season.status === 'current') return null

  const params = { expansion: season.expansion, n: season.number, version }
  return (
    <p
      role="note"
      className="shrink-0 border-b border-gold-500/30 bg-gold-500/10 px-4 py-1.5 text-[11px] text-gold-400"
    >
      {t(season.status === 'preview' ? 'season.bannerPreview' : 'season.banner', params)}
    </p>
  )
}
```

In `src/components/DungeonHeader.tsx`:
- replace `import ArchiveBanner from './ArchiveBanner'` with `import SeasonBanner from './SeasonBanner'`, and add `import { seasonOf, seasonSearch } from '../lib/seasons'` after the `useI18n` import;
- replace the `seasons` prop's comment with `/** Only tests pass it, to give the real season another status; the banner and the way back read the real list otherwise. */`;
- after `const content = getDungeonContent(slug, locale)`, add:

```tsx
  // The way back leads to the dungeon's own season: a bare "/" shows the current one.
  const season = seasonOf(slug, seasons)
```

- replace `<ArchiveBanner slug={slug} version={lookup.dungeon.mdtVersion} seasons={seasons} />` with `<SeasonBanner slug={slug} version={lookup.dungeon.mdtVersion} seasons={seasons} />`;
- replace `<Link to="/" className="text-sm text-ink-400 hover:text-gold-400">` with:

```tsx
        <Link to={`/${season ? seasonSearch(season) : ''}`} className="text-sm text-ink-400 hover:text-gold-400">
```

Delete the old component and its test:

Run: `git rm src/components/ArchiveBanner.tsx src/components/ArchiveBanner.test.tsx`

In `src/lib/i18n/en.ts`, after `'season.banner': '{expansion} · Season {n} — archived · MDT data {version}',` add:

```ts
  'season.bannerPreview':
    '{expansion} · Season {n} — preview, not live yet · MDT dev data {version} · routes target MDT’s development version',
```

In `src/lib/i18n/fr.ts`, after `'season.banner': '{expansion} · Saison {n} — archivée · données MDT {version}',` add:

```ts
  'season.bannerPreview':
    '{expansion} · Saison {n} — aperçu, pas encore en jeu · données MDT de développement {version} · les routes visent la version de développement de MDT',
```

- [ ] **Step 4: Remove what no caller uses any more**

Grep for `archivedSeasonOf|isArchived` over `src/`. Expected: only `src/lib/seasons.ts` and `src/lib/seasons.test.ts` — `search.ts` moved to `seasonOf` in Task 6, and the banner just did.

In `src/lib/seasons.ts`, delete `isArchived` and `archivedSeasonOf` with their comments.

In `src/lib/seasons.test.ts`, remove `archivedSeasonOf,` and `isArchived,` from the import, and replace the whole `describe('Archived dungeons', …)` block with:

```ts
describe('archivedSeasons', () => {
  it('lists the archived seasons in the order given, without the current one', () => {
    const seasons = withSeasonAs('archived')
    expect(archivedSeasons(seasons).map((s) => s.id)).toEqual([seasons[1].id])
  })
})
```

(The other four tests of that block are now `seasonOf`'s, in its own describe.)

In `.claude/skills/testing/SKILL.md`, in the integration row of the coverage table, replace `` `ArchiveBanner` `` with `` `SeasonBanner` ``.

Grep for `ArchiveBanner|archivedSeasonOf|isArchived` over the whole tree. Expected: matches under `docs/plans/` only.

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/SeasonBanner.test.tsx src/lib/seasons.test.ts`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 6: Commit**

```bash
git add src/components/SeasonBanner.tsx src/components/SeasonBanner.test.tsx src/components/DungeonHeader.tsx src/lib/seasons.ts src/lib/seasons.test.ts src/lib/i18n/en.ts src/lib/i18n/fr.ts .claude/skills/testing/SKILL.md
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Say on a preview dungeon's pages that it is not live yet

A preview dungeon carries MDT's development data: positions may be
wrong, and a route built on it imports only into MDT's development
version. Its pages now say so, with the version it came from, in the
strip that already marked an archived dungeon. The way back leads to
the dungeon's own season rather than always to the current one.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

(`git rm` already staged the two deletions; they go into this commit.)

---

### Task 8: The home page shows one season, picked in a menu

**Files:**
- Create: `src/components/SeasonPicker.tsx`
- Create: `src/components/SeasonNote.tsx`
- Modify: `src/routes/Home.tsx` (whole file)
- Test: `src/routes/Home.test.tsx` (whole file)
- Modify: `src/components/DungeonGrid.tsx` (second `ABOUTME` line)
- Modify: `src/lib/seasons.ts` (remove `archivedSeasons`)
- Test: `src/lib/seasons.test.ts`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/App.test.tsx`, `e2e/search.spec.ts` (name the search combobox)

**Interfaces:**
- Consumes: `seasonFromParam`, `seasonSearch`, `withSeasonAs` (Task 5).
- Produces:
  - `SeasonPicker({ seasons: Season[], picked: Season })` (default export) — a `<select aria-label="Season">` (`season.picker`), one `<optgroup label={expansion}>` per expansion in list order, one `<option value={id}>` per season; changing it calls `setSearchParams(seasonSearch(next))`.
  - `SeasonNote({ season: Season })` (default export) — `<p role="note">` with `season.previewNote` for a preview, `season.archived` for an archive, nothing for the current season.
  - i18n keys `'season.picker'`, `'season.option'`, `'season.preview'`, `'season.previewNote'`.
  - `archivedSeasons` is removed.

- [ ] **Step 1: Write the failing tests**

Replace the whole of `src/routes/Home.test.tsx` with:

```tsx
// ABOUTME: Tests the home page against the real season pool.
// ABOUTME: Covers the dungeon cards, the codex progress bar, the season picker and the language switcher.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { contentProgress, getDungeonContent } from '../lib/content'
import { dungeonList, getDungeon } from '../lib/data'
import { getHighlights } from '../lib/highlights'
import { renderEn } from '../test/render'
import Home from './Home'
import { SearchProvider } from '../components/SearchPalette'
import { mdtRelease } from '../lib/data'
import { currentSeason } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withSeasonAs } from '../test/seasons'

afterEach(cleanup)

/** Shows the current search string, so a pick is observable without a real browser. */
function Address() {
  return <span data-testid="address">{useLocation().search}</span>
}

/**
 * `Home` calls `useSearch`, which throws outside a provider — so every test in this file reads
 * through a mount that supplies one. Written as nested elements rather than the `wrapper` option
 * because two wrappers do not fit it; `renderIn` nests a caller's wrapper inside the locale
 * provider, so this is equivalent.
 */
const mountAt = (path: string, seasons?: Season[]) =>
  renderEn(
    <MemoryRouter initialEntries={[path]}>
      <SearchProvider>
        <Home seasons={seasons} />
        <Address />
      </SearchProvider>
    </MemoryRouter>,
  )

const mount = (seasons?: Season[]) => mountAt('/', seasons)

/**
 * The rows of the season the page shows without a parameter. `dungeons.json` also carries every
 * other season's dungeons, which the page leaves to the picker.
 */
const shown = dungeonList.filter((d) => currentSeason().dungeons.includes(d.slug))

const picker = () => screen.getByRole('combobox', { name: 'Season' }) as HTMLSelectElement

describe('Dungeon list', () => {
  it('shows one card per dungeon of the current season', () => {
    const { container } = mount()
    const grid = container.querySelector(`section[data-season="${currentSeason().id}"]`) as HTMLElement
    expect(grid.querySelectorAll('a[href^="/d/"]')).toHaveLength(currentSeason().dungeons.length)
  })

  it('links to every dungeon page', () => {
    const { container } = mount()
    for (const d of shown) {
      expect(container.querySelector(`a[href="/d/${d.slug}"]`), d.slug).not.toBeNull()
    }
  })

  it('names every dungeon', () => {
    mount()
    for (const d of shown) {
      expect(screen.getByText(d.englishName)).toBeDefined()
    }
  })

  it('summarizes bosses, packs and forces', () => {
    const { container } = mount()
    const first = shown[0]
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    const text = within(card)
    const bosses = getHighlights(first.slug).bosses.length
    expect(text.getByText(`${bosses} ${bosses === 1 ? 'boss' : 'bosses'}`)).toBeDefined()
    expect(text.getByText(`${first.packCount} packs`)).toBeDefined()
    expect(text.getByText(`${first.totalCount} forces`)).toBeDefined()
  })

  /**
   * Counted where `rank` is resolved, not from the `bosses` field the extraction writes out of
   * MDT's `isBoss`. Asserted for every dungeon rather than the first, because the first one in
   * the pool is a dungeon where the two happen to agree — which is why the assertion above
   * could never have caught this on its own.
   */
  it('counts a demoted mob as no boss, on every dungeon in the pool', () => {
    const { container } = mount()
    for (const d of shown) {
      const card = container.querySelector(`a[href="/d/${d.slug}"]`) as HTMLElement
      const n = getHighlights(d.slug).bosses.length
      expect(within(card).getByText(`${n} ${n === 1 ? 'boss' : 'bosses'}`), d.slug).toBeDefined()
    }
  })

  /**
   * The concrete regression, named so it cannot be silently generalised away. MDT 6.2.8 flags
   * eight bosses in Ruby Life Pools; four of them carry `rank: miniboss`, and its own briefing
   * lists four. The home card used to be the one page that said eight.
   */
  it('says four bosses for Ruby Life Pools, where MDT flags eight', () => {
    expect(dungeonList.find((d) => d.slug === 'ruby-life-pools')!.bosses).toBe(8)
    expect(getHighlights('ruby-life-pools').bosses).toHaveLength(4)

    const { container } = mount()
    const card = container.querySelector('a[href="/d/ruby-life-pools"]') as HTMLElement
    expect(within(card).getByText('4 bosses')).toBeDefined()
    expect(within(card).queryByText('8 bosses')).toBeNull()
  })
})

describe('Codex progress', () => {
  it('counts written entries against the number of distinct mobs', () => {
    const { container } = mount()
    const first = shown[0]
    const dungeon = getDungeon(first.slug)!
    const expected = contentProgress(first.slug, [...new Set(dungeon.enemies.map((e) => e.id))])
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    expect(within(card).getByText(`${expected.written}/${expected.total} cards`)).toBeDefined()
  })

  it('reflects the progress in the bar width', () => {
    const { container } = mount()
    const first = shown[0]
    const dungeon = getDungeon(first.slug)!
    const { written, total } = contentProgress(
      first.slug,
      [...new Set(dungeon.enemies.map((e) => e.id))],
    )
    const card = container.querySelector(`a[href="/d/${first.slug}"]`) as HTMLElement
    const bar = card.querySelector<HTMLElement>('.bg-gold-500')!
    expect(bar.style.width).toBe(`${total ? (written / total) * 100 : 0}%`)
  })
})

describe('Dungeon metadata', () => {
  it('shows timer and summary only once they are filled in', () => {
    const { container } = mount()
    for (const d of shown) {
      const content = getDungeonContent(d.slug)
      const card = container.querySelector(`a[href="/d/${d.slug}"]`) as HTMLElement
      if (!content?.timer) {
        expect(within(card).queryByText(/ min$/), d.slug).toBeNull()
      }
      if (content?.summary) {
        expect(within(card).getByText(content.summary), d.slug).toBeDefined()
      }
    }
  })
})

describe('Page landmarks', () => {
  it('announces which season it covers', () => {
    mount()
    expect(screen.getByText('MIDNIGHT · SEASON 2')).toBeDefined()
    expect(screen.getByText('Mythic+ Codex')).toBeDefined()
  })

  it('offers the language switcher and flips the whole chrome', () => {
    mount()
    const enButton = screen.getByRole('button', { name: 'EN' })
    expect(enButton.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    expect(screen.getByText('MIDNIGHT · SAISON 2')).toBeDefined()
    expect(screen.getByText('Codex Mythique+')).toBeDefined()
  })

  it('points at `content/` for writing', () => {
    const { container } = mount()
    expect(container.textContent).toContain('content/')
  })
})

describe('Credits', () => {
  it('credits MDT and Wowhead, and says the project is not Blizzard’s', () => {
    mount()
    expect(screen.getByRole('link', { name: 'Mythic Dungeon Tools' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Wowhead' })).toBeDefined()
    expect(screen.getByText(/neither affiliated with nor endorsed by/i)).toBeDefined()
  })

  it('names the MDT release the map and the forces came out of', () => {
    const { container } = mount()
    expect(container.textContent).toContain(mdtRelease.version)
  })
})

describe('Search', () => {
  it('offers a way in, since a shortcut nobody knows is a feature nobody has', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(screen.getByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })
})

describe('Seasons', () => {
  it('keeps the eyebrow as text while there is only one season', () => {
    mount([currentSeason()])
    expect(screen.queryByRole('combobox', { name: 'Season' })).toBeNull()
    expect(screen.getByText(`${currentSeason().expansion.toUpperCase()} · SEASON ${currentSeason().number}`)).toBeDefined()
  })

  it('offers every season in a menu once there is more than one, grouped by expansion', () => {
    const seasons = withSeasonAs('archived')
    mount(seasons)
    const group = picker().querySelector(`optgroup[label="${seasons[0].expansion}"]`)!
    expect([...group.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      `${seasons[0].expansion} · Season ${seasons[0].number}`,
      `${seasons[1].expansion} · Season ${seasons[1].number} — archived`,
    ])
    expect(picker().value).toBe(seasons[0].id)
  })

  it('names a preview as one, in both languages', () => {
    const seasons = withSeasonAs('preview')
    mount(seasons)
    const { expansion, number } = seasons[1]
    expect(screen.getByRole('option', { name: `${expansion} · Season ${number} — preview` })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    expect(screen.getByRole('option', { name: `${expansion} · Saison ${number} — aperçu` })).toBeDefined()
  })

  it('writes the pick into the address, and clears it for the current season', () => {
    const seasons = withSeasonAs('archived')
    mount(seasons)
    fireEvent.change(picker(), { target: { value: seasons[1].id } })
    expect(screen.getByTestId('address').textContent).toBe(`?season=${seasons[1].id}`)
    fireEvent.change(picker(), { target: { value: seasons[0].id } })
    expect(screen.getByTestId('address').textContent).toBe('')
  })

  it('shows the picked season alone: its cards, its count, and that it is archived', () => {
    const seasons = withSeasonAs('archived')
    const archived = seasons[1]
    const { container } = mountAt(`/?season=${archived.id}`, seasons)
    const grid = container.querySelector(`section[data-season="${archived.id}"]`) as HTMLElement
    expect(grid.querySelectorAll('a[href^="/d/"]')).toHaveLength(archived.dungeons.length)
    expect(container.querySelector(`section[data-season="${seasons[0].id}"]`)).toBeNull()
    expect(container.textContent).toContain(`The ${archived.dungeons.length} dungeons of the pool`)
    expect(screen.getByRole('note').textContent).toBe(`${archived.expansion} · Season ${archived.number} — archived`)
    expect(picker().value).toBe(archived.id)
  })

  it('says a picked preview is not live yet', () => {
    const seasons = withSeasonAs('preview')
    const { expansion, number } = seasons[1]
    mountAt(`/?season=${seasons[1].id}`, seasons)
    expect(screen.getByRole('note').textContent).toBe(
      `${expansion} · Season ${number} — preview, not live yet · mobs, positions and routes may change before release`,
    )
  })

  it('says nothing of the kind about the current season', () => {
    mount(withSeasonAs('archived'))
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('falls back to the current season on an id that names none', () => {
    const seasons = withSeasonAs('archived')
    const { container } = mountAt('/?season=no-such-season', seasons)
    expect(container.querySelector(`section[data-season="${seasons[0].id}"]`)).not.toBeNull()
    expect(picker().value).toBe(seasons[0].id)
  })

  it('keeps the picked season on the way to the tips', () => {
    const seasons = withSeasonAs('archived')
    const { container } = mountAt(`/?season=${seasons[1].id}`, seasons)
    expect(container.querySelector(`a[href="/tips?season=${seasons[1].id}"]`)).not.toBeNull()
  })

  it('links the tips plainly from the current season', () => {
    const { container } = mount()
    expect(container.querySelector('a[href="/tips"]')).not.toBeNull()
  })
})
```

The `'MIDNIGHT · SEASON 2'` and `'MIDNIGHT · SAISON 2'` pins are unchanged. Every test that walked `dungeonList` now walks `shown`: `dungeons.json` holds every season's dungeons, and the page shows one season. The search test now names its combobox (`search.label`, "Search mobs and spells" in `en.ts`) because the picker is a combobox too.

In `src/lib/seasons.test.ts`, remove `archivedSeasons,` from the import and delete the whole `describe('archivedSeasons', …)` block.

The picker makes the home page hold a second combobox as soon as a second season exists. Every query that finds the search palette by its role alone would then find two, or find the picker where it expects none, so name the palette's combobox everywhere it is queried that way. Its accessible name is `search.label` (`src/components/SearchPalette.tsx:155`), "Search mobs and spells" in `en.ts`; the jsdom tests render in English, and `playwright.config.ts:25` runs the end-to-end suite in `en-US`.
- In `src/App.test.tsx`, lines 29, 35, 41 and 67: `screen.getByRole('combobox')` → `screen.getByRole('combobox', { name: 'Search mobs and spells' })`. Lines 51, 60 and 73: `screen.queryByRole('combobox')` → `screen.queryByRole('combobox', { name: 'Search mobs and spells' })`.
- In `e2e/search.spec.ts`, lines 20, 30, 46 and 61: `page.getByRole('combobox')` → `page.getByRole('combobox', { name: 'Search mobs and spells' })`.

With Season 2 alone these pass before and after the change: they are what keeps `App.test.tsx` and the search scenario green once #64 declares the preview.

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/Home.test.tsx`
Expected: FAIL — no `combobox` named `Season` (the folds are still there), the address never changes, and a `?season=` mount still shows the current season's grid.

- [ ] **Step 3: Implement the picker and the note**

Create `src/components/SeasonPicker.tsx`:

```tsx
// ABOUTME: The season menu on the home page and /tips: one option per season, grouped by expansion.
// ABOUTME: Picking writes ?season=<id> into the address, and clears it for the current season.

import { useSearchParams } from 'react-router-dom'
import { useI18n } from '../lib/i18n/context'
import type { TranslationKey } from '../lib/i18n/en'
import { seasonSearch } from '../lib/seasons'
import type { Season, SeasonStatus } from '../lib/types'

/** How an option names its season. Closed, the menu reads like the eyebrow it replaces. */
const OPTION: Record<SeasonStatus, TranslationKey> = {
  current: 'season.option',
  preview: 'season.preview',
  archived: 'season.archived',
}

export default function SeasonPicker({ seasons, picked }: { seasons: Season[]; picked: Season }) {
  const { t } = useI18n()
  const [, setSearchParams] = useSearchParams()
  // In the order seasons.json gives: an expansion's group opens where its first season sits.
  const expansions = [...new Set(seasons.map((s) => s.expansion))]

  return (
    <select
      aria-label={t('season.picker')}
      value={picked.id}
      onChange={(event) => {
        const next = seasons.find((s) => s.id === event.target.value)
        // The address is the pick, so a shared link says which season it shows.
        if (next) setSearchParams(seasonSearch(next))
      }}
      className="-ml-1 cursor-pointer rounded bg-transparent px-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500 transition hover:text-gold-400"
    >
      {expansions.map((expansion) => (
        <optgroup key={expansion} label={expansion} className="bg-ink-900 normal-case tracking-normal text-ink-300">
          {seasons
            .filter((s) => s.expansion === expansion)
            .map((s) => (
              <option key={s.id} value={s.id} className="bg-ink-900 text-ink-100">
                {t(OPTION[s.status], { expansion: s.expansion, n: s.number })}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}
```

Create `src/components/SeasonNote.tsx`:

```tsx
// ABOUTME: The line above the home page's grid and the tips page's list when the season shown is not the current one.
// ABOUTME: A preview is not live yet, an archive is over; the current season needs no word.

import { useI18n } from '../lib/i18n/context'
import type { Season } from '../lib/types'

/** No MDT version here: each dungeon carries its own, and its page shows it. */
export default function SeasonNote({ season }: { season: Season }) {
  const { t } = useI18n()
  if (season.status === 'current') return null

  const params = { expansion: season.expansion, n: season.number }
  return (
    <p
      role="note"
      className="mb-6 rounded border border-gold-500/30 bg-gold-500/10 px-3 py-1.5 text-xs text-gold-400"
    >
      {t(season.status === 'preview' ? 'season.previewNote' : 'season.archived', params)}
    </p>
  )
}
```

In `src/lib/i18n/en.ts`, before `'season.archived': '{expansion} · Season {n} — archived',` add:

```ts
  'season.picker': 'Season',
  'season.option': '{expansion} · Season {n}',
  'season.preview': '{expansion} · Season {n} — preview',
  'season.previewNote':
    '{expansion} · Season {n} — preview, not live yet · mobs, positions and routes may change before release',
```

In `src/lib/i18n/fr.ts`, before `'season.archived': '{expansion} · Saison {n} — archivée',` add:

```ts
  'season.picker': 'Saison',
  'season.option': '{expansion} · Saison {n}',
  'season.preview': '{expansion} · Saison {n} — aperçu',
  'season.previewNote':
    '{expansion} · Saison {n} — aperçu, pas encore en jeu · mobs, positions et routes peuvent changer d’ici la sortie',
```

- [ ] **Step 4: Show the picked season alone**

Replace the whole of `src/routes/Home.tsx` with:

```tsx
// ABOUTME: The home page: one season's dungeons with their codex progress — the current season unless the address picks another.
// ABOUTME: Progress counts what the reader sees, fallback to the base language included.

import { Link, useSearchParams } from 'react-router-dom'
import { seasonFromParam, seasonList, seasonSearch } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import DungeonGrid from '../components/DungeonGrid'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SeasonNote from '../components/SeasonNote'
import SeasonPicker from '../components/SeasonPicker'
import SiteFooter from '../components/SiteFooter'
import { useSearch } from '../components/SearchPalette'

/** `seasons` is the real list everywhere but in tests, which give the real season another status to see the picker. */
export default function Home({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const { open: openSearch } = useSearch()
  const [params] = useSearchParams()
  const season = seasonFromParam(params.get('season'), seasons)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {/* With one season there is nothing to pick: the eyebrow stays the text it always was. */}
          {seasons.length > 1 ? (
            <SeasonPicker seasons={seasons} picked={season} />
          ) : (
            <p className="text-xs font-semibold tracking-[0.2em] text-gold-500">
              {t('home.eyebrow', { expansion: season.expansion.toLocaleUpperCase(locale), n: season.number })}
            </p>
          )}
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('home.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">
            {t('home.intro', { n: season.dungeons.length })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to={`/tips${seasonSearch(season)}`}
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('nav.tips')}
          </Link>
          <button
            onClick={openSearch}
            className="rounded border border-ink-700 px-2 py-1 text-xs text-ink-400 transition hover:border-gold-500 hover:text-gold-400"
          >
            {t('search.open')}
          </button>
          <LocaleSwitcher />
        </div>
      </header>

      <SeasonNote season={season} />
      <section data-season={season.id}>
        <DungeonGrid slugs={season.dungeons} />
      </section>

      <SiteFooter />
    </div>
  )
}
```

In `src/components/DungeonGrid.tsx`, replace the second `ABOUTME` line with:

```tsx
// ABOUTME: The home page draws the season it shows with it, one card per dungeon that season lists.
```

In `src/lib/seasons.ts`, delete `archivedSeasons` and its comment.

Grep for `archivedSeasons` over `src/`. Expected: no match. (`ArchivedSeason`, the component, is still used by `TipsIndex.tsx` until Task 9.)

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/Home.test.tsx src/lib/seasons.test.ts src/App.test.tsx`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/search.spec.ts`
Expected: every scenario in the file passes.

- [ ] **Step 6: Commit**

```bash
git add src/components/SeasonPicker.tsx src/components/SeasonNote.tsx src/routes/Home.tsx src/routes/Home.test.tsx src/components/DungeonGrid.tsx src/lib/seasons.ts src/lib/seasons.test.ts src/lib/i18n/en.ts src/lib/i18n/fr.ts src/App.test.tsx e2e/search.spec.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Pick the season the home page shows, and carry it in the address

Folding past seasons below the current one left no place for the next
one, and two paths to a season is one too many. The home page now shows
one season, picked in a menu that replaces the eyebrow once there is
more than one; the pick lives in ?season= so a shared link says which
season it shows, and the current season never carries it. A preview or
an archive says so above its grid.

With Season 2 alone, the eyebrow stays text and the page is unchanged.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 9: `/tips` shows one season, picked in the same menu

**Files:**
- Modify: `src/routes/TipsIndex.tsx` (whole file)
- Test: `src/routes/TipsIndex.test.tsx` (whole file)
- Modify: `src/lib/tipIndex.ts` (remove `getTipsBySeason`, `SeasonTips`)
- Test: `src/lib/tipIndex.test.ts`
- Delete: `src/components/ArchivedSeason.tsx`

**Interfaces:**
- Consumes: `seasonFromParam`, `seasonSearch`, `withSeasonAs` (Task 5); `SeasonPicker`, `SeasonNote` (Task 8); `getSeasonTips(locale, season)` (unchanged).
- Produces: `/tips?season=<id>`; `getTipsBySeason`, `SeasonTips` and `ArchivedSeason` are gone.

- [ ] **Step 1: Write the failing tests**

Replace the whole of `src/routes/TipsIndex.test.tsx` with:

```tsx
// ABOUTME: Tests the tips page: its groups, its two kinds of link, the no-embed guarantee, and the season it shows.
// ABOUTME: Runs against the real content, so it asserts lower bounds rather than exact counts.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { renderEn } from '../test/render'
import { getSeasonTips } from '../lib/tipIndex'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
import { withSeasonAs } from '../test/seasons'
import TipsIndex from './TipsIndex'

afterEach(cleanup)

/** The page at an address, so a test can name the season the address picks. */
const at = (path: string, seasons?: Season[]) =>
  renderEn(
    <MemoryRouter initialEntries={[path]}>
      <TipsIndex seasons={seasons} />
    </MemoryRouter>,
  )

// The season the written tips live in: today the current one, later an archived one, which the
// page shows only when the address names it — so these tests open the page on it.
const tipped = seasonList.find((s) => getSeasonTips('en', s).length > 0)!
const onTipped = `/tips?season=${tipped.id}`

/** Where the page's way back leads: it is the one link reading "←". */
const backTo = () => screen.getByText('←').closest('a')!.getAttribute('href')

describe('TipsIndex', () => {
  it('heads each group with the dungeon name, linking to its map', () => {
    at(onTipped)
    for (const group of getSeasonTips('en', tipped)) {
      const link = document.querySelector(`h2 a[href="/d/${group.slug}/codex"]`)
      expect(link, group.slug).not.toBeNull()
      expect(link?.textContent).toBe(group.name)
    }
  })

  it('shows a card per tipped mob, linking to its codex entry', () => {
    at(onTipped)
    const first = getSeasonTips('en', tipped)[0]
    const card = document.querySelector(`[data-tips="${first.tips[0].npcId}"]`)
    expect(card).not.toBeNull()
    expect(card?.querySelector(`a[href="/d/${first.slug}/codex/mob/${first.tips[0].npcId}"]`)).not.toBeNull()
  })

  it('carries the jump chip on every tip row', () => {
    at(onTipped)
    const chips = document.querySelectorAll('a[href*="?focus="]')
    expect(chips.length).toBeGreaterThan(0)
  })

  it('loads no embed before anyone clicks', () => {
    at(onTipped)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('TipsIndex across seasons', () => {
  it('offers no picker while there is only one season', () => {
    at('/tips', [currentSeason()])
    expect(screen.queryByRole('combobox', { name: 'Season' })).toBeNull()
  })

  it('shows the picked season alone, with the picker on it, and says it is archived', () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = at(`/tips?season=${seasons[1].id}`, seasons)
    expect((screen.getByRole('combobox', { name: 'Season' }) as HTMLSelectElement).value).toBe(seasons[1].id)
    for (const group of getSeasonTips('en', tipped)) {
      expect(container.querySelector(`h2 a[href="/d/${group.slug}/codex"]`), group.slug).not.toBeNull()
    }
    expect(screen.getByRole('note').textContent).toBe(`${tipped.expansion} · Season ${tipped.number} — archived`)
    expect(screen.queryByText('No tips have been written for this season yet.')).toBeNull()
  })

  it('says the current season has no tips yet, and lists none', () => {
    const seasons = withSeasonAs('archived', tipped)
    const { container } = at('/tips', seasons)
    expect(screen.getByText('No tips have been written for this season yet.')).toBeDefined()
    expect(container.querySelectorAll('h2 a')).toHaveLength(0)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('says a picked preview is not live yet', () => {
    const seasons = withSeasonAs('preview', tipped)
    at(`/tips?season=${seasons[1].id}`, seasons)
    expect(screen.getByRole('note').textContent).toContain('— preview, not live yet')
  })

  it('leads back to the home page on the season it shows', () => {
    const seasons = withSeasonAs('archived', tipped)
    at(`/tips?season=${seasons[1].id}`, seasons)
    expect(backTo()).toBe(`/?season=${seasons[1].id}`)
  })

  it('leads plainly back home from the current season', () => {
    at('/tips')
    expect(backTo()).toBe('/')
  })
})
```

The first four tests are today's, opened on the tipped season's address instead of reaching into a fold. `'offers no picker…'` and `'leads plainly back home…'` pin today's behaviour, so they pass before the change too.

In `src/lib/tipIndex.test.ts`, delete the whole `describe('getTipsBySeason', …)` block, change the import to `import { getSeasonTips } from './tipIndex'`, and delete the `import { withSeasonAs } from '../test/seasons'` line (nothing else in the file uses it).

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/TipsIndex.test.tsx`
Expected: FAIL — the picked season is still folded under the current one (no picker, no note), the current season's page still carries the archived season's `h2 a` links inside its fold, and "←" always leads to `/`.

- [ ] **Step 3: Implement**

Replace the whole of `src/routes/TipsIndex.tsx` with:

```tsx
// ABOUTME: The tips index: one season's written tips, grouped under their dungeon — the current season unless the address picks another.
// ABOUTME: A dungeon's name opens its map; a tip's chip opens the map on the pull it names.

import { Link, useSearchParams } from 'react-router-dom'
import { getSeasonTips, type DungeonTips } from '../lib/tipIndex'
import { seasonFromParam, seasonList, seasonSearch } from '../lib/seasons'
import type { Season } from '../lib/types'
import { useI18n } from '../lib/i18n/context'
import LocaleSwitcher from '../components/LocaleSwitcher'
import SeasonNote from '../components/SeasonNote'
import SeasonPicker from '../components/SeasonPicker'
import SiteFooter from '../components/SiteFooter'
import TipList from '../components/highlights/TipList'

/** `seasons` is the real list everywhere but in tests, which give the real season another status to see the picker. */
export default function TipsIndex({ seasons = seasonList }: { seasons?: Season[] }) {
  const { t, locale } = useI18n()
  const [params] = useSearchParams()
  const season = seasonFromParam(params.get('season'), seasons)
  const groups = getSeasonTips(locale, season)

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8 flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {/* Back to the home page on the same season. */}
          <Link to={`/${seasonSearch(season)}`} className="text-sm text-ink-400 hover:text-gold-400">
            ←
          </Link>
          {/* With one season there is nothing to pick, and the page stays as it always was. */}
          {seasons.length > 1 && (
            <div className="mt-2">
              <SeasonPicker seasons={seasons} picked={season} />
            </div>
          )}
          <h1 className="mt-1 text-3xl font-bold text-ink-100">{t('tipsIndex.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-400">{t('tipsIndex.intro')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LocaleSwitcher />
        </div>
      </header>

      <SeasonNote season={season} />
      {groups.length === 0 && <p className="text-sm text-ink-400">{t('tipsIndex.empty')}</p>}
      <TipGroups groups={groups} />

      <SiteFooter />
    </div>
  )
}

function TipGroups({ groups }: { groups: DungeonTips[] }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.slug} className="mb-10">
          <h2 className="mb-3">
            <Link
              to={`/d/${group.slug}/codex`}
              className="text-xs font-semibold tracking-[0.2em] text-gold-500 hover:text-gold-400"
            >
              {group.name}
            </Link>
          </h2>
          <TipList slug={group.slug} tips={group.tips} />
        </section>
      ))}
    </>
  )
}
```

In `src/lib/tipIndex.ts`:
- change the first `ABOUTME` line to `// ABOUTME: The tips written for a season, grouped by dungeon — what the /tips page lists for the season it shows.`;
- delete the `SeasonTips` interface and `getTipsBySeason` with its comment;
- change `import { currentSeason, seasonList } from './seasons'` to `import { currentSeason } from './seasons'`.

Delete the fold, now that neither page uses it:

Run: `git rm src/components/ArchivedSeason.tsx`

Grep for `ArchivedSeason\b|getTipsBySeason|\bSeasonTips\b|archivedSeasons|withCurrentArchived` over `src/`. Expected: no match.

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/routes/TipsIndex.test.tsx src/lib/tipIndex.test.ts`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 5: Commit**

```bash
git add src/routes/TipsIndex.tsx src/routes/TipsIndex.test.tsx src/lib/tipIndex.ts src/lib/tipIndex.test.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Pick the season /tips shows, the way the home page does

The tips page folded past seasons below the current one, as the home
page did. It now shows the season ?season= names, with the same menu
above its title once there is more than one season, and its way back
keeps the pick. The fold component has no user left and goes.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

(`git rm` already staged the deletion of `ArchivedSeason.tsx`.)

---

### Task 10: "Map coming" where a map has not shipped

**Files:**
- Create: `src/components/MapImage.tsx`
- Create: `src/components/MapImage.test.tsx`
- Modify: `src/components/DungeonGrid.tsx` (the card's image)
- Create: `src/components/DungeonGrid.test.tsx`
- Modify: `src/components/map/DungeonMap.tsx` (the map image)
- Test: `src/components/map/DungeonMap.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces:**
- Consumes: `mapUrl(slug)` from `src/lib/data.ts` (unchanged).
- Produces: `MapImage(props: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & { slug: string; comingClassName: string })` (default export) — `<img src={mapUrl(slug)} alt="">` until the image fires `error`, then `<div className={comingClassName}>Map coming</div>`. i18n key `'map.coming'`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/MapImage.test.tsx`:

```tsx
// ABOUTME: Tests the map image's fallback: the real map's address, then "Map coming" once the image fails.
// ABOUTME: jsdom loads no image, so each failure is dispatched by hand with fireEvent.error.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, mapUrl } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import MapImage from './MapImage'

afterEach(cleanup)

const [first, second] = dungeonList

describe('MapImage', () => {
  it('draws the dungeon’s map, with the attributes it is given', () => {
    const { container } = renderEn(<MapImage slug={first.slug} comingClassName="coming" width={1920} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(mapUrl(first.slug))
    expect(img.getAttribute('width')).toBe('1920')
    expect(screen.queryByText('Map coming')).toBeNull()
  })

  it('says the map is coming once the image fails to load, in the placeholder’s own classes', () => {
    const { container } = renderEn(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('Map coming').className).toBe('coming')
  })

  it('tries again when it is handed another dungeon', () => {
    const { container, rerender } = renderEn(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    rerender(<MapImage slug={second.slug} comingClassName="coming" />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(mapUrl(second.slug))
  })

  it('says it in French too', () => {
    const { container } = renderFr(<MapImage slug={first.slug} comingClassName="coming" />)
    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByText('Carte à venir')).toBeDefined()
  })
})
```

Create `src/components/DungeonGrid.test.tsx`:

```tsx
// ABOUTME: Tests a dungeon card's "coming" states on a real dungeon.
// ABOUTME: The map's failure is dispatched by hand: jsdom loads no image.

// @vitest-environment jsdom
import { cleanup, fireEvent, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList } from '../lib/data'
import { renderEn } from '../test/render'
import DungeonGrid from './DungeonGrid'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

const summary = dungeonList[0]

describe('A card whose map has not shipped', () => {
  it('says the map is coming once the image fails, and keeps the rest of the card', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.error(container.querySelector('img')!)
    const card = container.querySelector(`a[href="/d/${summary.slug}"]`) as HTMLElement
    expect(within(card).getByText('Map coming')).toBeDefined()
    expect(within(card).getByText(summary.englishName)).toBeDefined()
  })
})
```

In `src/components/map/DungeonMap.test.tsx`, inside `describe('Map surface', …)`, after `'draws the dungeon image at its natural size'`, add:

```tsx
  it('says the map is coming when the image fails, and still draws every mob', () => {
    const { container } = mount()
    fireEvent.error(container.querySelector('[data-map-canvas] > img')!)
    expect(container.querySelector('[data-map-canvas] > img')).toBeNull()
    expect(screen.getByText('Map coming')).toBeDefined()
    expect(blips(container).length).toBe(totalClones)
  })
```

(`fireEvent` and `screen` are already imported there.)

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/MapImage.test.tsx src/components/DungeonGrid.test.tsx src/components/map/DungeonMap.test.tsx`
Expected: FAIL — `Failed to resolve import "./MapImage"` for the first file; in the other two, the `img` is still there after `error` and no "Map coming" text exists.

- [ ] **Step 3: Implement**

Create `src/components/MapImage.tsx`:

```tsx
// ABOUTME: A dungeon's map image, or a "Map coming" placeholder once the image fails to load.
// ABOUTME: No file records which maps exist: the browser's failed load is the one fact that decides.

import { useState, type ImgHTMLAttributes } from 'react'
import { mapUrl } from '../lib/data'
import { useI18n } from '../lib/i18n/context'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & {
  slug: string
  /** The placeholder's classes: it takes the image's place in whatever layout holds it. */
  comingClassName: string
}

/**
 * A preview dungeon can reach the app before MDT's development branch ships its art, and then
 * `build:maps` writes no image for it. The image's own `error` is what notices.
 */
export default function MapImage({ slug, comingClassName, ...img }: Props) {
  const { t } = useI18n()
  // The slug that failed, not a flag: a component reused for another dungeon tries its map.
  const [failed, setFailed] = useState<string | null>(null)

  if (failed === slug) return <div className={comingClassName}>{t('map.coming')}</div>
  return <img {...img} src={mapUrl(slug)} alt="" onError={() => setFailed(slug)} />
}
```

In `src/components/DungeonGrid.tsx`:
- change `import { dungeonList, getDungeon, mapUrl } from '../lib/data'` to `import { dungeonList, getDungeon } from '../lib/data'`, and add `import MapImage from './MapImage'` after the `useI18n` import;
- replace:

```tsx
              <img
                src={mapUrl(summary.slug)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
              />
```

with:

```tsx
              <MapImage
                slug={summary.slug}
                loading="lazy"
                className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
                comingClassName="flex h-full w-full items-center justify-center text-xs font-semibold tracking-[0.2em] text-ink-600"
              />
```

In `src/components/map/DungeonMap.tsx`:
- remove `mapUrl,` from the `'../../lib/data'` import (its only use is the image below), and add `import MapImage from '../MapImage'` after the `MobStats` import;
- replace:

```tsx
        <img
          src={mapUrl(slug)}
          alt=""
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          draggable={false}
          className="absolute inset-0 select-none"
        />
```

with:

```tsx
        <MapImage
          slug={slug}
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          draggable={false}
          className="absolute inset-0 select-none"
          comingClassName="absolute inset-0 flex select-none items-center justify-center text-6xl font-semibold tracking-[0.2em] text-ink-700"
        />
```

In `src/lib/i18n/en.ts`, after `'map.legend': 'Legend',` add:

```ts
  'map.coming': 'Map coming',
```

In `src/lib/i18n/fr.ts`, after `'map.legend': 'Légende',` add:

```ts
  'map.coming': 'Carte à venir',
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/MapImage.test.tsx src/components/DungeonGrid.test.tsx src/components/map/DungeonMap.test.tsx src/routes/Home.test.tsx`
Expected: PASS — `'draws the dungeon image at its natural size'` included: the `img` keeps its `src`, `width` and `height`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 5: Commit**

```bash
git add src/components/MapImage.tsx src/components/MapImage.test.tsx src/components/DungeonGrid.tsx src/components/DungeonGrid.test.tsx src/components/map/DungeonMap.tsx src/components/map/DungeonMap.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Show "Map coming" where a dungeon's map has not shipped

MDT's development branch lists dungeons before it ships their art, so a
preview dungeon can reach the app with no map image, and the card and
the map showed a broken picture. The image's own failure now swaps in a
placeholder; the map still draws the dungeon's mobs over it. No file
records which maps exist: the failed load is the fact that matters.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 11: "Data coming" and "no mobs yet" for a dungeon MDT has not populated

**Files:**
- Modify: `src/components/DungeonGrid.tsx` (whole file: `DungeonCard` split out)
- Test: `src/components/DungeonGrid.test.tsx` (whole file)
- Create: `src/components/NoMobsYet.tsx`
- Create: `src/components/NoMobsYet.test.tsx`
- Modify: `src/routes/HighlightsPage.tsx`, `src/components/codex/CodexPanel.tsx`
- Test: `src/components/codex/CodexPanel.test.tsx`, `src/routes/HighlightsPage.test.tsx`
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces:**
- Consumes: `MapImage` (Task 10).
- Produces:
  - `DungeonCard({ summary: DungeonSummary, dungeon: Dungeon | undefined })` (named export of `DungeonGrid.tsx`) — "Data coming" in place of the boss, pack and forces counts when the dungeon has no enemies.
  - `NoMobsYet({ dungeon: Dungeon })` (default export) — the `dungeon.noMobs` sentence, or nothing when the dungeon has enemies.
  - i18n keys `'home.dataComing'`, `'dungeon.noMobs'`.

Thraegar's Stand on `ptr-12.2` is the real case (Task 2's fixture): listed, with no mob. The tests use a real committed dungeon with its `enemies` emptied — the doctored pattern `DungeonMap.test.tsx` uses. `HighlightsPage` reads `getLookup(slug)` itself and takes no lookup, so its empty case is covered through `NoMobsYet`'s own test and checked in the browser in Task 13; its test here only guards that a dungeon with mobs says nothing.

- [ ] **Step 1: Write the failing tests**

Replace the whole of `src/components/DungeonGrid.test.tsx` with:

```tsx
// ABOUTME: Tests a dungeon card's "coming" states on a real dungeon: no map yet, and no mobs yet.
// ABOUTME: The map's failure is dispatched by hand (jsdom loads no image); the empty dungeon is a real one emptied.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import DungeonGrid, { DungeonCard } from './DungeonGrid'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

const summary = dungeonList[0]
const real = getDungeon(summary.slug)!
/** What MDT's development branch carries for a dungeon it lists before populating it. */
const empty = { ...real, enemies: [] }

describe('A card whose map has not shipped', () => {
  it('says the map is coming once the image fails, and keeps the rest of the card', () => {
    const { container } = renderEn(<DungeonGrid slugs={[summary.slug]} />, inRouter)
    fireEvent.error(container.querySelector('img')!)
    const card = container.querySelector(`a[href="/d/${summary.slug}"]`) as HTMLElement
    expect(within(card).getByText('Map coming')).toBeDefined()
    expect(within(card).getByText(summary.englishName)).toBeDefined()
  })
})

describe('A card for a dungeon MDT lists no mob for yet', () => {
  it('says its data is coming in place of the counts', () => {
    renderEn(<DungeonCard summary={summary} dungeon={empty} />, inRouter)
    expect(screen.getByText('Data coming')).toBeDefined()
    expect(screen.queryByText(`${summary.packCount} packs`)).toBeNull()
    expect(screen.queryByText(`${summary.totalCount} forces`)).toBeNull()
  })

  it('shows the counts for a dungeon with mobs', () => {
    renderEn(<DungeonCard summary={summary} dungeon={real} />, inRouter)
    expect(screen.queryByText('Data coming')).toBeNull()
    expect(screen.getByText(`${summary.packCount} packs`)).toBeDefined()
  })

  it('says it in French too', () => {
    renderFr(<DungeonCard summary={summary} dungeon={empty} />, inRouter)
    expect(screen.getByText('Données à venir')).toBeDefined()
  })
})
```

Create `src/components/NoMobsYet.test.tsx`:

```tsx
// ABOUTME: Tests the sentence a dungeon's overview and codex show when MDT lists no mob for it yet.
// ABOUTME: Runs on a real dungeon, and on the same dungeon with its enemies emptied.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { dungeonList, getDungeon } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import NoMobsYet from './NoMobsYet'

afterEach(cleanup)

const real = getDungeon(dungeonList[0].slug)!
const empty = { ...real, enemies: [] }

describe('NoMobsYet', () => {
  it('says MDT’s development version has no mobs for an empty dungeon', () => {
    renderEn(<NoMobsYet dungeon={empty} />)
    expect(screen.getByText('MDT’s development version has no mobs for this dungeon yet.')).toBeDefined()
  })

  it('says nothing for a dungeon with mobs', () => {
    const { container } = renderEn(<NoMobsYet dungeon={real} />)
    expect(container.textContent).toBe('')
  })

  it('says it in French too', () => {
    renderFr(<NoMobsYet dungeon={empty} />)
    expect(screen.getByText('La version de développement de MDT n’a encore aucun mob pour ce donjon.')).toBeDefined()
  })
})
```

In `src/components/codex/CodexPanel.test.tsx`, after the `describe('Default view', …)` block, add:

```tsx
describe('A dungeon MDT lists no mob for yet', () => {
  // The real Altar of Fangs with its enemies emptied: what MDT's development branch carries for
  // a dungeon it lists before populating it.
  const empty = { ...lookup, dungeon: { ...lookup.dungeon, enemies: [] } }

  it('says MDT has no mobs for it yet, and draws no trash list', () => {
    renderEn(<CodexPanel {...props({ lookup: empty })} />)
    expect(screen.getByText('MDT’s development version has no mobs for this dungeon yet.')).toBeDefined()
    expect(screen.queryByRole('heading', { name: /^TRASH ·/ })).toBeNull()
  })

  it('says nothing of the kind for a dungeon with mobs', () => {
    renderEn(<CodexPanel {...props()} />)
    expect(screen.queryByText('MDT’s development version has no mobs for this dungeon yet.')).toBeNull()
  })
})
```

In `src/routes/HighlightsPage.test.tsx`, after the `describe('The three blocks', …)` block, add:

```tsx
describe('A dungeon with mobs', () => {
  // A guard: the empty case is NoMobsYet's own test, since this page reads its lookup itself.
  it('says nothing about mobs to come', () => {
    renderEn(at(`/d/${SLUG}`))
    expect(screen.queryByText('MDT’s development version has no mobs for this dungeon yet.')).toBeNull()
  })
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/DungeonGrid.test.tsx src/components/NoMobsYet.test.tsx src/components/codex/CodexPanel.test.tsx src/routes/HighlightsPage.test.tsx`
Expected: FAIL — `DungeonCard` is not exported (`DungeonGrid.test.tsx` fails to render it), `Failed to resolve import "./NoMobsYet"`, and the emptied codex panel shows `TRASH · 0 mobs` with no sentence. The "with mobs" guards in `CodexPanel.test.tsx` and `HighlightsPage.test.tsx` already pass.

- [ ] **Step 3: Implement**

Replace the whole of `src/components/DungeonGrid.tsx` with:

```tsx
// ABOUTME: A grid of dungeon cards — map, counts, timer, summary and codex progress — one per slug given.
// ABOUTME: The home page draws the season it shows with it, one card per dungeon that season lists.

import { Link } from 'react-router-dom'
import { dungeonList, getDungeon } from '../lib/data'
import { contentProgress, getDungeonContent } from '../lib/content'
import { getHighlights } from '../lib/highlights'
import { useI18n } from '../lib/i18n/context'
import type { Dungeon, DungeonSummary } from '../lib/types'
import MapImage from './MapImage'

export default function DungeonGrid({ slugs }: { slugs: string[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {slugs.map((slug) => {
        const summary = dungeonList.find((d) => d.slug === slug)
        if (!summary) return null
        return <DungeonCard key={summary.slug} summary={summary} dungeon={getDungeon(summary.slug)} />
      })}
    </div>
  )
}

/**
 * One dungeon's card. The dungeon is handed in rather than looked up here so that a test can give
 * it a real dungeon with its enemies emptied — what MDT's development branch carries for a dungeon
 * it lists before populating it.
 */
export function DungeonCard({ summary, dungeon }: { summary: DungeonSummary; dungeon: Dungeon | undefined }) {
  const { t, plural, locale } = useI18n()
  const content = getDungeonContent(summary.slug, locale)
  const progress = dungeon
    ? contentProgress(summary.slug, [...new Set(dungeon.enemies.map((e) => e.id))], locale)
    : { written: 0, total: 0 }
  // Not `summary.bosses`: that is written by the extraction out of MDT's `isBoss`, which
  // flags every unit appearing in an encounter and cannot see a card demoting one. This
  // is the same list the briefing shows, so the two pages cannot drift apart.
  const bosses = getHighlights(summary.slug, locale).bosses.length
  // Zero bosses, zero packs and zero forces would read as data: a dungeon with no mob has none yet.
  const hasMobs = (dungeon?.enemies.length ?? summary.mobCount) > 0

  return (
    <Link
      to={`/d/${summary.slug}`}
      className="group overflow-hidden rounded-lg border border-ink-700 bg-ink-900 transition hover:border-gold-500"
    >
      <div className="relative h-32 overflow-hidden bg-ink-950">
        <MapImage
          slug={summary.slug}
          loading="lazy"
          className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80"
          comingClassName="flex h-full w-full items-center justify-center text-xs font-semibold tracking-[0.2em] text-ink-600"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />
      </div>

      <div className="p-3">
        <h2 className="font-semibold text-ink-100 group-hover:text-gold-400">
          {summary.englishName}
        </h2>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-400">
          {hasMobs ? (
            <>
              <span>{plural('home.bosses', bosses)}</span>
              <span>{plural('common.packs', summary.packCount)}</span>
              <span>{plural('common.forces', summary.totalCount)}</span>
            </>
          ) : (
            <span>{t('home.dataComing')}</span>
          )}
          {content?.timer && (
            <span className="text-gold-500">{t('common.minutes', { n: content.timer })}</span>
          )}
        </div>
        {content?.summary && <p className="mt-2 text-xs text-ink-400">{content.summary}</p>}

        <div className="mt-3 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-gold-500"
              style={{ width: `${progress.total ? (progress.written / progress.total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-[10px] text-ink-600 tabular-nums">
            {t('home.cards', { written: progress.written, total: progress.total })}
          </span>
        </div>
      </div>
    </Link>
  )
}
```

Create `src/components/NoMobsYet.tsx`:

```tsx
// ABOUTME: The sentence a dungeon's overview and codex show when MDT lists no mob for it yet.
// ABOUTME: MDT's development branch lists a preview dungeon before populating it; a dungeon with mobs shows nothing.

import { useI18n } from '../lib/i18n/context'
import type { Dungeon } from '../lib/types'

export default function NoMobsYet({ dungeon }: { dungeon: Dungeon }) {
  const { t } = useI18n()
  if (dungeon.enemies.length > 0) return null
  return <p className="mb-8 text-sm text-ink-400">{t('dungeon.noMobs')}</p>
}
```

In `src/routes/HighlightsPage.tsx`, add `import NoMobsYet from '../components/NoMobsYet'` after the `UnknownDungeon` import, and right after the `{content?.summary && ( … )}` block add:

```tsx
          <NoMobsYet dungeon={lookup.dungeon} />
```

In `src/components/codex/CodexPanel.tsx`, add `import NoMobsYet from '../NoMobsYet'` after the `MobCard` import. In the default view, right after the `{dungeonContent?.html && ( … )}` block add:

```tsx
      <NoMobsYet dungeon={lookup.dungeon} />
```

and wrap the trash section, so an empty dungeon draws no `TRASH · 0 mobs` heading over nothing:

```tsx
      {lookup.dungeon.enemies.length > 0 && (
        <section>
          <h2 className="mb-2 text-[10px] font-bold tracking-widest text-ink-400">
            {t('codex.trash', { n: uniqueTrash.length })}
          </h2>
          <div className="space-y-2">
            {uniqueTrash.map((enemy) => (
              <MobCard
                key={enemy.id}
                slug={slug}
                enemy={enemy}
                compact
                onHover={onHoverMob}
                onSelect={onSelectMob}
                {...cardProps(enemy.id)}
              />
            ))}
          </div>
        </section>
      )}
```

In `src/lib/i18n/en.ts`, after `'home.cards': '{written}/{total} cards',` add `'home.dataComing': 'Data coming',`, and after `'dungeon.backHome': 'Back to home',` add:

```ts
  'dungeon.noMobs': 'MDT’s development version has no mobs for this dungeon yet.',
```

In `src/lib/i18n/fr.ts`, after `'home.cards': '{written}/{total} fiches',` add `'home.dataComing': 'Données à venir',`, and after `'dungeon.backHome': 'Retour à l’accueil',` add:

```ts
  'dungeon.noMobs': 'La version de développement de MDT n’a encore aucun mob pour ce donjon.',
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/DungeonGrid.test.tsx src/components/NoMobsYet.test.tsx src/components/codex/CodexPanel.test.tsx src/routes/HighlightsPage.test.tsx src/routes/Home.test.tsx`
Expected: PASS.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 5: Commit**

```bash
git add src/components/DungeonGrid.tsx src/components/DungeonGrid.test.tsx src/components/NoMobsYet.tsx src/components/NoMobsYet.test.tsx src/routes/HighlightsPage.tsx src/routes/HighlightsPage.test.tsx src/components/codex/CodexPanel.tsx src/components/codex/CodexPanel.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Say when MDT has no mobs for a dungeon yet

MDT's development branch lists some dungeons before populating them:
Thraegar's Stand on ptr-12.2 has no mob, no pack and no forces. Its card
read "0 bosses, 0 packs, 0 forces" as if that were data, and its codex
drew an empty trash list. The card now says its data is coming, and the
overview and the codex say MDT's development version has no mobs for it
yet.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 12: Documentation

No test runs on prose; the check is a grep and a read-through. `CONTRIBUTING.md` and `CONTRIBUTING.fr.md` say nothing about seasons (checked with a grep for `season|archiv|fold`), so the translated pair is untouched.

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/mdt-update/SKILL.md`, `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: the names every earlier task produced — `PREVIEW_SEASON`, `MDT_PREVIEW_PATH`, `seasonSources`, `extractedRows`, `missingTiles`, `withSeasonAs`, `SeasonBanner`, `DungeonGrid`, `MapImage`, `NoMobsYet`.
- Produces: nothing code reads.

- [ ] **Step 1: `CLAUDE.md` — the invariants**

Replace:

```markdown
- **Nothing is hardcoded for one expansion.** Changing season means appending it to `SEASONS`
  in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then running `npm run data`.
- **An archived season is never re-extracted.** Only the current season is read from MDT; any
  other is rebuilt from its committed `src/data/generated/<slug>.json`, whose `mdtVersion` names
  the release it froze at. A file an archived season lists going missing is an error, not a gap.
```

with:

```markdown
- **Nothing is hardcoded for one expansion.** Changing season means appending it to `SEASONS`
  in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then running `npm run data`. The next
  season is published early by pointing `PREVIEW_SEASON` at it.
- **An archived season is never re-extracted.** Only the current season (from `MDT_PATH`) and the
  preview (from `MDT_PREVIEW_PATH`) are read from MDT; any other is rebuilt from its committed
  `src/data/generated/<slug>.json`, whose `mdtVersion` names the release it froze at. A file an
  archived season lists going missing is an error, not a gap.
- **Preview data never replaces current data, and a preview season is read only from
  `MDT_PREVIEW_PATH`.** A file the current season and the preview both list is extracted once,
  from the current season's source. `seasonSources` in `scripts/season-index.mjs` is the one
  place that decides which season reads from where.
```

"Deployment is manual" stays as it is: whether it changes belongs to #70.

- [ ] **Step 2: `README.md` — the picker, the preview, and how to publish one**

Replace the first two paragraphs after the title (from `Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —` to `` `npm run data`. The season it replaces stays in the app, archived. ``) with:

```markdown
Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —
**Midnight season 2**. Once the codex carries another season — the next one, published early as
a preview, or a past one, kept frozen — a menu picks which one the page shows. Every dungeon has
three fixed tabs, each its own address: **Overview**, the briefing — the mobs worth knowing, the
traps, and the bosses in encounter order, drawn straight from the codex cards; **Codex**, the
real MDT layout with its packs clickable and a card per mob; and **Route**, an editor that
imports and exports MDT strings — with other people if you want.

Nothing in the code is tied to an expansion: changing season only takes appending it to
`SEASONS` in `scripts/config.mjs`, pointing `CURRENT_SEASON` at it, then re-running
`npm run data`. The season it replaces stays in the app, archived, and the next one can go up
before its release as a preview — see [Seasons](#seasons).
```

Insert, right before the line `## Regenerating data after an MDT update`, the section below (four backticks fence it here because it holds fences of its own; they are not part of the text):

````markdown
## Seasons

The home page and the tips page show one season at a time. Once the codex carries more than one,
a menu in place of the season's name picks which, and the address keeps the pick —
`#/?season=midnight-3`, `#/tips?season=midnight-3` — so a shared link shows the same season. The
current season never carries the parameter, so every link written before the menu existed still
leads where it did.

A season is one of three things:

- **current** — the season players run, read from the installed MDT. There is exactly one.
- **preview** — the next season, published before it goes live and read from MDT's development
  branch. There is at most one. Its pages say so: mobs, positions and routes may change before
  release, and a route built on it targets MDT's development version. A dungeon MDT lists before
  populating it shows "Data coming", and one whose map MDT has not shipped shows "Map coming".
- **archived** — a past season, frozen at the MDT release it was last extracted from, and never
  re-extracted.

### Publishing a preview

A preview is read from a checkout of MDT's development branch for the next patch — `ptr-12.2` for
Midnight Season 3 — and never from the installed addon:

```bash
git clone --branch ptr-12.2 https://github.com/Nnoggie/MythicDungeonTools.git "D:\src\MythicDungeonTools"
```

Declare the season in `scripts/config.mjs` — append it to `SEASONS`, then set `PREVIEW_SEASON` to
its id — and point `MDT_PREVIEW_PATH` at the checkout's root, the folder holding
`MythicDungeonTools.toc`:

```bash
MDT_PREVIEW_PATH="D:\src\MythicDungeonTools" npm run data
```

Without `MDT_PREVIEW_PATH`, `npm run data` rebuilds the preview from its committed files and says
so. At release, point `CURRENT_SEASON` at the preview, set `PREVIEW_SEASON` back to `null`, update
the installed MDT and run `npm run data`: the season is re-extracted from the release, and the one
it replaces is archived.

````

Then replace:

```markdown
files. Only the current season is read from MDT: an archived season is rebuilt from its committed
`src/data/generated/<slug>.json`, never re-extracted.
```

with:

```markdown
files. Only the current season and the preview are read from MDT — the current season from the
installed addon, the preview from `MDT_PREVIEW_PATH` (see [Publishing a preview](#publishing-a-preview)).
An archived season is rebuilt from its committed `src/data/generated/<slug>.json`, never
re-extracted.
```

- [ ] **Step 3: `mdt-pipeline` — the preview source, and the gaps it tolerates**

In `.claude/skills/mdt-pipeline/SKILL.md`, replace:

```markdown
- `CURRENT_SEASON` — the season the app leads with, and the only one `npm run data` reads from
  MDT; the `MDT_EXPANSION` environment variable overrides its folder. Any other season is
  archived: `extract` rebuilds it
```

with:

```markdown
- `CURRENT_SEASON` — the season the app leads with, read from the installed MDT (`MDT_PATH`); the
  `MDT_EXPANSION` environment variable overrides its folder. A season neither current nor the
  preview is archived: `extract` rebuilds it
```

and, right after that bullet (before the `MDT_GEOMETRY` bullet), add:

```markdown
- `PREVIEW_SEASON` — the next season, published before it goes live, or `null`. It is read from
  `MDT_PREVIEW_PATH`, a checkout of MDT's development branch, and never from the installed addon;
  its own `mdtFolder` applies, never `MDT_EXPANSION`. `seasonSources` (`season-index.mjs`, tested)
  decides which source each season reads; a file the current season also lists is read once,
  from `MDT_PATH`. `build:maps`, `scaffold` and `mdt:report` cover the preview along with the
  current season (`extractedRows`), so cards can be written while it is a preview. A preview
  tolerates three gaps the current season does not:
  - **No `MDT_PREVIEW_PATH`:** `extract` rebuilds the preview from its committed `<slug>.json`
    with a warning, and `build:maps` carries its digests forward. With no committed file either,
    `extract` stops on an error naming `MDT_PREVIEW_PATH`.
  - **No mobs:** a dungeon the branch lists before populating it — Thraegar's Stand on
    `ptr-12.2`, kept as the `ThraegarsStand.lua` fixture — is written with an empty `enemies`,
    and its `extract` line reads `no mobs yet` instead of a force coverage. The app shows "Data
    coming" on its card and "no mobs yet" on its overview and in its codex.
  - **No tiles:** a `textureFolder` of `null`, or a folder the checkout lacks, makes `build:maps`
    skip the dungeon with a warning (`missingTiles` in `map-cache.mjs`, tested), and the app
    shows "Map coming". For the current season, missing tiles stay an error.
```

- [ ] **Step 4: `mdt-update` — promoting a preview at release**

In `.claude/skills/mdt-update/SKILL.md`, insert right before the line `## How to work each severity`:

```markdown
## Promoting a preview at release

When the MDT release that ships the next season lands, its preview becomes the current season.
That is an MDT update like any other, so the procedure above applies, with one change made
between steps 2 and 3:

- In `scripts/config.mjs`, point `CURRENT_SEASON` at the preview's id and set `PREVIEW_SEASON`
  back to `null`.
  → verify, after step 3: `src/data/generated/seasons.json` lists the promoted season first with
  `"status": "current"`, the season it replaced with `"status": "archived"`, and no
  `"preview"`; and every dungeon file of the promoted season carries the release's `mdtVersion`,
  not the development branch's.

The season it replaces freezes on its committed files, like any archived season. Step 5's report
then measures the release against the development data the preview was published from: what
moved between the two is what the cards written during the preview have to catch up with.
`MDT_PREVIEW_PATH` can stay set: with no preview declared, nothing reads it.

```

- [ ] **Step 5: `testing` — what the suites now cover**

In `.claude/skills/testing/SKILL.md`, in the unit row of the coverage table, replace `` `scripts/tile-layout`, `` with `` `scripts/tile-layout`, `scripts/map-cache`, `` (its tests predate this change and were never listed; `missingTiles` adds to them). In the integration row, replace `` `DungeonMap`, `SeasonBanner`, `` with:

```markdown
`DungeonMap`, `SeasonBanner`, `DungeonGrid`, `MapImage` and `NoMobsYet` — whose "coming" states run on a real dungeon with its enemies emptied, or on a map image that fires `error` —
```

- [ ] **Step 6: Check nothing still describes the folds or the old names**

Grep for `withCurrentArchived|ArchiveBanner|ArchivedSeason\b|archivedSeasonOf|isArchived|getTipsBySeason|currentRows|kept below it|current: true|"current": true` over the whole tree, excluding `docs/plans/` and `docs/mdt-updates/`.
Expected: no match. A match in prose is a sentence this task missed: fix it, then grep again. (`folded away` is not in the pattern on purpose: `scripts/mdt-report-md.test.mjs` and the testing skill's end-to-end row use it about other things.)

Read the three edited sections of `README.md` once rendered (the GitHub preview, or any Markdown viewer): the `[Seasons](#seasons)` and `[Publishing a preview](#publishing-a-preview)` anchors resolve, and the code fences close.

- [ ] **Step 7: Commit**

```bash
git add CLAUDE.md README.md .claude/skills/mdt-pipeline/SKILL.md .claude/skills/mdt-update/SKILL.md .claude/skills/testing/SKILL.md
git -c user.name="Damien Goldenberg" commit -F - <<'EOF'
Document the season picker and how a preview is published

A preview reads from a second source with gaps the current season does
not tolerate, and promoting it at release is an MDT update with one
config change in the middle: both need writing down where the next
person running npm run data will look. CLAUDE.md gains the invariant
that keeps development data out of the season players run.

Refs #68

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
EOF
```

---

### Task 13: Final verification (the controller's)

Run by the controller after the last task's review, on the branch as it stands. It changes nothing that gets committed: the preview it declares is temporary, and Step 9 proves the tree returns to `HEAD`. In the Bash commands below, `<SCRATCH>` is `$SCRATCH` written with forward slashes (`C:/Users/…/scratchpad`).

**Files:** none committed. Temporarily: `scripts/config.mjs`, `src/data/generated/{dungeons,seasons}.json`, two untracked `src/data/generated/*.json`; scratch: `<SCRATCH>/mdt-preview/`, `<SCRATCH>/e2e.txt`.

**Interfaces:** consumes everything above; produces a report to Damien.

- [ ] **Step 1: The suites, the types and the build**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build`
Expected: exits 0.

Run (in the background — it is long): `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e > "<SCRATCH>/e2e.txt" 2>&1`
Expected: every scenario passes. Read only the summary at the end of `e2e.txt`; open the rest only on a failure.

- [ ] **Step 2: Season 2 alone looks exactly as before, in the browser**

Start the dev server with `preview_start` and the name `keystone-codex` (`.claude/launch.json`), and open the URL it reports. Check, in English then in French:
- the home page: the eyebrow is text (`MIDNIGHT · SEASON 2` / `MIDNIGHT · SAISON 2`), there is no menu and no note, eight cards each show their map and their three counts, and the "Tips" link's address carries no `?season=`;
- a dungeon page: no banner; "←" leads to `#/`; the map draws; the codex lists bosses and trash;
- `#/tips`: no menu, no note; "←" leads to `#/`;
- `#/?season=nope`: the same home page as without the parameter.

- [ ] **Step 3: Check the tree before declaring a preview**

Run: `git status --short`
Expected: empty. **If not, STOP and report**: Step 9 restores the tree to `HEAD` and would take uncommitted work with it.

Run: `grep '^## Version' "/d/jeux/World of Warcraft/_retail_/Interface/AddOns/MythicDungeonTools/MythicDungeonTools.toc"`
Expected: `## Version: 6.3.35`. **If not, STOP and report**: an updated MDT would change Season 2's data during the simulation.

- [ ] **Step 4: Build a preview checkout from MDT's development branch**

Three files are enough: the `.toc` and two dungeons — Thraegar's Stand, which has no mob, and The Underrot, which has mobs but no tile folder on the branch. They go into their own new, empty directory, and are only ever read as data.

Run: `mkdir -p "<SCRATCH>/mdt-preview/Midnight"`

Run: `export PATH="/c/Program Files/GitHub CLI:$PATH"; gh api "repos/Nnoggie/MythicDungeonTools/contents/MythicDungeonTools.toc?ref=ptr-12.2" -H "Accept: application/vnd.github.raw" > "<SCRATCH>/mdt-preview/MythicDungeonTools.toc"`

Run: `export PATH="/c/Program Files/GitHub CLI:$PATH"; gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/ThraegarsStand.lua?ref=ptr-12.2" -H "Accept: application/vnd.github.raw" > "<SCRATCH>/mdt-preview/Midnight/ThraegarsStand.lua"`

Run: `export PATH="/c/Program Files/GitHub CLI:$PATH"; gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/TheUnderrot.lua?ref=ptr-12.2" -H "Accept: application/vnd.github.raw" > "<SCRATCH>/mdt-preview/Midnight/TheUnderrot.lua"`

Run: `grep '^## Version' "<SCRATCH>/mdt-preview/MythicDungeonTools.toc"`
Expected: `## Version: 6.4.0-alpha1` (what the branch carried on 2026-12-12). Another version means the branch moved: carry on, and expect that version wherever `6.4.0-alpha1` appears below.

- [ ] **Step 5: Declare Season 3 as a preview — temporarily**

In `scripts/config.mjs`, append to `SEASONS`, after the `midnight-2` entry:

```js
  {
    // Task 13's simulation only: never committed.
    id: 'midnight-3',
    expansion: 'Midnight',
    number: 3,
    mdtFolder: 'Midnight',
    dungeons: ['ThraegarsStand', 'TheUnderrot'],
  },
```

and change `export const PREVIEW_SEASON = null` to `export const PREVIEW_SEASON = 'midnight-3'`.

- [ ] **Step 6: Extract and build maps with the checkout, then without it**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH="<SCRATCH>/mdt-preview" npm run extract`
Expected:
- the eight Season 2 lines, each at 100% or more and none flagged `<-- not enough forces`;
- `Thraegar's Stand` with `idx=170` and `no mobs yet`;
- `The Underrot` with `idx=22`, `mobs= 18`, `clones= 137`, `packs= 19`, `boss=4`, `forces=653/320 (204%)`;
- three parser warnings before The Underrot's line — `unknown characteristics, add them to CC_ORDER: Control Undead` twice and `unknown POI type, add it to POI_TYPES: tuSkip` once. They are real gaps in the parser for Season 3, not this branch's: record them for #64, do not fix them here;
- `10 dungeons extracted, 10 indexed, in src/data/generated`, `MDT 6.3.35 / Midnight`, and `Preview: MDT 6.4.0-alpha1, from <SCRATCH>/mdt-preview`.

Run: `git status --short`
Expected exactly: ` M scripts/config.mjs`, ` M src/data/generated/dungeons.json`, ` M src/data/generated/seasons.json`, `?? src/data/generated/the-underrot.json`, `?? src/data/generated/thraegars-stand.json`. In `git diff src/data/generated/seasons.json`, `midnight-3` sits second with `"status": "preview"`. `mdt.json` is not listed: it still describes Season 2.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH="<SCRATCH>/mdt-preview" npm run build:maps`
Expected: the eight Season 2 maps `unchanged`, then `! Thraegar's Stand: no tiles in the preview checkout, so no map — the app shows "Map coming"` and the same for `The Underrot`, then `0 rebuilt, 8 left alone, 2 without tiles`. `git status --short public/maps/` stays empty.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run extract`
Expected: `! MDT_PREVIEW_PATH is not set: preview season "midnight-3" rebuilt from its committed files`, the eight Season 2 lines, `8 dungeons extracted, 10 indexed, in src/data/generated`, and no `Preview:` line. `git status --short` lists the same five entries as above.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build:maps`
Expected: `0 rebuilt, 8 left alone`, no warning; `git status --short public/maps/` empty.

Do not run `scaffold` or `mdt:report` here: they would write cards and a report for a season this branch does not ship.

- [ ] **Step 7: The suite with a real preview declared**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected, and known in advance:
- the two `'MIDNIGHT · SEASON 2'` / `'MIDNIGHT · SAISON 2'` assertions in `src/routes/Home.test.tsx` fail — with two seasons the eyebrow is a menu, which is the point; #64 changes that pin when it declares the real preview;
- `src/lib/data.test.ts:31`, in "Pool index", fails on `thraegars-stand`: it expects every `dungeonList` row's `totalCount` to be above 0, and a dungeon MDT has not populated carries 0 (`scripts/season-index.mjs:49` copies it). #64 relaxes it for a dungeon with no enemies.

Record every other failure with its test name and message, and report it to Damien rather than fixing it here: a test that cannot hold an empty dungeon or a second season is either a bug in this branch (then it goes back to the task that owns it) or a pin for #64 to move.

- [ ] **Step 8: The preview, in the browser**

The dev server picks up the regenerated files; reload. Check, in English then in French:
- home: a menu in the eyebrow's place, one `Midnight` group holding `Midnight · Season 2` and `Midnight · Season 3 — preview` (`Midnight · Saison 3 — aperçu`); closed, it reads like the eyebrow;
- pick Season 3: the address becomes `#/?season=midnight-3`; the note reads `Midnight · Season 3 — preview, not live yet · mobs, positions and routes may change before release`; two cards — Thraegar's Stand shows `Data coming` (`Données à venir`) and `Map coming`, The Underrot its counts and `Map coming`; the intro says 2 dungeons;
- Thraegar's Stand: the banner reads `Midnight · Season 3 — preview, not live yet · MDT dev data 6.4.0-alpha1 · routes target MDT’s development version`; the overview and the codex say `MDT’s development version has no mobs for this dungeon yet.`; the codex has no `TRASH` heading; the map shows `Map coming`; "←" leads to `#/?season=midnight-3`;
- The Underrot: `Map coming` under its blips; the codex lists its mobs; the route tab opens and its pull list works;
- search: type the `id` of the first enemy in `src/data/generated/the-underrot.json`; the hit carries the tag `Midnight S3 · preview` (`Midnight S3 · aperçu`);
- `#/tips?season=midnight-3`: a menu above the title, on Season 3; the preview note; `No tips have been written for this season yet.`; "←" leads to `#/?season=midnight-3`;
- pick Season 2 back: the address loses `?season=` and the page is Step 2's;
- the browser console holds no error beyond the failed loads of the two missing maps and of The Underrot's portraits (`fetch:assets` is not run in this simulation, so `public/portraits/` has none of its `displayId`s).

Stop the dev server with `preview_stop`.

- [ ] **Step 9: Restore the tree to `HEAD`**

In `scripts/config.mjs`, remove the `midnight-3` entry added in Step 5 and set `PREVIEW_SEASON` back to `null`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; node -e "require('fs').unlinkSync('C:/Users/damien/claude_perso/keystone-codex/src/data/generated/thraegars-stand.json')"`

Run: `export PATH="/c/Program Files/nodejs:$PATH"; node -e "require('fs').unlinkSync('C:/Users/damien/claude_perso/keystone-codex/src/data/generated/the-underrot.json')"`

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run extract`
Expected: `8 dungeons extracted, 8 indexed, in src/data/generated`, `MDT 6.3.35 / Midnight`, no warning.

Run: `git status --short`
Expected: empty.

Run: `git diff --exit-code`
Expected: exit code 0. Re-extracting rather than checking the files out is deliberate: it proves the extraction itself returns to the committed bytes.

- [ ] **Step 10: Report to Damien**

The suite, type and build results; the e2e summary; what Steps 2 and 8 showed, with anything that differed; Step 7's failures beyond the known pin; the three parser warnings for #64; and that the tree is back at `HEAD`.

---

## Handoff, not tasks

On Damien's go-ahead only:

- Push `season-picker` and open its pull request against `main` once #67 has merged (until then, against `multi-season-design`), with `Closes #68` in the body — this repository squash-merges, so a `Closes` in a branch commit would not close the issue.
- #64's checklist already holds the preview end-to-end scenario, the `'MIDNIGHT · SEASON 2'` pin, the `CC_ORDER` entry for `Control Undead`, the `POI_TYPES` entry for `tuSkip`, and checking what `fetch:assets` does with a spell or a creature only the PTR has. Add to it:
  - the preview end-to-end scenario also opens Thraegar's Stand and asserts the overview's "no mobs yet" sentence — the automated coverage `HighlightsPage`'s empty case lacks here, since that page reads its lookup itself;
  - relaxing `src/lib/data.test.ts:31` for a dungeon with no enemies;
  - `mdt:report` takes its title, its `<from>-to-<to>` file name and its "both report MDT X" warning from `mdt.json`, which describes the current season: a refresh where only the preview's checkout moved is named after Season 2's version. Name the preview's version in the report once a preview is declared;
  - any other failure Task 13's Step 7 reported.

Deployment stays manual (`Actions → Deploy → Run workflow`), and nothing in this plan triggers it.
