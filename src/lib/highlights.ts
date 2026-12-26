// ABOUTME: Turns a dungeon's written codex into the three lists the highlights page shows.
// ABOUTME: Pure derivation — no React, no new data: writing a mob card fills the page in.

/**
 * The dungeon briefing, derived.
 *
 * Everything here already exists one mob at a time in `content/**.md`; this module is what
 * reads it as a whole. Nothing is authored for the page itself apart from the optional
 * `bosses:` order, so a mob card written tomorrow raises the page with no code change.
 *
 * A row is a **mob**, not a spell. Measured over the real content, one row per spell puts 52
 * rows in Temple of Sethraliss against 29 per mob — and the mob is also the unit a player
 * thinks in.
 */

import type { Enemy } from './types'
import { getLookup, getNpcLabel, getSpell } from './data'
import {
  getDungeonContent,
  getMobContent,
  inlineMarkdown,
  type Rank,
  type SpellTag,
  type Threat,
} from './content'
import { getIndicators } from './indicators'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import type { Tip } from './tips'

/** One chip on a mob's row. Several ids can carry one name; the chip is the name. */
export interface HighlightSpell {
  ids: number[]
  name: string
  icon: string
  tags: SpellTag[]
  /** From MDT, exactly as the codex badges use it. */
  interruptible: boolean
  dispel: string[]
}

/** A row of the table, and equally a card of the boss block — the shape is the same. */
export interface HighlightMob {
  npcId: number
  name: string
  displayId?: number
  threat?: Threat
  role?: string
  /** Boss or miniboss, as the card declares it. `MobTable` marks a miniboss in place. */
  rank?: Rank
  /** The `trap:` sentence as inline HTML, absent when the card holds none. */
  trapHtml?: string
  spells: HighlightSpell[]
}

export interface HighlightTrap {
  npcId: number
  mobName: string
  threat?: Threat
  html: string
}

/**
 * A mob's tips, on the briefing page.
 *
 * Unlike the traps list, this one is not an overflow of the mob table: it holds every mob with
 * tips, shortlisted or not. The table's shortlist drops any mob without a `prio: 1` spell that
 * clears `earnsARow`, and a tip is worth reading whatever the mob's threat.
 */
export interface HighlightTip {
  npcId: number
  mobName: string
  threat?: Threat
  tips: Tip[]
  /** The list fell back to the base language — `MobTips` marks the section with it. */
  fallback: boolean
}

export interface DungeonHighlights {
  /**
   * The shortlist: non-boss mobs with a `prio: 1` spell that also clear `earnsARow`, most
   * dangerous first. Smaller than the set of mobs carrying a trap.
   */
  mobs: HighlightMob[]
  /**
   * Non-boss mobs holding a `trap:` sentence whose mob did **not** earn a row — a shortlisted
   * mob's trap sits on its row instead (`HighlightMob.trapHtml`), so nothing is shown twice.
   */
  traps: HighlightTrap[]
  /** Every boss, in the declared or the `mdtIdx` order. */
  bosses: HighlightMob[]
  /** Every mob carrying tips, shortlisted or not, most dangerous first. */
  tips: HighlightTip[]
}

const THREAT_RANK: Record<Threat, number> = { lethal: 0, high: 1, medium: 2, low: 3 }

/** An unassessed mob sorts last: "not judged yet" is not "harmless". */

/**
 * Whether a mob earns a row on the briefing, once it has a `prio: 1` spell to show.
 *
 * The table is a shortlist, not a census: it keeps the mobs a group has to plan around and
 * drops the rest. `low` is dropped because it was judged harmless, and an unrated mob is
 * dropped with it — measured over the pool that is 36 and 54 mobs respectively, and without
 * both cuts the shortlist is 191 rows rather than 104.
 *
 * A mob nobody has rated therefore does not appear here at all. That is deliberate and it is
 * the price of the shortlist: writing its `threat` is what brings it back.
 *
 * `rank !== undefined` reads as "any rank", but only a miniboss can reach it: a boss leaves the
 * loop one branch above. Written this way it stays correct if a third rank is ever added.
 */
function earnsARow(threat?: Threat, rank?: Rank): boolean {
  return threat === 'lethal' || threat === 'high' || threat === 'medium' || rank !== undefined
}
const rankOf = (threat?: Threat) => (threat ? THREAT_RANK[threat] : 4)

/**
 * The order of the briefing's rows: most dangerous first, then by name as `locale` sorts it. Shared
 * by the Overview's table and a route's briefing, so a mob sits in the same place on both.
 */
export const byThreatThenName =
  (locale: Locale) =>
  (a: Pick<HighlightMob, 'threat' | 'name'>, b: Pick<HighlightMob, 'threat' | 'name'>): number =>
    rankOf(a.threat) - rankOf(b.threat) || a.name.localeCompare(b.name, locale)

/**
 * A mob's `prio: 1` spells, one chip per resolved name.
 *
 * Deduplication is a correctness rule, not a volume control. It exists so that two ids of one
 * spell on one mob, tagged `tank` under one id and `dodge` under the other, read as one chip
 * carrying both tags, instead of as two chips contradicting each other.
 *
 * Exported for a direct unit test, the same precedent as `orderBosses` below: MDT 6.3.20 folded
 * every set of same-named spells on a Season 2 mob into one id, so no card in the pool carries
 * two `prio: 1` ids of one name any more, and the merge has no path to a test through
 * `getHighlights` alone. Nothing promises the next season's data arrives folded.
 */
export function chipsOf(slug: string, enemy: Enemy, locale: Locale): HighlightSpell[] {
  const content = getMobContent(slug, enemy.id, locale)
  if (!content?.spells) return []

  const mdt = new Map(enemy.spells.map((s) => [s.id, s]))
  const byName = new Map<string, HighlightSpell>()

  for (const note of content.spells) {
    if (note.prio !== 1) continue
    const id = Number(note.id)
    const spell = getSpell(id, locale)
    // Same fallback as `kickList`: a spell Wowhead has not served still has to render.
    const name = spell?.name ?? `#${id}`
    const tag = note.tag && note.tag !== 'todo' ? note.tag : undefined

    const chip = byName.get(name)
    if (!chip) {
      byName.set(name, {
        ids: [id],
        name,
        icon: spell?.icon ?? '',
        tags: tag ? [tag] : [],
        interruptible: mdt.get(id)?.interruptible === true,
        dispel: [...(mdt.get(id)?.dispel ?? [])],
      })
      continue
    }

    chip.ids.push(id)
    if (tag && !chip.tags.includes(tag)) chip.tags.push(tag)
    if (mdt.get(id)?.interruptible) chip.interruptible = true
    for (const d of mdt.get(id)?.dispel ?? []) if (!chip.dispel.includes(d)) chip.dispel.push(d)
  }

  return [...byName.values()]
}

/**
 * Boss order.
 *
 * `encounterID` groups nothing usable — the three bosses of Altar of Fangs all report 2880 —
 * so `mdtIdx` is the fallback, and a dungeon that knows better says so in `_dungeon.md`.
 * Ids the declaration does not mention keep their `mdtIdx` place at the end, so a partial or
 * stale list degrades to the fallback instead of hiding a boss.
 *
 * Exported for a direct unit test, the same precedent as `inlineMarkdown`/`isRole` in
 * `content.ts` and `npcIdList`: real content only ever exercises a complete, accurate
 * declaration (King's Rest names all six of its bosses), so the omitted-boss and
 * stale-id branches below have no path to a test through `getHighlights` alone.
 */
export function orderBosses(bosses: HighlightMob[], byIdx: number[], declared?: number[]): HighlightMob[] {
  const position = new Map(byIdx.map((id, i) => [id, i]))
  if (declared) declared.forEach((id, i) => position.set(id, i - declared.length))
  return [...bosses].sort((a, b) => (position.get(a.npcId) ?? 0) - (position.get(b.npcId) ?? 0))
}

/**
 * What the cards say about one MDT enemy entry, as a row shows it: its name in the reader's
 * language, its threat, role and rank, its trap sentence and its `prio: 1` chips.
 *
 * Whether the mob earns a row is not decided here: `getHighlights` keeps a shortlist, and a route's
 * briefing lists every mob of a pull. A mob with no card still gives a row, with its MDT name, the
 * rank MDT flags and no chip.
 */
export function highlightMob(slug: string, enemy: Enemy, locale: Locale): HighlightMob {
  const content = getMobContent(slug, enemy.id, locale)
  return {
    npcId: enemy.id,
    // Wowhead localizes creature names; MDT only has English. Every other view goes through
    // getNpcLabel, so a briefing naming its mobs in English beside a French codex would be the
    // one place the two disagree. The alphabetical tie-break sorts on this name, which is why
    // it is resolved here rather than in the components.
    name: getNpcLabel(enemy, locale).name,
    displayId: enemy.displayId,
    threat: content?.threat,
    role: content?.role,
    rank: getIndicators(slug, enemy, locale).rank,
    trapHtml: inlineMarkdown(content?.trap) || undefined,
    spells: chipsOf(slug, enemy, locale),
  }
}

const EMPTY: DungeonHighlights = { mobs: [], traps: [], bosses: [], tips: [] }

// Keyed by locale, like `indicators.ts`: the chip names, and therefore the alphabetical
// tie-break, are not the same string from one language to the next.
const cache = new Map<string, DungeonHighlights>()

/** Forgets every computed entry: the stores they were computed from have changed. */
export const clearHighlights = (): void => cache.clear()

export function getHighlights(slug: string, locale: Locale = DEFAULT_LOCALE): DungeonHighlights {
  const key = `${locale}/${slug}`
  const hit = cache.get(key)
  if (hit) return hit

  const lookup = getLookup(slug)
  if (!lookup) {
    cache.set(key, EMPTY)
    return EMPTY
  }

  const mobs: HighlightMob[] = []
  const traps: HighlightTrap[] = []
  const bosses: HighlightMob[] = []
  const tips: HighlightTip[] = []
  const bossOrder: number[] = []

  // `enemyById` is already unique per NPC: MDT can list the same mob several times in
  // `dungeon.enemies`, and the codex writes it one card, not one per entry.
  for (const enemy of lookup.enemyById.values()) {
    const content = getMobContent(slug, enemy.id, locale)
    const mob = highlightMob(slug, enemy, locale)
    const { name, rank, spells } = mob

    if (content?.tips?.length) {
      tips.push({
        npcId: enemy.id,
        mobName: name,
        threat: content.threat,
        tips: content.tips,
        fallback: content.fallback.tips,
      })
    }

    if (rank === 'boss') {
      bossOrder.push(enemy.id)
      bosses.push(mob)
      continue
    }

    const hasRow = spells.length > 0 && earnsARow(content?.threat, rank)

    if (hasRow) mobs.push(mob)

    if (content?.trap && !hasRow) {
      traps.push({
        npcId: enemy.id,
        mobName: name,
        threat: content.threat,
        html: inlineMarkdown(content.trap),
      })
    }
  }

  mobs.sort(byThreatThenName(locale))
  traps.sort(
    (a, b) => rankOf(a.threat) - rankOf(b.threat) || a.mobName.localeCompare(b.mobName, locale),
  )
  tips.sort(
    (a, b) => rankOf(a.threat) - rankOf(b.threat) || a.mobName.localeCompare(b.mobName, locale),
  )

  const highlights: DungeonHighlights = {
    mobs,
    traps,
    bosses: orderBosses(bosses, bossOrder, getDungeonContent(slug, locale)?.bosses),
    tips,
  }
  cache.set(key, highlights)
  return highlights
}
