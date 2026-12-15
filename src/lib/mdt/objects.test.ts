// ABOUTME: Tests reading a preset's drawn objects and rebuilding that table, against four real in-game
// ABOUTME: exports: five notes; freehand strokes and two arrows; MDT's text objects; a stroke partly erased.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAP_SCALE, toMdtCoords, toPixels } from '../geometry'
import { decodeMdtString } from './string'
import { decodeRoutes } from './routeBatch'
import {
  arrowAngle,
  isTextObject,
  luaToObjects,
  MDT_ARROW_DEFAULTS,
  MDT_STROKE_DEFAULTS,
  objectsToLua,
  strokePieces,
  translateObject,
} from './objects'
import type { MdtNote, MdtObject, MdtStroke } from './objects'
import { encodeCbor } from './cbor'
import type { LuaTable, LuaValue } from './cbor'

/** A second, local copy of `objects.ts`'s module-private helper — see the file's own note on why. */
const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

/** Skipped rather than failed when absent, so the repository stays testable without it. */
const fixture = path.join(__dirname, '__fixtures__', 'real-export.txt')
const raw = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
const run = raw ? it : it.skip

/** The export carrying drawn strokes; the first fixture holds notes only. */
const drawings = path.join(__dirname, '__fixtures__', 'real-export-strokes.txt')
const drawn = fs.existsSync(drawings) ? fs.readFileSync(drawings, 'utf8').trim() : ''
const runDrawn = drawn ? it : it.skip

/** The export carrying MDT text objects: see `__fixtures__/README.md`. */
const textExport = path.join(__dirname, '__fixtures__', 'real-export-text.txt')
const texted = fs.existsSync(textExport) ? fs.readFileSync(textExport, 'utf8').trim() : ''
const runText = texted ? it : it.skip

/** The export carrying a stroke partly rubbed out with MDT's eraser: see `__fixtures__/README.md`. */
const ERASED_FILE = 'real-export-icons.txt'
const erasedExport = path.join(__dirname, '__fixtures__', ERASED_FILE)
const erased = fs.existsSync(erasedExport) ? fs.readFileSync(erasedExport, 'utf8').trim() : ''
const runErased = erased ? it : it.skip

/**
 * The text fixture, decoded afresh for each test, and its three notes of interest: the styled
 * text, the text left in MDT's default style, and the plain note. Each is told apart by its own
 * entry, never by its position, so a re-export in another order still finds them.
 */
function textFixture() {
  const source = decodeMdtString(texted).table
  const raw = asTable(source.get('objects'))!
  const objects = luaToObjects(source)
  const entryOf = (o: MdtObject) => asTable(raw.get(o.from!))!
  const dOf = (o: MdtObject) => asTable(entryOf(o).get('d'))!
  const notes = objects.filter((o): o is MdtNote => o.kind === 'note')
  const isText = (n: MdtNote) => entryOf(n).get('tx') === true
  const styled = notes.find((n) => isText(n) && dOf(n).get(9) === true)!
  const plainText = notes.find((n) => isText(n) && dOf(n).get(9) !== true)!
  const plainNote = notes.find((n) => !isText(n))!
  return { source, raw, objects, entryOf, dOf, styled, plainText, plainNote }
}

describe('real-export-text.txt — what the text tests rest on', () => {
  runText('holds a styled text, a text in the default style and a plain note', () => {
    const { styled, plainText, plainNote } = textFixture()
    expect(styled, 'a text object with a background').toBeDefined()
    expect(plainText, 'a text object with no background').toBeDefined()
    expect(plainNote, 'a note with no tx').toBeDefined()
  })

  runText('styles its styled text in every field but the rotation', () => {
    const { styled, plainText, dOf } = textFixture()
    const d = dOf(styled)
    expect(d.get(6)).not.toBe('ffffff')
    expect(d.get(7)).not.toBe(12)
    expect(['CENTER', 'RIGHT']).toContain(d.get(8))
    expect(d.get(9)).toBe(true)
    // Both texts are upright: MDT stores no angle for them. The encoder's tests add one.
    expect(d.has(10)).toBe(false)
    expect(dOf(plainText).has(10)).toBe(false)
  })

  runText('numbers its objects 1..n, as MDT writes them', () => {
    // The encoder's tests find an edited entry at its own key in the output. That holds because
    // nothing before it is deleted and MDT writes this table as a sequence.
    const { raw } = textFixture()
    const keys = [...raw.keys()]
    expect(keys).toEqual(keys.map((_, i) => i + 1))
  })
})

describe('luaToObjects — notes, from a real export', () => {
  const notes = () =>
    luaToObjects(decodeMdtString(raw).table).filter((o): o is MdtNote => o.kind === 'note')

  run('reads every note the author left', () => {
    const objects = notes()
    expect(objects).toHaveLength(5)
    expect(objects.every((o) => o.kind === 'note')).toBe(true)
    expect(objects.map((o) => o.text)).toContain('Lust, a lot of kicks to do')
  })

  run('places a note in map pixels, not in MDT coordinates', () => {
    const [first] = notes()
    // d = [72.20766293212073, -236.4934240889332, 1, true, "Lust, a lot of kicks to do"]
    expect(first.at.x).toBeCloseTo(72.20766293212073 * MAP_SCALE, 6)
    expect(first.at.y).toBeCloseTo(236.4934240889332 * MAP_SCALE, 6)
    expect(first.sublevel).toBe(1)
  })

  run('skips what the author undid', () => {
    const table = decodeMdtString(raw).table
    const objects = table.get('objects') as LuaTable
    // The fixture's own first note, with its `shown` flag flipped: MDT keeps an undone object
    // in the preset in case it is redone, and `PresetObjectStepBack` is what sets this false.
    const hidden = objects.get(1) as LuaTable
    ;((hidden.get('d') as LuaTable)).set(4, false)
    expect(luaToObjects(table)).toHaveLength(4)
  })
})

describe('luaToObjects — the style of a text object, from a real export', () => {
  /** The style read once `edit` has changed the styled text's real `d`. */
  const styleAfter = (edit: (d: LuaTable) => void) => {
    const { source, styled, dOf } = textFixture()
    edit(dOf(styled))
    const read = luaToObjects(source).find((o) => o.from === styled.from)!
    return read.kind === 'note' ? read.style : undefined
  }

  runText('reads what the author set', () => {
    expect(textFixture().styled.style).toEqual({
      color: 'ff3030',
      size: 16,
      align: 'center',
      background: true,
      rotation: 0,
    })
  })

  runText('reads MDT’s default style', () => {
    expect(textFixture().plainText.style).toEqual({
      color: 'ffffff',
      size: 12,
      align: 'left',
      background: false,
      rotation: 0,
    })
  })

  runText('gives a plain note no style, not even an empty one', () => {
    const { plainNote, styled } = textFixture()
    expect('style' in plainNote).toBe(false)
    expect(isTextObject(plainNote)).toBe(false)
    expect(isTextObject(styled)).toBe(true)
  })

  // MDT's own fallbacks and bounds (`Modules/PresetText.lua:55-81`): a string can hold anything.
  runText.each([
    ['a colour that is not one', 6, 'red', { color: 'ffffff' }],
    ['a missing colour', 6, undefined, { color: 'ffffff' }],
    ['a colour in capitals', 6, 'A335EE', { color: 'a335ee' }],
    ['a missing size', 7, undefined, { size: 12 }],
    ['a null size', 7, null, { size: 12 }],
    ['a size written as a string', 7, '20', { size: 20 }],
    ['a size under the smallest', 7, 2, { size: 6 }],
    ['a size over the largest', 7, 400, { size: 48 }],
    ['an alignment to the right', 8, 'RIGHT', { align: 'right' }],
    ['an unknown alignment', 8, 'JUSTIFY', { align: 'left' }],
    ['a background that is not true', 9, 1, { background: false }],
    ['a rotation', 10, 30, { rotation: 30 }],
    ['a rotation the other way', 10, -30, { rotation: 330 }],
    ['a full turn', 10, 360, { rotation: 0 }],
    ['a rotation past a full turn', 10, 400, { rotation: 0 }],
    ['a rotation that is no number', 10, NaN, { rotation: 0 }],
  ] as const)('reads %s as MDT does', (_, key, value, expected) => {
    const style = styleAfter((d) => void (value === undefined ? d.delete(key) : d.set(key, value)))
    expect(style).toMatchObject(expected)
  })
})

describe('luaToObjects — strokes, from a real export', () => {
  const strokes = () =>
    luaToObjects(decodeMdtString(drawn).table).filter((o): o is MdtStroke => o.kind === 'stroke')

  runDrawn('reads every stroke as a list of at least two points', () => {
    expect(strokes().length).toBeGreaterThan(0)
    expect(strokes().every((s) => s.points.length >= 2)).toBe(true)
  })

  runDrawn('reads a colour MDT could have written, never the fallback', () => {
    expect(strokes().every((s) => /^[0-9a-f]{6}$/i.test(s.color))).toBe(true)
  })

  // The fixture carries two arrows (`t` present on two of its three strokes), not one — a
  // single-arrow export would have made this indistinguishable from an off-by-one.
  runDrawn('reads exactly two arrows among them', () => {
    expect(strokes().filter((s) => s.isArrow)).toHaveLength(2)
  })

  runDrawn('returns the strokes before the notes', () => {
    const kinds = luaToObjects(decodeMdtString(drawn).table).map((o) => o.kind)
    expect(kinds.lastIndexOf('stroke')).toBeLessThan(kinds.indexOf('note'))
  })

  runDrawn('returns them in MDT stacking order', () => {
    const layers = strokes().map((s) => s.layer)
    expect([...layers].sort((a, b) => a - b)).toEqual(layers)
  })

  runDrawn('reads MDT’s duplicated joints as a plain polyline', () => {
    // MDT's renderer walks `l` in disjoint groups of four, drawing (p1→p2), then (p3→p4): to get a
    // continuous line its writer repeats every interior vertex. The fixture's freehand stroke is
    // 264 coordinates — 66 such segments — which is one polyline of 67 points, not 132.
    const freehand = strokes().find((s) => !s.isArrow)!
    expect(freehand.points).toHaveLength(67)
    const repeats = freehand.points.filter(
      (p, i) => i > 0 && p.x === freehand.points[i - 1].x && p.y === freehand.points[i - 1].y,
    )
    expect(repeats).toHaveLength(0)
  })

  runDrawn('pins the first stroke, so a codec regression cannot pass silently', () => {
    const [first] = strokes()
    // The fixture's own first stroke: d = [5, 1.1, 1, true, "ff365c", -8, true], l starting
    // "746.1", "-486.1", from `probe.test.ts` against `real-export-strokes.txt`.
    const FIXTURE_FIRST_X = 746.1
    const FIXTURE_FIRST_Y = -486.1
    const FIXTURE_FIRST_COLOR = 'ff365c'
    expect(first.points[0].x).toBeCloseTo(FIXTURE_FIRST_X * MAP_SCALE, 6)
    expect(first.points[0].y).toBeCloseTo(-FIXTURE_FIRST_Y * MAP_SCALE, 6)
    expect(first.color).toBe(FIXTURE_FIRST_COLOR)
  })
})

/**
 * The segments MDT draws for `l`, by its own rule: each group of four values is one segment
 * (`Modules/PresetObjects.lua:201-230`). It reads the table, not our model, so it can judge both what
 * the reader made of it and what the encoder wrote.
 */
const segmentsOf = (l: LuaTable) => {
  const values = [...l.values()].map(Number)
  return Array.from({ length: values.length / 4 }, (_, i) => values.slice(i * 4, i * 4 + 4))
}

/** The segments the app draws for a stroke, in MDT's coordinates and at the one decimal `l` keeps. */
const segmentsDrawn = (stroke: MdtStroke) =>
  strokePieces(stroke).flatMap((piece) =>
    piece.slice(1).map((to, i) =>
      [piece[i], to].flatMap((p) => {
        const { x, y } = toMdtCoords(p.x, p.y)
        return [Number(x.toFixed(1)), Number(y.toFixed(1))]
      }),
    ),
  )

/**
 * The partly erased stroke of the real export, with more segments rubbed out of its `l` as MDT's
 * eraser does it: it takes four values out, and the rest closes up (`Modules/PresetObjects.lua:442`).
 * `erase` is asked for each segment, by its place in the export.
 */
function erasedStroke(erase: (segment: number, count: number) => boolean = () => false) {
  const source = decodeMdtString(erased).table
  const entry = [...asTable(source.get('objects'))!.values()].map((v) => asTable(v)!).find((e) => e.has('l'))!
  const values = [...asTable(entry.get('l'))!.values()]
  const kept = values.filter((_, i) => !erase(Math.floor(i / 4), values.length / 4))
  const l: LuaTable = new Map(kept.map((v, i) => [i + 1, v]))
  entry.set('l', l)
  const objects = luaToObjects(source)
  const stroke = objects.find((o): o is MdtStroke => o.kind === 'stroke')!
  /** The `l` that goes out once `edited` stands in for the stroke. */
  const exported = (edited: MdtStroke) => {
    const out = objectsToLua(source, objects.map((o) => (o === stroke ? edited : o)))
    return asTable(asTable(out.get(stroke.from!))!.get('l'))!
  }
  return { source, entry, l, objects, stroke, exported }
}

const ERASURES = [
  ['as exported', undefined],
  ['with its first segment gone too', (i: number) => i === 0],
  ['with its last segment gone too', (i: number, count: number) => i === count - 1],
  ['with its one-segment piece gone too', (i: number) => i === 21],
  ['with every other segment gone too', (i: number) => i % 2 === 1],
] as const

describe('luaToObjects — a stroke partly erased in MDT, from a real export', () => {
  runErased('reads the pieces MDT left, and where each one starts', () => {
    const { stroke, l } = erasedStroke()
    expect(segmentsOf(l)).toHaveLength(41)
    expect(stroke.breaks).toEqual([22, 24])
    const pieces = strokePieces(stroke)
    expect(pieces.map((piece) => piece.length)).toEqual([22, 2, 20])
    expect(pieces.flat()).toEqual(stroke.points)
    // The two gaps, as the game wrote their edges.
    const edges = [pieces[0].at(-1)!, pieces[1][0], pieces[1].at(-1)!, pieces[2][0]]
    const expected = [toPixels(609, -278.2), toPixels(687.5, -285.4), toPixels(694.1, -286.1), toPixels(700.7, -286.1)]
    edges.forEach((p, i) => {
      expect(p.x).toBeCloseTo(expected[i].x, 6)
      expect(p.y).toBeCloseTo(expected[i].y, 6)
    })
  })

  runErased.each(ERASURES)('draws the segments MDT draws, and no other, %s', (_, erase) => {
    const { stroke, l } = erasedStroke(erase)
    expect(segmentsDrawn(stroke)).toEqual(segmentsOf(l))
  })

  runDrawn('finds no gap in any stroke of the other exports', () => {
    const folder = path.join(__dirname, '__fixtures__')
    const strokes = fs
      .readdirSync(folder)
      .filter((file) => file.endsWith('.txt') && file !== ERASED_FILE)
      .flatMap((file) => decodeRoutes(fs.readFileSync(path.join(folder, file), 'utf8').trim()).routes)
      .flatMap(({ mdt }) => luaToObjects(decodeMdtString(mdt).table))
      .filter((o): o is MdtStroke => o.kind === 'stroke')
    expect(strokes.length).toBeGreaterThan(0)
    for (const stroke of strokes) {
      // No empty list either: a stroke in one piece is the object it was without the field.
      expect('breaks' in stroke).toBe(false)
      expect(strokePieces(stroke)).toEqual([stroke.points])
    }
  })
})

describe('luaToObjects — the pieces of a small stroke', () => {
  /** The stroke a smooth line of these `l` values is read as. */
  const read = (...values: LuaValue[]) => {
    const d: LuaTable = new Map<number, LuaValue>([[1, 5], [2, 1.1], [3, 1], [4, true], [5, 'ff365c'], [6, -8], [7, true]])
    const l: LuaTable = new Map(values.map((v, i) => [i + 1, v]))
    const objects: LuaTable = new Map([[1, new Map<string, LuaValue>([['d', d], ['l', l]])]])
    return luaToObjects(new Map([['objects', objects]]))[0] as MdtStroke | undefined
  }
  const [a, b, c, e] = [toPixels(0, -10), toPixels(10, -20), toPixels(20, -30), toPixels(30, -40)]

  it('keeps as a dot the end MDT’s line tool leaves alone once the segment before it is erased', () => {
    // The tool ends a line on a segment of no length when its parts already reach the end
    // (`Modules/Toolbar.lua:491-507`), and a smooth one is a circle on the map.
    const stroke = read('0.0', '-10.0', '10.0', '-20.0', '20.0', '-30.0', '20.0', '-30.0')!
    expect(stroke.points).toEqual([a, b, c])
    expect(strokePieces(stroke)).toEqual([[a, b], [c, c]])
  })

  it('keeps a dot between two pieces', () => {
    const stroke = read('0.0', '-10.0', '0.0', '-10.0', '10.0', '-20.0', '10.0', '-20.0', '20.0', '-30.0', '30.0', '-40.0')!
    expect(strokePieces(stroke)).toEqual([[a, a], [b, b], [c, e]])
  })

  it('does not take a segment of no length inside a piece for a gap', () => {
    const stroke = read('0.0', '-10.0', '10.0', '-20.0', '10.0', '-20.0', '10.0', '-20.0', '10.0', '-20.0', '20.0', '-30.0')!
    expect(stroke.points).toEqual([a, b, c])
    expect('breaks' in stroke).toBe(false)
  })

  it('ignores what is left after the last whole segment, as MDT does', () => {
    expect(read('0.0', '-10.0', '10.0', '-20.0', '20.0', '-30.0')!.points).toEqual([a, b])
    // An arrow pressed and released on the spot leaves two values, and nothing to draw.
    expect(read('0.0', '-10.0')).toBeUndefined()
  })

  it('leaves a gap where a segment cannot be read', () => {
    const stroke = read('0.0', '-10.0', '10.0', '-20.0', '10.0', 'nope', '20.0', '-30.0', '20.0', '-30.0', '30.0', '-40.0')!
    expect(strokePieces(stroke)).toEqual([[a, b], [c, e]])
  })
})

describe('luaToObjects — what it refuses to break on', () => {
  /** A Lua table, spelled out: `Map<number | string, LuaValue>` needs the annotation to infer. */
  const table = (entries: [number | string, LuaValue][]): LuaTable => new Map(entries)
  const preset = (objects: LuaTable) => table([['objects', objects]])

  it('returns nothing when the preset has no objects at all', () => {
    expect(luaToObjects(new Map())).toEqual([])
  })

  it('skips an object with no details table instead of throwing', () => {
    expect(luaToObjects(preset(table([[1, table([['n', true]])]])))).toEqual([])
  })

  it('keeps a stroke MDT drew as a single dot, rather than dropping it', () => {
    // One zero-length segment is a dot on the map, not nothing: `smooth` makes MDT stamp a circle
    // at each end of every segment it draws. Collapsing the repeated vertex must not collapse the
    // object with it, or the app quietly stops showing a mark its author left.
    const d = table([[1, 5], [2, 1.1], [3, 1], [4, true], [5, 'ff365c'], [6, -8], [7, true]])
    const l = table([[1, '100.0'], [2, '-200.0'], [3, '100.0'], [4, '-200.0']])
    const [stroke] = luaToObjects(preset(table([[1, table([['d', d], ['l', l]])]])))
    expect(stroke).toBeDefined()
    expect(stroke.kind === 'stroke' && stroke.points).toHaveLength(2)
  })

  it('skips a note whose position is not a number', () => {
    const d = table([[1, 'nope'], [2, -10], [3, 1], [4, true], [5, 'text']])
    expect(luaToObjects(preset(table([[1, table([['d', d], ['n', true]])]])))).toEqual([])
  })
})

describe('objectsToLua — what it refuses to touch', () => {
  const preset = () => decodeMdtString(drawn).table

  runDrawn('records where every object came from', () => {
    const objects = luaToObjects(preset())
    // Eleven entries, every one of them parseable in this fixture.
    expect(objects.every((o) => typeof o.from === 'number')).toBe(true)
    expect(new Set(objects.map((o) => o.from)).size).toBe(objects.length)
  })

  runDrawn('re-emits an untouched preset identically', () => {
    const source = preset()
    const before = asTable(source.get('objects'))!
    const out = objectsToLua(source, luaToObjects(source))
    expect(out).toEqual(before)
    // By reference, entry by entry. `toEqual` is the weaker half of this guard: most of these
    // entries survive a round trip through the synthesiser without changing shape, so equality
    // would go on passing over a verbatim branch that had stopped running. Handing back the same
    // table object is the invariant the design states.
    const emitted = [...out.values()]
    for (const entry of before.values()) expect(emitted).toContain(entry)
  })

  runDrawn('omits an object that no longer claims its entry', () => {
    const source = preset()
    const objects = luaToObjects(source)
    const dropped = objects.find((o) => o.kind === 'note')!
    const out = objectsToLua(
      source,
      objects.filter((o) => o !== dropped),
    )
    const before = asTable(source.get('objects'))!
    expect(out.size).toBe(before.size - 1)
    // Every surviving entry is the original object, not a copy of one.
    const survivors = [...out.values()]
    expect(survivors).not.toContain(before.get(dropped.from!))
  })

  runDrawn('keeps an entry it never understood, even though nothing claims it', () => {
    // MDT writes `shown: false` for a stroke its author undid, and keeps the object in case they
    // redo it. `luaToObjects` skips it, so no object can claim it — and it must survive anyway.
    const source = preset()
    const raw = asTable(source.get('objects'))!
    const hiddenKey = [...raw.keys()].find((k): k is number => typeof k === 'number')!
    const hidden = asTable(raw.get(hiddenKey))!
    asTable(hidden.get('d'))!.set(4, false)

    const objects = luaToObjects(source)
    expect(objects.some((o) => o.from === hiddenKey)).toBe(false)

    const out = objectsToLua(source, objects)
    expect([...out.values()]).toContain(hidden)
  })

  it('is empty for a preset with no objects at all', () => {
    expect(objectsToLua(undefined, []).size).toBe(0)
    expect(objectsToLua(new Map(), []).size).toBe(0)
  })

  runDrawn('builds a note from nothing when the entry it claims was read as a stroke', () => {
    // The model should never produce this. If it ever does, a stroke's `l` must not leak into a
    // note: the copy is only for an entry read as a note.
    const source = preset()
    const objects = luaToObjects(source)
    const stroke = objects.find((o) => o.kind === 'stroke')!
    const impostor: MdtNote = { kind: 'note', at: toPixels(300, -250), sublevel: 1, text: 'odd', from: stroke.from }

    const out = objectsToLua(source, objects.map((o) => (o === stroke ? impostor : o)))
    const entry = asTable(out.get(stroke.from!))!
    expect([...entry.keys()].sort()).toEqual(['d', 'n'])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([1, 2, 3, 4, 5])
  })

  it('copies a key it cannot interpret straight through', () => {
    // MDT indexes this table 1..n, so a string key is not something it writes — which is the
    // reason to keep it rather than to drop it. Renumbering only concerns the integer keys.
    const source: LuaTable = new Map()
    const raw: LuaTable = new Map()
    raw.set('somethingWeHaveNeverSeen', 'keep me')
    raw.set(1, new Map<number | string, LuaValue>([['n', true]]))
    source.set('objects', raw)

    const out = objectsToLua(source, luaToObjects(source))
    expect(out.get('somethingWeHaveNeverSeen')).toBe('keep me')
  })
})

describe('arrowAngle — MDT’s own convention, derived from two real arrows', () => {
  /**
   * These two angles are what the game wrote. The convention was derived from them and from their
   * endpoints: `atan2(y1 - y2, x1 - x2)` in MDT's coordinate space. The reverse convention is
   * wrong by π on both, so a sign slip cannot pass this test.
   *
   * The tolerance is the rounding of coordinates MDT stores to one decimal, not slack.
   */
  runDrawn.each([
    ['objects[6]', 1.543530772997453],
    ['objects[7]', 2.795456914547873],
  ])('reproduces the angle MDT stored for %s', (_label, expected) => {
    const source = decodeMdtString(drawn).table
    const arrows = luaToObjects(source).filter(
      (o): o is MdtStroke => o.kind === 'stroke' && o.isArrow,
    )
    const match = arrows.find((a) => Math.abs(arrowAngle(a.points) - expected) < 0.002)
    expect(match, `no arrow reproduced ${expected}`).toBeDefined()
  })

  it('is not symmetric: reversing an arrow turns it around', () => {
    const forward = arrowAngle([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ])
    const backward = arrowAngle([
      { x: 100, y: 0 },
      { x: 0, y: 0 },
    ])
    expect(Math.abs(Math.abs(forward - backward) - Math.PI)).toBeLessThan(1e-9)
  })
})

describe('objectsToLua — synthesising', () => {
  it('writes a created note the way MDT writes one: two keys, numbers, shown', () => {
    const note: MdtNote = { kind: 'note', at: toPixels(700, -480), sublevel: 1, text: 'kick this' }
    const out = objectsToLua(undefined, [note])
    const obj = asTable(out.get(1))!
    expect([...obj.keys()].sort()).toEqual(['d', 'n'])
    expect(obj.get('n')).toBe(true)
    const d = asTable(obj.get('d'))!
    expect(d.get(1)).toBeCloseTo(700, 6)
    expect(d.get(2)).toBeCloseTo(-480, 6)
    expect(d.get(3)).toBe(1)
    expect(d.get(4)).toBe(true)
    expect(d.get(5)).toBe('kick this')
  })

  it('writes a created stroke’s coordinates as strings at one decimal', () => {
    const stroke: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(100, -200), toPixels(110.26, -205.44)],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const out = objectsToLua(undefined, [stroke])
    const obj = asTable(out.get(1))!
    const l = asTable(obj.get('l'))!
    expect(l.get(1)).toBe('100.0')
    expect(l.get(2)).toBe('-200.0')
    expect(l.get(3)).toBe('110.3')
    expect(l.get(4)).toBe('-205.4')
    expect(obj.has('t')).toBe(false)
    const d = asTable(obj.get('d'))!
    expect(d.get(2)).toBe(1.1)
    expect(d.get(7)).toBe(true)
  })

  it('writes a created stroke as the duplicated-joint segment pairs MDT draws', () => {
    // Three points are two segments, and the shared vertex is written into both: MDT's renderer
    // consumes `l` four coordinates at a time and would otherwise skip the second segment
    // altogether, leaving the gap between every drawn piece that reads in game as a dashed line.
    const stroke: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(0, -10), toPixels(10, -20), toPixels(20, -30)],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const l = asTable(asTable(objectsToLua(undefined, [stroke]).get(1))!.get('l'))!
    expect([...l.values()]).toEqual([
      '0.0', '-10.0', '10.0', '-20.0',
      '10.0', '-20.0', '20.0', '-30.0',
    ])
  })

  it('drops a point that repeats the one before it rather than drawing on the spot', () => {
    // A held pointer, or a stroke read back from a preset, can repeat a vertex. Emitted as its own
    // pair that would be a zero-length segment — and with `smooth` on, MDT draws a circle at each
    // end of every segment, so it would show up as a blob rather than as nothing.
    const stroke: MdtStroke = {
      kind: 'stroke',
      points: [
        toPixels(0, -10),
        toPixels(10, -20),
        toPixels(10, -20),
        toPixels(20, -30),
        toPixels(30, -40),
      ],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const l = asTable(asTable(objectsToLua(undefined, [stroke]).get(1))!.get('l'))!
    expect([...l.values()]).toEqual([
      '0.0', '-10.0', '10.0', '-20.0',
      '10.0', '-20.0', '20.0', '-30.0',
      '20.0', '-30.0', '30.0', '-40.0',
    ])
  })

  it('writes a stroke that collapses to a dot as one segment, never as an empty `l`', () => {
    // Reachable from the arrow tool, whose gesture has no sampling threshold: a drag of a pixel
    // or two at full zoom is less than the tenth of an MDT unit `l` stores, so both ends round to
    // the same place. An empty `l` would leave an object MDT cannot draw and our own reader
    // cannot parse — and an entry the reader cannot parse is one `objectsToLua` then hands back
    // verbatim for ever, so the preset would carry it around permanently.
    const dot: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(100, -200), toPixels(100.02, -200.01)],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const l = asTable(asTable(objectsToLua(undefined, [dot]).get(1))!.get('l'))!
    expect([...l.values()]).toEqual(['100.0', '-200.0', '100.0', '-200.0'])
  })

  it('reads back a dot it wrote, so the entry cannot decay into one nothing understands', () => {
    const dot: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(100, -200), toPixels(100, -200)],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const preset: LuaTable = new Map()
    preset.set('objects', objectsToLua(undefined, [dot]))
    const [read] = luaToObjects(preset)
    expect(read?.kind).toBe('stroke')
  })

  runDrawn('re-emits a modified freehand stroke with the coordinates the game wrote', () => {
    // The round trip that matters: read a real stroke, change something that moves no point, and
    // the synthesised `l` must come back value for value identical to MDT's own. Nothing short of
    // a real export can make this claim — a hand-written table would only prove our own idea of
    // the format, which is the assumption that produced the dashes in the first place.
    const source = decodeMdtString(drawn).table
    const raw = asTable(source.get('objects'))!
    const objects = luaToObjects(source)
    const freehand = objects.find((o): o is MdtStroke => o.kind === 'stroke' && !o.isArrow)!
    const before = asTable(asTable(raw.get(freehand.from!))!.get('l'))!

    const recoloured = { ...freehand, color: '00ff00' }
    const out = objectsToLua(source, objects.map((o) => (o === freehand ? recoloured : o)))
    const entry = [...out.values()]
      .map(asTable)
      .find((t) => t && asTable(t.get('d'))?.get(5) === '00ff00')!
    const after = asTable(entry.get('l'))!

    expect([...after.values()]).toEqual([...before.values()])
  })

  it('gives a created arrow a `t`, and a different lineFactor', () => {
    const arrow: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(0, 0), toPixels(0, -100)],
      sublevel: 1,
      color: 'ff365c',
      isArrow: true,
      ...MDT_ARROW_DEFAULTS,
    }
    const obj = asTable(objectsToLua(undefined, [arrow]).get(1))!
    const t = asTable(obj.get('t'))!
    expect(Number(t.get(1))).toBeCloseTo(arrowAngle(arrow.points), 9)
    expect(asTable(obj.get('d'))!.get(2)).toBe(1)
    // MDT writes no `smooth` key at all on an arrow.
    expect(asTable(obj.get('d'))!.has(7)).toBe(false)
  })

  runDrawn('synthesises an entry whose object was modified, and only that entry', () => {
    const source = decodeMdtString(drawn).table
    const raw = asTable(source.get('objects'))!
    const objects = luaToObjects(source)
    const edited = objects.find((o): o is MdtNote => o.kind === 'note')!
    const changed = objects.map((o) => (o === edited ? { ...edited, text: 'rewritten' } : o))

    const out = objectsToLua(source, changed)
    const emitted = [...out.values()]
    // The edited entry is a new table…
    expect(emitted).not.toContain(raw.get(edited.from!))
    // …and every other one is still the original object.
    for (const o of objects) {
      if (o === edited) continue
      expect(emitted).toContain(raw.get(o.from!))
    }
  })

  it('round-trips a created note back through the reader', () => {
    const note: MdtNote = { kind: 'note', at: toPixels(300, -250), sublevel: 1, text: 'here' }
    const preset: LuaTable = new Map()
    preset.set('objects', objectsToLua(undefined, [note]))
    const [read] = luaToObjects(preset)
    expect(read).toMatchObject({ kind: 'note', sublevel: 1, text: 'here' })
    expect(read.kind === 'note' && read.at.x).toBeCloseTo(note.at.x, 6)
  })
})

describe('translateObject', () => {
  const stroke: MdtStroke = {
    kind: 'stroke',
    points: [
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ],
    sublevel: 1,
    color: 'ff365c',
    size: 7,
    smooth: true,
    layer: -8,
    isArrow: false,
    from: 3,
    id: 'a:1',
  }
  const note: MdtNote = { kind: 'note', at: { x: 5, y: 6 }, sublevel: 1, text: 'here', from: 2, id: 'a:2' }

  it('shifts every point of a stroke, and nothing else', () => {
    expect(translateObject(stroke, { x: 3, y: -4 })).toEqual({
      ...stroke,
      points: [
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ],
    })
  })

  it('shifts a note’s position, and nothing else', () => {
    expect(translateObject(note, { x: -5, y: 10 })).toEqual({ ...note, at: { x: 0, y: 16 } })
  })

  it('leaves the object it was given as it was', () => {
    const before = structuredClone(stroke)
    translateObject(stroke, { x: 1, y: 1 })
    expect(stroke).toEqual(before)
  })
})

describe('objectsToLua — a moved object', () => {
  // Ten of MDT's units right and five down: whole units, so every moved coordinate is still one MDT
  // writes at one decimal, and the reread can be compared to six places.
  const by = toPixels(10, -5)

  runDrawn('synthesises a moved preset stroke, every point where the move put it', () => {
    const source = decodeMdtString(drawn).table
    const objects = luaToObjects(source)
    const index = objects.findIndex((o) => o.kind === 'stroke' && !o.isArrow)
    const original = objects[index] as MdtStroke
    const moved = translateObject(original, by) as MdtStroke

    const out = objectsToLua(
      source,
      objects.map((o, i) => (i === index ? moved : o)),
    )

    // Not handed back verbatim: the entry it was read from is not in the output.
    expect([...out.values()]).not.toContain(asTable(source.get('objects'))!.get(original.from!))
    const preset: LuaTable = new Map()
    preset.set('objects', out)
    const reread = luaToObjects(preset).find(
      (o): o is MdtStroke =>
        o.kind === 'stroke' &&
        Math.abs(o.points[0].x - moved.points[0].x) < 1e-6 &&
        Math.abs(o.points[0].y - moved.points[0].y) < 1e-6,
    )!
    expect(reread.points).toHaveLength(moved.points.length)
    reread.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(moved.points[i].x, 6)
      expect(p.y).toBeCloseTo(moved.points[i].y, 6)
    })
  })

  runDrawn('keeps a moved arrow pointing the way it did', () => {
    const source = decodeMdtString(drawn).table
    const objects = luaToObjects(source)
    const index = objects.findIndex((o) => o.kind === 'stroke' && o.isArrow)
    const arrow = objects[index] as MdtStroke
    const moved = translateObject(arrow, by) as MdtStroke

    const out = objectsToLua(
      source,
      objects.map((o, i) => (i === index ? moved : o)),
    )

    // The moved arrow's entry is the one whose `l` starts where the moved arrow starts.
    const first = toMdtCoords(moved.points[0].x, moved.points[0].y)
    const entry = [...out.values()].map((v) => asTable(v)!).find((e) => {
      const l = asTable(e.get('l'))
      return l?.get(1) === first.x.toFixed(1) && l?.get(2) === first.y.toFixed(1)
    })!
    expect(asTable(entry.get('t'))!.get(1)).toBeCloseTo(arrowAngle(arrow.points), 9)
  })
})

describe('objectsToLua — a stroke partly erased in MDT, from a real export', () => {
  // Whole units, as in `a moved object` above.
  const by = toPixels(10, -5)
  const toFixed = (values: number[]) => values.map((v) => v.toFixed(1))

  runErased.each(ERASURES)('moves every segment and adds none, %s', (_, erase) => {
    const { stroke, l, exported } = erasedStroke(erase)
    const out = exported(translateObject(stroke, by) as MdtStroke)
    expect([...out.values()]).toEqual(segmentsOf(l).flatMap(([x1, y1, x2, y2]) => toFixed([x1 + 10, y1 - 5, x2 + 10, y2 - 5])))
  })

  runErased.each(ERASURES)('writes the coordinates the game wrote once recoloured, %s', (_, erase) => {
    const { stroke, l, exported } = erasedStroke(erase)
    expect([...exported({ ...stroke, color: '00ff00' }).values()]).toEqual([...l.values()])
  })

  runErased('hands the entry back as it came when nobody touched it', () => {
    const { source, entry, objects } = erasedStroke()
    expect([...objectsToLua(source, objects).values()]).toContain(entry)
  })

  runErased('hands it back too when the object says nothing of its gaps', () => {
    // What a browser of a version that does not know `breaks` stores, in a session with this one.
    const { source, entry, objects, stroke } = erasedStroke()
    const { breaks: _, ...without } = stroke
    const out = objectsToLua(source, objects.map((o) => (o === stroke ? without : o)))
    expect([...out.values()]).toContain(entry)
  })

  it('writes a piece that collapses to a dot as one segment, so that no piece is lost', () => {
    const stroke: MdtStroke = {
      kind: 'stroke',
      points: [toPixels(0, -10), toPixels(10, -20), toPixels(50, -50), toPixels(50.02, -50.01), toPixels(80, -80)],
      breaks: [2, 4],
      sublevel: 1,
      color: 'ff365c',
      isArrow: false,
      ...MDT_STROKE_DEFAULTS,
    }
    const l = asTable(asTable(objectsToLua(undefined, [stroke]).get(1))!.get('l'))!
    expect([...l.values()]).toEqual([
      '0.0', '-10.0', '10.0', '-20.0',
      '50.0', '-50.0', '50.0', '-50.0',
      '80.0', '-80.0', '80.0', '-80.0',
    ])
  })
})

describe('objectsToLua — an edited MDT text object, from a real export', () => {
  const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
  // Ten of MDT's units right and five down, as in `a moved object` above.
  const by = toPixels(10, -5)

  /** The output entry an edited object lands in: its own key, since nothing before it is deleted. */
  const emittedAt = (out: LuaTable, o: MdtObject) => asTable(out.get(o.from!))!

  runText('keeps a moved text object’s flags and style, and moves only its position', () => {
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    const beforeD = asTable(before.get('d'))!
    const moved = translateObject(styled, by)

    const out = objectsToLua(source, objects.map((o) => (o === styled ? moved : o)))
    const entry = emittedAt(out, styled)
    const d = asTable(entry.get('d'))!

    expect(entry).not.toBe(before)
    expect(entry.get('tx')).toBe(true)
    expect(entry.get('n')).toBe(true)
    // No key gained, none lost, none reordered: the entry's and its `d`'s.
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...d.keys()]).toEqual([...beforeD.keys()])
    expect(d.get(1)).toBeCloseTo((beforeD.get(1) as number) + 10, 6)
    expect(d.get(2)).toBeCloseTo((beforeD.get(2) as number) - 5, 6)
    for (const [key, value] of beforeD) if (key !== 1 && key !== 2) expect(d.get(key)).toBe(value)
  })

  runText('writes every field it did not move as MDT’s own bytes', () => {
    // Put the two moved numbers back, on a copy, and the entry must encode to the bytes of the one
    // MDT wrote. The comparison rebuilds nothing from the model, so it is not our encoder checked
    // against itself: `codec.test.ts` already proves `encodeCbor` reproduces the fixture's bytes.
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    const beforeD = asTable(before.get('d'))!
    const out = objectsToLua(source, objects.map((o) => (o === styled ? translateObject(styled, by) : o)))
    const entry = emittedAt(out, styled)

    const restored = new Map(entry).set('d', new Map(asTable(entry.get('d'))!).set(1, beforeD.get(1)!).set(2, beforeD.get(2)!))
    expect(toHex(encodeCbor(restored))).toBe(toHex(encodeCbor(before)))
  })

  runText('keeps a rewritten text object’s style, and rewrites only its text', () => {
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    // An inline colour and an icon tag are characters of the text, and go out as they are.
    const text = '|cff00ff00rewritten|r {skull}'
    const rewritten = { ...styled, text }

    const out = objectsToLua(source, objects.map((o) => (o === styled ? rewritten : o)))
    const entry = emittedAt(out, styled)
    const d = asTable(entry.get('d'))!
    const beforeD = asTable(before.get('d'))!
    expect(d.get(5)).toBe(text)
    // A rewrite also sends the position through `toPixels` and back, which can change the last bit
    // of a coordinate. The position is not what this test is about, so it is checked to within that
    // and put back with the text: the bytes then compare what the copy kept, and a renewed fixture
    // cannot fail them over a rounding.
    expect(d.get(1)).toBeCloseTo(beforeD.get(1) as number, 6)
    expect(d.get(2)).toBeCloseTo(beforeD.get(2) as number, 6)

    const restored = new Map(entry).set(
      'd',
      new Map(d).set(1, beforeD.get(1)!).set(2, beforeD.get(2)!).set(5, beforeD.get(5)!),
    )
    expect(toHex(encodeCbor(restored))).toBe(toHex(encodeCbor(before)))
  })

  runText('adds nothing to a moved text in the default style', () => {
    const { source, objects, entryOf, plainText } = textFixture()
    const before = entryOf(plainText)
    const out = objectsToLua(source, objects.map((o) => (o === plainText ? translateObject(plainText, by) : o)))
    const entry = emittedAt(out, plainText)

    expect(entry.get('tx')).toBe(true)
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([...asTable(before.get('d'))!.keys()])
  })

  runText.each([
    ['with a background', 'styled', undefined],
    ['with a null where the background would be', 'plainText', null],
    ['with no key where the background would be', 'plainText', undefined],
  ] as const)('keeps the rotation of a moved text %s', (_, pick, hole) => {
    // No export of ours holds a rotated text, and the fixture's texts are upright, so the angle is
    // added here, where MDT stores it: `d[10]`, in whole degrees (`Modules/PresetText.lua:45-50`).
    // A text with no background has no `d[9]`. How the game writes that hole is not known for a
    // note's `d`; in `real-export-batch.txt` it writes a hole in a route's `objects` table as an
    // explicit null (four times), so both shapes are tried: a null at `d[9]`, and no key at all.
    const fixture = textFixture()
    const text = fixture[pick]
    const before = fixture.entryOf(text)
    const beforeD = fixture.dOf(text)
    if (hole === null) beforeD.set(9, null)
    beforeD.set(10, 30)

    const out = objectsToLua(fixture.source, fixture.objects.map((o) => (o === text ? translateObject(text, by) : o)))
    const d = asTable(emittedAt(out, text).get('d'))!
    expect(emittedAt(out, text)).not.toBe(before)
    expect(d.get(10)).toBe(30)
    expect([...d.keys()]).toEqual([...beforeD.keys()])
  })

  runText('leaves out a text emptied here, and closes the gap it leaves', () => {
    const { source, raw, objects, styled } = textFixture()
    for (const text of ['', '  \n', '|cffff0000 |r']) {
      const out = objectsToLua(source, objects.map((o) => (o === styled ? { ...styled, text } : o)))
      expect([...out.keys()]).toEqual([1, 2])
      // The two left are the source's own entries, in its order.
      const left = [...raw.entries()].filter(([key]) => key !== styled.from).map(([, entry]) => entry)
      expect([...out.values()]).toEqual(left)
    }
  })

  runText('hands back a blank text nobody touched', () => {
    // MDT writes none, but an entry this app did not edit goes back as it came: that rule wins.
    const { source, styled, entryOf, dOf } = textFixture()
    dOf(styled).set(5, '')
    expect([...objectsToLua(source, luaToObjects(source)).values()]).toContain(entryOf(styled))
  })

  runText('keeps a plain note emptied here: an empty pin is still a pin', () => {
    const { source, objects, plainNote } = textFixture()
    const out = objectsToLua(source, objects.map((o) => (o === plainNote ? { ...plainNote, text: '' } : o)))
    expect(out.size).toBe(3)
    expect(asTable(emittedAt(out, plainNote).get('d'))!.get(5)).toBe('')
  })

  runText('keeps a moved plain note a plain note', () => {
    const { source, objects, entryOf, plainNote } = textFixture()
    const before = entryOf(plainNote)
    const out = objectsToLua(source, objects.map((o) => (o === plainNote ? translateObject(plainNote, by) : o)))
    const entry = emittedAt(out, plainNote)

    expect(entry.has('tx')).toBe(false)
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([...asTable(before.get('d'))!.keys()])
  })

  runText('hands back every entry it did not edit by reference', () => {
    const { source, raw, objects, styled } = textFixture()
    const out = objectsToLua(source, objects.map((o) => (o === styled ? translateObject(styled, by) : o)))
    const emitted = [...out.values()]
    for (const o of objects) if (o !== styled) expect(emitted).toContain(raw.get(o.from!))
  })

  runText('leaves the source table as it was', () => {
    // `route.source` is read again on every export: a copy written through to it would change what
    // the next export compares against.
    const { source, raw, objects, styled, plainText } = textFixture()
    const snapshot = toHex(encodeCbor(raw))
    objectsToLua(
      source,
      objects.map((o) =>
        o === styled ? translateObject(styled, by) : o === plainText ? { ...plainText, text: 'rewritten' } : o,
      ),
    )
    expect(toHex(encodeCbor(raw))).toBe(snapshot)
  })
})
