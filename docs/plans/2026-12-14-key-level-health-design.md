# A key level, and health scaled to it — design

**Goal:** the reader picks a key level, and every health on screen is the number MDT shows at
that level. The level belongs to the route: an imported route shows its own, a session shares it,
and an export carries it.

**Tracks:** Dudesons/keystone-codex#90.

## Measured

Read in MDT at `ptr-12.2` (`C:/Users/damien/claude_perso/mdt-ptr-12.2`) and in the installed
6.3.35 release, which agree on every line cited here.

### The formula

`MDT:CalculateEnemyHealth(boss, baseHealth, level, ignoreFortified)`
(`MythicDungeonTools.lua:113-145`):

- From +10 a non-boss takes ×1.2 (Fortified) unless it sets `ignoreFortified`, and a boss takes
  ×1.25 (Tyrannical). Below +10 neither applies.
- That is multiplied by `1.07 ^ min(level − 1, 9) × 1.1 ^ max(0, level − 10)`, in that order.
- The multiplier is rounded to two decimals, then `multiplier × baseHealth` to an integer. Both
  roundings are `tonumber(("%.Nf"):format(x))`.

Every caller passes `data.isBoss or false` as `boss` and `data.ignoreFortified`
(`EnemyInfo.lua:402`, `Pulls.lua:59`, `Sidebar.lua:52`). A pull's health is the sum of each
included clone's rounded health (`Pulls.lua:46-65`).

### The two roundings

- **To two decimals, the margin decides.** Over levels 1 to 35, for a boss, a non-boss and an
  enemy that ignores Fortified, the unrounded multiplier never comes closer than 9.35·10⁻⁶ to
  a rounding boundary (+19, with `ignoreFortified`; +4 for the others, at 4.3·10⁻⁵). The
  last-bit differences between JavaScript's `**` and C's `pow` are far smaller than that and
  cannot move it across one.
- **To an integer, ties are real.** At +7 the multiplier is exactly 1.5, and at +33 a non-boss's
  is 19.75. 224 of the 416 enemies we extract have an odd base health, so at +7 more than half
  land on an exact `.5`. `%.0f` hands the tie to the C runtime. **Measured in Damien's WoW client
  on 2026-12-14:** `/run print(("%.0f"):format(4.5), ("%.0f"):format(7.5), ("%.0f"):format(2.5))`
  prints `4 8 2`, which is round half to even. JavaScript's `Math.round` and `toFixed(0)` both
  round half up, so neither can be used for this step.

### Where MDT keeps the level

The level belongs to the preset:

- Changing the level writes it into the current preset (`Sidebar.lua:144-146`).
- Showing a preset loads its level (`MapView.lua:551`).
- A live session broadcasts it (`LiveSession.lua:226`, `Transmission.lua:178-186`).
- A preset with no level takes the reader's last one. The saved-variables default is +10
  (`SavedVariables.lua:20`).
- The stepper runs from 1 to 35 (`Sidebar.lua:9`).

### What we have

- `Enemy.health` is MDT's base health (`src/lib/types.ts`). Only the efficiency score reads it
  (`src/lib/contribution.ts`).
- `Route.difficulty` is read on import and written on export (`src/lib/mdt/route.ts`). But
  `useRouteDoc` builds its `Route` without it: an imported level survives only because the whole
  MDT string is kept in the document as `source`, and `routeToLua` starts from a copy of it.
- No dungeon file sets `ignoreFortified`, in the installed release or in `ptr-12.2`. Only MDT's
  code reads it.
- MDT's `isBoss` and a card's `rank` disagree on six enemies of the current and preview seasons.
  All six are `isBoss` in MDT and `rank: miniboss` on their card: Echo of Nalorakk, T'zala, and
  Ruby Life Pools' Defier Draghar, Thunderhead, Flamegullet and High Channeler Ryvati.

## Decisions

### Tyrannical follows MDT's `isBoss`: an exception to AGENTS.md

The health module reads `enemy.isBoss`, as MDT does. AGENTS.md records this as the one exception
to "only `getIndicators` resolves a mob's rank from `isBoss`".

That rule governs how a mob is shown: its badge, its ring, the lists it appears in. Health
decides none of that. It reproduces a number MDT computes from its own flag, and success is
showing MDT's number. Going through `getIndicators` would put the six enemies above about 4 %
below MDT from +10 (×2.21 instead of ×2.30 at +10). It would also make health depend on the
reading language, since `getIndicators` takes a locale.

`src/lib/indicators.ts` says "nothing downstream reads `enemy.isBoss`". That comment would become
false, so it is amended to name the exception.

### The level belongs to the route, and the session shares it

As in MDT, the level is the route's `difficulty`:

- **An imported route** shows its own level.
- **Changing the level** changes it for everyone in the session.
- **An export** carries the level only when the route has one. An import that nobody changes
  re-exports unchanged, and a route made here does not gain the key until somebody sets a level.

The level on screen is `route.difficulty` when that is an integer from 1 to 35, and +10
otherwise. The field that changes it offers exactly MDT's levels, 1 to 35.

Writing the level needs the route document, which #88 (raid markers) is rewriting. That part is
the last task, and it starts only once #88 is merged: it stores the level in the Y.js document
the way #88 stores its markers.

### Health shows on the card, the map tooltip and the pull row

- **The mob card** (`MobCard`): one unit's health, in the header line, after the unit count,
  e.g. "3 forces · 4 units · 7.17M HP · Humanoid". This covers the codex and the route's mob
  panel.
- **The map tooltip** (`MobStats`): one unit's health, after the share of forces.
  - In the route's mob panel, `MobCard` is mounted right below `MobStats` and already gives the
    forces count and the health. `MobStats`'s `showForces` prop is therefore renamed `cardBelow`
    (default `false`), and it hides both.
  - `MobPanel` is the only caller that passes it, so `DungeonMap.tsx` is not touched.
- **The pull row** (`RoutePanel`): the pull's total health, in the row's footer between
  "Briefing" and the arrows. An empty pull shows none. The row's top line, "+forces · %", is
  unchanged.
- **The pull briefing** does not change. The card gives each unit's health and the row gives the
  total.

### Health reads like MDT, in the reader's language

`formatHealth(locale, value)` uses `Intl`'s compact notation, with MDT's number of decimals for
each magnitude (`FormatEnemyHealth`, `MythicDungeonTools.lua:172-183`):

| Magnitude | Decimals | English | French |
| --- | --- | --- | --- |
| under a thousand | 0 | `850` | `850` |
| thousands | 1 | `973.0K` | `973,0 k` |
| millions | 2 | `7.17M` | `7,17 M` |
| billions | 3 | `1.235B` | `1,235 Md` |

The digits are MDT's. The separator and the suffix follow the reader's language. MDT itself prints
English suffixes in a French client.

One known edge: between 999,950 and 999,999 `Intl` reads `1.0M`, where MDT writes `1000.0k`.

The unit is a translated string: `{n} HP` in English, `{n} PV` in French.

### The extraction reads `ignoreFortified`

`parseDungeon` reads it the way it reads `stealth`: `true` or absent. `Enemy` gains
`ignoreFortified?: true`, and the health function takes the same four inputs as MDT's.

No file sets the flag today, so the generated JSON does not change. That is checked with a local
`npm run extract` followed by an empty `git diff src/data/generated`. If the installed release has
moved since the last extraction and the diff shows anything else, the work stops there: those
changes are not this issue's to commit.

## Architecture

### `src/lib/health.ts`: pure

- **The level constants**:
  - `MIN_KEY_LEVEL = 1` and `MAX_KEY_LEVEL = 35`, MDT's stepper;
  - `DEFAULT_KEY_LEVEL = 10`, MDT's saved-variables default.
- **`healthMultiplier(level, boss, ignoreFortified)`** transcribes `getFortTyrMult` and
  `getScaling`, then rounds to two decimals.
- **`enemyHealth(enemy, level)`** is the multiplier times `enemy.health`, rounded half to even.
  It reads `enemy.isBoss` and `enemy.ignoreFortified`.
- **`pullHealth(clones, lookup, level)`** sums `enemyHealth` clone by clone, as MDT does. A
  clone the dungeon's lookup does not hold adds nothing, as MDT's `IsCloneIncluded` has it.
- **`keyLevel(difficulty)`** turns a route's `difficulty` (`number | undefined`) into the level
  on screen: an integer from 1 to 35 stays as it is, anything else gives +10.

### `src/lib/keyLevel.tsx`: the level, as ambient page state

`KeyLevelContext` holds the level on screen, and `useKeyLevel()` reads it. With no provider, it
reads `DEFAULT_KEY_LEVEL`.

`MobCard`, `MobStats` and `RoutePanel` read it there, rather than receiving a prop that
`DungeonPage`, `CodexPanel`, `MobPanel` and `DungeonMap` would all have to pass along. The level
is page-wide state, like the locale.

Until the last task, nothing provides the context, so every health on screen reads +10. That
state exists only on the branch: the pull request opens after the last task.

### The route document (last task, after #88 merges)

- **Storage:** the level is a field of the Y.js document, stored the way #88 stores its state.
- **Reading:** the document's field when set, otherwise `source`'s `difficulty`. That fills
  `Route.difficulty`, which today stays `undefined` in `useRouteDoc`.
- **Writing:** a `setDifficulty(level)` action writes the field, as `setName` writes the name.
- **Import and reset** delete the field in their own transaction. The new route's own level, or
  none, then takes over, rather than a level set for the route it replaced.
- **Undo:** the level stays outside the undo history, like the name. #88 brought its markers
  into the history, but markers, like objects, are edits of the map; the level is a setting of
  the route, picked from a header the Codex tab shows too, where nothing offers an undo. So it
  stays out, as the name does.
- **Export:** `routeToLua` already writes `difficulty` only when `route.difficulty` is defined,
  over the copy of `source`.

### The stepper (last task)

`DungeonPage` wraps its content in the context's provider, fed by `keyLevel(route.difficulty)`.

The stepper is a labelled select of MDT's levels, +1 to +35, passed to `DungeonHeader` as a
child. It is therefore on screen in both the Codex and the Route view, and the reader always
sees the level the health is computed at. It calls `setDifficulty`.

A select rather than a typed number: typing 12 passes through 1 on the way, and in a session
every intermediate level would reach every participant. A select commits one level per choice.

The field itself does not depend on the route document, so it is built with tasks 1 to 7 and
only wired in by the last task.

## Testing

- **Unit:**
  - `health.test.ts` pins `enemyHealth` at +2, +10, +11 and +20, for a boss and a non-boss, on
    real base healths from our data. Each expected value is worked out by hand in a comment from
    MDT's function, and cross-checked with Python, whose `'%.0f'` also rounds half to even.
  - Further cases: +1 returns the base health; the +9/+10 boundary; a +7 tie on an odd base
    health rounds to even; `ignoreFortified` drops ×1.2 at +10 and leaves a boss's ×1.25; and
    `keyLevel` on `undefined`, 0, 36, 12.5 and 15.
  - `format.test.ts` covers `formatHealth` in English and French, at each magnitude.
  - The extraction test checks that `ignoreFortified` is read when `true` and absent otherwise.
- **Component:**
  - `MobCard` and `MobStats` show health at +10 with no provider, and at another level under a
    provider. `MobStats` hides it under `cardBelow`.
  - `RoutePanel` shows a pull's total, the sum of its units, and none on an empty pull.
- **Integration (last task):**
  - `useRouteDoc`: an imported route's `difficulty` reads back; `setDifficulty` reaches a peer;
    an untouched import exports its `difficulty` unchanged; a changed one exports the new value;
    a fresh route exports no `difficulty`.
  - `DungeonPage`: the stepper changes the health on a card.
- **End-to-end (last task):** real data, no mocks.
  1. Open a route through a `?route=` link whose string carries a `difficulty`.
  2. The stepper shows that level, and a card's health matches `enemyHealth` at it.
  3. Change the level, and the health follows.
  4. The exported string carries the new level.

## Order of work

1. `ignoreFortified` in the extraction and on `Enemy`, and the local extraction showing no diff.
2. `health.ts`, with its tests.
3. `formatHealth`, and the English and French strings.
4. The key-level context, and health on the mob card.
5. Health in the map tooltip, and the `cardBelow` rename.
6. The pull row's total.
7. The key-level field, built but not yet wired in.
8. **After #88 merges:** rebase on `main`, then the route document, the provider and the
   field in `DungeonPage`, and the integration and end-to-end tests.

Tasks 1 to 7 touch none of #88's files (`useRouteDoc.ts`, `route.ts`, `DungeonMap.tsx`,
`DungeonPage.tsx`, `ObjectToolbar.tsx`). The English and French dictionaries also take #88's
strings, so the rebase may need a trivial hand merge there.

The AGENTS.md exception lands with task 2, because that is the commit that starts reading
`isBoss`. The `indicators.ts` comment changes in the same commit.
