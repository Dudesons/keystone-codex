// ABOUTME: A dungeon's routes in localStorage: one key per route, an index naming their order and the
// ABOUTME: current one, a repairing read, the old single-key migration, imports by uid across dungeons, the routes worth sharing and their uids.

import type { LuaTable } from './cbor'
import { DEFAULT_ROUTE_NAME, luaToRoute } from './route'
import { hasContent, type CoveredRoute } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'

/**
 * Where a dungeon's routes live.
 *
 * `midnight-codex:routes:<slug>` is the index; `midnight-codex:routes:<slug>:<id>` is one route, as
 * the MDT string the app saves. The index is a hint and the keys are the truth: a key
 * the index does not name is listed anyway, so no route that a write cut short — or a second tab
 * writing its own index — left unnamed can drop out of sight.
 */
const PREFIX = 'midnight-codex:routes:'
export const indexKey = (slug: string) => `${PREFIX}${slug}`
export const routeKey = (slug: string, id: string) => `${indexKey(slug)}:${id}`

/** The one key each dungeon had before it could hold several routes, and its session stash. */
export const legacyKey = (slug: string) => `midnight-codex:route:${slug}`
export const legacyStashKey = (slug: string) => `${legacyKey(slug)}:stashed`

export interface RouteEntry {
  id: string
  name: string
  /** The `uid` the route's string carries, which an import matches against. */
  uid?: string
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

/** `length` characters of `alphabet`, drawn evenly when its size divides 256. */
const randomString = (alphabet: string, length: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => alphabet[byte % alphabet.length]).join('')

/**
 * Eight characters of `ID_ALPHABET`. 36 does not divide 256, so the first four characters come up
 * slightly more often than the rest: harmless for an id, which has to be distinct, not secret.
 */
export const randomId = (): string => randomString(ID_ALPHABET, 8)

/** MDT's `uidCharacters` (`Modules/Transmission.lua:9`). */
const UID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()'

/**
 * A `uid` as MDT draws one for a route it exports: eleven characters of its alphabet
 * (`GenerateUniqueID`, `Modules/Transmission.lua:488-499`). MDT then checks that none of its routes has
 * it; at 64^11 possible values, that check is left out.
 */
export const newUid = (): string => randomString(UID_ALPHABET, 11)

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

/** What a stored route's string says of it: its name, and its `uid` when it has one. */
export interface RouteInfo {
  name: string
  uid?: string
}

/** The name and `uid` a stored route carries, or null when it is no route this app can open. */
export function routeInfo(mdt: string): RouteInfo | null {
  try {
    const { name, uid } = luaToRoute(decodeMdtString(mdt).table)
    return uid === undefined ? { name } : { name, uid }
  } catch {
    return null
  }
}

/** A list entry, carrying the uid only when the route has one. */
const entryOf = (id: string, info: RouteInfo): RouteEntry =>
  info.uid === undefined ? { id, name: info.name } : { id, name: info.name, uid: info.uid }

/** The same route, its table changed by `edit`, re-encoded with the deflate variant it came with. */
function edited(mdt: string, edit: (table: LuaTable) => void): string {
  const decoded = decodeMdtString(mdt)
  const table = new Map(decoded.table)
  edit(table)
  return encodeMdtString(table, decoded.deflate)
}

/** The same route under another name. */
export const retitle = (mdt: string, name: string): string => edited(mdt, (table) => table.set('text', name))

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
 * The route the build before this one would have opened: its stash if it decodes — the reader's own
 * route, set aside in a session the tab was closed during — else the key beside it. A string that
 * does not decode is discarded, as that build's mount discarded it.
 */
function readLegacy(slug: string): { mdt: string; info: RouteInfo } | null {
  for (const key of [legacyStashKey(slug), legacyKey(slug)]) {
    const mdt = localStorage.getItem(key)
    if (mdt === null) continue
    const info = routeInfo(mdt)
    if (info !== null) return { mdt, info }
    localStorage.removeItem(key)
  }
  return null
}

/**
 * Moves the route a dungeon had before it could hold several into the list: copied under a key of
 * its own, named by the index, and only then are the old keys removed. Returns it, or null when
 * there was none or storage refused the copy — the old keys then stay, for the next mount to try
 * again. Runs whenever the old key exists: once for nearly everybody, and again only if a tab still
 * running the build before this one wrote it afterwards.
 */
function migrateLegacy(
  slug: string,
  list: { current: string | undefined; order: string[] },
  infos: Map<string, RouteInfo>,
  taken: Iterable<string>,
): RouteEntry | null {
  const legacy = readLegacy(slug)
  if (!legacy) return null
  const id = newRouteId(taken)
  // Alone it keeps its name; beside routes the list already holds, it takes a free one.
  const name = list.order.length
    ? uniqueName(legacy.info.name, [...infos.values()].map((i) => i.name))
    : legacy.info.name
  try {
    writeRouteString(slug, id, name === legacy.info.name ? legacy.mdt : retitle(legacy.mdt, name))
    writeIndex(slug, { current: list.current ?? id, order: [...list.order, id] })
  } catch {
    // A copy the index does not name would be listed next mount beside a second copy: it goes.
    deleteRouteString(slug, id)
    return null
  }
  localStorage.removeItem(legacyStashKey(slug))
  localStorage.removeItem(legacyKey(slug))
  return entryOf(id, { ...legacy.info, name })
}

/**
 * A dungeon's stored routes as they stand, read and never written: the index, the keys, what each
 * decodable route says of itself, and the list's order.
 */
function readList(slug: string) {
  const index = readIndex(slug)
  const strings = scanRouteStrings(slug)
  const infos = new Map<string, RouteInfo>()
  for (const [id, mdt] of strings) {
    const info = routeInfo(mdt)
    if (info !== null) infos.set(id, info)
  }
  // The index's order first, then every route it does not name, so none drops out of sight.
  const order = (index?.order ?? []).filter((id) => infos.has(id))
  for (const id of [...infos.keys()].sort()) if (!order.includes(id)) order.push(id)
  return { index, strings, infos, order }
}

/**
 * The dungeon's routes, ready to open: the route saved before the list existed migrated in, the
 * index reconciled with the keys, and what was reconciled written back. A route that does not decode
 * is left out of the list and left in storage: what cannot be read is not deleted. A dungeon with no
 * route yet gets one empty route that exists only in memory until its first edit (`saveRoute`), so a
 * visit alone writes nothing.
 */
export function loadRoutes(slug: string): StoredRoutes {
  const { index, strings, infos, order } = readList(slug)

  // Undefined when no route decodes yet: a migrated route, or a fresh one, becomes current then.
  let current: string | undefined = index && order.includes(index.current) ? index.current : order[0]

  const migrated = migrateLegacy(slug, { current, order }, infos, strings.keys())
  if (migrated) {
    order.push(migrated.id)
    infos.set(migrated.id, migrated)
    current ??= migrated.id
  }

  if (current === undefined) {
    const id = newRouteId(strings.keys())
    return { current: id, entries: [{ id, name: DEFAULT_ROUTE_NAME }] }
  }

  if (!index || index.current !== current || index.order.join() !== order.join()) {
    try {
      writeIndex(slug, { current, order })
    } catch {
      // Storage refused it: the same repair runs on the next mount.
    }
  }
  return { current, entries: order.map((id) => entryOf(id, infos.get(id)!)) }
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

/** The first entry, in list order, with that `uid`: MDT's `findByUID` (`Modules/RouteBatch.lua:67-72`). */
export function findMatch(entries: RouteEntry[], uid: string | undefined): RouteEntry | null {
  if (uid === undefined) return null
  return entries.find((e) => e.uid === uid) ?? null
}

/**
 * The stored route of a dungeon that a route with `uid` matches, read without writing anything, for
 * the import list to offer *Replace* while it renders. A route still under the key before the list
 * is not looked at: it joins the list at the import, which looks the match up again.
 */
export function findStoredMatch(slug: string, uid: string | undefined): RouteEntry | null {
  const { infos, order } = readList(slug)
  return findMatch(order.map((id) => entryOf(id, infos.get(id)!)), uid)
}

/** The same route without its `uid`. */
export const dropUid = (mdt: string): string => edited(mdt, (table) => table.delete('uid'))

/** A route of an import, and whether it replaces the stored route its `uid` matches. */
export interface ImportPick {
  route: CoveredRoute
  overwrite: boolean
}

/** What an import did with one route. */
export interface ImportOutcome {
  slug: string
  id: string
  name: string
  /** The name of the route this one replaced. */
  replaced?: string
  /** The name of the route this one matched without replacing: it was added as a copy. */
  copyOf?: string
}

/**
 * Writes the picked routes into their dungeons' lists, as MDT's `ImportRouteBatch` does
 * (`Modules/RouteBatch.lua:209-245`). Each dungeon is read once with `loadRoutes`, migrated and
 * repaired as a visit would, and its matches looked up there. A route replacing its match takes the
 * match's key and place, under a name free among the others; any other route is added at the end
 * under a free name, without its `uid` when it matched. Each dungeon opens on its first imported
 * route. Outcomes come dungeon by dungeon, in the order the picks first name each dungeon. The picks
 * are expected to carry distinct `uid`s, as `decodeRoutes` guarantees: two sharing one would match
 * each other.
 *
 * Keys are written before the index names them. A quota error is thrown as it comes; the keys
 * already written are listed by the next read, since the keys are the truth.
 */
export function importRoutes(picks: ImportPick[]): ImportOutcome[] {
  const outcomes: ImportOutcome[] = []
  for (const slug of new Set(picks.map((p) => p.route.slug))) {
    const listed = loadRoutes(slug)
    // A dungeon with nothing stored lists one empty route kept in memory: the imports replace it.
    let entries = readRouteString(slug, listed.current) === null ? [] : listed.entries
    let current: string | undefined
    for (const { route, overwrite } of picks.filter((p) => p.route.slug === slug)) {
      const match = findMatch(entries, route.uid)
      if (match && overwrite) {
        const name = uniqueName(route.name, entries.filter((e) => e !== match).map((e) => e.name))
        writeRouteString(slug, match.id, name === route.name ? route.mdt : retitle(route.mdt, name))
        entries = entries.map((e) => (e === match ? entryOf(match.id, { name, uid: route.uid }) : e))
        outcomes.push({ slug, id: match.id, name, replaced: match.name })
        current ??= match.id
        continue
      }
      const name = uniqueName(route.name, entries.map((e) => e.name))
      const own = match ? dropUid(route.mdt) : route.mdt
      const id = newRouteId(entries.map((e) => e.id))
      writeRouteString(slug, id, name === route.name ? own : retitle(own, name))
      entries = [...entries, entryOf(id, { name, uid: match ? undefined : route.uid })]
      outcomes.push(match ? { slug, id, name, copyOf: match.name } : { slug, id, name })
      current ??= id
    }
    writeIndex(slug, { current: current!, order: entries.map((e) => e.id) })
  }
  return outcomes
}

/** A stored route worth sharing, as the export list shows it. */
export interface ShareableRoute {
  id: string
  name: string
  /** How many pulls the route has, empty ones included, as the import list counts them. */
  pulls: number
  /** The route's stored MDT string. */
  mdt: string
}

/**
 * The dungeon's routes worth sharing, in list order: those `hasContent` passes, as MDT's *Multiple
 * Routes* export lists them (`Modules/RouteBatch.lua:117-122`).
 *
 * Read through `loadRoutes`, so a route still under the key from before the list is migrated and
 * listed. A reader has one in every dungeon not opened since the list arrived, and leaving it out would
 * hide it from the export. That read writes what a visit writes, so call this from an event, never
 * while rendering. A fresh dungeon's route, kept in memory until its first edit, has no key and is not
 * listed. Neither is a key that does not decode, which `loadRoutes` already leaves out.
 */
export function shareableRoutes(slug: string): ShareableRoute[] {
  const routes: ShareableRoute[] = []
  for (const { id, name } of loadRoutes(slug).entries) {
    const mdt = readRouteString(slug, id)
    if (mdt === null) continue
    const table = decodeMdtString(mdt).table
    if (!hasContent(table)) continue
    routes.push({ id, name, pulls: luaToRoute(table).pulls.length, mdt })
  }
  return routes
}

/**
 * The string to export for a route of the export list, given a `uid` first when it has none, as MDT's
 * export gives one to the stored route (`Modules/RouteBatch.lua:136-144`). The `uid` stays with the route,
 * so the next export is recognised as the same one, here and in MDT.
 *
 * The string is read again rather than taken from the list: another tab, or a peer of the reader's
 * session, may have changed the route since the list opened. A route deleted since then leaves as the
 * list read it, and is not written: a key alone brings a route back to its dungeon's list.
 *
 * For the route on screen, `uid` is the one `RouteActions.ensureUid` gives: the document is saved over
 * this key at every edit, so a `uid` written here alone would be lost at the next one. It is lost that
 * way to a route open in another tab: that tab's document knows nothing of it.
 */
export function withStoredUid(
  slug: string,
  route: Pick<ShareableRoute, 'id' | 'mdt'>,
  uid: string = newUid(),
): string {
  const stored = readRouteString(slug, route.id)
  if (stored === null) return route.mdt
  if (routeInfo(stored)?.uid !== undefined) return stored
  const mdt = edited(stored, (table) => table.set('uid', uid))
  try {
    writeRouteString(slug, route.id, mdt)
  } catch {
    // Quota exceeded: the copy still leaves, and the next export draws another uid.
  }
  return mdt
}
