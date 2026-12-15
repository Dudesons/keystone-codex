// ABOUTME: Reads an MDT preset's `objects` — the notes and strokes drawn over a route — and
// ABOUTME: rebuilds that table on export, re-emitting byte for byte what this app did not edit.

/**
 * The objects an MDT preset carries beside its pulls.
 *
 * The shape is the addon's own, documented at `Modules/PresetObjects.lua:174`:
 *
 *     d: size, lineFactor, sublevel, shown, colorstring, drawLayer, [smooth]
 *     l: x1,y1,x2,y2 per segment — four values at a time, not a flat polyline
 *     t: triangle rotation
 *     n: true   →  the object is a note, and d = { x, y, sublevel, shown, text }
 *     tx: true  →  beside `n`, the note is a text object, styled by d[6..10]: colorstring,
 *                  fontSize, justifyH, background, rotation (`Modules/PresetText.lua:45-50`).
 *                  The model reads them as `style` and never writes them: `objectsToLua`
 *                  keeps the entry's own.
 *
 * `l` is the one that reads as something it is not. MDT consumes it in disjoint groups of four,
 * so a stroke's interior vertices each appear twice: once ending a segment and once starting the
 * next. `luaToObjects` collapses those repeats and `strokeToLua` puts them back. Where a segment does
 * not start where the one before it ended, MDT's eraser took out what lay between: the stroke goes on
 * after a gap, which `MdtStroke.breaks` keeps.
 *
 * Positions come out in map pixels: no component should have to know that MDT's Y axis points
 * up. An entry this app did not touch survives a round trip through `objectsToLua` unchanged,
 * which is what keeps `routeToLua` free to hand back everything we cannot edit.
 */

import type { LuaTable, LuaValue } from './cbor'
import { toMdtCoords, toPixels, type Point } from '../geometry'
import { hasVisibleText } from './textRuns'

/**
 * How MDT draws a text object. Read from the preset and never written back: nothing here edits it,
 * and `noteToLua` writes an edited note over a copy of its own entry, style included.
 */
export interface MdtTextStyle {
  /** Six hex digits, in lower case and without a hash. */
  color: string
  /** The font's height in MDT's units, 6 to 48. */
  size: number
  /** The side of the text that `at` marks: it is the top of the upright text on this side. */
  align: 'left' | 'center' | 'right'
  background: boolean
  /** Degrees counter-clockwise around the text's centre, from 0 up to 360. */
  rotation: number
}

export interface MdtNote {
  kind: 'note'
  at: Point
  sublevel: number
  text: string
  /** Present when the note is one of MDT's text objects, which the map draws as styled text. */
  style?: MdtTextStyle
  /**
   * The integer key this object came from in the preset's `objects` table. Absent when the app
   * created it. This is what lets `objectsToLua` hand an untouched entry back byte for byte
   * instead of rebuilding it — see the slice C design, decision 2.
   */
  from?: number
  /**
   * Set on every object a route's document gives out, stored there or still read from its preset (see
   * `useRouteDoc.ts`'s `presetObjects`). Bookkeeping for selection and deletion: the encoder never
   * reads it, so it cannot leak into an exported preset.
   */
  id?: string
}

export interface MdtStroke {
  kind: 'stroke'
  /** The points the stroke goes through: each once, however many times MDT's own `l` repeats it. */
  points: Point[]
  /**
   * Where the pen was lifted: the index in `points` of each point that starts a new piece, in order.
   * Absent on a stroke in one piece. MDT's eraser is what makes such gaps, and nothing here edits them,
   * so an edit that adds or takes out points has to move these indices with them. `strokePieces` reads it.
   */
  breaks?: number[]
  sublevel: number
  /** MDT's hex colour, without the leading hash. */
  color: string
  /** MDT's brush size; the drawn width is `size * 0.3 * MAP_SCALE`. */
  size: number
  smooth: boolean
  /** `d[6]`, MDT's stacking order. Absent counts as 0, as a nil layerSublevel does in game. */
  layer: number
  isArrow: boolean
  /**
   * The integer key this object came from in the preset's `objects` table. Absent when the app
   * created it. This is what lets `objectsToLua` hand an untouched entry back byte for byte
   * instead of rebuilding it — see the slice C design, decision 2.
   */
  from?: number
  /**
   * Set on every object a route's document gives out, stored there or still read from its preset (see
   * `useRouteDoc.ts`'s `presetObjects`). Bookkeeping for selection and deletion: the encoder never
   * reads it, so it cannot leak into an exported preset.
   */
  id?: string
}

export type MdtObject = MdtNote | MdtStroke

/** A note MDT draws as styled text rather than as a pin. */
export type MdtText = MdtNote & { style: MdtTextStyle }

export const isTextObject = (o: MdtObject): o is MdtText => o.kind === 'note' && o.style !== undefined

/**
 * Whether a text object shows nothing. MDT deletes such a text when its editor closes
 * (`Modules/PresetText.lua:457-481`). Here it stays in the document, where an undo finds it, and
 * counts as deleted: the map does not draw it and `objectsToLua` leaves it out.
 */
export const isBlankText = (text: MdtText): boolean => !hasVisibleText(text.text)

/**
 * A stroke's pieces, in order: the runs of points drawn without lifting the pen, each of at least two.
 * A piece that is a single point is a dot, given as that point twice, the form a stroke that is nothing
 * but a dot already has.
 */
export function strokePieces({ points, breaks = [] }: MdtStroke): Point[][] {
  return [0, ...breaks].map((start, i) => {
    const piece = points.slice(start, breaks[i])
    return piece.length === 1 ? [piece[0], piece[0]] : piece
  })
}

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

const intKeys = (table: LuaTable): number[] =>
  [...table.keys()].filter((k): k is number => typeof k === 'number').sort((a, b) => a - b)

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y

const HEX_COLOR = /^[0-9a-fA-F]{6}$/

/** What Lua's `tonumber` gives for a stored value, which a hand-made string can make anything. */
const toNumber = (v: LuaValue | undefined): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isNaN(n) ? undefined : n
}

/**
 * A text object's style, with MDT's own bounds and fallbacks (`Modules/PresetText.lua:10-81`). One
 * differs: six characters that are no colour read as white, as a stroke's do, where MDT draws black.
 */
function readTextStyle(d: LuaTable): MdtTextStyle {
  const color = d.get(6)
  const align = d.get(8)
  const rotation = toNumber(d.get(10)) ?? 0
  return {
    color: typeof color === 'string' && HEX_COLOR.test(color) ? color.toLowerCase() : 'ffffff',
    size: Math.min(48, Math.max(6, toNumber(d.get(7)) ?? 12)),
    align: align === 'CENTER' ? 'center' : align === 'RIGHT' ? 'right' : 'left',
    background: d.get(9) === true,
    rotation: Math.abs(rotation) <= 360 ? (rotation + 360) % 360 : 0,
  }
}

export function luaToObjects(preset: LuaTable): MdtObject[] {
  const raw = asTable(preset.get('objects'))
  if (!raw) return []

  const strokes: MdtStroke[] = []
  const notes: MdtNote[] = []
  for (const key of intKeys(raw)) {
    const obj = asTable(raw.get(key))
    const d = obj ? asTable(obj.get('d')) : undefined
    // An object we cannot read is skipped, never fatal: a route must not stop displaying
    // because one of its decorations is odd.
    if (!obj || !d) continue
    // `false` is what MDT writes when the author undoes a stroke; the object stays in the
    // preset in case they redo it. Drawing it would show what someone erased.
    if (d.get(4) === false) continue

    const sublevel = Number(d.get(3)) || 1

    if (obj.get('n') === true) {
      const x = Number(d.get(1))
      const y = Number(d.get(2))
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      const text = d.get(5)
      notes.push({
        kind: 'note',
        at: toPixels(x, y),
        sublevel,
        text: typeof text === 'string' ? text : '',
        ...(obj.get('tx') === true ? { style: readTextStyle(d) } : {}),
        from: key,
      })
      continue
    }

    const l = asTable(obj.get('l'))
    if (!l) continue
    const flat = intKeys(l).map((k) => Number(l.get(k)))
    const points: Point[] = []
    const breaks: number[] = []
    // `l` is x1,y1,x2,y2,…, read a segment at a time as MDT reads it. What is left after the last
    // whole one is a stroke still being drawn when it was saved, and MDT draws nothing for it.
    for (let i = 0; i + 3 < flat.length; i += 4) {
      const segment = flat.slice(i, i + 4)
      if (!segment.every(Number.isFinite)) continue
      const start = toPixels(segment[0], segment[1])
      const end = toPixels(segment[2], segment[3])
      // Every interior vertex arrives twice — see `strokeToLua` for why MDT writes it that way.
      // Collapsing the repeat is what turns those segment pairs back into the plain polyline the
      // rest of the app works in, and it is the exact inverse of what the encoder does. Two copies that
      // differ, however little, are the edges of a gap: MDT writes both copies of a joint from one
      // value, and its mover shifts both by the same amount (`Modules/PresetObjects.lua:133-151`).
      const last = points.at(-1)
      if (!last || !samePoint(last, start)) {
        if (last) breaks.push(points.length)
        points.push(start)
      }
      if (!samePoint(start, end)) points.push(end)
    }
    // A stroke whose coordinates all collapse to one point is a dot, and a dot is something MDT
    // draws: `smooth` has it stamp a circle at each end of every segment, both of which sit here.
    // Kept as the degenerate two-point stroke the rest of the app can hold, rather than dropped —
    // dropping it would stop showing a mark the author left, and `strokeToLua` writes it back.
    if (points.length === 1) points.push(points[0])
    if (points.length < 2) continue

    // MDT's own fallbacks (`Modules/PresetObjects.lua:184` and `:187-189`), copied rather
    // than invented: an invalid colour becomes white, a missing size becomes 5.
    const color = d.get(5)
    strokes.push({
      kind: 'stroke',
      points,
      ...(breaks.length > 0 ? { breaks } : {}),
      sublevel,
      color: typeof color === 'string' && HEX_COLOR.test(color) ? color : 'ffffff',
      size: Number(d.get(1)) || 5,
      smooth: d.get(7) === true,
      layer: Number(d.get(6)) || 0,
      isArrow: asTable(obj.get('t')) != null,
      from: key,
    })
  }

  // Strokes first, in MDT's stacking order; notes are drawn by their own layer anyway.
  strokes.sort((a, b) => a.layer - b.layer)
  return [...strokes, ...notes]
}

/**
 * Rebuilds a preset's `objects` table from the objects the app now holds.
 *
 * One rule, applied to the source's entries in key order:
 *
 *   - an entry some object claims through `from` is re-emitted **verbatim** when that object still
 *     equals what `luaToObjects` read from it. When it does not, it is rebuilt: a note over a copy of
 *     its own entry, a stroke from nothing. A text object emptied here is a deletion too, as it is
 *     in MDT's own editor;
 *   - an entry nobody claims is **omitted** if `luaToObjects` had parsed it — that is a deletion —
 *     and re-emitted verbatim if it had not, because an entry we never understood is not ours to
 *     rewrite;
 *   - objects with no `from` are synthesised and appended.
 *
 * The output is renumbered `1..n`: MDT walks this table as a Lua array, so a deletion must not
 * leave a hole for `ipairs` to stop at.
 *
 * Both "was it parsed" and "was it modified" are recomputed from `source` here rather than carried
 * as a flag on the object. A flag can go stale between the edit and the export; a comparison
 * cannot, and there are never enough objects for the cost to matter.
 */
export function objectsToLua(source: LuaTable | undefined, objects: MdtObject[]): LuaTable {
  const out: LuaTable = new Map()
  const raw = source ? asTable(source.get('objects')) : undefined

  const claimed = new Map<number, MdtObject>()
  for (const o of objects) if (o.from != null) claimed.set(o.from, o)

  const asRead = new Map<number, MdtObject>()
  if (source) for (const o of luaToObjects(source)) if (o.from != null) asRead.set(o.from, o)

  let next = 1
  if (raw) {
    // A key `intKeys` skips is not ours to interpret. MDT indexes this table 1..n and writes no
    // other key, so a string-keyed entry is something we have simply failed to recognise — and
    // dropping what we do not understand is the one thing the verbatim rule exists to prevent.
    for (const [key, value] of raw) if (typeof key !== 'number') out.set(key, value)

    for (const key of intKeys(raw)) {
      const object = claimed.get(key)
      if (object) {
        const original = asRead.get(key)
        if (original && sameObject(object, original)) {
          out.set(next++, raw.get(key)!)
        } else if (!isTextObject(object) || !isBlankText(object)) {
          // An edited note is written over its own entry, so what we do not model — a text object's
          // `tx` and its style — goes back to MDT as MDT wrote it. Only an entry read as a note is a
          // note's to copy: anything else would lend it keys no note has.
          out.set(next++, objectToLua(object, original?.kind === 'note' ? asTable(raw.get(key)) : undefined))
        }
        continue
      }
      if (!asRead.has(key)) out.set(next++, raw.get(key)!)
    }
  }

  for (const o of objects) if (o.from == null) out.set(next++, objectToLua(o))
  return out
}

/**
 * Whether an object still says what the preset said, ignoring the two fields the app added. `from`
 * is provenance and the identifier is ours; neither reaches MDT, so neither can make an entry
 * dirty. A text's style is not compared either: nothing here edits it. Nor are a stroke's `breaks`, for
 * the same reason and one more: a browser on a version that does not know them stores the stroke without
 * them in a session's document, and an entry nobody touched must still go out as it came.
 */
function sameObject(a: MdtObject, b: MdtObject): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'note' && b.kind === 'note') {
    return a.at.x === b.at.x && a.at.y === b.at.y && a.sublevel === b.sublevel && a.text === b.text
  }
  if (a.kind === 'stroke' && b.kind === 'stroke') {
    return (
      a.sublevel === b.sublevel &&
      a.color === b.color &&
      a.size === b.size &&
      a.smooth === b.smooth &&
      a.layer === b.layer &&
      a.isArrow === b.isArrow &&
      a.points.length === b.points.length &&
      a.points.every((p, i) => samePoint(p, b.points[i]))
    )
  }
  return false
}

/**
 * What MDT itself wrote for a fresh object of each kind, read off
 * `__fixtures__/real-export-strokes.txt`. We copy these rather than choose them: `layer` is `-8`
 * on every object in that export and we do not know what the number means, and a freehand stroke
 * is smoothed by default while an arrow carries no `smooth` key at all.
 *
 * Frozen: "this is what MDT wrote" is a fact about that fixture, not a starting point to adjust.
 * Callers spread them into an object of their own, which a frozen source supports.
 *
 * `size` is the one field a caller is expected to override: the page draws at whatever width the
 * brush is set to. What stays authoritative here is `smooth` and `layer` — including the fact
 * that an arrow carries no `smooth` key at all, which is not a thing anyone would guess.
 */
export const MDT_STROKE_DEFAULTS = Object.freeze({ size: 5, smooth: true, layer: -8 })
export const MDT_ARROW_DEFAULTS = Object.freeze({ size: 13, smooth: false, layer: -8 })

/**
 * The object moved by `by`, in map pixels: every point of a stroke, or a note's position. No other
 * field changes, `from` and `id` included, so a moved preset object still claims its entry and
 * `objectsToLua` rebuilds it because its points no longer match. A stroke keeps its pieces: `breaks`
 * counts points, and a move neither adds nor drops one.
 */
export function translateObject(object: MdtObject, by: Point): MdtObject {
  const shift = (p: Point): Point => ({ x: p.x + by.x, y: p.y + by.y })
  return object.kind === 'note' ? { ...object, at: shift(object.at) } : { ...object, points: object.points.map(shift) }
}

/**
 * The angle MDT stores in an arrow's `t`, in radians and in MDT's own coordinate space.
 *
 * Derived from the two real arrows in `__fixtures__/real-export-strokes.txt`, whose endpoints and
 * stored angle are both known: it is the direction from the arrow's end back to its start, which
 * agrees with both to within the rounding of coordinates stored at one decimal. Computing it in
 * MDT's space rather than in map pixels matters — `toPixels` flips the Y sign, so the same formula
 * on pixels gives the wrong answer.
 */
export function arrowAngle(points: Point[]): number {
  const from = toMdtCoords(points[0].x, points[0].y)
  const to = toMdtCoords(points[points.length - 1].x, points[points.length - 1].y)
  return Math.atan2(from.y - to.y, from.x - to.x)
}

/**
 * A note, in MDT's shape.
 *
 * Given `base`, the entry the note was read from, it writes over a copy of that entry. Only what
 * the model holds is written: position, sublevel and text. Everything else stays as MDT wrote it,
 * as MDT's own move does (`Modules/PresetText.lua:1493`). That covers a text object's `tx` and its
 * colour, size, alignment, background and rotation in `d[6..10]`, `shown`, and any key we do not
 * know. The copy is two new tables: the source is read again on every export and must not change.
 *
 * Without `base`, for a note created here, it writes the two keys MDT writes for a fresh note.
 * Coordinates are numbers at full precision, MDT's shape and not ours.
 */
function noteToLua(note: MdtNote, base?: LuaTable): LuaTable {
  const at = toMdtCoords(note.at.x, note.at.y)
  const baseD = base ? asTable(base.get('d')) : undefined
  const d: LuaTable = new Map(baseD)
  d.set(1, at.x)
  d.set(2, at.y)
  d.set(3, note.sublevel)
  if (!baseD) d.set(4, true)
  d.set(5, note.text)

  const obj: LuaTable = new Map(base)
  obj.set('n', true)
  obj.set('d', d)
  return obj
}

function strokeToLua(stroke: MdtStroke): LuaTable {
  const d: LuaTable = new Map()
  d.set(1, stroke.size)
  // `d[2]` is MDT's `lineFactor`. We do not know what it does; these are the values the game wrote
  // for each kind, so a stroke we create looks to MDT like one it made itself.
  d.set(2, stroke.isArrow ? 1 : 1.1)
  d.set(3, stroke.sublevel)
  d.set(4, true)
  d.set(5, stroke.color)
  d.set(6, stroke.layer)
  // An arrow carries no `smooth` key in MDT's own output, so absent is not the same as false here.
  if (stroke.smooth) d.set(7, true)

  // Strings at one decimal: what the game writes in `l`, and unlike a note, which stores its
  // position as a full-precision number. The asymmetry is MDT's.
  const toCoords = (p: Point) => {
    const m = toMdtCoords(p.x, p.y)
    return { x: m.x.toFixed(1), y: m.y.toFixed(1) }
  }

  /**
   * `l` holds one segment per four values, not one point per two.
   *
   * MDT's renderer (`Modules/PresetObjects.lua`) fills x1,y1,x2,y2, draws that segment, then
   * clears all four and reads the next group — so it paints (p1→p2), (p3→p4), (p5→p6) and never
   * the joins between them. Its own writer therefore repeats every interior vertex, and a flat
   * polyline handed to it comes out as every other segment: a line drawn solid here that reads
   * as dashed in game.
   *
   * Each piece is written on its own, with no segment from one to the next: that is all a gap is.
   */
  const l: LuaTable = new Map()
  for (const piece of strokePieces(stroke)) {
    const coords = piece.map(toCoords)
    const drawn = coords.slice(1).flatMap((to, s) => {
      const from = coords[s]
      // A segment whose ends round to the same place draws nothing, and with `smooth` set MDT still
      // stamps a circle at each end of it — a blob on the line rather than nothing at all.
      return from.x === to.x && from.y === to.y ? [] : [from.x, from.y, to.x, to.y]
    })
    // Never empty. A piece every segment of which collapsed is a dot, which MDT draws, and the
    // arrow gesture can make one: it has no sampling threshold, so a drag of a pixel at full zoom
    // is under the tenth of a unit `l` stores and both ends round together. Emitting nothing would
    // lose the piece, and a stroke that is nothing else would become an object the game cannot draw
    // and `luaToObjects` cannot read — and an entry the reader cannot read is one `objectsToLua`
    // hands back verbatim from then on, so it would never leave.
    if (drawn.length === 0 && coords.length > 0) drawn.push(coords[0].x, coords[0].y, coords[0].x, coords[0].y)
    for (const value of drawn) l.set(l.size + 1, value)
  }

  const obj: LuaTable = new Map()
  obj.set('d', d)
  obj.set('l', l)
  if (stroke.isArrow) {
    const t: LuaTable = new Map()
    t.set(1, arrowAngle(stroke.points))
    obj.set('t', t)
  }
  return obj
}

/** `base` is the entry an edited note was read from; a stroke is always built from nothing. */
function objectToLua(object: MdtObject, base?: LuaTable): LuaTable {
  return object.kind === 'note' ? noteToLua(object, base) : strokeToLua(object)
}
