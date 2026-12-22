// ABOUTME: Tests how the entries MDT lists under one npc id are grouped, and what one card stands for.
// ABOUTME: Runs on a real dungeon with one of its mobs listed twice.

import { beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from './codex'
import { getDungeon } from './data'
import { entriesByNpc, mobsByNpc } from './npcs'
import { SECOND_ENTRY_SPELL, listedTwice } from '../test/listedTwice'

const SLUG = 'altar-of-fangs'
beforeAll(() => loadDungeon(SLUG, 'en'))

describe('entriesByNpc', () => {
  it('groups the entries of one npc id, in the order MDT lists them', () => {
    const { dungeon, first, second } = listedTwice(getDungeon(SLUG)!)
    expect(entriesByNpc(dungeon.enemies).get(first.id)).toEqual([first, second])
  })
})

describe('mobsByNpc', () => {
  it('hands back a mob listed once as it is', () => {
    const { enemies } = getDungeon(SLUG)!
    const mobs = mobsByNpc(enemies)
    expect(mobs.size).toBe(enemies.length)
    for (const enemy of enemies) expect(mobs.get(enemy.id)).toBe(enemy)
  })

  it('gives a mob listed twice the spells of both entries, and the rest of the first', () => {
    const { dungeon, first } = listedTwice(getDungeon(SLUG)!)
    const mob = mobsByNpc(dungeon.enemies).get(first.id)!
    expect(mob).toEqual({ ...first, spells: [...first.spells, { id: SECOND_ENTRY_SPELL, interruptible: true }] })
  })

  it('holds a spell both entries cast once', () => {
    const { dungeon, first, second } = listedTwice(getDungeon(SLUG)!)
    const shared = { ...second, spells: [...second.spells, first.spells[0]] }
    const mob = mobsByNpc([...dungeon.enemies.filter((e) => e !== second), shared]).get(first.id)!
    expect(mob.spells.filter((s) => s.id === first.spells[0].id)).toHaveLength(1)
  })
})
