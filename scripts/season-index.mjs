// ABOUTME: Builds dungeons.json and seasons.json from the season list and the extracted dungeons.
// ABOUTME: Pure: extract-mdt.mjs reads and writes, this decides what the two indexes hold.

import { summarise } from './mdt-dungeon.mjs'

/**
 * Refuses a season list the rest of the pipeline could only misread.
 *
 * Checked before anything is written, so a typo in `scripts/config.mjs` costs an error message
 * rather than half an extraction.
 */
export function validateSeasons(seasons, currentId) {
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
}

/** The current season first, then the others most recent first. `seasons` is written oldest first. */
export function orderSeasons(seasons, currentId) {
  const current = seasons.find((s) => s.id === currentId)
  const others = seasons.filter((s) => s.id !== currentId).reverse()
  return [current, ...others]
}

/**
 * One row of `dungeons.json`.
 *
 * The keys are listed in the order the file has always had them: `JSON.stringify` keeps
 * insertion order, and a reordered key would show as a diff on every row of a re-extraction that
 * changed nothing.
 */
export function summaryRow(dungeon) {
  const stats = summarise(dungeon)
  return {
    slug: dungeon.slug,
    englishName: dungeon.englishName,
    mdtIndex: dungeon.mdtIndex,
    mapID: dungeon.mapID,
    totalCount: dungeon.totalCount,
    bosses: stats.bosses,
    mobCount: dungeon.enemies.length,
    packCount: stats.packs,
    textureFolder: dungeon.textureFolder,
  }
}

/**
 * The contents of `dungeons.json` and `seasons.json`.
 *
 * `byFile` maps an MDT file name to its extracted dungeon: fresh from MDT for the current season,
 * read back from `src/data/generated/` for an archived one. A dungeon two seasons share gets one
 * row, written where its first season puts it — the current season comes first, so a returning
 * dungeon sits with the current season and carries its newest data.
 */
export function buildSeasonIndex(seasons, currentId, byFile) {
  validateSeasons(seasons, currentId)

  const index = []
  const indexed = new Set()
  const slugByMdtIndex = new Map()

  const seasonRows = orderSeasons(seasons, currentId).map((season) => {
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
      current: season.id === currentId,
      dungeons: slugs,
    }
  })

  return { index, seasons: seasonRows }
}

/**
 * Slugs of extracted dungeons that no season lists.
 *
 * Warned about, never deleted: a file nobody lists may be a season someone forgot to add, and it
 * cannot be re-extracted once MDT has moved on.
 */
export function findOrphans(dungeons, seasons) {
  const listed = new Set(seasons.flatMap((s) => s.dungeons))
  return dungeons.filter((d) => !listed.has(d.file)).map((d) => d.slug)
}

/** The rows of `dungeons.json` that belong to the current season of `seasons.json`, in index order. */
export function currentRows(index, seasonRows) {
  const current = new Set(seasonRows.find((s) => s.current).dungeons)
  return index.filter((row) => current.has(row.slug))
}
