// ABOUTME: Loads the codex in a test the way a page does: through the real loader and the plugin's real modules.
// ABOUTME: loadEverything is for suites that sweep every dungeon; a test reading one dungeon loads that one.

import { loadableSlugs, loadDungeon } from '../lib/codex'
import { LOCALES } from '../lib/i18n/locales'

export async function loadEverything(): Promise<void> {
  await Promise.all(loadableSlugs().flatMap((slug) => LOCALES.map((locale) => loadDungeon(slug, locale))))
}
