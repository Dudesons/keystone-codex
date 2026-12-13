// ABOUTME: Tests the stores' registration: labels merging a language at a time, cards replaced per dungeon and language.
// ABOUTME: Registers under ids and a slug no real dungeon uses, so the real data in the stores is untouched.

import { describe, expect, it, vi } from 'vitest'
import type { CardFile } from './cardFile'
import { getMobContent, registerCards } from './content'
import { getSpell, registerSpells } from './data'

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
    registerCards(SLUG, 'en', [card('stray', {})])
    expect(warn).toHaveBeenCalledWith(`content/${SLUG}/stray.md: missing npcId field, file ignored`)
    warn.mockRestore()
  })
})
