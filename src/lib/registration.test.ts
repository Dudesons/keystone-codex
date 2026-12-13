// ABOUTME: Tests the stores' registration — labels merging a language at a time, cards replaced per dungeon and language —
// ABOUTME: and what a dungeon or index read before its load answers. Hand-built data uses only ids and a slug no real dungeon has.

import { describe, expect, it, vi } from 'vitest'
import type { CardFile } from './cardFile'
import { loadDungeon } from './codex'
import { getDungeonContent, getMobContent, registerCards } from './content'
import { DungeonNotLoadedError, getLookup, getSpell, registerSpells } from './data'
import { search } from './search'

const SLUG = '__registration__'
const card = (name: string, data: Record<string, unknown>, body = ''): CardFile => ({
  path: `content/${SLUG}/${name}.md`,
  name,
  data,
  body,
})

describe('registerSpells', () => {
  it('keeps the languages a spell already has when another arrives', () => {
    registerSpells({ '999999901': { id: 999999901, icon: 'x', text: { en: { name: 'Alpha' } } } })
    registerSpells({ '999999901': { id: 999999901, icon: 'x', text: { fr: { name: 'Alpha FR' } } } })
    expect(getSpell(999999901, 'en')!.name).toBe('Alpha')
    expect(getSpell(999999901, 'fr')!.name).toBe('Alpha FR')
  })
})

describe('registerCards', () => {
  it('serves a card once registered, and drops it when its dungeon is registered again without it', () => {
    registerCards(SLUG, 'en', [card('1-first', { npcId: 1, threat: 'high' })])
    expect(getMobContent(SLUG, 1)?.threat).toBe('high')
    registerCards(SLUG, 'en', [])
    expect(getMobContent(SLUG, 1)).toBeUndefined()
  })

  it('layers a translation registered after its base', () => {
    registerCards(SLUG, 'en', [card('2-second', { npcId: 2, trap: 'Base trap.' })])
    registerCards(SLUG, 'fr', [card('2-second', { npcId: 2, trap: 'Piège.' })])
    expect(getMobContent(SLUG, 2, 'fr')?.trap).toBe('Piège.')
    expect(getMobContent(SLUG, 2, 'en')?.trap).toBe('Base trap.')
  })

  it('warns about a card with no npcId and skips it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Restored even when the assertion fails, so a later test's warnings are never hidden.
    try {
      registerCards(SLUG, 'en', [card('stray', {})])
      expect(warn).toHaveBeenCalledWith(`content/${SLUG}/stray.md: missing npcId field, file ignored`)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('a dungeon nobody loaded', () => {
  // No other test in this file loads Iron Docks or Sanguine Depths.
  it('makes the getters throw rather than answer nothing', () => {
    expect(() => getLookup('iron-docks')).toThrow(DungeonNotLoadedError)
    expect(() => getMobContent('iron-docks', 1)).toThrow(DungeonNotLoadedError)
    expect(() => getDungeonContent('iron-docks')).toThrow(DungeonNotLoadedError)
  })

  it('stays unreadable in French until its French bundle is loaded', async () => {
    await loadDungeon('sanguine-depths', 'en')
    expect(getLookup('sanguine-depths')).toBeDefined()
    expect(() => getDungeonContent('sanguine-depths', 'fr')).toThrow(DungeonNotLoadedError)
    await loadDungeon('sanguine-depths', 'fr')
    expect(() => getDungeonContent('sanguine-depths', 'fr')).not.toThrow()
  })

  it('leaves a slug that is no dungeon answering nothing', () => {
    expect(getLookup('nowhere')).toBeUndefined()
    expect(getMobContent('nowhere', 1)).toBeUndefined()
  })
})

describe('the search before its index is loaded', () => {
  it('throws rather than build an index from whatever is loaded', () => {
    expect(() => search('belcher', 'fr')).toThrow(/loadSearchIndex/)
  })
})
