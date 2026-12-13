// ABOUTME: Builds dungeons.json and seasons.json from the season list and the extracted dungeons.
// ABOUTME: Pure: extract-mdt.mjs reads and writes; this decides each season's source, the indexes, and the preview's release for mdt.json.

import { summarise } from './mdt-dungeon.mjs'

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
    // An archived dungeon frozen before names were read from MDT's locale files has none.
    ...(dungeon.text && { text: dungeon.text }),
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

/**
 * The rows of `dungeons.json` that the current season and the preview list, in index order: the
 * dungeons read from MDT, which build:maps, scaffold and mdt:report work on. An archived season's
 * are frozen with its data.
 */
export function extractedRows(index, seasonRows) {
  const extracted = new Set(seasonRows.filter((s) => s.status !== 'archived').flatMap((s) => s.dungeons))
  return index.filter((row) => extracted.has(row.slug))
}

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
