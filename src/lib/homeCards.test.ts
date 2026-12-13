// ABOUTME: Tests what a home card shows — written cards, timer, summary, boss count — and the table the build writes out.
// ABOUTME: The table must equal what the app computes from its own stores, dungeon by dungeon and language by language.

import { describe, expect, it } from 'vitest'
import { contentProgress } from './content'
import { dungeonList, getDungeon } from './data'
import { homeCard, homeCards, type HomeCardTable } from './homeCards'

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

  // Skipped once MDT populates every preview dungeon, like the end-to-end scenario on the same case.
  const empty = dungeonList.find((d) => d.mobCount === 0)
  it.skipIf(!empty)('says a dungeon MDT has not populated has no mobs', () => {
    expect(homeCard(empty!.slug, 'en')).toMatchObject({ hasMobs: false, written: 0, total: 0, bossCount: 0 })
  })
})

describe('virtual:codex/home-cards', () => {
  it('is what the app computes from its own stores, for every dungeon and language', async () => {
    const table = (await import('virtual:codex/home-cards')).default as HomeCardTable
    expect(table).toEqual(homeCards())
  })
})
