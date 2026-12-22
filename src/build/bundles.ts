// ABOUTME: Reads one dungeon's files off disk into the bundles the codexData plugin serves: a base, and one per language.
// ABOUTME: Node only — the plugin and its tests call it; the browser receives its output as data.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectSpellIds } from '../../scripts/spell-ids.mjs'
import type { BaseBundle, LocaleBundle } from '../lib/bundle'
import { parseCardFile, type CardFile } from '../lib/cardFile'
import { DEFAULT_LOCALE, type Locale } from '../lib/i18n/locales'
import type { Dungeon, DungeonSummary, NpcEntry, SpellEntry } from '../lib/types'

const GENERATED = join('src', 'data', 'generated')
const CONTENT = 'content'

const readJson = <T>(root: string, ...parts: string[]): T =>
  JSON.parse(readFileSync(join(root, ...parts), 'utf8')) as T

/**
 * Every slug a page or a test can load, sorted: each dungeon `dungeons.json` lists, and each folder
 * under `content/` — which is how `__fixtures__` stays loadable without being a dungeon.
 */
export function listSlugs(root: string): string[] {
  const dungeons = readJson<DungeonSummary[]>(root, GENERATED, 'dungeons.json').map((d) => d.slug)
  const folders = readdirSync(join(root, CONTENT), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  return [...new Set([...dungeons, ...folders])].sort()
}

/**
 * The dungeon's generated file, or nothing for a folder under `content/` that has none.
 *
 * A mob loses its `displayId` when the site has no portrait for it, which is common in a preview:
 * Wowhead has none for a creature only the test realm has. Every view knows how to draw a mob with
 * no portrait, and none could hide a missing one on the map: the browser reports the failed image
 * before React has mounted it.
 */
function readDungeon(root: string, slug: string): Dungeon | undefined {
  if (!existsSync(join(root, GENERATED, `${slug}.json`))) return undefined
  const dungeon = readJson<Dungeon>(root, GENERATED, `${slug}.json`)
  const portraits = new Set(readdirSync(join(root, 'public', 'portraits')))
  const enemies = dungeon.enemies.map(({ displayId, ...enemy }) =>
    portraits.has(`${displayId}.webp`) ? { ...enemy, displayId } : enemy,
  )
  return { ...dungeon, enemies }
}

/** The dungeon's cards in one language, by file name, so a bundle reads the same on every machine. */
function readCards(root: string, slug: string, locale: Locale): CardFile[] {
  const dir = join(root, CONTENT, slug)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .flatMap((file) => {
      const parsed = parseCardFile(`${CONTENT}/${slug}/${file}`, readFileSync(join(dir, file), 'utf8'))
      return parsed?.locale === locale ? [parsed.card] : []
    })
}

/**
 * The labels of `ids`, each keeping one language's text. An id the label file lacks is left out —
 * the app names such a spell by its id. The base keeps an entry even with no text, for its icon; a
 * translation leaves out what Wowhead did not translate, since the base already falls back.
 */
function pickLabels<T extends { text: Partial<Record<Locale, unknown>> }>(
  all: Record<string, T>,
  ids: number[],
  locale: Locale,
): Record<string, T> {
  const picked: Record<string, T> = {}
  for (const id of ids) {
    const entry = all[String(id)]
    const text = entry?.text[locale]
    if (!entry || (text === undefined && locale !== DEFAULT_LOCALE)) continue
    picked[id] = { ...entry, text: text === undefined ? {} : { [locale]: text } }
  }
  return picked
}

const spellIdsOf = (dungeon?: Dungeon): number[] => (dungeon ? collectSpellIds([dungeon]) : [])
const npcIdsOf = (dungeon?: Dungeon): number[] => [...new Set((dungeon?.enemies ?? []).map((e) => e.id))]

function labels(root: string, dungeon: Dungeon | undefined, locale: Locale) {
  return {
    spells: pickLabels(readJson<Record<string, SpellEntry>>(root, GENERATED, 'spells.json'), spellIdsOf(dungeon), locale),
    npcs: pickLabels(readJson<Record<string, NpcEntry>>(root, GENERATED, 'npcs.json'), npcIdsOf(dungeon), locale),
  }
}

export function readBaseBundle(root: string, slug: string): BaseBundle {
  const dungeon = readDungeon(root, slug)
  return {
    slug,
    ...(dungeon && { dungeon }),
    cards: readCards(root, slug, DEFAULT_LOCALE),
    ...labels(root, dungeon, DEFAULT_LOCALE),
  }
}

export function readLocaleBundle(root: string, slug: string, locale: Locale): LocaleBundle {
  return {
    slug,
    locale,
    cards: readCards(root, slug, locale),
    ...labels(root, readDungeon(root, slug), locale),
  }
}
