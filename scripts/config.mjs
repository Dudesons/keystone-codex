// ABOUTME: The one file to edit when the season, the machine or the spell languages change.
// ABOUTME: Holds MDT_CANDIDATES, SEASONS with CURRENT_SEASON and PREVIEW_SEASON, WOWHEAD_LOCALES and MDT's geometry.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const ADDON_SUFFIX = path.join('Interface', 'AddOns', 'MythicDungeonTools')

/**
 * Where WoW might be, in the order we look.
 *
 * No single machine's layout should be the repository's only truth: a contributor with a
 * standard install needs no configuration, and MDT_PATH remains the escape hatch for
 * everyone else. Add a candidate rather than editing one — the list costs nothing to probe.
 */
export const MDT_CANDIDATES = [
  path.join('D:', 'jeux', 'World of Warcraft', '_retail_', ADDON_SUFFIX),
  path.join('C:', 'Program Files (x86)', 'World of Warcraft', '_retail_', ADDON_SUFFIX),
  path.join('C:', 'Program Files', 'World of Warcraft', '_retail_', ADDON_SUFFIX),
  path.join('/Applications', 'World of Warcraft', '_retail_', ADDON_SUFFIX),
]

/**
 * Root of the MDT addon. MDT_PATH overrides everything; otherwise the first candidate that
 * exists wins. When none does, we keep the standard Windows path so the "not found" error
 * names somewhere plausible rather than somewhere personal.
 */
export const MDT_PATH =
  process.env.MDT_PATH || MDT_CANDIDATES.find((p) => fs.existsSync(p)) || MDT_CANDIDATES[1]

/**
 * Every season the codex carries, oldest first: append a new season, never reorder.
 *
 * `dungeons` are MDT's .lua file names; everything else — dungeon index, total forces, mapID —
 * is read from those files. Nothing else is hardcoded here. `expansion` is the expansion's
 * English name, shown as written, as dungeon names are: it is a game term, and no game term is
 * typed into the i18n dictionaries. `mdtFolder` is the folder inside MDT holding the files.
 *
 * The current season is read from MDT, and the preview from MDT_PREVIEW_PATH when it is set.
 * Every other season is archived: rebuilt from its committed src/data/generated/<slug>.json, and
 * never re-extracted.
 */
export const SEASONS = [
  {
    // Started 2026-08-18.
    id: 'midnight-2',
    expansion: 'Midnight',
    number: 2,
    mdtFolder: 'Midnight',
    dungeons: [
      'AltarOfFangs',
      'MurderRow',
      'DenOfNalorakk',
      'TheBlindingVale',
      'VoidscarArena',
      'KingsRest',
      'TempleOfSethraliss',
      'RubyLifePools',
    ],
  },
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
]

/** The season the app leads with. */
export const CURRENT_SEASON = 'midnight-2'

/** The next season, published before it goes live; null when there is none. */
export const PREVIEW_SEASON = 'midnight-3'

/** A checkout of MDT's development branch: the only source a preview season is read from. */
export const MDT_PREVIEW_PATH = process.env.MDT_PREVIEW_PATH || null

/**
 * The folder inside MDT the current season is read from. The MDT_EXPANSION environment variable
 * overrides it, and only it: a preview is read from its own `mdtFolder` under MDT_PREVIEW_PATH, and
 * an archived season is never read from MDT at all. `extract-mdt.mjs` validates CURRENT_SEASON
 * before using this.
 */
export const MDT_FOLDER =
  process.env.MDT_EXPANSION || SEASONS.find((s) => s.id === CURRENT_SEASON)?.mdtFolder

/**
 * Spells that belong to the seasonal affix rather than to any mob.
 *
 * MDT hangs these on whichever mobs it happened to record them on — `1221063` sat on 44 mobs
 * across three dungeons and on none at all in the other five, which is a record of when each
 * file was captured, not a property of the creatures. MDT 6.3.19 took it off all 44; the entry
 * stays so that a re-recorded file cannot bring it back. Left in, they claim a mob does something
 * it does not, and they change every week the affix rotates.
 *
 * Dropped at extraction, in `normaliseSpells`, so a re-run cannot reintroduce them.
 */
export const AFFIX_SPELLS = [
  1221063, // Xal'atath's Gift
]

/**
 * Languages we fetch spell and creature labels for, and their locale code on
 * nether.wowhead.com.
 *
 * These codes were **established by probing**, not read from documentation: `0` returns
 * English, `2` French. Probe before adding one; do not guess it.
 *
 * The **first** entry is the base language: its pass is what determines the meaning of every
 * tooltip line for all the others (see `parseTooltip` in fetch-assets.mjs). It must match
 * `DEFAULT_LOCALE` in `src/lib/i18n/locales.ts`.
 *
 * `client` is the game client's locale for the language, which names MDT's `Locales/<client>.lua`:
 * the extraction reads the words of a map point that names itself from there (`readMdtStrings` in
 * mdt-dungeon.mjs). Check a new one against the file names in that folder.
 */
export const WOWHEAD_LOCALES = [
  { lang: 'en', wowhead: 0, client: 'enUS' },
  { lang: 'fr', wowhead: 2, client: 'frFR' },
]

export const GENERATED_DIR = path.join(ROOT, 'src', 'data', 'generated')
export const PUBLIC_DIR = path.join(ROOT, 'public')
export const CONTENT_DIR = path.join(ROOT, 'content')

/** MDT's coordinate space (MainFrame.lua: sizex/sizey) and the tile grid. */
export const MDT_GEOMETRY = {
  coordWidth: 840,
  coordHeight: 560,
  tileCols: 15,
  tileRows: 10,
  tileSize: 128,
  get pixelWidth() {
    return this.tileCols * this.tileSize
  },
  get pixelHeight() {
    return this.tileRows * this.tileSize
  },
}

/** "Altar of Fangs" -> "altar-of-fangs", "King's Rest" -> "kings-rest" */
export function slugify(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // Apostrophes vanish rather than becoming a separator, otherwise "King's" -> "king-s".
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
