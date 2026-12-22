// ABOUTME: The shapes of the data produced by the extraction scripts and consumed by the app.
// ABOUTME: The generated files match these exactly — changing one means regenerating the other.

/** Types of the data produced by `scripts/extract-mdt.mjs` and `scripts/fetch-assets.mjs`. */

import type { Locale } from './i18n/locales'

export interface Clone {
  /** Index as MDT references it in routes. Sparse: there are holes. */
  mdtIdx: number
  x: number
  y: number
  /** Pack id: clones sharing a `g` are pulled together. `null` = on its own. */
  g: number | null
  sublevel: number
  patrol?: { x: number; y: number }[]
}

export interface EnemySpell {
  id: number
  interruptible?: boolean
  dispel?: string[]
}

export interface Enemy {
  mdtIdx: number
  id: number
  name: string
  /** Forces contributed by one unit of this mob. */
  count: number
  health: number
  level: number
  scale: number
  displayId?: number
  creatureType?: string
  isBoss?: true
  /**
   * MDT's exemption from Fortified's ×1.2, which `MDT:CalculateEnemyHealth` honours. It is read
   * so that a dungeon whose MDT file sets it is not silently overstated. Absent from a dungeon archived before the extraction read it.
   */
  ignoreFortified?: true
  encounterID?: number
  instanceID?: number
  stealth?: true
  stealthDetect?: true
  /** Applicable CC, as MDT declares them (Stun, Fear, Silence…). */
  cc: string[]
  spells: EnemySpell[]
  clones: Clone[]
}

/**
 * A point of interest MDT draws on the map: a usable item, a dungeon entrance.
 *
 * `sublevel` comes from the key `mapPOIs` nests the entry under, not from the entry itself.
 * `type` stays a `string` rather than a union of the values seen today: the extraction passes
 * an unfamiliar type through on purpose, and a union would make that unrepresentable.
 */
export interface Poi {
  type: string
  x: number
  y: number
  sublevel: number
  /** Entrances draw larger than their nominal size. */
  sizeMult?: number
  /** A numbered point's number, which MDT puts in its title: in place of a `%d`, or after it. */
  index?: number
  /**
   * The spell a point stands for: an item's own, or the one `POI_SPELLS` gives a type MDT names
   * only in its code, such as Iron Docks' stars, which carry no `texture` and no `size`. `texture`
   * is a Blizzard file id, useless to us; `spellId` is not.
   *
   * A point that names itself instead, such as Murder Row's snitches, carries MDT's English key in
   * `name` and `description`, and in `text` each language's words for them, read from MDT's own
   * locale files. A dungeon extracted before the codex read those has no `text`.
   *
   * A graveyard or a shortcut MDT says what unlocks carries `text` alone, that condition being its
   * `description`: MDT keeps the key in a graveyard's `graveyardDescription`, and in its own code
   * for a shortcut (`POI_NOTES`).
   */
  info?: {
    texture?: number
    spellId?: number
    size?: number
    name?: string
    description?: string
    text?: Partial<Record<Locale, { name?: string; description?: string }>>
  }
}

/** A dungeon's name in one language, as MDT's own dungeon menu shows it. */
export interface DungeonText {
  name: string
}

export interface Dungeon {
  slug: string
  file: string
  /** The MDT release this dungeon was extracted from. An archived dungeon keeps the one it froze at. */
  mdtVersion: string
  mdtIndex: number
  /**
   * MDT's `mapInfo.englishName`: the dungeon's identity, which its slug is made from. The app does
   * not show it: it can differ from the English name the game shows ("King's Rest" against "Kings' Rest").
   */
  englishName: string
  /**
   * The dungeon's name per language, from MDT's string table. Missing from a dungeon archived before
   * names were extracted; `dungeonName` reads it and falls back.
   */
  text?: Partial<Record<Locale, DungeonText>>
  mapID?: number
  teleportId?: number
  textureFolder: string | null
  /** Forces required to complete the dungeon. */
  totalCount: number
  sublevelCount: number
  enemies: Enemy[]
  pois: Poi[]
}

export interface DungeonSummary {
  slug: string
  /** The dungeon's identity, as in `Dungeon`, which the app does not show. */
  englishName: string
  /** The dungeon's name per language, as in `Dungeon`. */
  text?: Partial<Record<Locale, DungeonText>>
  mdtIndex: number
  mapID?: number
  totalCount: number
  /**
   * How many units MDT flags `isBoss`, counted by the extraction — **not** how many bosses the
   * dungeon has, and never what to show a reader. MDT flags every unit that appears in an
   * encounter, so this reads 8 for Ruby Life Pools against the four its briefing lists. A card's
   * `rank` is what settles it, resolved once in `getIndicators`; count `getHighlights().bosses`
   * instead. Kept because it is MDT's own answer and the tests assert the disagreement.
   */
  bosses: number
  mobCount: number
  packCount: number
  textureFolder: string | null
}

/** Where a season stands: the one being played, the next one published early, or one that is over. */
export type SeasonStatus = 'current' | 'preview' | 'archived'

/** One row of seasons.json. `dungeons` are slugs, in the order the season lists them. */
export interface Season {
  id: string
  /** The expansion's English name, shown as written in every language. */
  expansion: string
  number: number
  status: SeasonStatus
  dungeons: string[]
}

/** The part of a spell that changes with the language, as Wowhead serves it per locale. */
export interface SpellText {
  name: string
  castTime?: string
  range?: string
  description?: string
}

/**
 * A `spells.json` entry: the id and the icon are the same in every language, so they sit
 * outside `text`, which carries one block per locale fetched.
 */
export interface SpellEntry {
  id: number
  /** Read from Wowhead's test realm, in English alone, because the live game lacks the spell. */
  ptr?: true
  icon: string
  text: Partial<Record<Locale, SpellText>>
}

/** A spell resolved for one language — what the UI consumes. */
export type Spell = SpellText & { id: number; icon: string }

/** The part of a creature that changes with the language, as Wowhead serves it per locale. */
export interface NpcText {
  name: string
  /** Absent for the creatures Wowhead files under no type at all. */
  type?: string
}

/** An `npcs.json` entry. The English name is MDT's, not Wowhead's — see `buildNpcText`. */
export interface NpcEntry {
  id: number
  /** Read from Wowhead's test realm, in English alone, because the live game lacks the creature. */
  ptr?: true
  text: Partial<Record<Locale, NpcText>>
}

/** Stable reference to one precise clone, in MDT indices. */
export interface CloneRef {
  enemyIdx: number
  cloneIdx: number
}

/** Group of clones sharing the same `g` — what a pull picks up in one go. */
export interface Pack {
  g: number
  members: CloneRef[]
  /** Total forces of the pack. */
  count: number
  center: { x: number; y: number }
  hull: { x: number; y: number }[]
}
