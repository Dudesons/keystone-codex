// ABOUTME: Tests the codexData plugin's modules as Vite serves them: the loader table and a dungeon's two bundles.
// ABOUTME: Imports the real virtual modules, so the plugin, not a copy of it, is what answers.

import type { Rollup } from 'vite'
import { describe, expect, it } from 'vitest'
import type { CodexLoaders } from '../lib/bundle'
import { LOCALES } from '../lib/i18n/locales'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'
import { chunkFileName } from './codexData'

const ROOT = process.cwd()

describe('virtual:codex/loaders', () => {
  it('has a base and a French bundle for every slug a page or a test can load', async () => {
    const loaders = (await import('virtual:codex/loaders')).default as CodexLoaders
    expect(Object.keys(loaders.dungeons).sort()).toEqual(listSlugs(ROOT))
    for (const entry of Object.values(loaders.dungeons)) {
      expect(typeof entry.base).toBe('function')
      expect(typeof entry.locales.fr).toBe('function')
    }
    expect(Object.keys(loaders.search).sort()).toEqual([...LOCALES].sort())
  })
})

describe('a dungeon’s modules', () => {
  it('serve what the files hold', async () => {
    expect((await import('virtual:codex/base/kings-rest')).default).toEqual(readBaseBundle(ROOT, 'kings-rest'))
    expect((await import('virtual:codex/locale/fr/kings-rest')).default).toEqual(
      readLocaleBundle(ROOT, 'kings-rest', 'fr'),
    )
  })
})

describe('chunkFileName', () => {
  const named = (facadeModuleId: string | null) => chunkFileName({ facadeModuleId } as Rollup.PreRenderedChunk)

  it('names a codex chunk after what it holds', () => {
    expect(named('\0virtual:codex/base/kings-rest')).toBe('assets/codex-base-kings-rest-[hash].js')
    expect(named('\0virtual:codex/locale/fr/kings-rest')).toBe('assets/codex-locale-fr-kings-rest-[hash].js')
  })

  it('leaves every other chunk to Vite’s default name', () => {
    expect(named('/repo/src/routes/DungeonPage.tsx')).toBe('assets/[name]-[hash].js')
    expect(named(null)).toBe('assets/[name]-[hash].js')
  })
})
