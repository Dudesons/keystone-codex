// ABOUTME: Tests loading a dungeon: what it registers, one promise per key, and a failed import as a CodexLoadError.
// ABOUTME: Serves the real content/__fixtures__ cards under a slug nothing else registers, so each load is observable.

import { describe, expect, it } from 'vitest'
import { listSlugs, readBaseBundle, readLocaleBundle } from '../build/bundles'
import type { CodexLoaders } from './bundle'
import { CodexLoadError, loadableSlugs, loadDungeon, loadDungeons, loadSearchIndex } from './codex'
import { getMobContent } from './content'

const ROOT = process.cwd()
const SLUG = '__loaded__'
/** Ula'tek's Chosen: a written base with a half-translated French card, its trap translated. */
const NPC = 263109

/** The real fixture bundles, renamed, behind a table that records which ones were fetched. */
function fixtureTable(): CodexLoaders & { fetched: string[] } {
  const fetched: string[] = []
  const base = { ...readBaseBundle(ROOT, '__fixtures__'), slug: SLUG }
  const fr = { ...readLocaleBundle(ROOT, '__fixtures__', 'fr'), slug: SLUG }
  return {
    fetched,
    search: {},
    dungeons: {
      [SLUG]: {
        base: async () => (fetched.push('base'), { default: base }),
        locales: { fr: async () => (fetched.push('fr'), { default: fr }) },
      },
    },
  }
}

describe('loadDungeon', () => {
  it('registers the base, so the getters serve its cards', async () => {
    const table = fixtureTable()
    await loadDungeon(SLUG, 'en', table)
    expect(getMobContent(SLUG, NPC)?.isStub).toBe(false)
    expect(table.fetched).toEqual(['base'])
  })

  it('adds the translation for a French reader', async () => {
    const table = fixtureTable()
    await loadDungeon(SLUG, 'fr', table)
    expect([...table.fetched].sort()).toEqual(['base', 'fr'])
    expect(getMobContent(SLUG, NPC, 'fr')?.fallback.trap).toBe(false)
  })

  it('keeps one promise per dungeon and language, and fetches the base once for both', async () => {
    const table = fixtureTable()
    expect(loadDungeon(SLUG, 'en', table)).toBe(loadDungeon(SLUG, 'en', table))
    expect(loadDungeon(SLUG, 'fr', table)).not.toBe(loadDungeon(SLUG, 'en', table))
    await loadDungeon(SLUG, 'fr', table)
    expect(table.fetched.filter((name) => name === 'base')).toHaveLength(1)
  })

  it('turns a failed import into a CodexLoadError that keeps the cause', async () => {
    const failing: CodexLoaders = {
      search: {},
      dungeons: { gone: { base: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')), locales: {} } },
    }
    const error = await loadDungeon('gone', 'en', failing).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CodexLoadError)
    expect((error as CodexLoadError).cause).toBeInstanceOf(TypeError)
  })

  it('refuses a slug it has no loader for, as a bug rather than a failed load', async () => {
    const error = await loadDungeon('nowhere', 'en', fixtureTable()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(CodexLoadError)
  })

  it('loads through the real table, which lists every slug the plugin does', async () => {
    expect(loadableSlugs()).toEqual(listSlugs(ROOT))
    await expect(loadDungeon('kings-rest', 'fr')).resolves.toBeUndefined()
  })
})

describe('loadDungeons', () => {
  it('loads several at once, under one promise per list', async () => {
    const slugs = ['kings-rest', 'ruby-life-pools']
    expect(loadDungeons(slugs, 'en')).toBe(loadDungeons(slugs, 'en'))
    await expect(loadDungeons(slugs, 'en')).resolves.toBeUndefined()
  })
})

describe('loadSearchIndex', () => {
  it('loads each language’s index once', async () => {
    expect(loadSearchIndex('fr')).toBe(loadSearchIndex('fr'))
    await expect(loadSearchIndex('fr')).resolves.toBeUndefined()
  })

  it('turns a failed import into a CodexLoadError', async () => {
    const failing: CodexLoaders = { dungeons: {}, search: { en: () => Promise.reject(new TypeError('offline')) } }
    await expect(loadSearchIndex('en', failing)).rejects.toBeInstanceOf(CodexLoadError)
  })
})
