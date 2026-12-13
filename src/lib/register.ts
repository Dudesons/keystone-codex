// ABOUTME: Registers a dungeon's bundles with the stores data.ts and content.ts read from.
// ABOUTME: The one path both the browser's loader and the build-time plugin take from a bundle to the stores.

import type { BaseBundle, LocaleBundle } from './bundle'
import { registerCards } from './content'
import { registerDungeon, registerNpcs, registerSpells } from './data'
import { DEFAULT_LOCALE } from './i18n/locales'

export function registerBundle(bundle: BaseBundle): void {
  if (bundle.dungeon) registerDungeon(bundle.dungeon)
  registerSpells(bundle.spells)
  registerNpcs(bundle.npcs)
  registerCards(bundle.slug, DEFAULT_LOCALE, bundle.cards)
}

/** Its labels merge into the base's entries, so the two can be registered in either order. */
export function registerTranslationBundle(bundle: LocaleBundle): void {
  registerSpells(bundle.spells)
  registerNpcs(bundle.npcs)
  registerCards(bundle.slug, bundle.locale, bundle.cards)
}
