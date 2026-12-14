// ABOUTME: Reads an MDT string that may carry several routes, as MDT's Modules/RouteBatch.lua writes
// ABOUTME: them, into one entry per route, each with an MDT string of its own.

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
