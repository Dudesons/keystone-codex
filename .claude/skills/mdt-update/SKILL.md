---
name: mdt-update
description: Read before installing an MDT update, re-running npm run data, or backporting what an update changed into the cards.
---

# Installing an MDT update

`npm run mdt:report` says what the generated data cost the cards: a spell that vanished
under a note, a mob that carries abilities nobody has annotated, a dungeon with no cards at
all. It cannot say what to write instead. That half is judgement, and this skill carries it.

## The one-way door

**Commit `src/data/generated/` before you extract.** `npm run mdt:report` compares a base
revision — `HEAD` by default — against the working tree, and that only works because the
pre-update state is already in git. Extract over an uncommitted `src/data/generated/` and the
pre-update data exists nowhere: no later step in this procedure can recover it.

The addon's own files, on the other hand, **are** recoverable, which matters if you installed the
update before thinking about any of this. MDT tags every release, named as a bare version with no
`v` — so one dungeon's pre-update file comes back with:

```bash
gh api "repos/Nnoggie/MythicDungeonTools/contents/Midnight/AltarOfFangs.lua?ref=6.2.2" -H "Accept: application/vnd.github.raw"
```

That is how the two-version fixture pair in `scripts/__fixtures__/` was made. Beware one trap when
comparing what you get against a live install: the tagged file has LF endings and the installed one
CRLF, so their byte sizes differ by roughly one per line while their content is identical. Normalise
before you compare, and never conclude a dungeon changed from its size alone.

## The procedure

1. Install the update, then read `## Version:` from `MythicDungeonTools.toc`.
   → verify: it differs from the `version` in `src/data/generated/mdt.json` — a match means
   the addon did not actually update.
2. `git status --short src/data/generated/`
   → verify: empty. Anything listed is exactly the state the one-way door warns about; commit
   it before continuing.
3. `npm run data`
   → verify: every dungeon of the current season logs 100% force coverage, and the run prints no
   `unknown characteristics, add them to CC_ORDER: …` warning. If it does, add the named value
   to `CC_ORDER` in `scripts/mdt-dungeon.mjs` before continuing. A preview's dungeon may read
   `no mobs yet` instead of a coverage: MDT's development branch lists dungeons before populating
   them. An empty dungeon of the **current** season reads `forces=0/… (0%)  <-- not enough
   forces`, and that is a broken extraction. An `unknown POI type, add it to POI_TYPES: …`
   warning loses nothing — the POI is kept — but name the type in `POI_TYPES` once
   `src/components/map/PoiLayer.tsx` knows how to show it; `genericAssignablePOI` is the one
   known and left open (#55).

   **This step does not refresh a single tooltip you already have.** `npm run data` runs
   `npm run fetch:assets`, which fetches only spells missing from `src/data/generated/spells.json`
   and never revisits a cached one. So severity 3 — the tooltip diff — is measuring nothing
   after a plain `npm run data`: every known spell's text comes back byte-identical, and the
   section will read empty whether or not anything moved.

   `npm run data` then runs `npm run fetch:text-icons`, which reads the installed MDT's list of
   text-tag spells and fetches the ones the table of `text-icons.json` lacks, with their icons: an
   update that gained spells in MDT's picker adds them here. Commit `text-icons.json` and the new
   images of `public/icons/` with the rest.
4. **Only if a game patch landed too:** `FORCE=1 npm run fetch:assets`
   → verify: the run reports a number of spells to fetch, not `0 to fetch`. This re-downloads
   every tooltip in every language in `WOWHEAD_LOCALES` — 874 spells as of this writing — so it
   is deliberately not part of step 3. An MDT update on its own rarely moves a
   tooltip: MDT ships which mob casts what, and Blizzard ships what the spell says. A **patch**
   is what rewrites descriptions and cast times, and this command is the only way the report
   sees it. Skipping it means severity 3 is empty by construction, not by evidence.

   **A fetch that fails no longer costs you the label.** A full pass merges onto the table
   rather than rebuilding it from nothing, so an id whose fetch fails keeps its previous value
   and the table cannot shrink. The command also **exits non-zero** and names the ids, because
   the kept value looks current to a plain pass and only another `FORCE=1` retries it. If it
   fails, re-run it before doing anything else — a stale label is invisible in the diff of a
   generated JSON that large. A 404 is not this: it is reported as unresolved, exits 0, and one
   spell in the pool genuinely has left the game.

   **It refreshes creature labels too, and those reach further back than the update.**
   `src/data/generated/npcs.json` is cached exactly like the spell table, so an incremental pass
   never revisits a name either. A creature MDT renamed in some *earlier* version therefore keeps
   its old label there indefinitely, while the dungeon file it was extracted into already carries
   the new one — and only a forced pass reconciles them. The app shows the dungeon file's name in
   English, so what a reader sees stale is the translation of the old name. The 6.2.9 run moved 135761 from
   "Disruption Totem" to "Thundering Totem" and 2938 from "Egg Marker" to "Egg", neither of which
   the 12.1.0 patch had touched. Expect an `npcs.json` diff the update does not explain, and
   expect it to be right: the English name in that table is MDT's and never Wowhead's
   (`buildNpcText`), so a change there means MDT renamed the creature and the cache had not caught
   up. **If a test breaks on one of these names, read the dungeon file before assuming the update
   broke it** — on that run the cache had been wrong since before the update and the test was
   pinning it.

   **The table of the text tags is refreshed on its own:** `FORCE=1 npm run fetch:text-icons`
   re-fetches the spells, classes and specializations MDT's picker offers, and every image, which is
   what a patch that renamed a spell or changed its icon needs. A spell MDT has dropped keeps the
   entry it had. If anything fails, the script exits non-zero and writes no table.
5. `npm run mdt:report`
   → verify: the report's title names both MDT versions, neither as `unknown`. The newer one
   renders `unknown` when `src/data/generated/mdt.json` is missing or the `.toc` carried no
   `## Version:` line — an extraction problem. The older one renders `unknown` when the base
   revision's own committed `mdt.json` has no version, a fact about that revision rather than
   this run.
6. Work the report from severity 1 down. See below for what each severity asks of you.
7. `npm test && npm run typecheck`
   → verify: both green, and the fixture tests in `codec.test.ts` not reported as skipped — a
   skip there means `real-export.txt` went missing, not that the update is done.
8. Commit, at the granularity below.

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
   `extract` output, and `fetch:assets`' `Unresolved spells` line names nothing new. Its
   `read from the test realm` lines are expected: they count the labels only Wowhead's PTR pages have
   (the `i18n` skill says how they are replaced later).
4. `npm run mdt:report`
   → verify: the report is named `<date>-preview-<from>-to-<to>.md` and titled `MDT <release> →
   <release>, preview <from> → <to>`. **If the branch moved without changing its `## Version:`**,
   the report cannot tell: it warns that nothing was updated, and is named after the release's
   versions. The diff of `src/data/generated/` is then the judge of what moved.
5. Work the report as above. A preview's severity-4 findings can wait: its mobs may still move
   before the release, and its cards are written from the release's data. Two things the report does
   not say about the preview's blank cards. A blank card keeps the spells of the data it was
   scaffolded from: delete those whose mob's spells moved, and `npm run scaffold` writes them again.
   And a mob MDT renamed keeps its card, found by npc id, under the old file name: `git mv` it to
   the new one.
6. `npm test && npm run typecheck`, then `npm run test:e2e`: `e2e/seasons.spec.ts` reads the
   preview's season and dungeon files, so it follows the refresh. Its no-mobs test opens the
   first preview dungeon whose file has no enemies, and skips itself once MDT has mobs for
   every one — the jsdom tests keep that sentence covered.
7. Commit the generated files, the maps with `public/maps/source-digests.json`, any new stubs and
   the report in one commit, then deploy (`Actions → Deploy`).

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
- Then retarget what describes the **live** preview, which promotion leaves with nothing to
  describe. `src/components/SiteFooter.test.tsx`, describe "Crediting a preview": its two tests
  that cite the preview read `seasonList`'s preview season and `mdtRelease.preview`, and fail.
  `e2e/seasons.spec.ts`: every test selects or opens `midnight-3` as a preview, and the current
  season has no `?season=`, no note and no preview banner. Retarget both at the next preview
  when there is one, or retire them, with the reason in the commit. `src/routes/Home.test.tsx`
  pins `Midnight · Season 2` / `Midnight · Saison 2` as the selected option: change the literal
  to the promoted season's name. `README.md`'s opening paragraph names Season 3 as the preview:
  rewrite it. `src/lib/data.test.ts`'s preview-version provenance test passes vacuously with no
  preview (`[]` equals `[]`): intended, nothing to do.
  → verify: `npm test` and `npm run test:e2e` green, and `grep -n "preview" README.md` names
  no season that is no longer one.

The season it replaces freezes on its committed files, like any archived season. Step 5's report
then measures the release against the development data the preview was published from: what
moved between the two is what the cards written during the preview have to catch up with.
`MDT_PREVIEW_PATH` can stay set: with no preview declared, nothing reads it.

## How to work each severity

- **Severity 1 — writing already lost.** A note now points at a spell id the mob no longer
  carries, or a whole card's mob left the dungeon. Move the note to the spell that replaced
  it, or delete it. Deleting writing is a decision, not a tidy-up: state it in the commit
  message. Read [`docs/writing-cards.md`](../../../docs/writing-cards.md) first — it owns what a
  card may claim.
- **Severity 2 — writing incomplete.** A written card whose mob carries spells nobody has
  annotated — the audit reads the current state of the card against the current data, not what
  the update changed, so these may predate it. Annotate the spells, or leave `tag: todo`
  deliberately. Both are answers; an unread finding is not. Working one is codex work rather than
  update work, so deferring one deliberately — to raise separately, or to leave for whoever knows
  what the spell does — is a legitimate answer here too, as long as it is deliberate.
- **Severity 3 — writing possibly stale.** A tooltip changed under a note that may quote its
  numbers. Reread the note against the new tooltip — a changed description usually means a
  changed sentence, since a note's figures are quoted from it. An **empty** severity 3 means
  nothing unless step 4 ran: without `FORCE=1 npm run fetch:assets` every cached tooltip comes
  back unchanged by construction. A **`castTime`** finding is the one kind with no card line any
  tool can reach — no note renders a cast time, so the figure survives only in the scaffolded
  `# … sec cast` comment, and correcting it is always a hand edit. See the traps.
  A finding whose two locales disagree is not automatically a retune: Wowhead updates its
  language pages separately, and where MDT records one ability under several ids they can
  contradict each other outright. Weigh the siblings before rewriting a number — after 12.1.0
  three of Paralyzing Shots' five English pages said 67888 and two still said 135775, which
  settles it, while Living Bomb had one id whose English and French simply disagreed, which
  settles nothing. Leaving a figure alone and saying why in the commit is an answer; guessing
  is not.
- **Severity 4 — to write.** A new mob or a new dungeon, with no card yet. Run
  `npm run scaffold`, then write. [`docs/writing-cards.md`](../../../docs/writing-cards.md) owns
  the threat scale.
- **Severity 5 — dead weight.** The card's mob left MDT and the card was never written.
  Delete the file **and its `.fr.md` sibling** — missing one leaves a translation of nothing.
- **Severity 6 — informational.** What moved in the data, with no writing lost. Read it: it
  is what tells you whether the update was small. Most of these are just the shape of the
  change, but two kinds name a concrete follow-up rather than nothing — a changed
  `textureFolder` means the committed map no longer matches the tiles (`npm run build:maps`),
  and an `isBoss` line that should now appear or disappear names which line to add or remove.
  A changed **`cc`** also lands here rather than at severity 3: the differ compares two data
  snapshots and cannot know which mobs have cards. Read those against the notes yourself — a
  note telling the group to stun something no longer stunnable is stale writing, and severity 6
  is the only place it is named.

  **A changed `health` is the same trap, and it is by far the most common finding here.** The
  6.2.8 → 6.2.10 pass moved 70-odd health values and left **fourteen cards across five dungeons
  stating a figure the data no longer held** — the differ cannot see prose, and "informational"
  reads like "nothing to do". Two of those were not arithmetic: the Lightning Spire's card
  argued *from* its 21.6M health that a spell-less NPC could not be scenery, and MDT corrected
  the figure to 235,746, so the card's conclusion had to go with the number. **Sweep it
  mechanically rather than by eye** — cards write health as `0.4 million health` /
  `0,4 million de points de vie`, so grep `health|points de vie` in every card
  whose mob the report names, and compare. Watch for two kinds of false positive: most matches
  are percentage *mechanics* ("5% of maximum health"), and a card often quotes a **different**
  mob's health when it links to one. Also note the same npcId can carry different health in
  two dungeons (Magma Totem, `248666`).

  **A changed `clone count` is the third of these, and it is the one that has actually been
  missed.** Cards open by stating how many of the mob stand on the map — "Ten units at 7 forces
  each" — and `docs/codex-notes/*.md` weight tables are that same number times the forces, so
  one clone-count line at severity 6 silently falsifies a sentence and a table row at once. The
  6.2.3 → 6.2.8 pass left sixteen mobs across five dungeons doing exactly that, and the
  6.2.9 → 6.2.10 pass added two more in a sixth (Faithless Subjugator, Lightning Serpent) while
  sweeping health thoroughly. **Sweep it from the data rather than by eye**: for every mob the report
  names, compare `clones.length` in `src/data/generated/<dungeon>.json` against the number the
  card spells out and against its row in the dungeon's note. Two traps — the count is spelled
  as a word, not a digit, in both locales, so grep the mob rather than the number; and a card
  sometimes quotes **another** mob's population when it links to one, as the Radiant
  Spellsower's does for the Lasher.

  Correcting a weight **re-sorts the note's table**, which is ordered by weight and means
  something by it, and a share is a ratio whose denominator moves too. Both are the same trap
  the health sweep meets: reread any sentence that draws a *conclusion* from the figure, not
  just the digits.

  A mob reported as **moved on the map** needs nothing from
  you: the map is drawn from the data, so wherever the mob now stands is already where it
  renders. It is here only so you know the update repositioned something, not because there is
  a line to change.
- **For every `.fr.md` you touch**, read `i18n` first. A translation carries text only —
  `threat`, `role`, `tag` and `prio` stay in the base card.

## The traps

- **`mdtIdx` is sparse, and routes reference it directly.** Never renumber it, even to close a
  gap left by a deleted mob.
- **A scoped tip's `packs:` is a pack id, and nothing promises those are stable.** `mdtIdx` is
  never renumbered, but `g` carries no such rule — `mdt-diff` reports pack changes precisely
  because they happen. After an update that names a pack finding, re-read every card with a
  `packs:` key: a tip pointing at a renumbered pack is wrong and looks entirely correct.
  `grep -rl 'packs:' content/` is the list.
- **A changed `textureFolder` means the committed WebP no longer matches the tiles.** Run
  `npm run build:maps`; the report names this, but only running the command fixes it.
- **CI runs no extraction.** The generated files and the rebuilt maps have to be committed, or
  the live site does not move.
- **`npm run build:maps` leaves a map alone unless its tiles moved**, so there is no encoder
  noise to sort out by hand any more. It says which it did and why — `unchanged`, or
  `rebuilt: source changed` — and it is the digests in `public/maps/source-digests.json` that
  decide, not the file sizes. **Commit that file with the maps**; they are one fact, and a
  digest describing bytes that were never committed sends the next run to sleep on a stale map.
  `FORCE=1 npm run build:maps` re-encodes everything, which is for a new encoder rather than for
  an update. The encoder is still not byte-stable — that is why the digest is taken over the
  tiles and never over the output.
- **`npm run fetch:assets` prints an "Unresolved spells" line, and it must be read.** On one real
  run it read `Unresolved spells (rendered with their raw ID): 1300666` — one spell Wowhead has
  no page for, which the site then renders as a bare number. That particular id was pre-existing,
  from a dungeon the update did not touch, but a **newly** unresolved id means a label the site
  is now missing, and nothing else in this procedure surfaces it. Compare the line against what
  the run before it said. The non-zero exit added for a *failed* fetch does not cover this: a 404
  is expected and exits 0, precisely because 1300666 is real and would otherwise fail every run.
- **`npm run fetch:text-icons` names the spells Wowhead no longer knows, in one line or two, and they
  must be read.** Both lines name spells MDT's picker still offers and Wowhead has no page for.
  - `Wowhead no longer knows these spells, whose tag stays as text:` — the table has no entry for
    them, and a plain run names them again. A newly listed id is a spell the picker offers whose tag
    the site cannot draw.
  - `Wowhead no longer knows these spells, which keep the entry they had:` — the table held them
    already, so their tag is still drawn, with the icon and the names of an earlier fetch. This is
    what `FORCE=1` prints for them; a plain run does not ask for an entry that is complete.
- **Do not try to read the `.lua` diff yourself.** Coordinate floats drown the real change, and a
  naive line-by-line diff silently hides a changed scalar whose new value occurs anywhere else in
  the file — `["count"] = 0,` exists for dozens of other mobs, so six bosses losing thirty forces
  each was invisible to it on a real run. The semantic differ compares mob by mob, by id, and is
  the only thing here that can be trusted with this question. Run the report; do not eyeball the
  addon.
- **A game patch can require refreshing the codec fixture**,
  `src/lib/mdt/__fixtures__/real-export.txt`. It is patched in place by
  `scripts/patch-fixture-name.mjs`, never re-encoded from scratch — re-encoding it with our own
  encoder would compare our code to itself. See `mdt-pipeline`.
- **`--apply` touches only the unindented `name:` and `count:` lines and the
  `# Applicable CC (auto, from MDT)` comment.** It never touches the per-spell `name:` lines
  under `spells:` — those carry the same `# auto` marker, but an earlier version of the code
  overwrote every one of them with the mob's own name, which is why the rewrite is anchored to
  column 0. A spell whose label moved is reported by the label diff instead, not by `--apply` —
  but only if the labels were actually re-fetched. Step 4 is what makes that true; after a plain
  `npm run data` the label diff sees nothing, and a per-spell `name:` line is then stale in the
  card with nothing anywhere saying so. It never touches a `.fr.md` either. Run `npm run mdt:report` without the flag first and read
  what it would change before adding `-- --apply`.
- **The scaffolded `# … sec cast · … range · dispel: …` comment rots, and nothing reports it.**
  Every tool in the chain declines it for a different reason: `npm run scaffold` writes it once
  and never overwrites, `--apply` is anchored to column 0 so it cannot reach an indented line,
  and `mdt:report` diffs the data rather than the cards. Six were wrong after 12.1.0 — Envenom,
  Mass Envenom, Hailburst, Ritual of the Fang and Blade Dance, plus the copy under
  `content/__fixtures__/`, whose own header claims its figures are the real ones. It is inert
  YAML no reader ever sees, which is exactly why it goes unnoticed: the only person it misleads
  is whoever writes the next note from it. Do not sweep for it — `grep -rn '# .*sec cast'
  content/` matches 347 lines, nearly all of them correct. Work from the finding instead:
  `grep -rln 'id: <spellId>$' content/` names the cards carrying that spell, and the comment sits
  two lines under each `- id:`. Anchor the replacement with `$` when you get there — one spell's
  comment is often a prefix of another's, as `# 2.5 sec cast · 60 yd range` is of
  `# 2.5 sec cast · 60 yd range · dispel: poison`.
- **`--apply` fixes `count:`; the prose that spells the same number out is yours.** The
  Potatoad Matriarch's forces doubled in 6.2.9, and her opening line read "A single unit worth
  30 forces" in both languages. Same column-0 anchoring, same blind spot: after any `count:`
  finding, grep the card pair for the old figure before calling it applied.
- **Three test files pin current-season base healths: `src/lib/health.test.ts`,
  `src/components/codex/MobCard.test.tsx` and `src/components/codex/MobStats.test.tsx`.** Their
  expected values are worked out by hand from MDT's formula, starting from a mob's `health`. After
  a health change the first of them fails on a test that says so; re-derive each value by hand
  from the new base, never by copying what the module prints, or the test only agrees with itself.

- **The affixes come from the game, so no report names a change to them.** `src/lib/keyRules.ts` holds what
  Fortified and Tyrannical add to health and to damage, the levels they start at, and MDT's growth per level.
  At each patch and each season, read again the affix list of the season and the game's two tables per level:
  `docs/plans/2026-12-22-weekly-affix-design.md` names them and says what they held.

## Commit granularity

One commit for the re-extraction and the report. Then one commit per dungeon for the
backport, matching the existing history.
