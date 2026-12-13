// ABOUTME: The browser's side of the codexData plugin: loads a dungeon's bundles and registers them with the stores.
// ABOUTME: Every load is kept per key, so React's use() receives the same promise on every render.

import homeCardModule from 'virtual:codex/home-cards'
import loaderModule from 'virtual:codex/loaders'
import type { CodexLoaders } from './bundle'
import type { HomeCard, HomeCardTable } from './homeCards'
import { DEFAULT_LOCALE, type Locale } from './i18n/locales'
import { registerBundle, registerTranslationBundle } from './register'
import { registerSearchIndex } from './search'

const loaders = loaderModule as CodexLoaders
const homeCardTable = homeCardModule as HomeCardTable

/** A dungeon's home card in the reader's language, computed at build time. */
export const getHomeCard = (slug: string, locale: Locale): HomeCard | undefined => homeCardTable[slug]?.[locale]

/**
 * A chunk that would not load. After a deploy, the old content-hashed files are gone; offline,
 * nothing comes. The page offers a reload for this error, and for no other.
 */
export class CodexLoadError extends Error {
  constructor(what: string, options?: ErrorOptions) {
    super(`Could not load ${what}.`, options)
    this.name = 'CodexLoadError'
  }
}

/** Runs an import, turning its failure into a `CodexLoadError` that names what was being loaded. */
export function asLoadError<T>(what: string, load: () => Promise<T>): Promise<T> {
  return load().catch((cause: unknown) => {
    throw new CodexLoadError(what, { cause })
  })
}

const kept = new WeakMap<CodexLoaders, Map<string, Promise<void>>>()

/** One promise per key and per table, so a test's table never shares a load with the real one. */
function once(table: CodexLoaders, key: string, start: () => Promise<void>): Promise<void> {
  let byKey = kept.get(table)
  if (!byKey) {
    byKey = new Map()
    kept.set(table, byKey)
  }
  let promise = byKey.get(key)
  if (!promise) {
    promise = start()
    byKey.set(key, promise)
  }
  return promise
}

/** Every slug a page or a test can load: each dungeon, and each folder under `content/`. */
export const loadableSlugs = (table: CodexLoaders = loaders): string[] => Object.keys(table.dungeons)

function loadBase(slug: string, table: CodexLoaders): Promise<void> {
  return once(table, `base/${slug}`, async () => {
    const entry = table.dungeons[slug]
    if (!entry) throw new Error(`No dungeon "${slug}" to load.`)
    registerBundle((await asLoadError(slug, entry.base)).default)
  })
}

/**
 * Loads a dungeon for a reader of `locale`: its base, and that language's bundle unless it is the
 * default. The two are fetched at once.
 */
export function loadDungeon(slug: string, locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `dungeon/${slug}/${locale}`, async () => {
    const translation = locale === DEFAULT_LOCALE ? undefined : table.dungeons[slug]?.locales[locale]
    await Promise.all([
      loadBase(slug, table),
      translation &&
        asLoadError(`${slug} (${locale})`, translation).then((module) => registerTranslationBundle(module.default)),
    ])
  })
}

/** Several dungeons at once — a season, for `/tips` — under one promise per list. */
export function loadDungeons(slugs: string[], locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `dungeons/${slugs.join(',')}/${locale}`, async () => {
    await Promise.all(slugs.map((slug) => loadDungeon(slug, locale, table)))
  })
}

/** Loads the search index for a reader of `locale`, once. */
export function loadSearchIndex(locale: Locale, table: CodexLoaders = loaders): Promise<void> {
  return once(table, `search/${locale}`, async () => {
    const load = table.search[locale]
    if (!load) throw new Error(`No search index for "${locale}" to load.`)
    registerSearchIndex(locale, (await asLoadError(`the search index (${locale})`, load)).default)
  })
}
