// ABOUTME: A dungeon's routes in localStorage: one key per route, an index naming their order and
// ABOUTME: the current one, and a read that repairs the index from the keys. Plain functions, no React.

import { DEFAULT_ROUTE_NAME, luaToRoute } from './route'
import { decodeMdtString, encodeMdtString } from './string'

/**
 * Where a dungeon's routes live.
 *
 * `midnight-codex:routes:<slug>` is the index; `midnight-codex:routes:<slug>:<id>` is one route, as
 * the MDT string the app has always saved. The index is a hint and the keys are the truth: a key
 * the index does not name is listed anyway, so no route that a write cut short — or a second tab
 * writing its own index — left unnamed can drop out of sight.
 */
const PREFIX = 'midnight-codex:routes:'
export const indexKey = (slug: string) => `${PREFIX}${slug}`
export const routeKey = (slug: string, id: string) => `${indexKey(slug)}:${id}`

export interface RouteEntry {
  id: string
  name: string
}

/** The index as stored: the order of the list, and the route open. */
export interface RouteIndex {
  current: string
  order: string[]
}

/** A dungeon's routes, ready to show: in order, each with the name its string carries. */
export interface StoredRoutes {
  current: string
  entries: RouteEntry[]
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * Eight characters of `ID_ALPHABET`. 36 does not divide 256, so the first four characters come up
 * slightly more often than the rest: harmless for an id, which has to be distinct, not secret.
 */
function randomId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => ID_ALPHABET[byte % ID_ALPHABET.length],
  ).join('')
}

/** An id no route of the dungeon has. `draw` is where ids come from: a parameter for the tests. */
export function newRouteId(taken: Iterable<string>, draw: () => string = randomId): string {
  const used = new Set(taken)
  let id = draw()
  while (used.has(id)) id = draw()
  return id
}

/**
 * `name`, or the first of `name 2`, `name 3`, … that no route has. MDT's suffix
 * (`Modules/Presets.lua:466-474`), searched to the first free one: MDT's single pass can still hand
 * out a name another route has.
 */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  if (!used.has(name)) return name
  let n = 2
  while (used.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}

/** The name a stored route carries, or null when it is no route this app can open. */
export function routeName(mdt: string): string | null {
  try {
    return luaToRoute(decodeMdtString(mdt).table).name
  } catch {
    return null
  }
}

/** The same route under another name, re-encoded with the deflate variant it came with. */
export function retitle(mdt: string, name: string): string {
  const decoded = decodeMdtString(mdt)
  const table = new Map(decoded.table)
  table.set('text', name)
  return encodeMdtString(table, decoded.deflate)
}

export const readRouteString = (slug: string, id: string): string | null =>
  localStorage.getItem(routeKey(slug, id))

export const writeRouteString = (slug: string, id: string, mdt: string): void =>
  localStorage.setItem(routeKey(slug, id), mdt)

export const deleteRouteString = (slug: string, id: string): void =>
  localStorage.removeItem(routeKey(slug, id))

export const writeIndex = (slug: string, index: RouteIndex): void =>
  localStorage.setItem(indexKey(slug), JSON.stringify(index))

/** The index, or null when there is none or it is not one: the keys rebuild it either way. */
function readIndex(slug: string): RouteIndex | null {
  const raw = localStorage.getItem(indexKey(slug))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<RouteIndex> | null
    if (
      typeof parsed?.current === 'string' &&
      Array.isArray(parsed.order) &&
      parsed.order.every((id) => typeof id === 'string')
    ) {
      return { current: parsed.current, order: parsed.order }
    }
  } catch {
    // Not JSON: rebuilt below from the keys.
  }
  return null
}

/** Every route key of the dungeon, by id, readable or not. */
function scanRouteStrings(slug: string): Map<string, string> {
  const prefix = `${indexKey(slug)}:`
  const found = new Map<string, string>()
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(prefix)) found.set(key.slice(prefix.length), localStorage.getItem(key) ?? '')
  }
  return found
}

/**
 * The dungeon's routes, ready to open: the index reconciled with the keys, and what was reconciled
 * written back. A route that does not decode is left out of the list and left in storage: what
 * cannot be read is not deleted. A dungeon with no route yet gets one empty route that exists only
 * in memory until its first edit (`saveRoute`), so a visit alone writes nothing.
 */
export function loadRoutes(slug: string): StoredRoutes {
  const index = readIndex(slug)
  const strings = scanRouteStrings(slug)
  const names = new Map<string, string>()
  for (const [id, mdt] of strings) {
    const name = routeName(mdt)
    if (name !== null) names.set(id, name)
  }

  // The index's order first, then every route it does not name, so none drops out of sight.
  const order = (index?.order ?? []).filter((id) => names.has(id))
  for (const id of [...names.keys()].sort()) if (!order.includes(id)) order.push(id)

  if (order.length === 0) {
    const id = newRouteId(strings.keys())
    return { current: id, entries: [{ id, name: DEFAULT_ROUTE_NAME }] }
  }

  const current = index && order.includes(index.current) ? index.current : order[0]
  if (!index || index.current !== current || index.order.join() !== order.join()) {
    try {
      writeIndex(slug, { current, order })
    } catch {
      // Storage refused it: the same repair runs on the next mount.
    }
  }
  return { current, entries: order.map((id) => ({ id, name: names.get(id)! })) }
}

/**
 * Writes a route on an edit, and lists it if the index does not name it yet: a fresh dungeon's
 * first route, kept in memory until now, becomes the index's current one.
 */
export function saveRoute(slug: string, id: string, mdt: string): void {
  writeRouteString(slug, id, mdt)
  const index = readIndex(slug)
  if (!index) writeIndex(slug, { current: id, order: [id] })
  else if (!index.order.includes(id)) writeIndex(slug, { current: index.current, order: [...index.order, id] })
}
