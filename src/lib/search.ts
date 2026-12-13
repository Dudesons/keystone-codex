// ABOUTME: The index behind the search palette: every mob, its names, its ids and its spells.
// ABOUTME: One entry per mob; a spell match resolves to the mobs that cast it.

/**
 * Searching the codex.
 *
 * Every result is a mob, because a mob already has an address — `/d/<slug>/codex/mob/<npcId>` —
 * and a spell has none. A spell match therefore resolves to the mobs that cast it, which is also
 * the question behind searching for one: where do I meet this.
 *
 * The index spans every dungeon, so it is built at build time — the codexData plugin runs
 * buildIndex over every dungeon — and loaded when the palette opens. It is one per locale,
 * because a mob's name and its spells' names both change with the language.
 */

import { dungeonList, getLookup, getNpcLabel, getSpell } from './data'
import { getIndicators } from './indicators'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import type { Rank, Threat } from './content'
import { currentSeason, seasonList, seasonOf } from './seasons'
import type { Season, SeasonStatus } from './types'

/** Rows shown at once. The total is reported alongside, so a cap never reads as "that is all". */
export const SEARCH_LIMIT = 20

export interface SearchHit {
  slug: string
  dungeonName: string
  npcId: number
  name: string
  displayId?: number
  threat?: Threat
  rank?: Rank
  /** The spell that matched, set only when the mob's own name did not. */
  viaSpell?: string
  /** Set only for a dungeon outside the current season, so a global list can say where a hit lives. */
  season?: { expansion: string; number: number; status: SeasonStatus }
}

export interface SearchResults {
  /** At most `SEARCH_LIMIT` of them. */
  hits: SearchHit[]
  total: number
}

/**
 * Folds a string to what a reader can be expected to type: no case, no accents, no punctuation,
 * no spaces. `Nal'orakk`, `nal orakk` and `nalorakk` all fold to the same thing, which is the
 * point — a name is read in a guide and typed from memory.
 */
export const foldForSearch = (text: string): string =>
  text
    .normalize('NFD')
    // Written as escapes rather than as the literal combining marks, which are invisible in an
    // editor and survive a copy only by luck.
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

export interface IndexedSpell {
  id: number
  name: string
  folded: string
}

export interface SearchEntry {
  slug: string
  dungeonName: string
  npcId: number
  displayId?: number
  label: string
  /** The localized name and the English one, folded. Often identical, sometimes not. */
  folded: string[]
  spells: IndexedSpell[]
  threat?: Threat
  rank?: Rank
}

export function buildIndex(locale: Locale): SearchEntry[] {
  const entries: SearchEntry[] = []

  for (const summary of dungeonList) {
    const lookup = getLookup(summary.slug)
    if (!lookup) continue

    // `enemyById` holds one row per npc id. `dungeon.enemies` repeats a mob that MDT lists
    // twice, and a mob is one card, so it would be one hit shown twice.
    for (const enemy of lookup.enemyById.values()) {
      const label = getNpcLabel(enemy, locale).name
      const { threat, rank } = getIndicators(summary.slug, enemy, locale)

      const spells: IndexedSpell[] = []
      for (const ref of enemy.spells) {
        // MDT references spells Wowhead has no entry for; an unnamed spell is still searchable
        // by its id, which is why the id is kept whatever the name turns out to be.
        const name = getSpell(ref.id, locale)?.name ?? ''
        spells.push({ id: ref.id, name, folded: foldForSearch(name) })
      }

      entries.push({
        slug: summary.slug,
        dungeonName: summary.englishName,
        npcId: enemy.id,
        displayId: enemy.displayId,
        label,
        folded: [...new Set([foldForSearch(label), foldForSearch(enemy.name)])].filter(Boolean),
        spells,
        threat,
        rank,
      })
    }
  }

  return entries
}

const indexes = new Map<Locale, SearchEntry[]>()

/** The palette registers the index the build wrote out for its language. */
export function registerSearchIndex(locale: Locale, entries: SearchEntry[]): void {
  indexes.set(locale, entries)
}

/** Whether the index for `locale` is registered, so the palette can search at once. */
export const hasSearchIndex = (locale: Locale): boolean => indexes.has(locale)

/** Indexes built here from the stores, for a language no index was registered for. */
const builtHere = new Map<Locale, SearchEntry[]>()

function getIndex(locale: Locale): SearchEntry[] {
  const held = indexes.get(locale) ?? builtHere.get(locale)
  if (held) return held
  const built = buildIndex(locale)
  builtHere.set(locale, built)
  return built
}

/**
 * Ranking tiers, best first. Determinism is what lets a test pin an order at all, so the sort
 * falls through to the mob's own name rather than leaving ties to iteration order.
 */
const EXACT = 0
const PREFIX = 1
const CONTAINS = 2
const VIA_SPELL = 3

interface Scored {
  entry: SearchEntry
  tier: number
  viaSpell?: string
}

/** A mob's own name against the folded query. Returns nothing when no name matches. */
function nameTier(entry: SearchEntry, folded: string): number | undefined {
  let best: number | undefined
  for (const name of entry.folded) {
    const tier =
      name === folded
        ? EXACT
        : name.startsWith(folded)
          ? PREFIX
          : name.includes(folded)
            ? CONTAINS
            : undefined
    if (tier !== undefined && (best === undefined || tier < best)) best = tier
  }
  return best
}

function scoreByName(entries: SearchEntry[], folded: string): Scored[] {
  const scored: Scored[] = []
  for (const entry of entries) {
    const tier = nameTier(entry, folded)
    if (tier !== undefined) {
      scored.push({ entry, tier })
      continue
    }
    const spell = entry.spells.find((s) => s.folded && s.folded.includes(folded))
    if (spell) scored.push({ entry, tier: VIA_SPELL, viaSpell: spell.name })
  }
  return scored
}

/** An id is pasted, not explored, so it matches exactly or not at all. */
function scoreById(entries: SearchEntry[], id: number): Scored[] {
  const scored: Scored[] = []
  for (const entry of entries) {
    if (entry.npcId === id) {
      scored.push({ entry, tier: EXACT })
      continue
    }
    const spell = entry.spells.find((s) => s.id === id)
    // A spell with no Wowhead entry still matches its id; the row falls back to the id itself
    // rather than claiming an empty name.
    if (spell) scored.push({ entry, tier: VIA_SPELL, viaSpell: spell.name || String(spell.id) })
  }
  return scored
}

const toHit =
  (seasons: Season[]) =>
  ({ entry, viaSpell }: Scored): SearchHit => {
    const of = seasonOf(entry.slug, seasons)
    const outside = of && of.status !== 'current' ? of : undefined
    return {
      slug: entry.slug,
      dungeonName: entry.dungeonName,
      npcId: entry.npcId,
      name: entry.label,
      displayId: entry.displayId,
      threat: entry.threat,
      rank: entry.rank,
      viaSpell,
      ...(outside && { season: { expansion: outside.expansion, number: outside.number, status: outside.status } }),
    }
  }

/**
 * `seasons` is the real list everywhere but in tests, which give the current season another status
 * to see how a preview or archived hit ranks and reads.
 */
export function search(
  query: string,
  locale: Locale = DEFAULT_LOCALE,
  currentSlug?: string,
  seasons: Season[] = seasonList,
): SearchResults {
  const trimmed = query.trim()
  if (!trimmed) return { hits: [], total: 0 }

  const entries = getIndex(locale)
  let scored: Scored[]

  if (/^\d+$/.test(trimmed)) {
    scored = scoreById(entries, Number(trimmed))
  } else {
    const folded = foldForSearch(trimmed)
    // An all-punctuation query folds to nothing, and `''.startsWith('')` is true — so without
    // this the whole corpus comes back. Checked before scoring, not after.
    if (!folded) return { hits: [], total: 0 }
    scored = scoreByName(entries, folded)
  }

  // After the open page's own dungeon, so a reader inside an archived dungeon still meets its mobs
  // first; before the name, so the season players are running outranks the alphabet.
  const current = new Set(currentSeason(seasons).dungeons)
  scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      Number(b.entry.slug === currentSlug) - Number(a.entry.slug === currentSlug) ||
      Number(current.has(b.entry.slug)) - Number(current.has(a.entry.slug)) ||
      a.entry.label.localeCompare(b.entry.label) ||
      a.entry.npcId - b.entry.npcId,
  )

  return { hits: scored.slice(0, SEARCH_LIMIT).map(toHit(seasons)), total: scored.length }
}
