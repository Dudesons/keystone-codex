// ABOUTME: Reads an MDT string that may carry several routes, as MDT's Modules/RouteBatch.lua writes
// ABOUTME: them, into one entry per route, and writes several routes into one such string.

import type { LuaTable, LuaValue } from './cbor'
import { MdtUserError } from './errors'
import { IMPORTED_ROUTE_NAME, luaToRoute, slugForMdtIndex } from './route'
import { decodeMdtString, encodeMdtString, type DecodedMdt } from './string'

/** The batch format this app reads: MDT's `BATCH_VERSION` (`Modules/RouteBatch.lua:7`). */
export const BATCH_VERSION = 1

/** One route a string carries, as the import list shows it. */
export interface IncomingRoute {
  /** Its own MDT string: the pasted string itself for a single route, re-encoded from the batch otherwise. */
  mdt: string
  name: string
  uid?: string
  mdtIndex: number
  /** Null for a dungeon this codex does not carry. */
  slug: string | null
  pulls: number
}

/** A route of a dungeon the codex carries: the only kind an import can write. */
export type CoveredRoute = IncomingRoute & { slug: string }

export interface IncomingRoutes {
  /** Whether the string was MDT's multi-route wrapper, even around one route. */
  batch: boolean
  routes: IncomingRoute[]
}

const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

/** A batch entry as an incoming route, or null when it is no route: it has no `value` table. */
function entryOf(table: LuaTable, deflate: DecodedMdt['deflate']): IncomingRoute | null {
  const value = asTable(table.get('value'))
  if (!value) return null
  const mdt = encodeMdtString(table, deflate)
  const mdtIndex = Number(value.get('currentDungeonIdx'))
  const slug = slugForMdtIndex(mdtIndex) ?? null
  if (slug) {
    const route = luaToRoute(table)
    return { mdt, name: route.name, uid: route.uid, mdtIndex, slug, pulls: route.pulls.length }
  }
  // A dungeon the codex does not carry: `luaToRoute` refuses it, so its name and pulls are read here,
  // the way `luaToRoute` reads them.
  const text = table.get('text')
  const uid = table.get('uid')
  const pulls = asTable(value.get('pulls'))
  return {
    mdt,
    name: typeof text === 'string' ? text : IMPORTED_ROUTE_NAME,
    uid: typeof uid === 'string' ? uid : undefined,
    mdtIndex,
    slug: null,
    pulls: pulls ? [...pulls].filter(([k, v]) => typeof k === 'number' && v instanceof Map).length : 0,
  }
}

/**
 * Every route an MDT string carries, as MDT's `DecodeRouteString` reads it
 * (`Modules/RouteBatch.lua:161-176`).
 *
 * A string without `routeBatch` is one route, read by `luaToRoute` as an import always read it: its
 * errors are today's, and its string is the one given. A batch keeps, in order, every entry with a
 * `value` table — looser than MDT's `IsRouteShapeValid`, as the design records — a `uid` seen twice
 * only the first time (`RouteBatch.lua:254-259`), and a route of a dungeon the codex does not carry
 * with no slug, for the list to show greyed.
 */
export function decodeRoutes(input: string): IncomingRoutes {
  const decoded = decodeMdtString(input)
  const marker = decoded.table.get('routeBatch')
  if (marker === undefined) {
    const route = luaToRoute(decoded.table)
    return {
      batch: false,
      routes: [{ mdt: input, name: route.name, uid: route.uid, mdtIndex: route.mdtIndex, slug: route.slug, pulls: route.pulls.length }],
    }
  }
  if (typeof marker !== 'number' || marker > BATCH_VERSION) throw new MdtUserError('batchTooNew')

  const list = asTable(decoded.table.get('routes'))
  const keys = list ? [...list.keys()].filter((k): k is number => typeof k === 'number').sort((a, b) => a - b) : []
  const routes: IncomingRoute[] = []
  const seen = new Set<string>()
  for (const key of keys) {
    const table = asTable(list!.get(key))
    const route = table ? entryOf(table, decoded.deflate) : null
    if (!route) continue
    if (route.uid !== undefined) {
      if (seen.has(route.uid)) continue
      seen.add(route.uid)
    }
    routes.push(route)
  }
  if (routes.length === 0) throw new MdtUserError('batchEmpty')
  return { batch: true, routes }
}

/**
 * Whether a route is worth sharing, as MDT's `hasContent` decides it (`Modules/RouteBatch.lua:32-40`):
 * a pull holding an enemy with at least one clone, or something drawn on the map. Read on the Lua
 * table, as MDT reads it, so that both answer alike. A route whose `pulls` is no table has nothing to
 * share, drawings or not (`RouteBatch.lua:33`).
 */
export function hasContent(table: LuaTable): boolean {
  const pulls = asTable(asTable(table.get('value'))?.get('pulls'))
  if (!pulls) return false
  for (const pull of pulls.values()) {
    const entries = asTable(pull)
    if (!entries) continue
    for (const [key, clones] of entries) {
      if (typeof key === 'number' && clones instanceof Map && clones.size > 0) return true
    }
  }
  const objects = asTable(table.get('objects'))
  return objects !== undefined && objects.size > 0
}

/**
 * One MDT string carrying every route given, as MDT's `ExportRouteString` writes it
 * (`Modules/RouteBatch.lua:146-154`). A single route is its stored table written again as a plain
 * route string, "so it still works everywhere a route string does": always MDT2 with a raw deflate
 * stream, since MDT's `StringToTable` refuses anything else (`Modules/Transmission.lua:20-23`) and a
 * string kept verbatim from an import may be a legacy or zlib-variant one. The table is not rebuilt
 * through `Route`, so nothing in it is lost. Two or more are wrapped as
 * `{ routeBatch = BATCH_VERSION, routes = { … } }`, each route as the table its own string carries,
 * never rebuilt. `routeBatch` is written first, then `routes`, which is the order of MDT's own batch
 * (`__fixtures__/real-export-batch.txt`). Nothing is added to a route here: its `uid` comes with its
 * string (`withStoredUid`, `routeStore.ts`), and MDT's import reads no `addonVersion`.
 */
export function encodeRoutes(mdts: string[]): string {
  if (mdts.length === 0) throw new Error('encodeRoutes needs at least one route.')
  if (mdts.length === 1) return encodeMdtString(decodeMdtString(mdts[0]).table)
  const routes: LuaTable = new Map(mdts.map((mdt, i) => [i + 1, decodeMdtString(mdt).table]))
  return encodeMdtString(
    new Map<string | number, LuaValue>([
      ['routeBatch', BATCH_VERSION],
      ['routes', routes],
    ]),
  )
}
