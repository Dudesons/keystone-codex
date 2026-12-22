// ABOUTME: Access to the MDT data extracted into src/data/generated/, held in stores that loading fills.
// ABOUTME: Resolves dungeons, lookups, spells per language, and the asset and Wowhead URLs.

/**
 * Access to the data extracted from MDT.
 *
 * The stores below start empty: a dungeon's file and its labels are registered when it is loaded
 * (`register.ts`), and the getters read whatever has been registered — a dungeon of the index read
 * before its load throws `DungeonNotLoadedError`. `dungeonList` and `mdtRelease` are the exception
 * — small, and needed by every page, they are imported outright.
 */

import type {
  Clone,
  CloneRef,
  Dungeon,
  DungeonSummary,
  Enemy,
  NpcEntry,
  NpcText,
  Pack,
  Spell,
  SpellEntry,
} from './types'
import { convexHull, expandPolygon, toPixels } from './geometry'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import { mobsByNpc } from './npcs'
import dungeonIndex from '../data/generated/dungeons.json'
import mdtMeta from '../data/generated/mdt.json'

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

export const dungeonList = dungeonIndex as DungeonSummary[]

/** Whether a slug names a dungeon of the index — a page's test before it loads anything. */
export const isDungeon = (slug: string): boolean => dungeonList.some((d) => d.slug === slug)

/**
 * A dungeon's name in the reader's language, as MDT's own dungeon menu shows it.
 *
 * Read from `dungeons.json`, which the main chunk holds, so a name never waits for its dungeon to
 * load. Falls back to English, then to `englishName` for a dungeon archived before names were
 * extracted, then to the slug for a folder that is no dungeon. `list` is the real index everywhere
 * but in tests.
 */
export function dungeonName(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
  list: DungeonSummary[] = dungeonList,
): string {
  const summary = list.find((d) => d.slug === slug)
  return summary?.text?.[locale]?.name ?? summary?.text?.[DEFAULT_LOCALE]?.name ?? summary?.englishName ?? slug
}

const dungeons = new Map<string, Dungeon>()
const spells = new Map<string, SpellEntry>()
const npcs = new Map<string, NpcEntry>()
const lookupCache = new Map<string, DungeonLookup>()

/** A dungeon's MDT data. Replaces whatever was registered under its slug, lookup included. */
export function registerDungeon(dungeon: Dungeon): void {
  dungeons.set(dungeon.slug, dungeon)
  lookupCache.delete(dungeon.slug)
}

/**
 * Labels arrive a language at a time — the default with a dungeon's base, a translation with its
 * own bundle — so an entry already held keeps the languages it has and gains the new one.
 */
function mergeText<T extends { text: object }>(store: Map<string, T>, entries: Record<string, T>): void {
  for (const [id, entry] of Object.entries(entries)) {
    const held = store.get(id)
    store.set(id, held ? { ...held, ...entry, text: { ...held.text, ...entry.text } } : entry)
  }
}

export const registerSpells = (entries: Record<string, SpellEntry>): void => mergeText(spells, entries)
export const registerNpcs = (entries: Record<string, NpcEntry>): void => mergeText(npcs, entries)

/**
 * A dungeon the codex knows, read before its bundle was loaded. Thrown rather than answered with
 * `undefined`: a mob with no entry still renders, so a missing load would show a page of empty
 * cards and report nothing.
 */
export class DungeonNotLoadedError extends Error {
  constructor(slug: string, locale?: Locale) {
    super(`Dungeon "${slug}"${locale ? ` in "${locale}"` : ''} was read before it was loaded: await loadDungeon() first.`)
    this.name = 'DungeonNotLoadedError'
  }
}

export function getDungeon(slug: string): Dungeon | undefined {
  const dungeon = dungeons.get(slug)
  if (!dungeon && isDungeon(slug)) throw new DungeonNotLoadedError(slug)
  return dungeon
}

/**
 * A spell in the requested language, falling back to the default one.
 *
 * A locale can be missing a spell entirely — Wowhead does not translate everything, and a
 * fresh spell shows up in English first — so the fallback is the normal path, not an error.
 */
export function getSpell(id: number, locale: Locale = DEFAULT_LOCALE): Spell | undefined {
  const entry = spells.get(String(id))
  if (!entry) return undefined
  const text = entry.text[locale] ?? entry.text[DEFAULT_LOCALE]
  if (!text) return undefined
  return { id: entry.id, icon: entry.icon, ...text }
}

/**
 * MDT's placeholder for a creature it files under no type. Not a type, and not a word to put
 * in front of a French reader — it is dropped rather than translated.
 */
const MDT_NO_TYPE = 'Not specified'

/**
 * A mob's name and creature type in the requested language.
 *
 * Both fall back rather than leaving a hole, and they fall back to different things because
 * they come from different places. The **name** is MDT's in English, read from the mob itself: the
 * label table keeps the name MDT had when the label was fetched, and one name for an npc id MDT
 * lists several times. An id Wowhead never answered for therefore still has a name — which is what
 * keeps "a mob with no entry still renders" true here as well. The **type** prefers Wowhead's, since MDT's is a capture that
 * has drifted in places, and drops back to MDT's for the creatures Wowhead files under none:
 * an English "Totem" in a French card beats an empty space.
 */
export function getNpcLabel(enemy: Enemy, locale: Locale = DEFAULT_LOCALE): NpcText {
  const text = npcs.get(String(enemy.id))?.text
  const mdtType = enemy.creatureType === MDT_NO_TYPE ? undefined : enemy.creatureType
  return {
    name: (locale === DEFAULT_LOCALE ? undefined : text?.[locale]?.name) ?? enemy.name,
    type: text?.[locale]?.type ?? text?.[DEFAULT_LOCALE]?.type ?? mdtType,
  }
}

/** Stable key of a clone within a dungeon. */
export const cloneKey = (enemyIdx: number, cloneIdx: number) => `${enemyIdx}:${cloneIdx}`

export const parseCloneKey = (key: string): CloneRef => {
  const [enemyIdx, cloneIdx] = key.split(':').map(Number)
  return { enemyIdx, cloneIdx }
}

export interface DungeonLookup {
  dungeon: Dungeon
  /** mdtIdx -> mob. MDT indices are sparse, so no access by position. */
  enemyByIdx: Map<number, Enemy>
  cloneByKey: Map<string, { enemy: Enemy; clone: Clone }>
  packs: Map<number, Pack>
  /** Lone clones (`g` null), each pulled on its own. */
  loners: CloneRef[]
  /** One mob per npc id, with the spells of every entry MDT lists under it: see `mobsByNpc`. */
  enemyById: Map<number, Enemy>
  /**
   * Whether MDT declares any CC at all for this dungeon.
   *
   * A mob's empty `cc` list is ambiguous on its own: it reads the same whether MDT knows the
   * mob resists everything or simply has nothing on file. The dungeon settles it — MDT fills
   * CC in per dungeon, so a pool where not one mob declares anything is an unfilled dungeon,
   * not a pool of universally immune mobs.
   */
  hasCcData: boolean
}

export function getLookup(slug: string): DungeonLookup | undefined {
  const cached = lookupCache.get(slug)
  if (cached) return cached

  const dungeon = getDungeon(slug)
  if (!dungeon) return undefined

  const enemyByIdx = new Map<number, Enemy>()
  const cloneByKey = new Map<string, { enemy: Enemy; clone: Clone }>()
  const packMembers = new Map<number, CloneRef[]>()
  const loners: CloneRef[] = []

  for (const enemy of dungeon.enemies) {
    enemyByIdx.set(enemy.mdtIdx, enemy)
    for (const clone of enemy.clones) {
      cloneByKey.set(cloneKey(enemy.mdtIdx, clone.mdtIdx), { enemy, clone })
      const ref = { enemyIdx: enemy.mdtIdx, cloneIdx: clone.mdtIdx }
      if (clone.g == null) loners.push(ref)
      else {
        const list = packMembers.get(clone.g)
        if (list) list.push(ref)
        else packMembers.set(clone.g, [ref])
      }
    }
  }

  const packs = new Map<number, Pack>()
  for (const [g, members] of packMembers) {
    const points = members.map((m) => {
      const entry = cloneByKey.get(cloneKey(m.enemyIdx, m.cloneIdx))!
      return toPixels(entry.clone.x, entry.clone.y)
    })
    const count = members.reduce(
      (n, m) => n + (cloneByKey.get(cloneKey(m.enemyIdx, m.cloneIdx))!.enemy.count ?? 0),
      0,
    )
    packs.set(g, {
      g,
      members,
      count,
      center: {
        x: points.reduce((s, p) => s + p.x, 0) / points.length,
        y: points.reduce((s, p) => s + p.y, 0) / points.length,
      },
      hull: expandPolygon(convexHull(points), 26),
    })
  }

  const lookup: DungeonLookup = {
    dungeon,
    enemyByIdx,
    enemyById: mobsByNpc(dungeon.enemies),
    cloneByKey,
    packs,
    loners,
    hasCcData: dungeon.enemies.some((e) => e.cc.length > 0),
  }
  lookupCache.set(slug, lookup)
  return lookup
}

/** Forces contributed by a set of clones. */
export function countForces(lookup: DungeonLookup, refs: Iterable<CloneRef>): number {
  let total = 0
  for (const ref of refs) {
    const entry = lookup.cloneByKey.get(cloneKey(ref.enemyIdx, ref.cloneIdx))
    if (entry) total += entry.enemy.count
  }
  return total
}

export const iconUrl = (icon: string) => `${import.meta.env.BASE_URL}icons/${icon}.jpg`
export const portraitUrl = (displayId: number) =>
  `${import.meta.env.BASE_URL}portraits/${displayId}.webp`
export const mapUrl = (slug: string) => `${import.meta.env.BASE_URL}maps/${slug}.webp`

/**
 * Wowhead in the reader's language. English lives at the root of the domain and takes no
 * prefix, every other language gets one — hence the special case rather than a plain join.
 *
 * A spell only the test realm has is on the test realm's site, which exists in English alone.
 */
export const wowheadUrl = (spellId: number, locale: Locale = DEFAULT_LOCALE) => {
  const site = spells.get(String(spellId))?.ptr ? 'ptr-2/' : locale === 'en' ? '' : `${locale}/`
  return `https://www.wowhead.com/${site}spell=${spellId}`
}
