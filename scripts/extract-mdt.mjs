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
  WOWHEAD_LOCALES,
} from './config.mjs'
import { readGeneratedDungeons } from './generated-dungeons.mjs'
import { extractionLine, MDT_BASE_LOCALE, parseDungeon, readMdtStrings } from './mdt-dungeon.mjs'
import { parseTocVersion } from './mdt-version.mjs'
import {
  buildSeasonIndex,
  findOrphans,
  previewRelease,
  seasonSources,
  validateSeasons,
} from './season-index.mjs'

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
 * MDT's strings in every codex language, from the `Locales/` folder of the same source as the
 * season's dungeons: a preview's map points name themselves in its development branch's words.
 */
function readSourceStrings({ root, hint }) {
  const clients = new Set([MDT_BASE_LOCALE, ...WOWHEAD_LOCALES.map((l) => l.client)])
  const files = {}
  for (const client of clients) {
    const full = path.join(root, 'Locales', `${client}.lua`)
    if (!fs.existsSync(full)) throw new Error(`MDT locale file not found: ${full}\n${hint}`)
    files[client] = fs.readFileSync(full, 'utf8')
  }
  return readMdtStrings(files, WOWHEAD_LOCALES)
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
    const strings = readSourceStrings(from)
    for (const file of files) {
      const { slug, file: name, ...rest } = parseDungeon(readDungeonSource(from, file), file, console.warn, strings)
      // Beside the identity rather than after a thousand lines of enemies, where nobody would look.
      const dungeon = { slug, file: name, mdtVersion: version, ...rest }
      console.log(extractionLine(dungeon, id === PREVIEW_SEASON ? 'preview' : 'current'))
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
  const preview = previewRelease(SEASONS, CURRENT_SEASON, PREVIEW_SEASON, byFile)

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
  // `version` is the current season's extraction: the release players have, which the site footer
  // cites first. A preview's development version sits apart under `preview`, read from its dungeon
  // files so that an extraction without MDT_PREVIEW_PATH keeps it.
  fs.writeFileSync(
    path.join(GENERATED_DIR, 'mdt.json'),
    `${JSON.stringify({ version: versions.MDT_PATH, expansion: MDT_FOLDER, ...(preview && { preview }) }, null, 2)}\n`,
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
