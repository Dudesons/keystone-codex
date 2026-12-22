// ABOUTME: Tests reading a dungeon's bundles off the committed files: its spells, creatures and cards, per language.
// ABOUTME: Real data throughout — Altar of Fangs for a dungeon, content/__fixtures__ for a folder with no MDT file.

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectSpellIds } from '../../scripts/spell-ids.mjs'
import { dungeonList } from '../lib/data'
import type { Dungeon, NpcEntry, SpellEntry } from '../lib/types'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'

const ROOT = process.cwd()
const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T
const spells = json<Record<string, SpellEntry>>('src/data/generated/spells.json')
const npcs = json<Record<string, NpcEntry>>('src/data/generated/npcs.json')
const byNumber = (a: number, b: number) => a - b

describe('listSlugs', () => {
  it('lists every dungeon of dungeons.json and every folder under content/', () => {
    const slugs = listSlugs(ROOT)
    for (const { slug } of dungeonList) expect(slugs).toContain(slug)
    expect(slugs).toContain('__fixtures__')
  })
})

describe('readBaseBundle', () => {
  const bundle = readBaseBundle(ROOT, 'altar-of-fangs')
  const file = json<Dungeon>('src/data/generated/altar-of-fangs.json')

  it('carries the dungeon’s generated file', () => {
    expect(bundle.dungeon).toEqual(file)
  })

  it('carries exactly the spells its mobs and points of interest name, in English only', () => {
    const expected = collectSpellIds([file]).filter((id) => spells[id]).sort(byNumber)
    expect(Object.keys(bundle.spells).map(Number).sort(byNumber)).toEqual(expected)
    for (const entry of Object.values(bundle.spells)) {
      expect(Object.keys(entry.text).every((locale) => locale === 'en')).toBe(true)
    }
  })

  it('carries the creatures of its mobs', () => {
    const expected = [...new Set(file.enemies.map((e) => e.id))].filter((id) => npcs[id]).sort(byNumber)
    expect(Object.keys(bundle.npcs).map(Number).sort(byNumber)).toEqual(expected)
  })

  it('carries the base-language cards only', () => {
    expect(bundle.cards.some((c) => c.path.endsWith('.fr.md'))).toBe(false)
    expect(bundle.cards.find((c) => c.name === '270306-ritual-chieftain')?.data.npcId).toBe(270306)
  })
})

describe('a mob whose portrait the site does not have', () => {
  it('comes without one, so every view draws it as a mob that has none', () => {
    const file = json<Dungeon>('src/data/generated/altar-of-fangs.json')
    const [absent, ...present] = [...new Set(file.enemies.map((e) => e.displayId!))]
    const root = mkdtempSync(join(tmpdir(), 'bundles-'))
    const copy = (...path: string[]) => {
      mkdirSync(join(root, ...path.slice(0, -1)), { recursive: true })
      copyFileSync(join(ROOT, ...path), join(root, ...path))
    }
    try {
      for (const name of ['altar-of-fangs', 'spells', 'npcs']) copy('src', 'data', 'generated', `${name}.json`)
      for (const id of present) copy('public', 'portraits', `${id}.webp`)

      const { enemies } = readBaseBundle(root, 'altar-of-fangs').dungeon!
      expect(enemies.map((e) => e.displayId)).toEqual(
        file.enemies.map((e) => (e.displayId === absent ? undefined : e.displayId)),
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('readLocaleBundle', () => {
  const base = readBaseBundle(ROOT, 'altar-of-fangs')
  const fr = readLocaleBundle(ROOT, 'altar-of-fangs', 'fr')

  it('carries the translated cards only', () => {
    expect(fr.cards.length).toBeGreaterThan(0)
    expect(fr.cards.every((c) => c.path.endsWith('.fr.md'))).toBe(true)
  })

  it('carries French text only, for the base’s spells', () => {
    for (const [id, entry] of Object.entries(fr.spells)) {
      expect(base.spells[id]).toBeDefined()
      expect(Object.keys(entry.text)).toEqual(['fr'])
    }
    expect(fr.spells['1306911'].text.fr!.name).toBe('Démembrer')
  })
})

describe('a folder under content/ with no dungeon file', () => {
  it('yields its cards, and no dungeon and no labels', () => {
    const bundle = readBaseBundle(ROOT, '__fixtures__')
    expect(bundle.dungeon).toBeUndefined()
    expect(bundle.cards.length).toBeGreaterThan(0)
    expect(bundle.spells).toEqual({})
  })
})
