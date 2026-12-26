// ABOUTME: Tests what a spell chip counts as for a reader's pick of tags, and which chips a pick dims.
// ABOUTME: Also the buttons a page offers and the form the pick takes in the browser's storage.

import { describe, expect, it } from 'vitest'
import type { SpellTag } from './content'
import { countsAs, formatPick, isDimmed, parsePick, PICKABLE, tagsToOffer, type Chip, type PickableTag } from './tagFilter'

const chip = (tags: SpellTag[], over: Partial<Chip> = {}): Chip => ({ tags, interruptible: false, dispel: [], ...over })
const pickOf = (...tags: PickableTag[]) => new Set(tags)

describe('countsAs', () => {
  it('counts a chip as the tag its card wrote', () => {
    expect(countsAs(chip(['tank']))).toEqual(['tank'])
  })

  it('counts a chip that merges several ids as each of their tags, in the order of the buttons', () => {
    expect(countsAs(chip(['dodge', 'kick']))).toEqual(['kick', 'dodge'])
  })

  it('counts a chip as a dispel when MDT types it, whatever its card wrote', () => {
    expect(countsAs(chip(['dodge'], { dispel: ['magic'] }))).toEqual(['dispel', 'dodge'])
  })

  it('counts an ignored spell MDT types as a dispel, since its chip prints the type', () => {
    expect(countsAs(chip(['ignore'], { dispel: ['magic'] }))).toEqual(['dispel'])
  })

  it('counts an untagged spell MDT flags interruptible as a kick', () => {
    expect(countsAs(chip([], { interruptible: true }))).toEqual(['kick'])
  })

  it('leaves a tagged spell MDT flags interruptible to its own tag', () => {
    expect(countsAs(chip(['dodge'], { interruptible: true }))).toEqual(['dodge'])
  })

  it('counts an ignored spell, a spell not looked at and a bare one as nothing', () => {
    expect(countsAs(chip(['ignore']))).toEqual([])
    expect(countsAs(chip(['todo']))).toEqual([])
    expect(countsAs(chip([]))).toEqual([])
  })
})

describe('isDimmed', () => {
  it('dims nothing while nothing is picked', () => {
    expect(isDimmed(chip(['dodge']), pickOf())).toBe(false)
    expect(isDimmed(chip(['ignore']), pickOf())).toBe(false)
  })

  it('leaves lit a chip that counts as a picked tag', () => {
    expect(isDimmed(chip(['tank']), pickOf('tank'))).toBe(false)
    expect(isDimmed(chip(['dodge'], { dispel: ['magic'] }), pickOf('dispel'))).toBe(false)
    expect(isDimmed(chip(['dodge', 'kick']), pickOf('soak', 'kick'))).toBe(false)
  })

  it('dims a chip that counts as none of the picked tags', () => {
    expect(isDimmed(chip(['dodge']), pickOf('tank'))).toBe(true)
    expect(isDimmed(chip(['tank']), pickOf('dispel', 'kick'))).toBe(true)
  })

  it('dims an ignored spell as soon as anything is picked', () => {
    expect(isDimmed(chip(['ignore']), pickOf('dodge'))).toBe(true)
  })

  it('leaves an ignored spell lit for a reader who picked dispel, when MDT types it', () => {
    expect(isDimmed(chip(['ignore'], { dispel: ['magic'] }), pickOf('dispel'))).toBe(false)
    expect(isDimmed(chip(['ignore'], { dispel: ['magic'] }), pickOf('tank'))).toBe(true)
  })
})

describe('tagsToOffer', () => {
  it('offers the tags the page’s chips count as, in the order of the buttons', () => {
    const page = [chip(['dodge']), chip(['tank']), chip(['dodge'], { dispel: ['poison'] })]
    expect(tagsToOffer(page, pickOf())).toEqual(['dispel', 'tank', 'dodge'])
  })

  it('offers a picked tag no chip of the page counts as, so it can be taken back', () => {
    expect(tagsToOffer([chip(['tank'])], pickOf('soak'))).toEqual(['tank', 'soak'])
  })

  it('offers nothing for a page with no chip and no pick', () => {
    expect(tagsToOffer([], pickOf())).toEqual([])
    expect(tagsToOffer([chip(['ignore'])], pickOf())).toEqual([])
  })

  it('offers nothing for a page with no chip, whatever is picked', () => {
    // Nothing there dims, so nothing there needs taking back: a button would stand alone above an empty page.
    expect(tagsToOffer([], pickOf('tank', 'soak'))).toEqual([])
  })

  it('still offers a picked tag on a page whose only chips count as nothing, where the pick dims them', () => {
    expect(tagsToOffer([chip(['ignore'])], pickOf('tank'))).toEqual(['tank'])
  })
})

describe('the pick in storage', () => {
  it('reads nothing stored as no pick', () => {
    expect(parsePick(null).size).toBe(0)
    expect(parsePick('').size).toBe(0)
  })

  it('reads back what it wrote, in the order of the buttons', () => {
    const stored = formatPick(pickOf('soak', 'kick'))
    expect(stored).toBe('kick,soak')
    expect([...parsePick(stored)]).toEqual(['kick', 'soak'])
  })

  it('drops what is no pickable tag, and keeps the rest', () => {
    expect([...parsePick('tank,ignore,healer,,dodge')]).toEqual(['tank', 'dodge'])
    expect(parsePick('{"tags":["tank"]}').size).toBe(0)
  })

  it('holds six pickable tags, with neither ignore nor todo', () => {
    expect([...PICKABLE]).toEqual(['kick', 'frontal', 'dispel', 'tank', 'dodge', 'soak'])
  })
})
