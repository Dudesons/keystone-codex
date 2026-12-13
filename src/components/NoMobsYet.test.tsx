// ABOUTME: Tests the sentence a dungeon's overview and codex show when MDT lists no mob for it yet.
// ABOUTME: Runs on a real dungeon, and on the same dungeon with its enemies emptied.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { loadDungeon } from '../lib/codex'
import { dungeonList, getDungeon } from '../lib/data'
import { renderEn, renderFr } from '../test/render'
import NoMobsYet from './NoMobsYet'

afterEach(cleanup)

// Awaited here rather than in a beforeAll: the dungeon below is read while the file is collected.
await loadDungeon(dungeonList[0].slug, 'en')

const real = getDungeon(dungeonList[0].slug)!
const empty = { ...real, enemies: [] }

describe('NoMobsYet', () => {
  it('says MDT’s development version has no mobs for an empty dungeon', () => {
    renderEn(<NoMobsYet dungeon={empty} />)
    expect(screen.getByText('MDT’s development version has no mobs for this dungeon yet.')).toBeDefined()
  })

  it('says nothing for a dungeon with mobs', () => {
    const { container } = renderEn(<NoMobsYet dungeon={real} />)
    expect(container.textContent).toBe('')
  })

  it('says it in French too', () => {
    renderFr(<NoMobsYet dungeon={empty} />)
    expect(screen.getByText('La version de développement de MDT n’a encore aucun mob pour ce donjon.')).toBeDefined()
  })
})
