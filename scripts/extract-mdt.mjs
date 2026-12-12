// ABOUTME: Extracts MDT's dungeon .lua files into versioned JSON under src/data/generated/.
// ABOUTME: Reads and writes only; the parsing lives in mdt-dungeon.mjs, the indexes in season-index.mjs.

/**
 * Extracts MDT's dungeon data into versioned JSON.
 *
 * The app never reads the WoW install at runtime: this script is the only bridge between
 * `D:\jeux\...\MythicDungeonTools\Midnight\*.lua` and `src/data/generated/`. Re-run it when
 * MDT is updated (`npm run extract`).
 *
 * Only the current season is read from MDT. Every other season is archived: its dungeons are
 * rebuilt into the indexes from their committed `<slug>.json` and never re-extracted — the MDT
 * that knew them may not know them any more.
 *
 * Reading and writing live here; the parsing lives in mdt-dungeon.mjs, where it can be tested
 * against a committed fixture without a WoW install.
 */

import fs from 'node:fs'
import path from 'node:path'
import { CURRENT_SEASON, GENERATED_DIR, MDT_FOLDER, MDT_PATH, SEASONS } from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { parseDungeon, summarise } from './mdt-dungeon.mjs'
import { parseTocVersion } from './mdt-version.mjs'
import { buildSeasonIndex, findOrphans, validateSeasons } from './season-index.mjs'

function readDungeonSource(file) {
  const full = path.join(MDT_PATH, MDT_FOLDER, `${file}.lua`)
  if (!fs.existsSync(full)) {
    throw new Error(
      `MDT file not found: ${full}\n` +
        `Check that MDT is installed, or override MDT_PATH / MDT_EXPANSION.`,
    )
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
function readAddonVersion() {
  const toc = path.join(MDT_PATH, 'MythicDungeonTools.toc')
  if (!fs.existsSync(toc)) {
    console.warn(`  ! ${toc} not found: MDT version recorded as null`)
    return null
  }
  const version = parseTocVersion(fs.readFileSync(toc, 'utf8'))
  if (!version) console.warn(`  ! no "## Version:" line in ${toc}: recorded as null`)
  return version
}

function main() {
  // Before anything is written: a malformed season list must not leave half an extraction.
  validateSeasons(SEASONS, CURRENT_SEASON)
  fs.mkdirSync(GENERATED_DIR, { recursive: true })

  // Read first, because every dungeon file written below records it.
  const version = readAddonVersion()
  const current = SEASONS.find((s) => s.id === CURRENT_SEASON)

  // Everything is parsed and indexed in memory first: the index throws on a missing archived
  // file or a colliding `mdtIndex`, and nothing may have been written by then.
  const byFile = new Map()
  for (const file of current.dungeons) {
    const { slug, file: name, ...rest } = parseDungeon(readDungeonSource(file), file)
    // Beside the identity rather than after a thousand lines of enemies, where nobody would look.
    const dungeon = { slug, file: name, mdtVersion: version, ...rest }
    const stats = summarise(dungeon)

    // The reachable force total must cover the required total, otherwise extraction missed something.
    const coverage = dungeon.totalCount ? Math.round((stats.forces / dungeon.totalCount) * 100) : 0
    const flag = coverage < 100 ? '  <-- not enough forces' : ''
    console.log(
      `${dungeon.englishName.padEnd(22)} idx=${String(dungeon.mdtIndex).padEnd(4)} ` +
        `mobs=${String(dungeon.enemies.length).padStart(3)} clones=${String(stats.clones).padStart(4)} ` +
        `packs=${String(stats.packs).padStart(3)} boss=${stats.bosses} ` +
        `forces=${stats.forces}/${dungeon.totalCount} (${coverage}%)${flag}`,
    )

    byFile.set(file, dungeon)
  }

  // Every other season is archived: rebuilt from what was committed, never from MDT.
  const generated = readGeneratedDungeons()
  const extracted = new Map(byFile)
  for (const dungeon of generated) {
    if (!byFile.has(dungeon.file)) byFile.set(dungeon.file, dungeon)
  }
  for (const slug of findOrphans(generated, SEASONS)) {
    console.warn(`  ! src/data/generated/${slug}.json belongs to no season: left in place, not indexed`)
  }

  const { index, seasons } = buildSeasonIndex(SEASONS, CURRENT_SEASON, byFile)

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
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'mdt.json'),
    `${JSON.stringify({ version, expansion: MDT_FOLDER }, null, 2)}\n`,
    'utf8',
  )
  console.log(
    `\n${current.dungeons.length} dungeons extracted, ${index.length} indexed, in ` +
      `${path.relative(process.cwd(), GENERATED_DIR)}`,
  )
  console.log(`MDT ${version ?? 'version unknown'} / ${MDT_FOLDER}`)
}

main()
