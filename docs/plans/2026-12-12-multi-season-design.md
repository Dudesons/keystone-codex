# Several seasons at once — design

**Goal:** the codex carries more than one Mythic+ season. The current season leads everywhere; a
past season stays readable, frozen at its last extraction, instead of vanishing when the pool
changes.

**Why now:** Midnight Season 3 (patch 12.2) shares no dungeon with Season 2. Today changing season
means rewriting `SEASON_DUNGEONS` in `scripts/config.mjs`, after which Season 2's eight dungeons —
and every card written for them — drop out of the app. The written cards are the codex's only
hand-made asset; losing them from the site on the day the season turns is the problem this solves.

**Tracks:** Dudesons/keystone-codex#63. Season 3 itself is #64.

**Depends on:** #62, landed as #65 and #66 — Season 2's data on `main` is extracted from MDT 6.3.35,
and that is the state it freezes at.

## The decision: a season is a grouping over dungeons

A dungeon's **slug stays its identity**. A season is a list of dungeons; exactly one season is
current. A dungeon is **archived** when it belongs to no current season — so a dungeon that comes
back in a later season becomes current again with nothing else to do.

Everything in the app is already keyed by slug — URLs, `content/<slug>/`, maps, saved routes,
relay rooms — so a grouping breaks none of them.

Rejected:

- **Per-season snapshots** (`generated/<season>/<slug>.json`). Every path, URL and storage key
  would gain a season segment, for a benefit — two versions of one dungeon side by side — that no
  pool so far needs. Season 3 shares no dungeon with Season 2.
- **A plain swap** (edit the list, lose the old season). That is today's behaviour, and the
  reason for this work.

Season 1 is not added. Its data was never extracted here and nobody has written for it.

## 1. Configuration — `scripts/config.mjs`

`SEASON_DUNGEONS` and `MDT_EXPANSION` give way to:

```js
export const SEASONS = [
  {
    id: 'midnight-2',
    expansion: 'Midnight',
    number: 2,
    mdtFolder: 'Midnight',
    dungeons: [
      'AltarOfFangs', 'MurderRow', 'DenOfNalorakk', 'TheBlindingVale',
      'VoidscarArena', 'KingsRest', 'TempleOfSethraliss', 'RubyLifePools',
    ],
  },
]

export const CURRENT_SEASON = 'midnight-2'
```

- `SEASONS` is written oldest first; a new season is appended.
- `dungeons` holds MDT `.lua` file names, as `SEASON_DUNGEONS` does today.
- `expansion` is the expansion's English name, shown as written — as dungeon names are (#61). It
  is a game term, and the `i18n` skill's rule is that no game term is typed into a dictionary by
  hand; the dictionaries hold only the template around it (`{expansion} · Season {n}`).
- The `MDT_EXPANSION` environment variable survives as an override of the **current** season's
  `mdtFolder` only. `MDT_PATH` is unchanged.

Changing season becomes: append the new season, point `CURRENT_SEASON` at it, run `npm run data`.

## 2. Generated data — `src/data/generated/`

| File | Change |
| --- | --- |
| `<slug>.json` | Gains `mdtVersion`, the `.toc` version it was extracted from. Written only when the dungeon is extracted, so an archived dungeon keeps the version it froze at. |
| `dungeons.json` | Every dungeon any season lists, **once per slug**: the current season's first, in config order, then the archived seasons', most recent season first. Its row shape is unchanged, so every consumer keeps working. |
| `seasons.json` | **New.** `[{ id, expansion, number, current, dungeons: [slug…] }]` — current season first, then the others most recent first. |
| `mdt.json` | Unchanged: the version and folder of the last extraction, which is the current season's. |
| `spells.json`, `npcs.json` | Unchanged: one entry per id, covering every dungeon of every season. |

A dungeon that returns in a later season keeps one entry, carrying its newest data, and is listed
by both seasons.

## 3. The pipeline — `npm run data`

| Step | Covers |
| --- | --- |
| `extract` | Parses the **current** season's `.lua` files only. Archived seasons are re-read from their committed `<slug>.json`, never from MDT. |
| `build:maps` | Builds the **current** season's maps only, and carries every other slug's digest forward in `source-digests.json`. Today it rewrites that file with the listed dungeons alone, which would drop the archived ones and re-encode them the day they come back. An archived dungeon's tiles may no longer exist in the installed MDT; nothing may try to read them. |
| `mdt:report` | The **current** season only. |
| `scaffold` | The **current** season only. It never overwrites, so this only keeps it from creating stubs nobody will write. |
| `fetch:assets` | **Every** dungeon. `spells.json` and `npcs.json` are rebuilt whole; covering only the current season would drop the archived dungeons' labels. |

### Resolving an archived season

For each archived season, `extract` finds each listed `file` among the committed `<slug>.json` by
their `file` field (`scripts/mdt-dungeon.mjs:169`), and re-summarises it with the same `summarise`
the current season uses (`scripts/mdt-dungeon.mjs:183`). That works because `summarise` reads the
very object written to `<slug>.json` (`scripts/extract-mdt.mjs:55-58`) — which is also what lets an
archived season do without MDT entirely.

- **A listed file with no generated `<slug>.json` is an error**, naming the season and the file.
  An archived season cannot be re-extracted, so a missing file is a lost fact, not a gap to skip.
- **A generated `<slug>.json` that no season lists is a warning**, and the file is never deleted.

### The index, as a pure module

Building `dungeons.json` and `seasons.json` moves out of `extract-mdt.mjs`, which runs `main()` at
import and so cannot be tested, into a pure module, `scripts/season-index.mjs`. It refuses:

- a `CURRENT_SEASON` that names no season;
- two seasons sharing an `id`;
- a season listing the same file twice;
- **two slugs sharing an `mdtIndex`.** `slugForMdtIndex` (`src/lib/mdt/route.ts:56`) takes the
  first match, so a collision would silently import a route into the wrong dungeon. MDT's indices
  are unique today; the check costs one line.

## 4. What readers see

**Home (`src/routes/Home.tsx`)**

- The eyebrow, written out today as `'MIDNIGHT · SEASON 2'`, is derived from the current season
  through an i18n template. It renders exactly today's text: `Home.test.tsx` pins it and stays
  unchanged.
- The grid shows the current season, as today. `home.intro` counts the current season only.
- Below it, one section per archived season, most recent first, each **folded by default**
  (`<details>`), titled "Midnight · Season 2 — archived", holding the same cards. Folded keeps the
  page about what players are running, and keeps it from growing eight cards a season.
- A returning dungeon also appears in its old season's section. Both cards open the same page.

**An archived dungeon's page (`/d/<slug>`)**

- Everything works as before: map, codex, route editor, MDT import and export, sessions.
- A banner at the top reads "Midnight · Season 2 — archived · MDT data 6.3.35". The season is the
  most recent one the dungeon belonged to; the version is its own `mdtVersion`.
- The map legend's credit line (`DungeonMap.tsx:857`) cites the dungeon's own `mdtVersion` instead
  of `mdtRelease.version`. The site footer keeps citing the last extraction.

**Route import**

- `mdtError.notInPool` says the dungeon "is not in the season 2 pool". It becomes "is not a dungeon
  this codex covers".
- An archived dungeon's route imports as before: the dungeon is in `dungeonList`.

**Search (`src/lib/search.ts`)**

- The index covers every dungeon.
- The sort today is tier, then the dungeon of the open page, then name. A key goes in after the
  open page's dungeon: current season before archived.
- A hit in an archived dungeon carries its season's short label ("Midnight S2") beside the
  dungeon's name.

**Tips index (`/tips`, `src/lib/tipIndex.ts`)**

- Grouped by season, current first, archived seasons folded below as on the home page. Without
  this the page would be empty on Season 3's first day, before any card is written.

**Elsewhere**

- `index.html`'s title goes from "Keystone Codex — Midnight S2" to "Keystone Codex".
- Dungeon names stay English. Localising them is #61.

**Unchanged**

Slugs, URLs, `content/<slug>/`, `public/maps/`, relay rooms, and the `midnight-codex:` storage
prefix — named after one expansion, but renaming it would lose every reader's saved routes.

## 5. Testing

TDD throughout, on real data; the `testing` skill governs the details.

**Unit (node)**

- `scripts/season-index.mjs`: current season first; one entry per slug, including a dungeon two
  seasons list; each refusal in §3; the orphan warning captured and asserted, not left in the
  output.
- **Consistency against the committed files**: rebuilding the index from the committed
  `<slug>.json` reproduces the committed `dungeons.json` and `seasons.json` exactly.
- `src/lib/data.ts`: the season list, the current season, a slug's season.
- `src/lib/search.ts`: current season before archived at equal tier.
- `src/lib/tipIndex.ts`: grouping by season.

**Integration (jsdom)**

- `Home` on the real data: one season, so no folded section at all — the state on merge — and the
  eyebrow test unchanged.
- The folded section and the banner take a season and its dungeons as props. They are tested by
  passing the real Season 2 summaries, declared as an archived season.
- The map's credit line reads the dungeon's `mdtVersion`.

**The trade-off, stated:** until Season 3 exists there is no real archived season, so the archive
tests build their season object in the test. It is our own format — not an external input like
MDT's files or Wowhead's HTML, which is what the no-fakes rule guards — but the proof on real data,
end to end, only arrives with Season 3.

**End-to-end:** "unfold the archive, open an archived dungeon, see the banner" lands with Season 3
(#64), on the first real archived season.

## 6. Documentation

- `README.md` (lines 4, 11, 77): the pool, and how a season changes.
- `CLAUDE.md`: the "Nothing is hardcoded for one expansion" invariant, and a new one — **an
  archived season is never re-extracted.**
- `.claude/skills/mdt-pipeline/SKILL.md` (lines 41-42), and `.claude/skills/mdt-update/SKILL.md`,
  whose verification step expects "every one of the eight dungeons" (line 41): an MDT update now
  touches the current season only.
- `scripts/config.mjs`'s ABOUTME, and `relay/src/index.js:159`, whose comment measures room names
  at "the season's longest slug". The 128-character limit itself has ample room.

## 7. Rollout

1. **#62** — done, as #65 and #66.
2. **#63** — one PR, cut from `main`, with Season 2 as the only season. It is verified by:
   - `npm run extract` against the installed MDT 6.3.35 changing nothing but `mdtVersion` in each
     `<slug>.json`, and adding `seasons.json`;
   - `npm test`, `npm run typecheck` and `npm run test:e2e` green;
   - the site looking identical, but for the tab title and the `notInPool` message.
3. **#64, prepared on MDT's `ptr-12.2` branch.** A branch of ours, cut from `main` once #63 lands,
   with `MDT_PATH` pointing at a checkout of that branch. Its `.toc` reads `6.4.0-alpha1`, so every
   file extracted from it says where it came from. Work it allows now:
   - Season 3 in `SEASONS`, made current;
   - the six dungeons that have mobs on the branch, extracted;
   - #58 — the three maps that are Blizzard's own art;
   - #55 and the other POI types the branch introduces;
   - the crowd-control values the parser already meets there;
   - scaffolded cards, and the archive end-to-end scenario above.

   **That branch is neither merged nor deployed until it is re-extracted against a tagged MDT
   release.** On `ptr-12.2`, Thraegar's Stand and The Stonecore have no mobs, the dungeons brought
   back from older expansions carry positions imported from MDT_Legacy, from before their rework,
   and the draft PR (Nnoggie/MythicDungeonTools#800) says it is not tested in game yet. The re-run
   is the `mdt-update` skill's own procedure: `npm run mdt:report` against the PTR-extracted
   baseline lists exactly what moved between the PTR and the release, card by card.

## Out of scope

- Season 1.
- A separate archive page. One folded section per season is enough until there are many.
- Localised dungeon names (#61), multi-floor maps (#19), MDT's multi-route strings (#56) and text
  objects (#57).
- Per-season copies of a spell's tooltip.

## Accepted limits

- **Spell and creature labels are one global snapshot per id.** When Season 3 retunes a spell, an
  archived dungeon shows the retuned text too.
- **A returning dungeon shows its newest data** in its old season's section as well.
- **An archived dungeon's exported route** is a valid MDT string; whether the game takes it depends
  on the reader's MDT still knowing that dungeon.
