// ABOUTME: Tests reading and writing the raid target markers a preset sets on enemy clones.
// ABOUTME: A marker nobody touched must leave in the very table it arrived in.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { encodeCbor, isLuaArray, type LuaTable, type LuaValue } from './cbor'
import { decodeMdtString } from './string'
import { RAID_MARKERS, luaToMarkers, markersToLua } from './markers'

/** A Lua table literal, as `codec.test.ts` writes them. */
const lua = (...entries: [number | string, LuaValue][]): LuaTable => new Map(entries)
/** A Lua sequence 1..n. */
const seq = (...values: LuaValue[]): LuaTable => new Map(values.map((v, i) => [i + 1, v]))
const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)
const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

/** A preset whose `value` carries `assignments` as `enemyAssignments`, or carries no such key. */
const preset = (assignments?: LuaValue): LuaTable =>
  lua([
    'value',
    assignments === undefined
      ? lua(['currentDungeonIdx', 164])
      : lua(['currentDungeonIdx', 164], ['enemyAssignments', assignments]),
  ])

const fixture = path.join(__dirname, '__fixtures__', 'real-export-markers.txt')
const marked = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
const runMarked = marked ? it : it.skip

/** What `__fixtures__/README.md` records the real export to carry. */
const FIXTURE_MARKERS = {
  '11:13': 4,
  '11:16': 5,
  '11:17': 6,
  '11:18': 7,
  '11:46': 1,
  '12:5': 2,
  '12:6': 1,
  '17:5': 3,
}

describe('The eight markers', () => {
  it('are MDT’s, in MDT’s order', () => {
    expect(RAID_MARKERS.map((m) => m.marker)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(RAID_MARKERS.map((m) => m.name)).toEqual([
      'star', 'circle', 'diamond', 'triangle', 'moon', 'square', 'cross', 'skull',
    ])
  })
})

describe('luaToMarkers', () => {
  it('reads each clone’s marker by clone key', () => {
    const assignments = lua([3, lua([2, 8], [5, 1])], [7, seq(4)])
    expect(luaToMarkers(preset(assignments))).toEqual({ '3:2': 8, '3:5': 1, '7:1': 4 })
  })

  it('reads nothing where there is nothing to read', () => {
    expect(luaToMarkers(preset())).toEqual({})
    expect(luaToMarkers(preset(new Map()))).toEqual({})
    expect(luaToMarkers(preset('not a table'))).toEqual({})
    expect(luaToMarkers(lua(['text', 'no value']))).toEqual({})
  })

  it('skips whatever is not one of the eight markers on an enemy clone', () => {
    const odd = lua(
      // Only clone 5 carries a marker: 9 and 0 are out of range, 2.5 is no index, 'skull' no number.
      [3, lua([1, 9], [2, 0], [3, 2.5], [4, 'skull'], [5, 6])],
      // What MDT's *None* leaves behind.
      [4, new Map()],
      [5, 'not a table'],
      // A key that is not an enemy index.
      ['note', lua([1, 8])],
    )
    expect(luaToMarkers(preset(odd))).toEqual({ '3:5': 6 })
  })

  runMarked('reads the markers of a real export', () => {
    expect(luaToMarkers(decodeMdtString(marked).table)).toEqual(FIXTURE_MARKERS)
  })
})

describe('markersToLua', () => {
  it('hands back the source’s own table when no marker changed', () => {
    const assignments = lua([3, lua([2, 8])], [4, new Map()], ['note', 'kept'])
    const source = preset(assignments)
    expect(markersToLua(source, luaToMarkers(source))).toBe(assignments)
  })

  it('hands back a value that is not a table, when no marker changed', () => {
    expect(markersToLua(preset('not a table'), {})).toBe('not a table')
  })

  it('writes an empty table when there is neither a table nor a marker', () => {
    expect(markersToLua(undefined, {})).toEqual(new Map())
    expect(markersToLua(preset(), {})).toEqual(new Map())
  })

  it('builds the table of a route created here, keys in order', () => {
    const out = markersToLua(undefined, { '9:4': 6, '3:2': 8, '3:1': 1 })
    expect(toHex(encodeCbor(out))).toBe(toHex(encodeCbor(lua([3, seq(1, 8)], [9, lua([4, 6])]))))
  })

  it('sets a marker on a clone that had none, and leaves the source alone', () => {
    const assignments = lua([3, lua([2, 8])])
    const out = asTable(markersToLua(preset(assignments), { '3:2': 8, '5:1': 2 }))!
    // An enemy nobody changed goes out as the very table that came in.
    expect(out.get(3)).toBe(assignments.get(3))
    expect(out.get(5)).toEqual(seq(2))
    expect(assignments.has(5)).toBe(false)
  })

  it('changes a marker', () => {
    const assignments = lua([3, lua([2, 8])])
    const out = asTable(markersToLua(preset(assignments), { '3:2': 1 }))!
    expect(out.get(3)).toEqual(lua([2, 1]))
    expect(asTable(assignments.get(3))!.get(2)).toBe(8)
  })

  it('removes a marker, and drops an enemy it leaves with none', () => {
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])], [4, seq(5)])), { '4:1': 5 }))!
    expect(out.has(3)).toBe(false)
    expect(out.get(4)).toEqual(seq(5))
  })

  it('keeps an empty table it did not make', () => {
    const empty: LuaTable = new Map()
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])], [4, empty])), {}))!
    expect(out.get(4)).toBe(empty)
    expect(out.has(3)).toBe(false)
  })

  it('keeps the entries it never read', () => {
    const out = asTable(markersToLua(preset(lua([3, lua([1, 9], [2, 8])], ['note', 'kept'])), {}))!
    expect(out.get('note')).toBe('kept')
    // 9 is no marker we show, so removing ours leaves it where it was.
    expect(out.get(3)).toEqual(lua([1, 9]))
  })

  it('writes a clone table whose keys run 1..n as an array, as MDT writes a Lua sequence', () => {
    // Adding clone 1 beside clone 2 must not leave the keys in the order 2, 1: that order goes out
    // as a CBOR map, where MDT writes the same Lua table as an array.
    const out = asTable(markersToLua(preset(lua([3, lua([2, 8])])), { '3:2': 8, '3:1': 4 }))!
    expect(isLuaArray(asTable(out.get(3))!)).toBe(true)
    expect(toHex(encodeCbor(out.get(3)!))).toBe(toHex(encodeCbor(seq(4, 8))))
  })

  it('replaces an enemyAssignments that is not a table once a marker is set', () => {
    expect(markersToLua(preset('not a table'), { '3:1': 8 })).toEqual(lua([3, seq(8)]))
  })

  runMarked('hands back a real export’s table untouched', () => {
    const table = decodeMdtString(marked).table
    const assignments = asTable(table.get('value'))!.get('enemyAssignments')
    expect(markersToLua(table, luaToMarkers(table))).toBe(assignments)
  })

  runMarked('builds tables of the shape MDT writes, enemy by enemy', () => {
    // The shape, not the bytes: a CBOR map's key order is Lua's hash order, and MDT reads a map in
    // any order. Whether a table goes out as an array or a map is what MDT itself decides. If this
    // fails, do not adjust it: MDT wrote a clone table against the codec's array rule, and that is
    // a finding to report.
    const table = decodeMdtString(marked).table
    const theirs = asTable(asTable(table.get('value'))!.get('enemyAssignments'))!
    const ours = asTable(markersToLua(undefined, luaToMarkers(table)))!
    for (const [enemy, clones] of ours) {
      expect(isLuaArray(asTable(clones)!), `enemy ${enemy}`).toBe(isLuaArray(asTable(theirs.get(enemy))!))
    }
  })
})
