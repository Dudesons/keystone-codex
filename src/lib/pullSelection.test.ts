// ABOUTME: Tests the selection of pulls: clicks, the menu opening, a list that changed, merges and deletions.
// ABOUTME: Indices count from 0, where MDT's count from 1.

import { describe, expect, it } from 'vitest'
import {
  clickPull,
  currentOf,
  followPull,
  followPulls,
  openMenuOn,
  pullAfterDelete,
  pullAfterMerge,
  withinRoute,
} from './pullSelection'

const PLAIN = { toggle: false, range: false }
const TOGGLE = { toggle: true, range: false }
const RANGE = { toggle: false, range: true }

describe('The current pull', () => {
  it('is the last one selected, not the lowest nor the highest', () => {
    expect(currentOf([4, 0, 2])).toBe(2)
  })
})

describe('A click on a pull', () => {
  it('selects it alone when no key is held', () => {
    expect(clickPull([0, 3], 1, PLAIN)).toEqual([1])
  })

  it('with toggle, adds it last, whatever its place in the list', () => {
    expect(clickPull([2, 3], 0, TOGGLE)).toEqual([2, 3, 0])
  })

  it('with toggle, takes it off when it was selected, and the last one left is current', () => {
    expect(clickPull([2, 3, 0], 0, TOGGLE)).toEqual([2, 3])
  })

  it('with toggle, keeps the only pull selected: a selection is never empty', () => {
    expect(clickPull([2], 2, TOGGLE)).toEqual([2])
  })

  it('with range, walks down from the current pull to the clicked one', () => {
    expect(clickPull([1], 4, RANGE)).toEqual([1, 2, 3, 4])
  })

  it('with range, walks up and steps over pulls already selected', () => {
    // MDT's own example, counted from 1: {1, 5} then 3 gives {1, 5, 4, 3}.
    expect(clickPull([0, 4], 2, RANGE)).toEqual([0, 4, 3, 2])
  })

  it('with range, leaves a clicked pull that was already selected where it was', () => {
    expect(clickPull([0, 3], 0, RANGE)).toEqual([0, 3, 2, 1])
  })

  it('with range, changes nothing on the current pull itself', () => {
    expect(clickPull([0, 3], 3, RANGE)).toEqual([0, 3])
  })

  it('toggles when both keys are held', () => {
    expect(clickPull([0], 3, { toggle: true, range: true })).toEqual([0, 3])
  })

  it('leaves the selection it was given untouched', () => {
    const before = [0, 4]
    clickPull(before, 2, RANGE)
    clickPull(before, 2, TOGGLE)
    expect(before).toEqual([0, 4])
  })
})

describe('Opening the menu', () => {
  it('keeps a selection its pull belongs to', () => {
    const selection = [3, 1]
    expect(openMenuOn(selection, 3)).toBe(selection)
  })

  it('selects its pull alone when another single pull was selected', () => {
    expect(openMenuOn([3], 1)).toEqual([1])
  })

  it('adds its pull to several already selected', () => {
    expect(openMenuOn([3, 1], 0)).toEqual([3, 1, 0])
  })
})

describe('A route that lost pulls', () => {
  it('keeps a selection that still fits', () => {
    const selection = [2, 0]
    expect(withinRoute(selection, 3)).toBe(selection)
  })

  it('drops the pulls past its end', () => {
    expect(withinRoute([0, 4, 1, 3], 3)).toEqual([0, 1])
  })

  it('falls back on its last pull when none is left', () => {
    expect(withinRoute([4, 5], 3)).toEqual([2])
  })
})

/** Pulls named by one letter each; a dot is the empty pull shown for a document that holds none, which has no id. */
const pulls = (names: string) =>
  [...names].map((name) => ({ id: name === '.' ? undefined : name, color: 'ff3eff', clones: [] }))

describe('A route edited by a peer', () => {
  const follow = (selection: number[], before: string, after: string) =>
    followPulls(selection, pulls(before), pulls(after))

  it('keeps the selection on its pulls when one is added above, between or below them', () => {
    expect(follow([3, 1], 'ABCD', 'XABCD')).toEqual([4, 2])
    expect(follow([3, 1], 'ABCD', 'ABXCD')).toEqual([4, 1])
    expect(follow([3, 1], 'ABCD', 'ABCDX')).toEqual([3, 1])
  })

  it('follows a selected pull that moves, and stays put as another crosses it', () => {
    expect(follow([0, 2], 'ABCD', 'BCDA')).toEqual([3, 1])
    expect(follow([1], 'ABCD', 'DABC')).toEqual([2])
  })

  it('drops a pull that is gone, current or not', () => {
    expect(follow([0, 3], 'ABCD', 'BCD')).toEqual([2])
    expect(follow([0, 3], 'ABCD', 'ABC')).toEqual([0])
  })

  it('falls back, once every selected pull is gone, on the nearest one left above the current pull', () => {
    // C was current. B went too, so A is the nearest left, though D is nearer in the list.
    expect(follow([1, 2], 'ABCD', 'XAD')).toEqual([1])
  })

  it('falls back on the nearest one below when none is left above', () => {
    expect(follow([0, 1], 'ABCD', 'XCD')).toEqual([1])
  })

  it('keeps the positions when the route on screen is another one, even past its end', () => {
    expect(follow([0, 4], 'ABC', 'VWXYZ')).toEqual([0, 4])
    expect(follow([4], '.', 'VWXYZ')).toEqual([4])
    expect(follow([4], '.', '.')).toEqual([4])
  })

  it('goes on from the pull shown as current, when the position it has is past the end of the route', () => {
    expect(follow([4], 'AB', 'ABX')).toEqual([1])
    expect(follow([0, 4], 'AB', 'XAB')).toEqual([1])
  })
})

describe('One pull of a route edited by a peer', () => {
  const follow = (index: number, before: string, after: string) => followPull(index, pulls(before), pulls(after))

  it('is found where it went', () => {
    expect(follow(1, 'ABC', 'XABC')).toBe(2)
    expect(follow(2, 'ABC', 'C')).toBe(0)
    expect(follow(0, 'ABC', 'BCA')).toBe(2)
  })

  it('is nowhere once it is gone, whatever took its place', () => {
    expect(follow(1, 'ABC', 'AC')).toBeNull()
    expect(follow(1, 'ABC', 'XYZ')).toBeNull()
    expect(follow(1, 'ABC', '.')).toBeNull()
  })

  it('is the first real pull, when it stood for a document that held none', () => {
    expect(follow(0, '.', 'AB')).toBe(0)
    expect(follow(0, '.', '.')).toBe(0)
  })
})

describe('The pull selected after a merge', () => {
  it('moves up by the selected pulls above the destination, and by those alone', () => {
    expect(pullAfterMerge([0, 3, 1, 5], 3)).toBe(1)
  })

  it('stays put when every other selected pull is below', () => {
    expect(pullAfterMerge([2, 0, 4], 0)).toBe(0)
  })
})

describe('The pull selected after a deletion', () => {
  it('is the nearest pull left above the one whose menu was used', () => {
    // Of 0..5, pulls 1, 4 and 2 go. Above 4, pull 3 is left, and two pulls above it are gone.
    expect(pullAfterDelete([1, 4, 2], 4, 6)).toBe(1)
  })

  it('is the nearest one below when none is left above', () => {
    expect(pullAfterDelete([1, 0], 1, 4)).toBe(0)
  })

  it('is the one pull left when every pull was selected', () => {
    expect(pullAfterDelete([2, 0, 1], 1, 3)).toBe(0)
  })
})
