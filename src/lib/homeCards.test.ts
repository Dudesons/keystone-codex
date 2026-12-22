// ABOUTME: Tests what a home card shows — written cards, timer, summary, boss count — and the table the build writes out.
// ABOUTME: The table must equal what the app computes from its own stores, dungeon by dungeon and language by language.

import { beforeAll, describe, expect, it } from 'vitest'
import { readBaseBundle } from '../build/bundles'
import { contentProgress } from './content'
import { dungeonList, getDungeon } from './data'
import { homeCard, homeCards, type HomeCardTable } from './homeCards'
import { registerBundle } from './register'
import { loadEverything } from '../test/load'

beforeAll(loadEverything)

describe('homeCard', () => {
  it('counts the bosses the briefing lists, card ranks applied: three in Den of Nalorakk, where MDT flags four', () => {
    expect(dungeonList.find((d) => d.slug === 'den-of-nalorakk')!.bosses).toBe(4)
    expect(homeCard('den-of-nalorakk', 'en').bossCount).toBe(3)
  })

  it('counts the dungeon’s cards, written and to write, as the codex does', () => {
    const dungeon = getDungeon('altar-of-fangs')!
    const card = homeCard('altar-of-fangs', 'en')
    expect(card).toMatchObject(contentProgress('altar-of-fangs', [...new Set(dungeon.enemies.map((e) => e.id))], 'en'))
    expect(card.written).toBeGreaterThan(0)
    expect(card.hasMobs).toBe(true)
  })

  it('follows a card edited after the first computation: dropping a miniboss rank makes it a boss again', () => {
    const base = readBaseBundle(process.cwd(), 'den-of-nalorakk')
    const edited = {
      ...base,
      cards: base.cards.map((card) =>
        card.name === '247301-echo-of-nalorakk' ? { ...card, data: { ...card.data, rank: undefined } } : card,
      ),
    }
    expect(homeCard('den-of-nalorakk', 'en').bossCount).toBe(3)
    try {
      registerBundle(edited)
      expect(homeCard('den-of-nalorakk', 'en').bossCount).toBe(4)
    } finally {
      registerBundle(base)
    }
    expect(homeCard('den-of-nalorakk', 'en').bossCount).toBe(3)
  })

  it('says a dungeon MDT has not populated has no mobs', () => {
    // A real dungeon with its enemies emptied: MDT may have mobs for every dungeon of the preview.
    const base = readBaseBundle(process.cwd(), 'altar-of-fangs')
    try {
      registerBundle({ ...base, dungeon: { ...base.dungeon!, enemies: [] } })
      expect(homeCard('altar-of-fangs', 'en')).toMatchObject({ hasMobs: false, written: 0, total: 0, bossCount: 0 })
    } finally {
      registerBundle(base)
    }
  })
})

describe('virtual:codex/home-cards', () => {
  it('is what the app computes from its own stores, for every dungeon and language', async () => {
    const table = (await import('virtual:codex/home-cards')).default as HomeCardTable
    expect(table).toEqual(homeCards())
  })
})
