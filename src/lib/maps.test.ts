// ABOUTME: Tests which image a dungeon's map is drawn from at each size, and that a dungeon without a map gets none.
// ABOUTME: Reads the real build-time list of committed maps through the mapCards plugin's own module.

import cards from 'virtual:map-cards'
import { describe, expect, it } from 'vitest'
import { dungeonList, mapUrl } from './data'
import { mapSrc } from './maps'

const withMap = dungeonList.find((d) => d.slug in cards)!
/** Loadable like a dungeon, but none: `build:maps` will never write a map for it. */
const WITHOUT_MAP = '__fixtures__'

describe('mapSrc', () => {
  it('draws a card from the image the build derived from the dungeon’s map', () => {
    expect(mapSrc(withMap.slug, 'card')).toBe(cards[withMap.slug])
  })

  it('draws the full map from the committed map itself', () => {
    expect(mapSrc(withMap.slug, 'full')).toBe(mapUrl(withMap.slug))
  })

  it('has no image at either size for a dungeon without a committed map', () => {
    expect(mapSrc(WITHOUT_MAP, 'card')).toBeNull()
    expect(mapSrc(WITHOUT_MAP, 'full')).toBeNull()
  })
})
