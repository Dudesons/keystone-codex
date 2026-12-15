// ABOUTME: Tests reading and writing MDT's multi-route strings, on a real batch exported from MDT.
// ABOUTME: The wrappers built by hand here cover only what MDT's own export dialog cannot produce.

import fs from 'node:fs'
import path from 'node:path'
import pako from 'pako'
import { describe, expect, it } from 'vitest'
import { encodeCbor, type LuaTable, type LuaValue } from './cbor'
import { MdtUserError } from './errors'
import { emptyRoute, luaToRoute, nextColor, routeToLua, type Route } from './route'
import { decodeRoutes, encodeRoutes, hasContent } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'
import { dungeonList } from '../data'

const read = (file: string) => {
  const at = path.join(__dirname, '__fixtures__', file)
  return fs.existsSync(at) ? fs.readFileSync(at, 'utf8').trim() : ''
}
const batch = read('real-export-batch.txt')
const single = read('real-export.txt')
const runBatch = batch ? it : it.skip
const runSingle = single ? it : it.skip

/** What `__fixtures__/README.md` records the batch to carry, in the string's order. */
const BATCH_FACTS = [
  { name: 'batch route 1', slug: 'murder-row', pulls: 14 },
  { name: 'batch route 2', slug: 'murder-row', pulls: 14 },
  { name: 'batch route 3', slug: 'murder-row', pulls: 14 },
  { name: 'batch route 4', slug: 'murder-row', pulls: 1 },
  { name: 'batch route 5', slug: 'den-of-nalorakk', pulls: 14 },
  { name: 'batch route 6', slug: 'den-of-nalorakk', pulls: 14 },
  { name: 'batch route 7', slug: 'the-blinding-vale', pulls: 12 },
  { name: 'batch route 8', slug: 'the-blinding-vale', pulls: 13 },
]

/** The CBOR MDT wrote, out of an MDT2 string with a raw deflate stream. */
const cborOf = (mdt: string) =>
  Buffer.from(pako.inflateRaw(Buffer.from(mdt.trim().slice('!~MDT2~'.length), 'base64')))

/** The code of the `MdtUserError` a call throws. */
function codeOf(call: () => unknown): string {
  try {
    call()
  } catch (err) {
    return err instanceof MdtUserError ? err.code : `not an MdtUserError: ${String(err)}`
  }
  return 'nothing thrown'
}

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)
/** The fixture's own route tables, to wrap as MDT's export dialog never would. */
const fixtureRoutes = (): LuaTable[] => {
  const routes = asTable(decodeMdtString(batch).table.get('routes'))!
  return [...routes.values()].map((r) => asTable(r)!)
}
const wrap = (routeBatch: LuaValue, ...routes: LuaValue[]) =>
  encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', routeBatch],
      ['routes', new Map(routes.map((r, i) => [i + 1, r]))],
    ]),
  )

describe('A batch exported from MDT', () => {
  runBatch('re-encodes byte for byte identical to the game’s', () => {
    // What makes the next test mean something: our encoder writes a route as MDT wrote it.
    expect(Buffer.from(encodeCbor(decodeMdtString(batch).table)).equals(cborOf(batch))).toBe(true)
  })

  runBatch('gives each route a string of its own whose bytes are the ones MDT wrote for it', () => {
    const whole = cborOf(batch)
    for (const route of decodeRoutes(batch).routes) {
      // Found verbatim inside the batch: MDT's bytes, not our encoder compared with itself.
      expect(whole.indexOf(cborOf(route.mdt))).toBeGreaterThan(-1)
      expect(luaToRoute(decodeMdtString(route.mdt).table).name).toBe(route.name)
    }
  })

  runBatch('reads every route, in the string’s order', () => {
    const read = decodeRoutes(batch)
    expect(read.batch).toBe(true)
    expect(read.routes.map(({ name, slug, pulls }) => ({ name, slug, pulls }))).toEqual(BATCH_FACTS)
    // MDT gives every exported route a uid (`Modules/RouteBatch.lua:136-139`).
    for (const route of read.routes) expect(route.uid).toMatch(/^.{11}$/)
  })
})

describe('A single route', () => {
  runSingle('reads as one route whose string is the one pasted', () => {
    const read = decodeRoutes(single)
    expect(read.batch).toBe(false)
    expect(read.routes).toHaveLength(1)
    expect(read.routes[0]).toMatchObject({ mdt: single, name: 'weekly route', pulls: 15 })
  })

  it('keeps today’s refusal of a preset without a value', () => {
    expect(codeOf(() => decodeRoutes(encodeMdtString(new Map([['text', 'x']]))))).toBe('noValue')
  })
})

describe('What MDT’s export dialog never writes', () => {
  runBatch('refuses a newer batch format, as MDT does', () => {
    expect(codeOf(() => decodeRoutes(wrap(2, fixtureRoutes()[0])))).toBe('batchTooNew')
  })

  runBatch('refuses a batch marker that is not a number', () => {
    expect(codeOf(() => decodeRoutes(wrap('1', fixtureRoutes()[0])))).toBe('batchTooNew')
  })

  it('refuses a batch holding no route', () => {
    expect(codeOf(() => decodeRoutes(wrap(1, new Map([['text', 'no value']]))))).toBe('batchEmpty')
  })

  runBatch('drops an entry that is no route, as MDT drops an invalid shape', () => {
    const [first] = fixtureRoutes()
    const read = decodeRoutes(wrap(1, new Map([['text', 'no value']]), first))
    expect(read.routes.map((r) => r.name)).toEqual([BATCH_FACTS[0].name])
  })

  runBatch('keeps the first of two routes sharing a uid, as MDT’s list does', () => {
    const [first] = fixtureRoutes()
    const twin = new Map(first)
    twin.set('text', 'twin')
    expect(decodeRoutes(wrap(1, first, twin)).routes.map((r) => r.name)).toEqual([BATCH_FACTS[0].name])
  })

  runBatch('lists a route of a dungeon the codex does not carry, with no slug', () => {
    const [first] = fixtureRoutes()
    const value = new Map(asTable(first.get('value'))!)
    value.set('currentDungeonIdx', 9999)
    const elsewhere = new Map(first)
    elsewhere.set('value', value)
    const [route] = decodeRoutes(wrap(1, elsewhere)).routes
    expect(route).toMatchObject({ slug: null, mdtIndex: 9999, name: BATCH_FACTS[0].name, pulls: BATCH_FACTS[0].pulls })
  })
})

/** A route as the app writes it, of a dungeon the codex carries. */
const AOF = dungeonList.find((d) => d.slug === 'altar-of-fangs')!.mdtIndex
const appRoute = (over: Partial<Route> = {}): LuaTable => routeToLua({ ...emptyRoute('altar-of-fangs', AOF, 'Mine'), ...over })

describe('Writing several routes as MDT’s Multiple Routes export does', () => {
  runBatch('wraps MDT’s own routes into the very bytes MDT wrote', () => {
    // Each route alone, as storage holds one; `encodeRoutes` must hand back MDT's batch, wrapper and all.
    const strings = fixtureRoutes().map((table) => encodeMdtString(table))
    expect(cborOf(encodeRoutes(strings)).equals(cborOf(batch))).toBe(true)
  })

  runBatch('reads back through decodeRoutes as the routes it was given, in order', () => {
    const read = decodeRoutes(encodeRoutes(fixtureRoutes().map((table) => encodeMdtString(table))))
    expect(read.batch).toBe(true)
    expect(read.routes.map(({ name, slug, pulls }) => ({ name, slug, pulls }))).toEqual(BATCH_FACTS)
    expect(read.routes.map((r) => r.uid)).toEqual(decodeRoutes(batch).routes.map((r) => r.uid))
  })

  it('wraps routes without a uid as they are, adding none', () => {
    const strings = ['Tuesday', 'Thursday'].map((name) => encodeMdtString(appRoute({ name })))
    const read = decodeRoutes(encodeRoutes(strings))
    expect(read.batch).toBe(true)
    expect(read.routes.map((r) => [r.name, r.uid])).toEqual([['Tuesday', undefined], ['Thursday', undefined]])
  })

  it('writes one route as a single-route MDT2 string, the same one the app stored', () => {
    const one = encodeMdtString(appRoute())
    expect(encodeRoutes([one])).toBe(one)
  })

  it('writes one stored route as MDT2 with a raw deflate stream, as MDT only imports that', () => {
    const table = appRoute()
    const out = decodeMdtString(encodeRoutes([encodeMdtString(table, 'zlib')]))
    expect(out).toMatchObject({ format: 'mdt2', deflate: 'raw' })
    expect(Buffer.from(encodeCbor(out.table)).equals(Buffer.from(encodeCbor(table)))).toBe(true)
  })

  it('refuses to write no route at all', () => {
    expect(() => encodeRoutes([])).toThrow('at least one route')
  })
})

describe('hasContent, MDT’s test of a route worth sharing', () => {
  runBatch('holds for every route MDT’s export let through', () => {
    for (const table of fixtureRoutes()) expect(hasContent(table)).toBe(true)
  })

  it('fails a route whose one pull is empty and which draws nothing', () => {
    expect(hasContent(appRoute())).toBe(false)
  })

  it('holds for a route with an enemy in a pull', () => {
    expect(hasContent(appRoute({ pulls: [{ color: nextColor(0), clones: [{ enemyIdx: 1, cloneIdx: 1 }] }] }))).toBe(true)
  })

  it('fails a pull naming an enemy with no clone, as MDT’s next(clones) does', () => {
    const table = appRoute()
    const value = new Map(asTable(table.get('value'))!)
    value.set('pulls', new Map([[1, new Map<string | number, LuaValue>([[3, new Map()], ['color', 'ff3eff']])]]))
    table.set('value', value)
    expect(hasContent(table)).toBe(false)
  })

  it('holds for a route that only draws', () => {
    const stroke = {
      kind: 'stroke' as const,
      points: [{ x: 10, y: 10 }, { x: 20, y: 20 }],
      sublevel: 1,
      color: 'ff0000',
      size: 3,
      smooth: false,
      layer: 0,
      isArrow: false,
    }
    expect(hasContent(appRoute({ objects: [stroke] }))).toBe(true)
  })

  it('fails a route whose pulls are no table, drawings or not, as MDT does', () => {
    const table = appRoute()
    const value = new Map(asTable(table.get('value'))!)
    value.set('pulls', 'none')
    table.set('value', value)
    table.set('objects', new Map([[1, new Map([['n', true]])]]))
    expect(hasContent(table)).toBe(false)
  })
})
