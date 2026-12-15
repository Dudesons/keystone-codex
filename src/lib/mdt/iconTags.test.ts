// ABOUTME: Tests which icon a text object's tag stands for, against the rules of MDT's `renderTag`.
// ABOUTME: `Modules/PresetTextIcons.lua:220-250` in MDT, read at ptr-12.2.

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { readIconTag } from './iconTags'
import { isTextObject, luaToObjects } from './objects'
import { decodeMdtString } from './string'
import { parseTextRuns } from './textRuns'

describe('readIconTag', () => {
  it.each([
    ['star', 1], ['circle', 2], ['diamond', 3], ['triangle', 4], ['moon', 5], ['square', 6], ['cross', 7], ['skull', 8],
  ])('reads the marker %s by name, whatever its case, and by number', (name, marker) => {
    expect(readIconTag(name)).toEqual({ kind: 'marker', marker })
    expect(readIconTag(name.toUpperCase())).toEqual({ kind: 'marker', marker })
    expect(readIconTag(`rt${marker}`)).toEqual({ kind: 'marker', marker })
  })

  it('reads {x} as the cross, and a marker by its French name', () => {
    expect(readIconTag('x')).toEqual({ kind: 'marker', marker: 7 })
    expect(readIconTag('Crâne')).toEqual({ kind: 'marker', marker: 8 })
    expect(readIconTag('étoile')).toEqual({ kind: 'marker', marker: 1 })
  })

  it.each(['tank', 'healer', 'dps'] as const)('reads the role %s', (role) => {
    expect(readIconTag(role)).toEqual({ kind: 'role', role })
    expect(readIconTag(role.toUpperCase())).toEqual({ kind: 'role', role })
  })

  it('reads a spell, whose size is ignored, and a specialization, which takes none', () => {
    expect(readIconTag('spell:2825')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('Spell:2825:40')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('spec:62')).toEqual({ kind: 'spec', id: 62 })
    expect(readIconTag('spec:62:40')).toBeNull()
  })

  it('ends a spell’s id at the first character that is no digit', () => {
    expect(readIconTag('spell:2825abc')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('spell:0:5')).toBeNull()
  })

  it('refuses an id the game would refuse', () => {
    expect(readIconTag('spell:2147483647')).toEqual({ kind: 'spell', id: 2147483647 })
    for (const id of ['', '0', '2147483648', '12345678901', 'abc', '-5']) {
      expect(readIconTag(`spell:${id}`)).toBeNull()
      expect(readIconTag(`spec:${id}`)).toBeNull()
    }
    expect(readIconTag('spell')).toBeNull()
    expect(readIconTag('spec:1e9')).toBeNull()
  })

  it('counts the digits of an id, zeros in front included: ten at most', () => {
    expect(readIconTag('spell:0000002825')).toEqual({ kind: 'spell', id: 2825 })
    expect(readIconTag('spell:00000002825')).toBeNull()
  })

  it('hands back any other word as a name, in lower case: only the table knows the classes', () => {
    expect(readIconTag('Death Knight')).toEqual({ kind: 'name', name: 'death knight' })
    expect(readIconTag('Démoniste')).toEqual({ kind: 'name', name: 'démoniste' })
    expect(readIconTag('Mage:')).toEqual({ kind: 'name', name: 'mage' })
  })

  it.each(['rt0', 'rt9'])('takes %s for a word: the markers go from 1 to 8', (name) => {
    expect(readIconTag(name)).toEqual({ kind: 'name', name })
  })

  it('draws nothing for a texture file, a word with an argument, or no name at all', () => {
    expect(readIconTag('icon:134400')).toBeNull()
    expect(readIconTag('icon')).toBeNull()
    expect(readIconTag('skull:2')).toBeNull()
    expect(readIconTag('tank:1')).toBeNull()
    expect(readIconTag(':skull')).toBeNull()
  })
})

/** The tags above are ours. These are the ones MDT's icon picker put in a text, as the game exported it. */
describe("readIconTag, on the tags of MDT's own picker", () => {
  const fixture = path.join(__dirname, '__fixtures__', 'real-export-icons.txt')
  const raw = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
  const run = raw ? it : it.skip

  run('reads a marker, a role, a class and a specialization', () => {
    const [text] = luaToObjects(decodeMdtString(raw).table).filter(isTextObject)
    const tags = parseTextRuns(text.text).flatMap((r) => (r.tag === undefined ? [] : [r.tag]))
    expect(tags.map(readIconTag)).toEqual([
      { kind: 'marker', marker: 1 },
      { kind: 'role', role: 'tank' },
      { kind: 'name', name: 'death knight' },
      { kind: 'spec', id: 71 },
    ])
  })
})
