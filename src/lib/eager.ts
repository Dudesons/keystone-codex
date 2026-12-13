// ABOUTME: Registers every dungeon, label and card at start-up, read through eager globs.
// ABOUTME: Imported by main.tsx and the test setup; the codexData plugin, which runs in Node, must never reach it.

import { parseCardFile, type CardFile } from './cardFile'
import { registerCards } from './content'
import { registerDungeon, registerNpcs, registerSpells } from './data'
import type { Locale } from './i18n/locales'
import type { Dungeon, NpcEntry, SpellEntry } from './types'
import npcData from '../data/generated/npcs.json'
import spellData from '../data/generated/spells.json'

const modules = import.meta.glob<Dungeon>('../data/generated/*.json', { eager: true, import: 'default' })

/** `../../content/<slug>/<file>.md`, with an optional `.<locale>` before the extension. */
const files = import.meta.glob<string>('../../content/**/*.md', { eager: true, query: '?raw', import: 'default' })

// Dungeon files are the ones carrying an `enemies` list (excludes dungeons/spells).
for (const module of Object.values(modules)) {
  if (Array.isArray((module as Dungeon)?.enemies)) registerDungeon(module)
}
registerSpells(spellData as unknown as Record<string, SpellEntry>)
registerNpcs(npcData as unknown as Record<string, NpcEntry>)

const groups = new Map<string, { slug: string; locale: Locale; cards: CardFile[] }>()
for (const [path, raw] of Object.entries(files)) {
  const parsed = parseCardFile(path, raw)
  if (!parsed) continue
  const key = `${parsed.slug}/${parsed.locale}`
  const group = groups.get(key) ?? { slug: parsed.slug, locale: parsed.locale, cards: [] }
  group.cards.push(parsed.card)
  groups.set(key, group)
}
for (const { slug, locale, cards } of groups.values()) registerCards(slug, locale, cards)
