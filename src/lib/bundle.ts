// ABOUTME: The shapes the codexData plugin hands the app: a dungeon's base bundle and one bundle per translated language.
// ABOUTME: Plain data, built in Node at build time and registered with the stores when a page needs the dungeon.

import type { CardFile } from './cardFile'
import type { Locale } from './i18n/locales'
import type { SearchEntry } from './search'
import type { Dungeon, NpcEntry, SpellEntry } from './types'

/**
 * What every reader of a dungeon loads. `dungeon` is absent for a folder under `content/` that has
 * no MDT file — `__fixtures__`. Labels hold the default language's text only.
 */
export interface BaseBundle {
  slug: string
  dungeon?: Dungeon
  cards: CardFile[]
  spells: Record<string, SpellEntry>
  npcs: Record<string, NpcEntry>
}

/**
 * What a reader of one translated language loads on top of the base: that language's cards, and
 * its text for the base's spells and creatures. Never read alone — a translation is layered over
 * its base field by field, and its labels merge into the base's entries.
 */
export interface LocaleBundle {
  slug: string
  locale: Locale
  cards: CardFile[]
  spells: Record<string, SpellEntry>
  npcs: Record<string, NpcEntry>
}

/** A virtual module's dynamic import, as the loader table holds it. */
export type CodexModule<T> = () => Promise<{ default: T }>

/** `virtual:codex/loaders`: for every slug, its base module and one module per translated language. */
export interface CodexLoaders {
  dungeons: Record<
    string,
    { base: CodexModule<BaseBundle>; locales: Partial<Record<Locale, CodexModule<LocaleBundle>>> }
  >
  search: Partial<Record<Locale, CodexModule<SearchEntry[]>>>
}
