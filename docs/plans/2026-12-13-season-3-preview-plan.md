# Publish Midnight Season 3 as a preview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Midnight Season 3 goes on the site as a preview read from MDT's `ptr-12.2` branch, beside Season 2, which stays current: the menu offers it, its dungeons open with the preview banner, its new map points are drawn, and the footer cites both MDT versions.

**Architecture:** Task 1 teaches the scripts what a preview changes in their output — the report's name, title and warning (`mdt-report-md.mjs`), the extraction's line for an empty dungeon (`extractionLine`, `mdt-dungeon.mjs`), and `mdt.json`'s `preview` field (`previewRelease`, `season-index.mjs`) — all pure and tested without the data. Task 2 declares `midnight-3`, extracts it from the clone, teaches the parser the crowd control and map points it brings, and lands the data, with the tests that read it. Task 3 scaffolds the cards. Tasks 4 and 5 are the app: `PoiLayer` draws the new points, `SiteFooter` cites the preview. Task 6 is the documentation; Task 7 is the controller's browser check.

**Tech Stack:** Node ESM scripts (`scripts/*.mjs`), React 19 + TypeScript + Vite + Tailwind 4, Vitest 4 (`app` project, node and jsdom), Playwright 1.62.

**Spec:** [`docs/plans/2026-12-13-season-3-preview-design.md`](2026-12-13-season-3-preview-design.md). Read it first: this plan argues from it and does not repeat its reasons. It builds on #67 and #71 ([`2026-12-12-season-picker-plan.md`](2026-12-12-season-picker-plan.md)), both merged.

## Global Constraints

- Code, comments, commit messages and developer-facing errors in **English**. Every new code file starts with a two-line `// ABOUTME: ` header; a changed file whose `ABOUTME` stops being true gets it fixed in the same task.
- Commits: imperative subject, no `feat:`/`fix:` prefix, body says **why**. Every message ends with a `Co-Authored-By:` line naming the model that actually writes the commit, as the harness's attribution reminder gives it; the messages below show it as `Co-Authored-By: <model writing this commit> <noreply@anthropic.com>`, to be replaced by that name. Stage files **by name** (a directory path is a name; `git add -u` / `-A` / `.` are not). **Never** `--no-verify`, `--no-hooks`, `--no-pre-commit-hook`. State any git flag and why before using it. Never push.
- Commit identity: `git config user.name` in this checkout reads `Damien`; the identity is `Damien Goldenberg <damdam.gold@gmail.com>`. Write the message to a file in `$SCRATCH` with the Write tool, then commit with `git -c user.name="Damien Goldenberg" commit -F "$SCRATCH/<file>.txt"` (`-c` sets the name for that one command; `-F` reads the message from the file).
- **TDD, no mocks.** Tests read the real generated data and the real `content/`. Two built objects are allowed: a season list, through `withSeasonAs()` from `src/test/seasons.ts` or a list of real seasons; and a real object with one field overridden (a dungeon, the MDT release), as `DungeonMap.test.tsx` already does. Watch every new test fail before making it pass; where a step says a test passes on its first run, it says why, and that is the only exception.
- Component tests: `// @vitest-environment jsdom` pragma, their own `afterEach(cleanup)`, mount through `renderEn` / `renderFr` from `src/test/render.tsx`.
- i18n: every key goes into both `src/lib/i18n/en.ts` and `fr.ts` in the same task — `npm run typecheck` fails otherwise. **No game term is typed into a dictionary**: season names come from the season data through the `season.option` / `season.preview` templates; spell names come from `spells.json`. Do not write a test that checks the key sets match: `tsc` already does.
- **Season 2 must not change**, in its data or on screen, except where the spec says: with two seasons the home page's eyebrow becomes the menu (shipped in #71), and the footer names the season beside each version.
- **The preview source:** `MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2`, a clone of `ptr-12.2` at commit `c5c9ceb`, whose `MythicDungeonTools.toc` reads `## Version: 6.4.0-alpha1`. Never pull, check out or edit anything in it during this plan.
- **Data runs:** Task 1 runs `npm run extract` once, without `MDT_PREVIEW_PATH`. Task 2 runs `npm run extract` twice, then `npm run build:maps`, `npm run fetch:assets` and `npm run mdt:report` once each; `extract` and `build:maps` read the clone, so they run with `MDT_PREVIEW_PATH` set as above, and the other two read only the repository. Task 3 runs `npm run scaffold` once. Run no `npm run data`, no `FORCE=1` anything, and no `mdt:report --apply` or `--force`.
- Shell, on this machine: prefix node, npm and npx with `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied — delete an untracked file with `node -e "require('fs').unlinkSync('<path>')"`. Edit code with the Edit/Write tools, never with inline `sed` or `node -e`. One action per Bash call, no `cd` inside a compound command.
- Run one test file with `npx vitest run <path>`; the whole suite with `npm test`; types with `npm run typecheck`; one end-to-end spec with `npx playwright test e2e/<name>.spec.ts`, the whole end-to-end suite with `npm run test:e2e`. Playwright starts its own relay (port 8787) and build (port 4173): both ports must be free, and it reuses nothing already on them.
- "Output pristine" means no line beyond the known non-pristine lines `.claude/skills/testing/SKILL.md` lists. A stray line it does not list is reported to the controller with its exact text — never silenced, and never chased outside the task at hand. Vite's chunk-size warning on `npm run build` is expected (#69).
- `$SCRATCH` stands for the scratchpad directory the implementing session's environment names (always an absolute Windows path; never `/tmp`). Scratch files go there, never into the repository.
- Work happens on branch `season-3-preview`, cut from `main` at `ee21bc3`. It already holds the design and this plan.

---

## File map

| File | Responsibility |
| --- | --- |
| `scripts/mdt-report-md.mjs` | New `reportVersions`, `describeVersions`, `staleBaseWarning`; `reportFileName` and `renderReport` take the preview's versions. |
| `scripts/mdt-report.mjs` | Reads both versions through those functions. |
| `scripts/mdt-dungeon.mjs` | New `extractionLine`; `CC_ORDER` gains two names; `POI_TYPES` gains four types; new `POI_SPELLS`, applied by `normalisePois`. |
| `scripts/season-index.mjs` | New `previewRelease`. |
| `scripts/extract-mdt.mjs` | Prints `extractionLine`; writes `mdt.json`'s `preview`. |
| `scripts/config.mjs` | `midnight-3`; `PREVIEW_SEASON = 'midnight-3'`. |
| `src/data/generated/*`, `public/{icons,portraits,maps}/*`, `docs/mdt-updates/*` (generated) | Season 3's data, labels, maps and report. |
| `content/<eight Season 3 slugs>/` (scaffolded) | 156 mob stubs and 8 `_dungeon.md`. |
| `src/lib/data.ts` | `mdtRelease.preview`. |
| `src/lib/types.ts` | `Poi.info`'s `texture` and `size` become optional. |
| `src/components/map/PoiLayer.tsx` | Graveyard, shortcut, Iron Star; `mapLink` not drawn. |
| `src/components/SiteFooter.tsx` | Cites the preview's version beside the release's. |
| `src/lib/i18n/en.ts`, `fr.ts` | `map.graveyard`, `map.shortcut`, `credits.mdtPreview`. |
| `e2e/seasons.spec.ts` (new) | The preview on real data, in the real build. |
| `README.md`, `.claude/skills/{mdt-update,mdt-pipeline,testing}/SKILL.md` | Documentation. |

The parser lands with the data in Task 2, not with Task 1's script changes: its tests read the extracted data (spec §7 and §9).

---

### Task 1: The report, the extraction log and `mdt.json` know a preview

**Files:**
- Modify: `scripts/mdt-report-md.mjs`, `scripts/mdt-report.mjs`, `scripts/mdt-dungeon.mjs` (add `extractionLine` only), `scripts/season-index.mjs`, `scripts/extract-mdt.mjs`
- Test: `scripts/mdt-report-md.test.mjs`, `scripts/mdt-dungeon.test.mjs`, `scripts/season-index.test.mjs`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `reportVersions(baseMeta, currentMeta) → { from: string|null, to: string|null, previewFrom: string, previewTo: string }` — `previewFrom`/`previewTo` are a version, `'unknown'` or `'none'`.
  - `describeVersions(versions, arrow = '→') → string`, `staleBaseWarning(versions, base) → string|null`, `reportFileName({ date, from, to, previewFrom?, previewTo? })`, `renderReport({ …, previewFrom?, previewTo? })`.
  - `extractionLine(dungeon, status: 'current'|'preview') → string`.
  - `previewRelease(seasons, currentId, previewId, byFile) → { version: string|null } | null`.
  - `src/data/generated/mdt.json` gains `"preview": { "version": … }` whenever a preview is declared (Task 2 is the first run that declares one).

- [ ] **Step 1: Write the failing report tests**

In `scripts/mdt-report-md.test.mjs`, change the import to:

```js
import {
  describeVersions,
  renderReport,
  reportFileName,
  reportVersions,
  staleBaseWarning,
  summariseFindings,
} from './mdt-report-md.mjs'
```

Add inside `describe('reportFileName', …)`, after its two tests:

```js
  it('names a refresh of the preview alone after the preview', () => {
    expect(
      reportFileName({ date: '2026-12-13', from: '6.3.35', to: '6.3.35', previewFrom: 'none', previewTo: '6.4.0-alpha1' }),
    ).toBe('2026-12-13-preview-none-to-6.4.0-alpha1.md')
  })

  it('names a release after the current season, even when the preview moved with it', () => {
    expect(
      reportFileName({ date: '2026-12-13', from: '6.3.35', to: '6.4.0', previewFrom: '6.4.0-alpha1', previewTo: 'none' }),
    ).toBe('2026-12-13-6.3.35-to-6.4.0.md')
  })
```

Add, after `describe('reportFileName', …)`:

```js
describe('reportVersions', () => {
  it('reads the preview as none on a side that has none', () => {
    expect(
      reportVersions(
        { version: '6.3.35', expansion: 'Midnight' },
        { version: '6.3.35', expansion: 'Midnight', preview: { version: '6.4.0-alpha1' } },
      ),
    ).toEqual({ from: '6.3.35', to: '6.3.35', previewFrom: 'none', previewTo: '6.4.0-alpha1' })
  })

  it('reads a preview whose version could not be read as unknown, not as none', () => {
    const versions = reportVersions(
      { version: '6.3.35', preview: { version: null } },
      { version: '6.3.35', preview: { version: '6.4.0-alpha2' } },
    )
    expect(versions.previewFrom).toBe('unknown')
  })
})

describe('staleBaseWarning', () => {
  const same = { from: '6.3.35', to: '6.3.35' }

  it('warns when neither the current season nor the preview moved', () => {
    expect(staleBaseWarning({ ...same, previewFrom: '6.4.0-alpha1', previewTo: '6.4.0-alpha1' }, 'HEAD')).toBe(
      '  ! HEAD and the working tree both report MDT 6.3.35 and preview 6.4.0-alpha1.\n' +
        '    Either nothing was updated, or HEAD is not a pre-update state.',
    )
  })

  it('keeps its wording when there is no preview', () => {
    expect(staleBaseWarning({ ...same, previewFrom: 'none', previewTo: 'none' }, 'HEAD')).toBe(
      '  ! HEAD and the working tree both report MDT 6.3.35.\n' +
        '    Either nothing was updated, or HEAD is not a pre-update state.',
    )
  })

  it('stays quiet when only the preview moved, which is an update', () => {
    expect(staleBaseWarning({ ...same, previewFrom: 'none', previewTo: '6.4.0-alpha1' }, 'HEAD')).toBeNull()
  })

  it('stays quiet when the current season moved', () => {
    expect(staleBaseWarning({ from: '6.3.35', to: '6.4.0', previewFrom: 'none', previewTo: 'none' }, 'HEAD')).toBeNull()
  })

  it('stays quiet when the base version is unknown, which cannot be judged', () => {
    expect(staleBaseWarning({ from: null, to: null, previewFrom: 'none', previewTo: 'none' }, 'HEAD')).toBeNull()
  })
})

describe('describeVersions', () => {
  it('names the preview’s versions when either side has a preview', () => {
    expect(describeVersions({ from: '6.3.35', to: '6.3.35', previewFrom: 'none', previewTo: '6.4.0-alpha1' })).toBe(
      'MDT 6.3.35 → 6.3.35, preview none → 6.4.0-alpha1',
    )
  })

  it('takes the arrow the console uses', () => {
    expect(describeVersions({ from: '6.2.2', to: '6.3.0', previewFrom: 'none', previewTo: 'none' }, '->')).toBe(
      'MDT 6.2.2 -> 6.3.0',
    )
  })
})
```

Add inside `describe('renderReport', …)`:

```js
  it('titles the report with the preview’s versions when either side has a preview', () => {
    const out = renderReport({ ...context, from: '6.3.35', to: '6.3.35', previewFrom: 'none', previewTo: '6.4.0-alpha1' })
    expect(out.split('\n')[0]).toBe('# MDT 6.3.35 → 6.3.35, preview none → 6.4.0-alpha1')
  })

  it('titles a report with no preview as it always has', () => {
    expect(renderReport(context).split('\n')[0]).toBe('# MDT 6.2.2 → 6.3.0')
  })
```

The last one passes before and after the change: it guards the no-preview title.

- [ ] **Step 2: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-report-md.test.mjs`
Expected: FAIL — the file cannot load, because `describeVersions`, `reportVersions` and `staleBaseWarning` are not exported.

- [ ] **Step 3: Implement them in `scripts/mdt-report-md.mjs`**

Replace the two `ABOUTME` lines with:

```js
// ABOUTME: Renders findings as the markdown report, names the file it lands in, and words the versions compared.
// ABOUTME: Pure: every rule that produced a finding lives elsewhere; this decides only names and wording.
```

Replace `export function reportFileName({ date, from, to }) { … }` with:

```js
/**
 * The versions a report compares: the current season's MDT on each side, and the preview's.
 *
 * A side with no preview reads `none` — a base from before the preview was declared, or a working
 * tree after it was promoted — so a preview's first extraction names itself `none-to-<version>`.
 * A preview whose `.toc` could not be read is `unknown`, as the current season's version is.
 */
export function reportVersions(baseMeta, currentMeta) {
  const previewOf = (meta) => (meta?.preview ? (meta.preview.version ?? 'unknown') : 'none')
  return {
    from: baseMeta?.version ?? null,
    to: currentMeta?.version ?? null,
    previewFrom: previewOf(baseMeta),
    previewTo: previewOf(currentMeta),
  }
}

/**
 * The versions in one line: `MDT 6.3.35 → 6.3.35, preview none → 6.4.0-alpha1`. The preview's half
 * appears only when either side has a preview, so a codex with none reads as it always did.
 */
export function describeVersions({ from, to, previewFrom = 'none', previewTo = 'none' }, arrow = '→') {
  const release = `MDT ${from ?? 'unknown'} ${arrow} ${to ?? 'unknown'}`
  if (previewFrom === 'none' && previewTo === 'none') return release
  return `${release}, preview ${previewFrom} ${arrow} ${previewTo}`
}

/**
 * The report's file name. A refresh of the preview alone is named after the preview's versions:
 * the current season's would read `6.3.35-to-6.3.35`, which names nothing that happened.
 */
export function reportFileName({ date, from, to, previewFrom = 'none', previewTo = 'none' }) {
  if (from === to && previewFrom !== previewTo) return `${date}-preview-${previewFrom}-to-${previewTo}.md`
  return `${date}-${from ?? 'unknown'}-to-${to ?? 'unknown'}.md`
}

/**
 * The warning that the base does not look like a pre-update state, or null.
 *
 * It fires only when neither the current season's MDT nor the preview's moved: a preview refresh
 * leaves the current version where it was, and that is an update. A base whose version is unknown
 * cannot be judged either way.
 */
export function staleBaseWarning({ from, to, previewFrom = 'none', previewTo = 'none' }, base) {
  if (!from || from !== to || previewFrom !== previewTo) return null
  const what = previewTo === 'none' ? `MDT ${to}` : `MDT ${to} and preview ${previewTo}`
  return (
    `  ! ${base} and the working tree both report ${what}.\n` +
    `    Either nothing was updated, or ${base} is not a pre-update state.`
  )
}
```

In `renderReport`, change the signature and the title line:

```js
export function renderReport({ findings, base, from, to, previewFrom, previewTo, date, releasesUrl }) {
  const out = [
    `# ${describeVersions({ from, to, previewFrom, previewTo })}`,
```

(the rest of the array is unchanged).

- [ ] **Step 4: Run them to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-report-md.test.mjs`
Expected: PASS, every test, the existing ones included.

- [ ] **Step 5: Wire them into `scripts/mdt-report.mjs`**

Change the import from `./mdt-report-md.mjs` to:

```js
import {
  describeVersions,
  renderReport,
  reportFileName,
  reportVersions,
  staleBaseWarning,
  summariseFindings,
} from './mdt-report-md.mjs'
```

Replace the block from `if (baseMeta.version && baseMeta.version === currentMeta.version) {` to its closing `}` with:

```js
  // Both MDTs the codex is read from: the release players have, and the preview's development branch.
  const versions = reportVersions(baseMeta, currentMeta)
  const warning = staleBaseWarning(versions, args.base)
  if (warning) console.warn(warning)
```

Replace `const name = reportFileName({ date, from: baseMeta.version, to: currentMeta.version })` with:

```js
  const name = reportFileName({ date, ...versions })
```

In the `renderReport({ … })` call, replace the two lines `from: baseMeta.version,` and `to: currentMeta.version,` with `...versions,`.

Replace ``console.log(`\nMDT ${baseMeta.version ?? 'unknown'} -> ${currentMeta.version ?? 'unknown'}`)`` with:

```js
  console.log(`\n${describeVersions(versions, '->')}`)
```

- [ ] **Step 6: Write the failing extraction-line tests**

In `scripts/mdt-dungeon.test.mjs`, add `extractionLine,` to the import from `./mdt-dungeon.mjs` (alphabetical: after `CC_ORDER,`).

Add, right after `describe('summarise', …)`:

```js
describe('extractionLine', () => {
  it('prints a populated dungeon’s force coverage', () => {
    expect(extractionLine(dungeon, 'current')).toMatch(
      /^Altar of Fangs +idx=164 +mobs= *\d+ clones= 157 packs= 46 boss=3 forces=963\/817 \(118%\)$/,
    )
  })

  it('prints a populated preview dungeon exactly as a current one', () => {
    expect(extractionLine(dungeon, 'preview')).toBe(extractionLine(dungeon, 'current'))
  })
})
```

Add inside `describe('A dungeon MDT has not populated yet', …)`, after its last test:

```js
  it('reads as no mobs yet in a preview, whose development data has a gap to wait out', () => {
    expect(extractionLine(empty, 'preview')).toMatch(/^Thraegar's Stand +idx=170 +no mobs yet$/)
  })

  it('reads as the shortfall it is in the current season, where it means a broken file', () => {
    expect(extractionLine(empty, 'current')).toMatch(/forces=0\/0 \(0%\) {2}<-- not enough forces$/)
  })
```

- [ ] **Step 7: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: FAIL — the file cannot load: `extractionLine` is not exported.

- [ ] **Step 8: Implement `extractionLine` in `scripts/mdt-dungeon.mjs`**

Append after `summarise`:

```js
/**
 * The line the extraction prints for one dungeon.
 *
 * The reachable force total must cover the required total, otherwise extraction missed something.
 * A preview dungeon MDT lists before populating it reads `no mobs yet`: its development data has a
 * gap to wait out, not a miss. An empty dungeon of the current season gets no such pass — there it
 * means an MDT format change or a broken file, and it reads as the shortfall it is.
 */
export function extractionLine(dungeon, status) {
  const head = `${dungeon.englishName.padEnd(22)} idx=${String(dungeon.mdtIndex).padEnd(4)} `
  if (dungeon.enemies.length === 0 && status === 'preview') return `${head}no mobs yet`
  const stats = summarise(dungeon)
  const coverage = dungeon.totalCount ? Math.round((stats.forces / dungeon.totalCount) * 100) : 0
  const flag = coverage < 100 ? '  <-- not enough forces' : ''
  return (
    `${head}mobs=${String(dungeon.enemies.length).padStart(3)} clones=${String(stats.clones).padStart(4)} ` +
    `packs=${String(stats.packs).padStart(3)} boss=${stats.bosses} ` +
    `forces=${stats.forces}/${dungeon.totalCount} (${coverage}%)${flag}`
  )
}
```

- [ ] **Step 9: Run them to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: PASS.

- [ ] **Step 10: Write the failing `previewRelease` tests**

In `scripts/season-index.test.mjs`, add `previewRelease,` to the import from `./season-index.mjs` (after `orderSeasons,`), and append:

```js
describe('previewRelease', () => {
  const [a, b, c] = files
  /** The real dungeons, with one of them extracted from a development version: only that field is ours. */
  const withDevBuild = (file) => new Map(byFile).set(file, { ...byFile.get(file), mdtVersion: '6.4.0-alpha1' })

  it('is null when no preview is declared', () => {
    expect(previewRelease([season('cur', 2, [a])], 'cur', null, byFile)).toBeNull()
  })

  it('names the version the preview’s own dungeons were extracted from', () => {
    const seasons = [season('cur', 2, [a]), season('next', 3, [b, c])]
    expect(previewRelease(seasons, 'cur', 'next', withDevBuild(b))).toEqual({ version: '6.4.0-alpha1' })
  })

  it('looks past a file the current season shares, which was read from the release', () => {
    const seasons = [season('cur', 2, [a]), season('next', 3, [a, b])]
    expect(previewRelease(seasons, 'cur', 'next', withDevBuild(b))).toEqual({ version: '6.4.0-alpha1' })
  })

  it('is null when every file of the preview is one the current season lists', () => {
    const seasons = [season('cur', 2, [a, b]), season('next', 3, [b])]
    expect(previewRelease(seasons, 'cur', 'next', byFile)).toBeNull()
  })
})
```

- [ ] **Step 11: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: FAIL — the file cannot load: `previewRelease` is not exported.

- [ ] **Step 12: Implement `previewRelease` in `scripts/season-index.mjs`**

Append after `extractedRows`:

```js
/**
 * The preview's MDT release, for `mdt.json`, or null when no preview is declared.
 *
 * Read from the preview's own dungeon files — their `mdtVersion` — rather than from the checkout,
 * so an extraction run without `MDT_PREVIEW_PATH`, which rebuilds the preview from its committed
 * files, keeps it. A file the current season also lists was read from `MDT_PATH` and says nothing
 * about the preview; a preview with no file of its own has no development version to name.
 *
 * `byFile` maps an MDT file name to its dungeon, extracted or read back, as `buildSeasonIndex`
 * takes it.
 */
export function previewRelease(seasons, currentId, previewId, byFile) {
  if (!previewId) return null
  const current = new Set(seasons.find((s) => s.id === currentId).dungeons)
  const own = seasons.find((s) => s.id === previewId).dungeons.find((file) => !current.has(file))
  return own === undefined ? null : { version: byFile.get(own).mdtVersion }
}
```

- [ ] **Step 13: Run them to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/season-index.test.mjs`
Expected: PASS.

- [ ] **Step 14: Wire `extractionLine` and `previewRelease` into `scripts/extract-mdt.mjs`**

Change the two imports:

```js
import { extractionLine, parseDungeon } from './mdt-dungeon.mjs'
```

```js
import {
  buildSeasonIndex,
  findOrphans,
  previewRelease,
  seasonSources,
  validateSeasons,
} from './season-index.mjs'
```

(`summarise` leaves the import: only `logDungeon` used it.)

Delete the whole `logDungeon` function and the doc comment above it — `extractionLine`'s comment carries what it said. In the loop, replace `logDungeon(dungeon)` with:

```js
      console.log(extractionLine(dungeon, id === PREVIEW_SEASON ? 'preview' : 'current'))
```

After `const { index, seasons } = buildSeasonIndex(SEASONS, CURRENT_SEASON, PREVIEW_SEASON, byFile)`, add:

```js
  const preview = previewRelease(SEASONS, CURRENT_SEASON, PREVIEW_SEASON, byFile)
```

Replace the `mdt.json` write and the two comment lines above it with:

```js
  // `version` is the current season's extraction: the release players have, which the site footer
  // cites first. A preview's development version sits apart under `preview`, read from its dungeon
  // files so that an extraction without MDT_PREVIEW_PATH keeps it.
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'mdt.json'),
    `${JSON.stringify({ version: versions.MDT_PATH, expansion: MDT_FOLDER, ...(preview && { preview }) }, null, 2)}\n`,
    'utf8',
  )
```

- [ ] **Step 15: Prove the wiring on the real chain, changing nothing**

No preview is declared yet, so an extraction must rewrite every file byte for byte.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run extract`
Expected: eight lines in the format above, every one at 100% or more with no `<-- not enough forces`; `8 dungeons extracted, 8 indexed`; `MDT 6.3.35 / Midnight`. The `unknown POI type … genericAssignablePOI` warnings it printed before still appear; nothing else is new.

Run: `git status --short src/data/generated/`
Expected: empty. If anything is listed, the installed MDT has moved since `6.3.35`: stop and report it to the controller, and restore nothing yourself.

- [ ] **Step 16: Run the whole suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

- [ ] **Step 17: Commit**

```bash
git add scripts/mdt-report-md.mjs scripts/mdt-report-md.test.mjs scripts/mdt-report.mjs scripts/mdt-dungeon.mjs scripts/mdt-dungeon.test.mjs scripts/season-index.mjs scripts/season-index.test.mjs scripts/extract-mdt.mjs
```

Message (`$SCRATCH/task-1-commit.txt`):

```
Teach the report, the extraction log and mdt.json about a preview

A preview moves with MDT's development branch while the release players
have stays put. The report would name such a refresh 6.3.35-to-6.3.35
and warn that nothing was updated; it now names it after the preview's
versions and warns only when neither MDT moved.

mdt.json records the preview's version beside the release's, read from
the preview's own dungeon files so that a run without MDT_PREVIEW_PATH
keeps it. The footer will cite both.

An empty dungeon reads "no mobs yet" only in a preview. In the current
season it means a broken file, and it reads as the shortfall it is,
as it did before #71.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 2: Season 3's data, and the parser it needs

**Files:**
- Create: `e2e/seasons.spec.ts`
- Modify: `scripts/config.mjs`, `scripts/mdt-dungeon.mjs` (`CC_ORDER`, `POI_TYPES`, `POI_SPELLS`, `normalisePois`), `src/lib/data.ts` (`mdtRelease`'s type and comment)
- Test: `scripts/mdt-dungeon.test.mjs`, `src/lib/data.test.ts`, `src/lib/search.test.ts`, `src/routes/Home.test.tsx`
- Generated: `src/data/generated/` (eight new `<slug>.json`; `dungeons.json`, `seasons.json`, `mdt.json`, `spells.json`, `npcs.json`), `public/icons/`, `public/portraits/`, `public/maps/` (four new `.webp` and `source-digests.json`), `docs/mdt-updates/<date>-preview-none-to-6.4.0-alpha1.md`

**Interfaces:**
- Consumes: Task 1's `extractionLine`, `previewRelease`, `reportVersions`, `reportFileName`.
- Produces:
  - `POI_SPELLS = { ironDocksIronStar: 167299 }`, exported from `scripts/mdt-dungeon.mjs`; an Iron Star POI's `info` is `{ spellId: 167299 }`, with no `texture` and no `size`.
  - `mdtRelease: { version: string; expansion: string; preview?: { version: string } }` from `src/lib/data.ts`.
  - The committed slugs, used by Tasks 4 and 5: `thraegars-stand`, `magisters-terrace`, `maisara-caverns`, `the-underrot`, `iron-docks`, `sanguine-depths`, `the-stonecore`, `uldaman-legacy-of-tyr`; season id `midnight-3`.

- [ ] **Step 1: Check the preconditions**

Run: `git status --short src/data/generated/`
Expected: empty (the one-way door in `.claude/skills/mdt-update/SKILL.md`).

Run: `git -C C:/Users/damien/claude_perso/mdt-ptr-12.2 rev-parse --short HEAD`
Expected: `c5c9ceb`.

Run: `grep -n "## Version" C:/Users/damien/claude_perso/mdt-ptr-12.2/MythicDungeonTools.toc`
Expected: `## Version: 6.4.0-alpha1`.

- [ ] **Step 2: Write the end-to-end spec**

Create `e2e/seasons.spec.ts`:

```ts
// ABOUTME: A preview season in the real build: picked from the home page's menu, announced on its dungeons.
// ABOUTME: Proves on Season 3's real data what the unit tests prove on a stand-in season list.

import fs from 'node:fs'
import { test, expect } from '@playwright/test'

/**
 * The development version Thraegar's Stand was extracted from, which its banner has to cite. Read
 * when the test needs it, not at import: a refresh of the preview moves it, and before Season 3's
 * data lands the file does not exist and the test has to fail on the page rather than on loading.
 */
const devVersion = (): string =>
  JSON.parse(fs.readFileSync('src/data/generated/thraegars-stand.json', 'utf8')).mdtVersion

test('the menu picks the preview, and the address keeps the pick', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Season' }).selectOption('midnight-3')

  await expect(page).toHaveURL(/#\/\?season=midnight-3$/)
  await expect(page.getByRole('note')).toContainText('Season 3 — preview, not live yet')
  await expect(page.locator('section[data-season="midnight-3"] a[href*="#/d/"]')).toHaveCount(8)
})

test('a dungeon MDT has not populated says so, and leads back to its season', async ({ page }) => {
  await page.goto('./#/?season=midnight-3')
  await page.locator('section[data-season="midnight-3"] a[href*="#/d/thraegars-stand"]').click()

  const banner = page.getByRole('note')
  await expect(banner).toContainText('preview, not live yet')
  await expect(banner).toContainText(`MDT dev data ${devVersion()}`)
  await expect(page.getByText('has no mobs for this dungeon yet')).toBeVisible()

  await page.getByRole('link', { name: '←' }).click()
  await expect(page).toHaveURL(/#\/\?season=midnight-3$/)
})
```

- [ ] **Step 3: Run it to verify it fails**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/seasons.spec.ts`
Expected: FAIL, both tests: the first times out waiting for the `Season` combobox (one season, so no menu); the second times out waiting for the Thraegar's Stand card.

- [ ] **Step 4: Declare the preview in `scripts/config.mjs`**

Append to `SEASONS`, after the `midnight-2` entry:

```js
  {
    // Patch 12.2, published as a preview from MDT's development branch. The files follow MDT's own
    // list, {170, 153, 154, 22, 41, 33, 171, 51} in Modules/DungeonSelect.lua.
    id: 'midnight-3',
    expansion: 'Midnight',
    number: 3,
    mdtFolder: 'Midnight',
    dungeons: [
      'ThraegarsStand',
      'MagistersTerrace',
      'MaisaraCaverns',
      'TheUnderrot',
      'IronDocks',
      'SanguineDepths',
      'TheStonecore',
      'UldamanLegacyOfTyr',
    ],
  },
```

Replace `export const PREVIEW_SEASON = null` with:

```js
export const PREVIEW_SEASON = 'midnight-3'
```

- [ ] **Step 5: Write the data tests**

In `scripts/mdt-dungeon.test.mjs`, add an import below the existing ones:

```js
import { readGeneratedDungeons } from './generated-dungeons.mjs'
```

and add `POI_SPELLS,` to the import from `./mdt-dungeon.mjs` (after `parseDungeon,`). Append:

```js
/**
 * What the parser wrote into src/data/generated/, every season's, read back. A crowd control or a
 * map point the parser does not know is kept with a warning nobody reads once the run is over;
 * these fail instead.
 */
describe('The committed data', () => {
  const committed = readGeneratedDungeons()

  it('lists only crowd control CC_ORDER knows, in its order', () => {
    for (const d of committed) {
      for (const enemy of d.enemies) {
        const positions = enemy.cc.map((cc) => CC_ORDER.indexOf(cc))
        expect(positions, `${d.slug}: ${enemy.name}`).not.toContain(-1)
        expect([...positions].sort((x, y) => x - y), `${d.slug}: ${enemy.name}`).toEqual(positions)
      }
    }
  })

  it('holds only POI types POI_TYPES knows, but for the one #55 tracks', () => {
    const types = new Set(committed.flatMap((d) => (d.pois ?? []).map((p) => p.type)))
    // `genericAssignablePOI` stays unknown until #55 decides how the codex shows it.
    types.delete('genericAssignablePOI')
    expect([...types].filter((t) => !POI_TYPES.includes(t))).toEqual([])
  })

  it('points Iron Docks’ three stars at the spell MDT shows in their tooltip', () => {
    const stars = committed.find((d) => d.slug === 'iron-docks').pois.filter((p) => p.type === 'ironDocksIronStar')
    expect(stars).toHaveLength(3)
    expect(stars.map((p) => p.info?.spellId)).toEqual([
      POI_SPELLS.ironDocksIronStar,
      POI_SPELLS.ironDocksIronStar,
      POI_SPELLS.ironDocksIronStar,
    ])
    expect(POI_SPELLS.ironDocksIronStar).toBe(167299)
  })
})
```

In `src/lib/data.test.ts`, add `import { currentSeason, seasonList } from './seasons'` below the existing imports, and append inside `describe('MDT provenance', …)`:

```ts
  it('names the preview’s development version, the one its own dungeons were extracted from', () => {
    const preview = seasonList.find((s) => s.status === 'preview')
    const release = new Set(currentSeason().dungeons)
    const versions = new Set(
      (preview?.dungeons ?? [])
        .filter((slug) => !release.has(slug))
        .map((slug) => getDungeon(slug)!.mdtVersion),
    )
    expect([...versions]).toEqual(mdtRelease.preview ? [mdtRelease.preview.version] : [])
  })
```

In `src/lib/data.ts`, change the `mdtRelease` declaration and the end of its comment:

```ts
/**
 * Which MDT release this data came out of.
 *
 * Written by `extract-mdt.mjs` on every run, and until now read only by `mdt-report.mjs`. A
 * reader has no other way to tell whether the map in front of them is a patch behind, so the
 * credit line in the interface says it — which also means it can never be stale by hand.
 *
 * `preview` is there while a preview season is declared: the development version its dungeons
 * were extracted from, which is not the release anyone plays.
 */
export const mdtRelease = mdtMeta as { version: string; expansion: string; preview?: { version: string } }
```

- [ ] **Step 6: Extract with today's parser**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2 npm run extract`
Expected:
- the eight Season 2 lines as in Task 1, unchanged;
- `Thraegar's Stand … no mobs yet` and `The Stonecore … no mobs yet`;
- six populated Season 3 lines — Magisters Terrace `forces=986/585`, Maisara Caverns `1645/607`, The Underrot `653/320`, Iron Docks `668/400`, Sanguine Depths `560/364`, Uldaman: Legacy of Tyr `700/575` — none flagged;
- warnings naming `Control Undead` and `Scare Beast` (`add them to CC_ORDER`), and `mapLink`, `tuSkip`, `graveyard`, `ironDocksIronStar` and `genericAssignablePOI` (`add it to POI_TYPES`);
- `16 dungeons extracted, 16 indexed`, `MDT 6.3.35 / Midnight`, `Preview: MDT 6.4.0-alpha1, from C:/Users/damien/claude_perso/mdt-ptr-12.2`.

Run: `git status --short src/data/generated/`
Expected: modified `dungeons.json`, `mdt.json`, `seasons.json`; eight untracked Season 3 files; no Season 2 `<slug>.json`.

- [ ] **Step 7: Run the data tests to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: FAIL, the three `The committed data` tests:
- crowd control: `the-underrot: Reanimated Guardian` (or another Underrot or Uldaman mob) carries a `-1`;
- POI types: `["graveyard", "ironDocksIronStar", "mapLink", "tuSkip"]` in some order, not `[]`;
- stars: `[undefined, undefined, undefined]`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/data.test.ts -t "development version"`
Expected: PASS, on its first run: Task 1 already writes `preview`. This test is the production-path check of Task 1's unit-tested `previewRelease`, and it fails whenever `mdt.json` and the dungeon files disagree. (The rest of the suite waits for Step 12: the labels are not fetched yet.)

- [ ] **Step 8: Teach the parser in `scripts/mdt-dungeon.mjs`**

Replace `CC_ORDER`:

```js
/** The crowd control MDT lists in `characteristics`, in the codex display order. */
export const CC_ORDER = [
  'Stun', 'Incapacitate', 'Silence', 'Fear', 'Root', 'Slow', 'Knock', 'Grip',
  'Disorient', 'Polymorph', 'Sap', 'Banish', 'Imprison', 'Hibernate', 'Scare Beast', 'Repentance',
  'Shackle Undead', 'Control Undead', 'Mind Control', 'Sleep Walk', 'Mind Soothe', 'Taunt',
]
```

Replace `POI_TYPES` and its comment:

```js
/**
 * The POI types the codex knows. Every POI is kept as MDT wrote it; which types the map draws,
 * and how, is `PoiLayer`'s call. An unfamiliar type is kept too, and reported.
 */
export const POI_TYPES = ['genericItem', 'dungeonEntrance', 'graveyard', 'tuSkip', 'ironDocksIronStar', 'mapLink']

/**
 * The spell a POI type stands for, where MDT names it only in its own code. An Iron Star's tooltip
 * is drawn by `MDTTooltip:SetSpellByID(167299)` in MDT's `Modules/Pointsofinterest.lua`; the
 * dungeon file says nothing of it. Written as the POI's `info.spellId`, the field a `genericItem`
 * carries, so `collectSpellIds` fetches its label and the map draws it as it draws an item.
 */
export const POI_SPELLS = { ironDocksIronStar: 167299 }
```

In `normalisePois`, replace `return { ...poi, type, sublevel }` with:

```js
      const spellId = POI_SPELLS[type]
      return { ...poi, type, ...(spellId && { info: { spellId } }), sublevel }
```

- [ ] **Step 9: Extract again, and run the data tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2 npm run extract`
Expected: the same lines as Step 6; the only warnings left are `unknown POI type, add it to POI_TYPES: genericAssignablePOI`.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run scripts/mdt-dungeon.test.mjs`
Expected: PASS.

Run: `git status --short src/data/generated/`
Expected: as in Step 6 — still no Season 2 `<slug>.json` — and `the-underrot.json`, `uldaman-legacy-of-tyr.json` and `iron-docks.json` now hold the reordered crowd control and the stars' `info`.

- [ ] **Step 10: Build the maps**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; MDT_PREVIEW_PATH=C:/Users/damien/claude_perso/mdt-ptr-12.2 npm run build:maps`
Expected: Magisters Terrace, Maisara Caverns, Sanguine Depths and Uldaman: Legacy of Tyr rebuilt; Thraegar's Stand, The Underrot, Iron Docks and The Stonecore skipped with a warning (no tiles: the app shows "Map coming"); every Season 2 map `unchanged`.

Run: `git status --short public/maps/`
Expected: `source-digests.json` modified; `magisters-terrace.webp`, `maisara-caverns.webp`, `sanguine-depths.webp`, `uldaman-legacy-of-tyr.webp` untracked; nothing else.

- [ ] **Step 11: Fetch the labels, icons and portraits**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run fetch:assets`
Expected: a few hundred spells and creatures to fetch (the spike fetched 455 and 156), and the `Unresolved spells` line naming `1300666` alone. A newly unresolved id is reported to the controller with the run's exact line.

Run: `git status --short public/icons/ public/portraits/ src/data/generated/spells.json src/data/generated/npcs.json`
Expected: `spells.json` and `npcs.json` modified; new files only under `public/icons/` and `public/portraits/`, none modified.

- [ ] **Step 12: Run the suite, and see the six failures #71 predicted**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: exactly these six failures, and no other:
- `src/routes/Home.test.tsx`: `announces which season it covers`, `offers the language switcher and flips the whole chrome`;
- `src/lib/data.test.ts`: `exposes the season's dungeons`;
- `src/lib/search.test.ts`: `sorts the dungeon you are in first, within a tier`, `ranks a current dungeon before an archived one at equal tier`, `ranks a current dungeon before a preview one at equal tier`.

Any other failure is reported to the controller with its output before going on.

- [ ] **Step 13: Adapt the six**

They pinned the state with one season; the spec (§7) says what each asserts now. Each change below was run on Season 3's data before this plan was written, and all three files passed.

`src/routes/Home.test.tsx` — with two seasons the eyebrow is the menu, closed on the current season. In `announces which season it covers`, replace `expect(screen.getByText('MIDNIGHT · SEASON 2')).toBeDefined()` with:

```tsx
    expect(screen.getByRole('option', { name: 'Midnight · Season 2', selected: true })).toBeDefined()
```

In `offers the language switcher and flips the whole chrome`, replace `expect(screen.getByText('MIDNIGHT · SAISON 2')).toBeDefined()` with:

```tsx
    expect(screen.getByRole('option', { name: 'Midnight · Saison 2', selected: true })).toBeDefined()
```

`src/lib/data.test.ts` — add `seasonOf` to the import from `./seasons` written in Step 5 (`import { currentSeason, seasonList, seasonOf } from './seasons'`), and in `exposes the season's dungeons` replace `expect(d.totalCount).toBeGreaterThan(0)` with:

```ts
      // A preview dungeon MDT lists before populating it has no forces yet; any other must.
      if (seasonOf(d.slug)?.status !== 'preview') expect(d.totalCount, d.slug).toBeGreaterThan(0)
```

`src/lib/search.test.ts` — below `import { withSeasonAs } from '../test/seasons'`, add:

```ts
import { currentSeason } from './seasons'

/**
 * The current season's last dungeon, whatever it happens to be. Taken from the season rather than
 * from the end of `dungeonList`, which the preview's dungeons now close.
 */
const lastCurrent = () => currentSeason().dungeons[currentSeason().dungeons.length - 1]
```

and in the three tests named in Step 12, replace `const later = dungeonList[dungeonList.length - 1].slug` with `const later = lastCurrent()`.

- [ ] **Step 14: Run the whole suite, the types and the build**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run build`
Expected: success; the main chunk near 2,526 kB (gzip near 660 kB) with Vite's chunk-size warning.

- [ ] **Step 15: Run the end-to-end spec, then the whole end-to-end suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/seasons.spec.ts`
Expected: PASS, both tests.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run test:e2e`
Expected: PASS, every spec.

- [ ] **Step 16: Write the report**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run mdt:report`
Expected:
- no `both report MDT` warning;
- the file `docs/mdt-updates/<today>-preview-none-to-6.4.0-alpha1.md`, whose first line is `# MDT 6.3.35 → 6.3.35, preview none → 6.4.0-alpha1`;
- each of the eight Season 3 dungeons at severity 4 (`is a new dungeon: no card exists for any of its mobs`).

- [ ] **Step 17: Commit**

Stage by name — the directories hold only what this task's runs added, as Steps 9 to 11 checked:

```bash
git add e2e/seasons.spec.ts scripts/config.mjs scripts/mdt-dungeon.mjs scripts/mdt-dungeon.test.mjs src/lib/data.ts src/lib/data.test.ts src/lib/search.test.ts src/routes/Home.test.tsx src/data/generated/ public/icons/ public/portraits/ public/maps/ docs/mdt-updates/
```

Run: `git status --short`
Expected: nothing left unstaged or untracked.

Message (`$SCRATCH/task-2-commit.txt`):

```
Extract Midnight Season 3 as a preview, from MDT's ptr-12.2

The 12.2 PTR is open and MDT carries the Season 3 pool on ptr-12.2
(6.4.0-alpha1). Publishing it as a preview lets a reader open its
dungeons and plan routes on them now, under a banner that says the
data is not live; Season 2 stays current.

Season 3 brings crowd control and map points no earlier season had.
Control Undead and Scare Beast join CC_ORDER, or every extraction
warns and lists them after Taunt. graveyard, tuSkip, ironDocksIronStar
and mapLink join POI_TYPES, and POI_SPELLS gives Iron Docks' stars the
spell MDT's own tooltip shows (167299), so they are drawn like items.

Thraegar's Stand and The Stonecore have no mobs yet on the branch, and
The Underrot, Iron Docks and The Stonecore no tiles: they read "Data
coming" and "Map coming", as #71 built them to.

Six tests pinned the one-season state; they now take the current
season's dungeon, or read the closed menu.

Part of #64.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 3: Scaffold Season 3's cards

**Files:**
- Create (scaffolded): `content/{thraegars-stand,magisters-terrace,maisara-caverns,the-underrot,iron-docks,sanguine-depths,the-stonecore,uldaman-legacy-of-tyr}/`

**Interfaces:**
- Consumes: Task 2's committed data.
- Produces: one stub per Season 3 mob and one `_dungeon.md` per Season 3 dungeon. Not one of them is written: cards are written at the release (spec, "The decision").

- [ ] **Step 1: Scaffold**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run scaffold`
Expected: 164 files created (156 mob stubs, 8 `_dungeon.md`), and every existing file kept.

Run: `git status --short content/`
Expected: the eight Season 3 directories untracked, nothing modified.

- [ ] **Step 2: Run the suite**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine. (No new test: `npm run scaffold` is covered by its own tests, and the content tests already parse every card under `content/`.)

- [ ] **Step 3: Commit**

```bash
git add content/thraegars-stand/ content/magisters-terrace/ content/maisara-caverns/ content/the-underrot/ content/iron-docks/ content/sanguine-depths/ content/the-stonecore/ content/uldaman-legacy-of-tyr/
```

Message (`$SCRATCH/task-3-commit.txt`):

```
Scaffold Season 3's cards

One stub per mob and a _dungeon.md per dungeon, so the codex lists
every Season 3 mob and the home page counts them. None is written:
on ptr-12.2 the reworked dungeons still place their mobs where they
stood before, so the cards are written from the release's data.

Part of #64.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 4: Draw the map points Season 3 brings

**Files:**
- Modify: `src/components/map/PoiLayer.tsx`, `src/lib/types.ts` (`Poi.info`), `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/components/map/PoiLayer.test.tsx`

**Interfaces:**
- Consumes: Task 2's data — `iron-docks` (one `graveyard`, three `ironDocksIronStar` with `info.spellId` 167299), `the-underrot` (one `tuSkip`), `uldaman-legacy-of-tyr` (one `graveyard`), `magisters-terrace` (one `mapLink` beside an entrance and a `genericItem`), `maisara-caverns` (`genericAssignablePOI`s).
- Produces: `map.graveyard`, `map.shortcut` keys.

- [ ] **Step 1: Write the failing tests**

In `src/components/map/PoiLayer.test.tsx`, add `iconUrl` to the import from `../../lib/data` (`import { getLookup, getSpell, iconUrl } from '../../lib/data'`), and append:

```tsx
/** The real points of one dungeon of each kind. */
const poisOf = (slug: string) => getLookup(slug)!.dungeon.pois
const firstOf = (slug: string, type: string) => poisOf(slug).find((p) => p.type === type)!

/** The glyph and the name a lone marker is drawn with. */
const drawn = (container: HTMLElement) => ({
  glyph: container.querySelector('text')?.textContent,
  name: container.querySelector('title')!.textContent,
})

describe('PoiLayer, on the points Season 3 brings', () => {
  it('draws a graveyard as a cross, named in English', () => {
    const { container } = renderEn(<PoiLayer pois={[firstOf('iron-docks', 'graveyard')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '✝', name: 'Graveyard' })
  })

  it('names a graveyard in French for a French reader', () => {
    const { container } = renderFr(<PoiLayer pois={[firstOf('uldaman-legacy-of-tyr', 'graveyard')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '✝', name: 'Cimetière' })
  })

  it('draws a shortcut as a chevron, in both languages', () => {
    const tuSkip = firstOf('the-underrot', 'tuSkip')
    const en = renderEn(<PoiLayer pois={[tuSkip]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(en.container)).toEqual({ glyph: '»', name: 'Shortcut' })
    cleanup()
    const fr = renderFr(<PoiLayer pois={[tuSkip]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(fr.container)).toEqual({ glyph: '»', name: 'Raccourci' })
  })

  it('draws an Iron Star with the icon and name of the spell it launches', () => {
    const star = firstOf('iron-docks', 'ironDocksIronStar')
    const spell = getSpell(star.info!.spellId, 'en')!
    const { container } = renderEn(<PoiLayer pois={[star]} onHover={() => {}} />, { wrapper: svg })
    expect(container.querySelector('image')!.getAttribute('href')).toBe(iconUrl(spell.icon))
    expect(container.querySelector('title')!.textContent).toBe(spell.name)
  })

  it('leaves out the door to another floor, and keeps every other marker at its own index', () => {
    const pois = poisOf('magisters-terrace')
    const door = pois.findIndex((p) => p.type === 'mapLink')
    expect(door).toBeGreaterThanOrEqual(0) // otherwise this proves nothing
    renderEn(<PoiLayer pois={pois} onHover={() => {}} />, { wrapper: svg })
    expect(screen.getAllByTestId(/^poi-/)).toHaveLength(pois.length - 1)
    expect(screen.queryByTestId(`poi-${door}`)).toBeNull()
    pois.forEach((p, i) => {
      if (i !== door) expect(screen.getByTestId(`poi-${i}`)).toBeDefined()
    })
  })

  it('still draws a type it does not know as a question mark', () => {
    const { container } = renderEn(<PoiLayer pois={[firstOf('maisara-caverns', 'genericAssignablePOI')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container).glyph).toBe('?')
  })
})

describe('PoiTooltip, on the points Season 3 brings', () => {
  it('names a graveyard alone, with no item line', () => {
    renderEn(<PoiTooltip poi={firstOf('iron-docks', 'graveyard')} />)
    expect(screen.getByText('Graveyard')).toBeTruthy()
    expect(screen.queryByText('usable item')).toBeNull()
  })

  it('names a shortcut alone, in French for a French reader', () => {
    renderFr(<PoiTooltip poi={firstOf('the-underrot', 'tuSkip')} />)
    expect(screen.getByText('Raccourci')).toBeTruthy()
    expect(screen.queryByText('objet utilisable')).toBeNull()
  })

  it('gives an Iron Star its spell’s name and description, as an item', () => {
    const star = firstOf('iron-docks', 'ironDocksIronStar')
    const spell = getSpell(star.info!.spellId, 'en')!
    renderEn(<PoiTooltip poi={star} />)
    expect(screen.getByText(spell.name)).toBeTruthy()
    expect(screen.getByText(spell.description!)).toBeTruthy()
    expect(screen.getByText('usable item')).toBeTruthy()
  })
})
```

The Iron Star tests and the question-mark test pass on their first run: Task 2's data gives a star the `info.spellId` the item code already draws, which is the spec's point; they guard that row of its table. The graveyard, shortcut and door tests fail today.

- [ ] **Step 2: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/map/PoiLayer.test.tsx`
Expected: FAIL — the graveyard and shortcut markers are drawn `?` and named `usable item`; the door is drawn; the two tooltips show `usable item`.

- [ ] **Step 3: Add the interface words**

In `src/lib/i18n/en.ts`, after `'map.dungeonEntrance': 'Dungeon entrance',`:

```ts
  'map.graveyard': 'Graveyard',
  'map.shortcut': 'Shortcut',
```

In `src/lib/i18n/fr.ts`, after `'map.dungeonEntrance': 'Entrée du donjon',`:

```ts
  'map.graveyard': 'Cimetière',
  'map.shortcut': 'Raccourci',
```

- [ ] **Step 4: Loosen `Poi.info` in `src/lib/types.ts`**

Replace the two lines

```ts
  /** Items only: `texture` is a Blizzard file id, useless to us; `spellId` is not. */
  info?: { texture: number; spellId: number; size: number }
```

with:

```ts
  /**
   * The spell a point stands for: an item's own, or the one `POI_SPELLS` gives a type MDT names
   * only in its code, such as Iron Docks' stars, which carry no `texture` and no `size`. `texture`
   * is a Blizzard file id, useless to us; `spellId` is not.
   */
  info?: { texture?: number; spellId: number; size?: number }
```

- [ ] **Step 5: Draw them in `src/components/map/PoiLayer.tsx`**

Replace the two `ABOUTME` lines with:

```tsx
// ABOUTME: The dungeon's points of interest — items, entrances, graveyards, shortcuts — drawn on the map.
// ABOUTME: Inside the transformed svg, like the blips: a point belongs to a place, not a screen.
```

Add `import type { TranslationKey } from '../../lib/i18n/en'` below the `useI18n` import, and below `radiusOf` add:

```tsx
/**
 * The points named by an interface word and drawn with a glyph, rather than by a spell. Any other
 * type is an item: its spell's icon and name when it points at one, `?` otherwise.
 */
const LANDMARKS: Record<string, { glyph: string; label: TranslationKey }> = {
  dungeonEntrance: { glyph: '⌂', label: 'map.dungeonEntrance' },
  graveyard: { glyph: '✝', label: 'map.graveyard' },
  tuSkip: { glyph: '»', label: 'map.shortcut' },
}

/**
 * MDT's door to another floor. The codex flattens a dungeon's floors (#19), so it would lead
 * nowhere: kept in the data, never drawn.
 */
const UNDRAWN = new Set(['mapLink'])
```

In `PoiLayer`, replace the body of `pois.map((poi, index) => { … })` up to the `return (` with:

```tsx
      {pois.map((poi, index) => {
        // Skipped rather than filtered out: `index` is the POI's place in the dungeon's list, which
        // `onHover` reports and DungeonMap reads the tooltip's POI back from.
        if (UNDRAWN.has(poi.type)) return null
        const { x, y } = toPixels(poi.x, poi.y)
        const r = radiusOf(poi)
        const landmark = LANDMARKS[poi.type]
        const spell = poi.info ? getSpell(poi.info.spellId, locale) : undefined
```

and inside the returned `<g>`, replace

```tsx
                {poi.type === 'dungeonEntrance' ? '⌂' : '?'}
```

with `{landmark?.glyph ?? '?'}`, and the `<title>` line with:

```tsx
            <title>{landmark ? t(landmark.label) : (spell?.name ?? t('map.item'))}</title>
```

In `PoiTooltip`, replace

```tsx
  const spell = poi.info ? getSpell(poi.info.spellId, locale) : undefined
  const title =
    poi.type === 'dungeonEntrance' ? t('map.dungeonEntrance') : (spell?.name ?? String(poi.info?.spellId ?? ''))
```

with:

```tsx
  const landmark = LANDMARKS[poi.type]
  const spell = poi.info ? getSpell(poi.info.spellId, locale) : undefined
  const title = landmark ? t(landmark.label) : (spell?.name ?? String(poi.info?.spellId ?? ''))
```

and replace the category-line comment and line

```tsx
      {/* Only an item gets a category line: an entrance's title already says "Dungeon
          entrance", and repeating it here would be the same text twice in one tooltip. */}
      {poi.type !== 'dungeonEntrance' && <div className="mt-0.5 text-xs text-ink-400">{t('map.item')}</div>}
```

with:

```tsx
      {/* Only an item gets a category line: a landmark's title already says what it is —
          "Dungeon entrance", "Graveyard" — and repeating it here would be the same text twice
          in one tooltip. */}
      {!landmark && <div className="mt-0.5 text-xs text-ink-400">{t('map.item')}</div>}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/map/PoiLayer.test.tsx src/components/map/DungeonMap.test.tsx`
Expected: PASS, both files.

- [ ] **Step 7: Run the whole suite and the types**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 8: Commit**

```bash
git add src/components/map/PoiLayer.tsx src/components/map/PoiLayer.test.tsx src/lib/types.ts src/lib/i18n/en.ts src/lib/i18n/fr.ts
```

Message (`$SCRATCH/task-4-commit.txt`):

```
Draw the graveyards, the shortcut and the Iron Stars Season 3 brings

MDT's development branch marks where a group respawns and where The
Underrot opens a shortcut; until now the map drew both as a "?" and
called them a usable item. They are landmarks, like the entrance: a
glyph, and an interface word in the reader's language.

Iron Docks' stars needed nothing here: the extraction gives them the
spell MDT's tooltip shows, and the item code draws it.

MDT's door to another floor stays in the data and off the map: the
codex flattens floors (#19), so it would lead nowhere. MDT's unlock
conditions are left out too; they exist in English only.

Part of #64.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 5: Credit the preview's MDT in the footer

**Files:**
- Modify: `src/components/SiteFooter.tsx`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`
- Test: `src/components/SiteFooter.test.tsx`

**Interfaces:**
- Consumes: `mdtRelease.preview` (Task 2); `currentSeason`, `seasonList` from `src/lib/seasons.ts`; the `season.option` and `season.preview` keys (#71).
- Produces: `SiteFooter({ release?, seasons? })` — both default to the real data; only tests pass them. Key `credits.mdtPreview`.

- [ ] **Step 1: Write the failing tests**

In `src/components/SiteFooter.test.tsx`, add below the existing imports:

```tsx
import { currentSeason, seasonList } from '../lib/seasons'
```

and append:

```tsx
describe('Crediting a preview', () => {
  const current = currentSeason()
  const preview = seasonList.find((s) => s.status === 'preview')!
  /** The codex with no preview: the real release and season, with the preview taken away. */
  const noPreview = { release: { ...mdtRelease, preview: undefined }, seasons: [current] }

  it('cites the release and the preview’s development version, each with its season', () => {
    const { container } = renderEn(<SiteFooter />)
    expect(container.textContent).toContain(
      `Mythic Dungeon Tools ${mdtRelease.version} (${current.expansion} · Season ${current.number}) and ` +
        `${mdtRelease.preview!.version} (${preview.expansion} · Season ${preview.number} — preview).`,
    )
  })

  it('cites both in French for a French reader', () => {
    const { container } = renderFr(<SiteFooter />)
    expect(container.textContent).toContain(
      `Mythic Dungeon Tools ${mdtRelease.version} (${current.expansion} · Saison ${current.number}) et ` +
        `${mdtRelease.preview!.version} (${preview.expansion} · Saison ${preview.number} — aperçu).`,
    )
  })

  it('cites the release alone when there is no preview, as it always has', () => {
    const { container } = renderEn(<SiteFooter {...noPreview} />)
    expect(container.textContent).toContain(`come from Mythic Dungeon Tools ${mdtRelease.version}.`)
    expect(container.textContent).not.toContain(mdtRelease.preview!.version)
  })

  it('cites the release alone in French too', () => {
    const { container } = renderFr(<SiteFooter {...noPreview} />)
    expect(container.textContent).toContain(`issues de Mythic Dungeon Tools ${mdtRelease.version}.`)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/SiteFooter.test.tsx`
Expected: FAIL — the two preview tests (the footer cites one version), and `npm run typecheck` would also refuse the `release` and `seasons` props. The two no-preview tests describe today's footer.

- [ ] **Step 3: Add the sentence**

In `src/lib/i18n/en.ts`, after `'credits.mdt': …,`:

```ts
  'credits.mdtPreview':
    'Mob data, packs, forces and maps come from Mythic Dungeon Tools {version} ({season}) and {previewVersion} ({preview}).',
```

In `src/lib/i18n/fr.ts`, after the `'credits.mdt'` entry:

```ts
  'credits.mdtPreview':
    'Données de mobs, packs, forces et cartes issues de Mythic Dungeon Tools {version} ({season}) et {previewVersion} ({preview}).',
```

- [ ] **Step 4: Cite both in `src/components/SiteFooter.tsx`**

Replace the two `ABOUTME` lines with:

```tsx
// ABOUTME: Who made what this app is built on, on screen rather than only in NOTICE.md.
// ABOUTME: The MDT releases are read from the generated data, so they cannot go stale by hand.
```

Replace the imports with:

```tsx
import { mdtRelease } from '../lib/data'
import { useI18n } from '../lib/i18n/context'
import { currentSeason, seasonList } from '../lib/seasons'
import type { Season } from '../lib/types'
```

Append to the component's doc comment, before its closing `*/`:

```tsx
 *
 * While a preview is published it cites two MDTs: the release players have, and the development
 * version the preview was read from, each named by its season in the menu's own words, so no game
 * term is typed into a dictionary. `release` and `seasons` are the real data everywhere but in
 * tests.
```

Replace the start of the component, down to and including the first `<p>`'s credit line, with:

```tsx
export default function SiteFooter({
  release = mdtRelease,
  seasons = seasonList,
}: {
  release?: typeof mdtRelease
  seasons?: Season[]
}) {
  const { t, locale } = useI18n()
  const guide = locale === 'en' ? 'CONTRIBUTING.md' : `CONTRIBUTING.${locale}.md`
  const current = currentSeason(seasons)
  const preview = seasons.find((s) => s.status === 'preview')
  const credit =
    preview && release.preview
      ? t('credits.mdtPreview', {
          version: release.version,
          season: t('season.option', { expansion: current.expansion, n: current.number }),
          previewVersion: release.preview.version,
          preview: t('season.preview', { expansion: preview.expansion, n: preview.number }),
        })
      : t('credits.mdt', { version: release.version })

  return (
    <footer className="mt-10 border-t border-ink-800 pt-4 text-xs leading-relaxed text-ink-600">
      <p>
        {credit} {t('credits.wowhead')}{' '}
```

(the rest of the component is unchanged).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/components/SiteFooter.test.tsx src/routes/Home.test.tsx`
Expected: PASS, both files.

- [ ] **Step 6: Run the whole suite and the types**

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm test`
Expected: PASS, output pristine.

Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add src/components/SiteFooter.tsx src/components/SiteFooter.test.tsx src/lib/i18n/en.ts src/lib/i18n/fr.ts
```

Message (`$SCRATCH/task-5-commit.txt`):

```
Credit the preview's MDT in the footer, beside the release's

The footer named one MDT version, the release's. With a preview the
codex is read from two, and a reader of a Season 3 page was told the
data came from 6.3.35, which knows nothing of Season 3. Each version
is now named by its season, in the menu's own words.

Part of #64.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 6: Document the preview

**Files:**
- Modify: `README.md`, `.claude/skills/mdt-update/SKILL.md`, `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md`

**Interfaces:**
- Consumes: everything above. Documents what is; claims nothing the tasks above did not build or measure.

Before editing, read each file's surrounding section, and match its voice: these documents explain why, in full sentences.

- [ ] **Step 1: `README.md`**

In the opening paragraph, replace its first three lines:

```md
Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —
**Midnight season 2**. Once the codex carries another season — the next one, published early as
a preview, or a past one, kept frozen — a menu picks which one the page shows. Every dungeon has
```

with:

```md
Codex and interactive map for World of Warcraft Mythic+ dungeons, led by the current season —
**Midnight season 2** — with **season 3** published early as a preview. A menu picks which season
the page shows; a past season, once there is one, stays in it, kept frozen. Every dungeon has
```

In `## Seasons`, after the list of the three statuses, add:

```md
While a preview is published, the footer cites both MDT versions the codex is read from — the
release's and the development branch's — each beside its season.
```

After `### Publishing a preview`'s last paragraph, add:

````md
### Refreshing a preview

MDT's development branch moves while the PTR is open. To follow it, update the clone
(`git -C "D:\src\MythicDungeonTools" pull`), commit any change under `src/data/generated/` first,
then run the chain and the report:

```bash
MDT_PREVIEW_PATH="D:\src\MythicDungeonTools" npm run data
npm run mdt:report
```

Commit the generated files, the maps, any new stubs and the report together, then deploy. The
`mdt-update` skill holds the checks for each step.
````

- [ ] **Step 2: `.claude/skills/mdt-update/SKILL.md`**

In step 3 of `## The procedure`, replace the verify line

```md
   → verify: every dungeon of the current season logs 100% force coverage, and the run prints no
   `unknown characteristics, add them to CC_ORDER: …` warning. If it does, add the named value
   to `CC_ORDER` in `scripts/mdt-dungeon.mjs` before continuing.
```

with:

```md
   → verify: every dungeon of the current season logs 100% force coverage, and the run prints no
   `unknown characteristics, add them to CC_ORDER: …` warning. If it does, add the named value
   to `CC_ORDER` in `scripts/mdt-dungeon.mjs` before continuing. A preview's dungeon may read
   `no mobs yet` instead of a coverage: MDT's development branch lists dungeons before populating
   them. An empty dungeon of the **current** season reads `forces=0/… (0%)  <-- not enough
   forces`, and that is a broken extraction. An `unknown POI type, add it to POI_TYPES: …`
   warning loses nothing — the POI is kept — but name the type in `POI_TYPES` once
   `src/components/map/PoiLayer.tsx` knows how to show it; `genericAssignablePOI` is the one
   known and left open (#55).
```

Add a section before `## Promoting a preview at release`:

```md
## Refreshing a preview

A preview is read from a clone of MDT's development branch, named by `MDT_PREVIEW_PATH`, and it
moves whenever that branch does. Refreshing it is the procedure above, with the clone in place of
the installed addon:

1. Update the clone (`git -C "$MDT_PREVIEW_PATH" pull`), then read `## Version:` from its
   `MythicDungeonTools.toc`.
2. `git status --short src/data/generated/`
   → verify: empty, as in step 2 above.
3. `MDT_PREVIEW_PATH=<clone> npm run data`
   → verify: as in step 3 above; the line `Preview: MDT <version>, from <clone>` closes the
   `extract` output, and `fetch:assets`' `Unresolved spells` line names nothing new.
4. `npm run mdt:report`
   → verify: the report is named `<date>-preview-<from>-to-<to>.md` and titled `MDT <release> →
   <release>, preview <from> → <to>`. **If the branch moved without changing its `## Version:`**,
   the report cannot tell: it warns that nothing was updated, and is named after the release's
   versions. The diff of `src/data/generated/` is then the judge of what moved.
5. Work the report as above. A preview's severity-4 findings can wait: its mobs may still move
   before the release, and its cards are written from the release's data.
6. `npm test && npm run typecheck`, then `npm run test:e2e`: `e2e/seasons.spec.ts` reads the
   preview.
7. Commit the generated files, the maps with `public/maps/source-digests.json`, any new stubs and
   the report in one commit, then deploy (`Actions → Deploy`).
```

- [ ] **Step 3: `.claude/skills/mdt-pipeline/SKILL.md`**

At the end of the `PREVIEW_SEASON` bullet in `### Configuration` (after its `**No tiles:**` sub-bullet), add a sub-bullet:

```md
  - **Its own MDT version:** `extract` writes `src/data/generated/mdt.json` with `version`, the
    current season's MDT, which the footer cites first, and, while a preview is declared,
    `preview.version`, read from the preview's own dungeon files (`previewRelease`,
    `season-index.mjs`, tested) so that a run without `MDT_PREVIEW_PATH` keeps it. The footer
    cites both, and `mdt:report` compares both: a refresh of the preview alone is named
    `<date>-preview-<from>-to-<to>.md` (`reportFileName`, `mdt-report-md.mjs`, tested).
```

After `### Writing extraction code`'s last paragraph, add:

```md
### Map points

`normalisePois` keeps every POI as MDT wrote it, flattened by floor. `POI_TYPES` lists the types
the codex knows — `genericItem`, `dungeonEntrance`, `graveyard`, `tuSkip`, `ironDocksIronStar`,
`mapLink` — and an unfamiliar one is kept and warned about, never dropped. Which of them the map
draws is the app's call, in `src/components/map/PoiLayer.tsx`: an item with its spell's icon, a
landmark (entrance, graveyard, shortcut) with a glyph and an interface word, and `mapLink`, MDT's
door to another floor, not at all, since the codex flattens floors (#19).

`POI_SPELLS` gives a type the spell MDT names only in its own code: `ironDocksIronStar` is spell
167299, from `MDTTooltip:SetSpellByID(167299)` in MDT's `Modules/Pointsofinterest.lua`. The
extraction writes it as the POI's `info.spellId`, so `collectSpellIds` fetches its label and the
map draws it like an item. Take a new entry's id from MDT's code, never from a guess.
```

- [ ] **Step 4: `.claude/skills/testing/SKILL.md`**

In the end-to-end row of the suites table (the line starting `| End-to-end |`), replace the text

```md
leaves that arithmetic unobservable there — plus one smoke test that only proves the harness loads the build |
```

with:

```md
leaves that arithmetic unobservable there; picking the preview from the home page's menu writing `?season=` into the address, with the preview's note and its eight dungeons; and a preview dungeon MDT has not populated carrying the banner with its development version, the no-mobs sentence, and a way back to its season — plus one smoke test that only proves the harness loads the build |
```

Replace

```md
not the kind of fake the Test Quality rules forbid; the end-to-end proofs on a real preview and a
real archive land with Season 3 (#64).
```

with:

```md
not the kind of fake the Test Quality rules forbid. The end-to-end proof on a real preview is
`e2e/seasons.spec.ts`, on Season 3; a real archive's lands when Season 3 is promoted (#64).
```

Replace

```md
`e2e/session.spec.ts`, `e2e/drawing.spec.ts`, `e2e/tips.spec.ts` and `e2e/smoke.spec.ts` run
under Playwright, not Vitest. `e2e/**` is
```

with:

```md
`e2e/drawing.spec.ts`, `e2e/rank.spec.ts`, `e2e/search.spec.ts`, `e2e/seasons.spec.ts`,
`e2e/session.spec.ts`, `e2e/share.spec.ts`, `e2e/smoke.spec.ts` and `e2e/tips.spec.ts` run
under Playwright, not Vitest. `e2e/**` is
```

- [ ] **Step 5: Check every claim against the tree**

Run: `grep -rn "seasons.spec\|POI_SPELLS\|previewRelease\|preview-none\|Refreshing a preview" README.md .claude/skills/`
Expected: each added mention, and every file, function and spec it names exists (`ls`, or `Grep` for the function).

Run: `ls e2e/`
Expected: the eight specs the testing skill now lists, and no other.

- [ ] **Step 6: Commit**

```bash
git add README.md .claude/skills/mdt-update/SKILL.md .claude/skills/mdt-pipeline/SKILL.md .claude/skills/testing/SKILL.md
```

Message (`$SCRATCH/task-6-commit.txt`):

```
Document how Season 3 is published as a preview and refreshed

The preview moves each time MDT's development branch does, and
refreshing it is the one step of this work that recurs. The procedure
and its limit — a branch that moves without changing its version
leaves the report unable to name the change — now sit in the mdt-update
skill, where an update already starts.

The pipeline skill names the map points the codex knows and where a
POI's spell comes from; the testing skill lists every end-to-end spec,
which it had stopped doing.

Part of #64.

Co-Authored-By: <model writing this commit> <noreply@anthropic.com>
```

---

### Task 7 (controller): Check it in the browser, in English and French

No commit unless a defect turns up, which goes back through a task's fix loop.

- [ ] **Step 1:** `preview_start` with `{ name: "keystone-codex" }`. On the home page: the menu reads "Midnight · Season 2"; the footer cites both versions with their seasons.
- [ ] **Step 2:** Pick Season 3: the address carries `?season=midnight-3`, the note shows, eight cards; Thraegar's Stand and The Stonecore read "Data coming"; The Underrot, Iron Docks and The Stonecore show "Map coming".
- [ ] **Step 3:** Iron Docks' route map: the graveyard `✝` and three stars with the spell's icon; hovering a star shows "Launch Forward", its description and "usable item"; the graveyard shows "Graveyard" alone. The Underrot: the `»` shortcut. Magisters Terrace: no marker where MDT puts its door to another floor.
- [ ] **Step 4:** Switch to French and repeat Steps 1 to 3's words: "Cimetière", "Raccourci", "Propulsion en avant", "objet utilisable", the footer's French sentence with "Saison 3 — aperçu".
- [ ] **Step 5:** `read_console_messages` with `onlyErrors`: nothing.
