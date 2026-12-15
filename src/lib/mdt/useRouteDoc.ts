// ABOUTME: Route state, held by a Y.js document that is the source of truth at all times.
// ABOUTME: Mutations are intent operations, so two people can edit different pulls at once.

/**
 * Route state, held by a Y.js document.
 *
 * The Y.Doc is the source of truth **at all times**, even outside a collaborative session:
 * there is therefore only one code path, and plugging in the network is nothing more than
 * attaching a provider. Mutations go through intent operations ("add this pack to pull 3")
 * rather than a wholesale replacement, which lets two people edit different pulls without
 * overwriting each other.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import type { CloneRef } from '../types'
import { cloneKey } from '../data'
import { MdtUserError } from './errors'
import type { Point } from '../geometry'
import { decodeMdtString, encodeMdtString } from './string'
import { DEFAULT_ROUTE_NAME, emptyRoute, insertColor, luaToRoute, nextColor, routeToLua, type Pull, type Route } from './route'
import type { LuaTable } from './cbor'
import { luaToObjects, translateObject, type MdtObject } from './objects'
import { luaToMarkers, type Markers, type RaidMarker } from './markers'
import { readPeers, type Peer } from '../collab/presence'
import { deleteRouteString, findStoredMatch, importRoutes as importIntoLists, loadRoutes, newRouteId, newUid, randomId, readRouteString, retitle, saveRoute, uniqueName, writeIndex, writeRouteString, type ImportOutcome, type ImportPick, type RouteEntry, type StoredRoutes } from './routeStore'

/**
 * Where a session meets.
 *
 * WebRTC came first here, because it asked nothing of us but a handshake. Every public
 * y-webrtc signaling server that handshake relied on has since gone dark, and with no
 * signaling two browsers never find each other at all — which left the feature working only
 * between tabs of one browser, over `BroadcastChannel`. A relay is one host to keep alive
 * rather than a rendezvous nobody runs any more, and it reaches through the NAT and the
 * corporate firewall that WebRTC needs a TURN server to cross.
 *
 * The default is our own Worker, `relay/`, on Cloudflare's free plan. It used to be
 * `wss://demos.yjs.dev/ws`, which is not dead — it refused an upgrade one morning and synced a
 * document that afternoon — but flaky is the same as dead for something people rely on. Vite
 * inlines this at build time, so a default in the source is what makes a fresh clone and the
 * deployed site work without anyone remembering a variable; `VITE_COLLAB_URL` overrides it for
 * a local relay and for the end-to-end harness.
 */
const COLLAB_URL = import.meta.env.VITE_COLLAB_URL || 'wss://keystone-relay.damdam-gold.workers.dev'

/** Namespaced by dungeon: the same code in two dungeons is two different rooms. */
export const roomName = (slug: string, code: string) => `midnight-codex:${slug}:${code}`

export type CollabStatus = 'off' | 'connecting' | 'connected' | 'paused'

/**
 * How often a cursor is allowed on the wire.
 *
 * A pointer fires sixty times a second. Twenty is already past what an eye resolves in a
 * moving arrow, and the other forty would be a relay's bandwidth spent on nothing.
 */
const CURSOR_INTERVAL_MS = 50

/**
 * How long an unattended session stays on the wire.
 *
 * An open socket keeps the relay's durable object loaded whether or not anyone is looking, and a
 * forgotten tab shows the others a cursor that will never move again — a quota problem and an
 * interface problem with one fix. Hidden is the short clock because a forgotten tab is almost
 * always a background tab or a locked screen; visible-but-untouched is the long one, because
 * somebody reading the map is not gone.
 */
const HIDDEN_PAUSE_MS = 5 * 60_000
const IDLE_PAUSE_MS = 15 * 60_000

/**
 * The origin every object edit passes to `doc.transact`. It is one of the two origins the
 * `Y.UndoManager` below tracks, with `MARKER_EDIT`, which is how the pull actions — which pass no
 * origin at all — stay outside undo without being touched: a bare `doc.transact(fn)` has a null
 * origin, and `Y.UndoManager`'s `trackedOrigins` must name the two explicitly to exclude them.
 * Storing an object that is not yet shown is not an edit and passes none: see `addObject`.
 */
export const OBJECT_EDIT = 'object-edit'

/**
 * The origin every marker edit passes to `doc.transact`. It joins `OBJECT_EDIT` in the
 * `UndoManager`'s `trackedOrigins`, so one stack takes back this session's own objects and markers,
 * in the order they were made, and nothing of a peer's or a pull's. Adopting a key is not an edit
 * and passes neither: see `withAdopted`.
 */
export const MARKER_EDIT = 'marker-edit'

/**
 * The field a stored object carries while it is on the route. Removing the object deletes this field,
 * and undoing the removal puts it back: the object itself stays in the document, hidden, until an
 * import or a reset drops the whole array. MDT does the same with the `shown` flag of a stroke its
 * author undoes (`luaToObjects`).
 *
 * Deleting the object instead would lose what a peer writes to it at the same moment. Y.js cannot
 * revive a deleted map: undo would insert a copy of it, without any field the peer wrote
 * (`yjs/src/structs/Item.js:209-222`), and a copy for each peer who undoes the same removal (#120).
 * Here the peer's edit lands in the hidden object, and is there when the object comes back.
 *
 * Removing is deleting the field, never writing `false`, so that two peers who remove one object at
 * once delete the same item, and either of them can bring the object back.
 */
const SHOWN = 'shown'

/**
 * The key of the stored objects. Not `objects`: a tab of a version that deletes what it removes stores
 * its own there, without `SHOWN`. Read here, every drawing of the route would pass for a removed one,
 * and this session would save the route without them.
 */
const DRAWINGS = 'drawings'

/**
 * Whether undo may delete `item`, the `UndoManager`'s `deleteFilter`. It may not when `item` is a
 * field of a stored object, overwrote an earlier value, and is still the field's value.
 *
 * Undo puts earlier values back before it deletes anything (`yjs/src/utils/UndoManager.js:99-109`),
 * and putting one back overwrites `item`. So `item` is still the value here only when Yjs refused to
 * put the earlier one back, because another peer wrote the field at the same instant
 * (`yjs/src/structs/Item.js:209-221`). A peer's later write, made after mine and not concurrently,
 * deletes `item` before the undo, so only the concurrent case reaches the keep branch. Deleting it
 * then would leave the field with no value on every peer: a stroke with no `points`, which neither
 * the map nor the export can draw.
 *
 * It rests on one assumption: no tracked edit deletes an object's key and then sets it again. If one
 * did, a key set again after a delete would also have `left !== null` while being current, and the
 * filter would keep it on undo. A key that `updateObject` deleted, undo brought back and redo
 * deletes again is current with `left !== null` too, so the filter keeps it on redo as well.
 * `updateObject` does delete absent keys, but no UI path changes an object's set of keys today.
 *
 * `SHOWN` is the exception, and exempt: a removal deletes it and an undo sets it again. An object
 * without it is a removed one, which is what undoing an addition or redoing a removal must leave.
 *
 * Objects only. A marker key with no value is a mob with no marker, which is a state a route can be
 * in, and the same test on a marker would also keep a marker set again after *None* deleted its
 * key, which undo must take off.
 */
export function undoMayDelete(item: Y.Item): boolean {
  if (item.parentSub === null || item.left === null) return true
  const object = item.parent
  if (!(object instanceof Y.Map)) return true
  const objects = object._item?.parent
  if (!(objects instanceof Y.Array) || !isAdoptedKey(objects._item?.parentSub, DRAWINGS)) return true
  if (item.parentSub === SHOWN) return true
  return object._map.get(item.parentSub) !== item
}

interface PullShape {
  color: string
  clones: Y.Array<string>
}

type PullMap = Y.Map<string | Y.Array<string>>

/** One object in the document. Y.js stores plain JSON, so the model's own fields go in as they are. */
type ObjectMap = Y.Map<unknown>

/** The markers in the document: MDT's 1..8 by `cloneKey`, merged clone by clone between peers. */
type MarkerMap = Y.Map<number>

/**
 * A key of the route's map that starts life as a reading of the imported preset, one for each
 * `source` it is read from.
 *
 * Absent until the first edit, which adopts what `source` carries into it and then applies
 * itself. The adoption stays outside undo, so undoing the first edit leaves the key in place. While
 * it is absent, `readRoute` derives the same data from `source`, so a session that never edits it
 * leaves the document as it was. `importRoute` and `reset` delete the key in their own
 * transactions: an adopted key is a reading of the previous preset and must not outlive it. Their
 * delete misses a container a peer creates at the same moment, so each container lives under a
 * key that names the `source` it was read from, and only the current one's is read: see
 * `adopted`.
 *
 * `drawings` and `markers` are two such keys, stored as `drawings@…` and `markers@…`: see
 * `adoptedKey`. A feature that edits something else the preset carries describes its key the same
 * way and goes through `withAdopted`, `adopted` and `forgetAdopted`, so adoption, undo and the
 * deletions above keep one shape. See `docs/plans/2026-12-14-raid-markers-design.md`, decision 3.
 *
 * `difficulty`, the key level, is the exception, though the preset carries it too. An edit
 * replaces the level whole, so nothing of the preset's has to be adopted before it applies, and
 * the level stays outside undo, like the name. It keeps the rest of the shape: absent until set,
 * read from `source` meanwhile, and deleted by `importRoute` and `reset`.
 *
 * Between peers the key is last-writer-wins, as the adopted keys are. Its key names no `source`, so
 * a level picked while a peer imports survives the import: its delete removes only the value the
 * importer had seen, and the new preset then shows the picked level rather than its own.
 *
 * `uid`, the name MDT recognises a route by, has nothing to adopt either and stays outside undo too, but
 * it is stored as `uid@…`: surviving an import would give the new preset the replaced one's, and MDT would
 * then offer to overwrite the wrong route. See `readUid`.
 */
interface Adopted<T> {
  /** What the key starts with. The `source` the container was read from follows. */
  key: string
  /**
   * The origin every edit of this key passes to `doc.transact`, which is how undo finds it. `null` for
   * a write undo must not see.
   */
  origin: string | null
  /** An empty instance, set in the document before `adopt` fills it. */
  create: () => T
  /** Fills the instance `create` made, once it is in the document, with what the preset carries. */
  adopt: (stored: T, source: LuaTable) => void
}

/** The imported preset is kept as a string, the only form serialisable inside the doc. */
const sourceCache = new Map<string, LuaTable | undefined>()

function decodeSource(raw: string | undefined): LuaTable | undefined {
  if (!raw) return undefined
  if (sourceCache.has(raw)) return sourceCache.get(raw)
  let table: LuaTable | undefined
  try {
    table = decodeMdtString(raw).table
  } catch {
    table = undefined
  }
  sourceCache.set(raw, table)
  return table
}

/** Whether `name` is the key of a container of `key`'s, whichever `source` it was read from. */
const isAdoptedKey = (name: string | null | undefined, key: string) => name?.startsWith(`${key}@`) ?? false

/** Names an item by its Y.js id, which every peer reads the same and no later edit changes. */
const itemTag = ({ id }: Y.Item): string => `${id.client}:${id.clock}`

/**
 * Names the value `source` holds right now: the Y.js id of its item, or `''` when there is none.
 * Every `set` creates an item, so each import and each reset has its own tag, even an import of
 * the same string, and every peer reads the same one. Y.js offers no public way to an item's id.
 */
function sourceTag(root: Y.Map<unknown>): string {
  const item = root._map.get('source')
  return item && !item.deleted ? itemTag(item) : ''
}

/** The key that holds the container of `key` read from the current `source`. */
const adoptedKey = (root: Y.Map<unknown>, key: string) => `${key}@${sourceTag(root)}`

/**
 * The container of an adopted key read from the current `source`, or `undefined` when no edit has
 * adopted it yet.
 *
 * Each `source` has its own key because `importRoute` and `reset` cannot delete what they have not
 * seen: a container a peer creates at the same moment survives them, holding the replaced preset's
 * content (#102). Under its own key it is never read again, and it never competes with the
 * container of the new `source`, which Y.js would settle by client id, losing one of the two whole.
 */
function adopted<T>(root: Y.Map<unknown>, key: string): T | undefined {
  return root.get(adoptedKey(root, key)) as T | undefined
}

/**
 * Deletes every container of an adopted key this peer has seen, whichever `source` it was read
 * from.
 */
function forgetAdopted(root: Y.Map<unknown>, key: string): void {
  for (const name of [...root.keys()]) if (isAdoptedKey(name, key)) root.delete(name)
}

const refKey = (ref: CloneRef) => cloneKey(ref.enemyIdx, ref.cloneIdx)

const parseRef = (key: string): CloneRef => {
  const [enemyIdx, cloneIdx] = key.split(':').map(Number)
  return { enemyIdx, cloneIdx }
}

/** A pull for the document, under an id of its own unless it stands in for one that had an id. */
function makePull(color: string, clones: string[] = [], id: string = randomId()): PullMap {
  const map = new Y.Map() as PullMap
  map.set('id', id)
  map.set('color', color)
  map.set('clones', Y.Array.from(clones))
  return map
}

/** An object for the document, hidden until it is given `SHOWN`. */
const storeObject = (object: MdtObject, id: string): ObjectMap => {
  const map: ObjectMap = new Y.Map()
  for (const [key, value] of Object.entries(object)) map.set(key, value)
  map.set('id', id)
  return map
}

const show = (stored: ObjectMap): ObjectMap => {
  stored.set(SHOWN, true)
  return stored
}

/**
 * Reads the array back into the model. Stored flat rather than nested: `kind` is already the
 * discriminant, so a flat map needs no unwrapping and a new field on `MdtObject` needs no change
 * here. `SHOWN` is left out: it is the document's own, and no field of the model.
 *
 * This trusts the stored shape rather than validating it: the only writer is `storeObject`, and
 * an object arriving from a peer over Y.js was written by that same code on their end. Adding a
 * schema check here would guard against a bug that would have to be in `storeObject` itself, not
 * against anything a peer or a malformed document can actually produce.
 */
const readObject = (map: ObjectMap): MdtObject =>
  Object.fromEntries([...map.entries()].filter(([key]) => key !== SHOWN)) as unknown as MdtObject

/** The stored objects that are on the route, in order: the removed ones stay in the array. */
const shownObjects = (objects: Y.Array<ObjectMap>): ObjectMap[] => objects.toArray().filter((map) => map.has(SHOWN))

const readObjects = (stored: Y.Array<ObjectMap>): MdtObject[] => shownObjects(stored).map(readObject)

const findObject = (objects: Y.Array<ObjectMap>, id: string): ObjectMap | undefined =>
  shownObjects(objects).find((map) => map.get('id') === id)

/**
 * The route's markers: the document's own once a marker edit has adopted them, and until then a
 * reading of `source`, exactly as `objects` is read.
 */
function readMarkers(root: Y.Map<unknown>, source: LuaTable | undefined): Markers {
  const stored = adopted<MarkerMap>(root, 'markers')
  if (stored) return stored.toJSON() as Markers
  return source ? luaToMarkers(source) : {}
}

/** What the key of the route's `uid` starts with, when it was given here. See `adoptedKey`. */
const UID = 'uid'

/** The route's `uid`: the one given here since `source` was set, else the one `source` carries. */
function readUid(root: Y.Map<unknown>, source: LuaTable | undefined): string | undefined {
  const uid = adopted<string>(root, UID) ?? source?.get('uid')
  return typeof uid === 'string' ? uid : undefined
}

/**
 * The objects the preset in `source` carries, each under the id it goes by both before and after an
 * edit adopts it, so that the first edit can name one (#106).
 *
 * The id is the object's key in the preset's own table, then the tag of the `source` it was read
 * from. Every import has a tag of its own, so an id kept from one preset names nothing in the next,
 * and every peer reads the same ids, so two who adopt at once store the same ones. The `@` keeps them
 * apart from `nextObjectId`'s, which hold none.
 */
const presetObjects = (root: Y.Map<unknown>, source: LuaTable) =>
  luaToObjects(source).map((object) => ({ ...object, id: `${object.from}@${sourceTag(root)}` }))

/**
 * The route's objects: the document's own once an object edit has adopted them, and until then a
 * reading of `source`, as `readMarkers` reads the markers.
 */
function readRouteObjects(root: Y.Map<unknown>, source: LuaTable | undefined): MdtObject[] {
  // Absent until the first object edit: while it is, `objects` stays derived from `source`
  // exactly as before this key existed at all, so a session that never draws never writes it.
  const stored = adopted<Y.Array<ObjectMap>>(root, DRAWINGS)
  if (stored) return readObjects(stored)
  return source ? presetObjects(root, source) : []
}

/**
 * Deletes every copy of a clone that `readRoute` skips: the later appearances of a key, in pull
 * order and then position order. A write that runs after this acts on the route as the screen
 * shows it, not on a hidden copy a peer's race left behind.
 */
function dropShadowedClones(pulls: Y.Array<PullMap>): void {
  const seen = new Set<string>()
  pulls.forEach((pull) => {
    const clones = pull.get('clones') as Y.Array<string> | undefined
    if (!clones) return
    const shadowed: number[] = []
    clones.forEach((key, i) => {
      if (seen.has(key)) shadowed.push(i)
      else seen.add(key)
    })
    for (let i = shadowed.length - 1; i >= 0; i--) clones.delete(shadowed[i], 1)
  })
}

/**
 * The id each pull is read under, in the list's order: the one it stores, unless a pull above it has the
 * same. An id names one pull, and no write can promise that between peers: two who move one pull at once
 * each insert a copy of it. The first copy, which holds the clones the pull had, keeps the id. A later
 * one is read under the id of its own item, the same on every peer and whatever other copies there are.
 * So is a pull stored without an id, by a tab of a version that writes none.
 */
function pullIds(pulls: Y.Array<PullMap>): string[] {
  const taken = new Set<string>()
  return pulls.map((pull) => {
    const stored = pull.get('id') as string | undefined
    const id = stored === undefined || taken.has(stored) ? itemTag(pull._item!) : stored
    taken.add(id)
    return id
  })
}

/**
 * Stores each pull under the id it is read under, for the reason `dropShadowedClones` gives. Left as
 * the race wrote them, two copies of a pull would swap ids once one moved past the other.
 */
function settleIds(pulls: Y.Array<PullMap>): void {
  pullIds(pulls).forEach((id, i) => {
    const pull = pulls.get(i)
    if (pull.get('id') !== id) pull.set('id', id)
  })
}

/**
 * The pulls `indices` names in a list of `count`, once each, in the list's order. Deleting them from
 * the last keeps the others' indices true meanwhile.
 */
const pullsNamed = (indices: number[], count: number): number[] =>
  [...new Set(indices)].filter((i) => i >= 0 && i < count).sort((a, b) => a - b)

function readRoute(root: Y.Map<unknown>, slug: string, mdtIndex: number): Route {
  const pullsArr = root.get('pulls') as Y.Array<PullMap> | undefined
  const pulls: Pull[] = []

  // A clone belongs to one pull, and is read in the first that holds it. No write can promise
  // that between peers: two who merge the same pull at once each push its clones into the
  // destination, and two who add one pack to a pull at once each push it there. Every peer
  // converges on the same document, so every peer reads the same route from it. A read skips the
  // later copies; the next pull write deletes them (`dropShadowedClones`).
  const seen = new Set<string>()
  const ids = pullsArr ? pullIds(pullsArr) : []
  pullsArr?.forEach((pull, i) => {
    const clones = pull.get('clones') as PullShape['clones'] | undefined
    const keys: string[] = []
    for (const key of clones?.toArray() ?? []) {
      if (seen.has(key)) continue
      seen.add(key)
      keys.push(key)
    }
    pulls.push({
      id: ids[i],
      color: (pull.get('color') as string) || nextColor(i),
      clones: keys.map(parseRef),
    })
  })

  const source = decodeSource(root.get('source') as string | undefined)

  // Set here once somebody picks a level; until then, the level the imported preset came with,
  // which `source` carries and `routeToLua` writes back unchanged.
  const storedDifficulty = root.get('difficulty')
  const fromSource = source?.get('difficulty')
  const difficulty =
    typeof storedDifficulty === 'number' ? storedDifficulty : typeof fromSource === 'number' ? fromSource : undefined

  const objects = readRouteObjects(root, source)

  return {
    name: (root.get('name') as string) || DEFAULT_ROUTE_NAME,
    slug,
    mdtIndex,
    pulls: pulls.length ? pulls : [{ color: nextColor(0), clones: [] }],
    difficulty,
    uid: readUid(root, source),
    source,
    objects,
    markers: readMarkers(root, source),
  }
}

/** Fills an empty document from an existing route. */
function seed(doc: Y.Doc, route: Route, sourceString?: string) {
  const root = doc.getMap('route')
  doc.transact(() => {
    root.set('name', route.name)
    if (sourceString) root.set('source', sourceString)
    const pulls = new Y.Array<PullMap>()
    root.set('pulls', pulls)
    pulls.push(route.pulls.map((p) => makePull(p.color, p.clones.map(refKey))))
  })
}

/**
 * What every document starts from: an empty list of pulls, as one Y.js update.
 *
 * The update names client 0 as its author, so the list has the same Y.js id in every browser, and
 * peers who have never met already share it. First edits made at once go inside it and merge. Were
 * each peer to create the list, the two would compete for one key, and Y.js would drop one of them
 * whole, by client id (#118). An import, a reset and `seed` still set the key: their set follows this
 * one, so it wins in every order of client ids.
 *
 * The update must stay the same from one build to the next, since a page left open across a deploy
 * meets newer ones. That is also why the list holds no pull: what a pull holds may change, and two
 * documents that start from different content under one id never agree on it.
 */
const BLANK = (() => {
  const doc = new Y.Doc()
  doc.clientID = 0
  doc.getMap('route').set('pulls', new Y.Array<PullMap>())
  return Y.encodeStateAsUpdate(doc)
})()

/** A document holding a stored route, or a blank one for a route not written yet. */
function openDoc(mdt: string | null): Y.Doc {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, BLANK)
  if (mdt) {
    try {
      seed(doc, luaToRoute(decodeMdtString(mdt).table), mdt)
    } catch {
      // `loadRoutes` lists only what decodes; a route spoiled since opens empty rather than throwing.
    }
  }
  return doc
}

/** A dungeon's routes, as the route panel lists them. */
export interface RouteList {
  /** In order, each under the name storage holds; the current one's follows its document as typed. */
  entries: RouteEntry[]
  current: string
  /** True while a session is open, paused included: the route on screen is the room's. */
  locked: boolean
}

/** What `importRoutes` did. */
export interface ImportResult {
  /** The route the page opened: its dungeon's first imported route. Null when it received none. */
  opened: Route | null
  outcomes: ImportOutcome[]
}

/**
 * What can be done to the list. Each action returns the route on screen afterwards, which the panel
 * picks its current pull from, as it does after an import.
 */
export interface RouteListActions {
  open(id: string): Route
  /** An empty route under a free name — `New route`, `New route 2` — opened. */
  create(): Route
  /** The route on screen under a free name, without its `uid` (MDT, `Modules/Presets.lua:350`), opened. */
  duplicate(): Route
  /** Deletes the current route and opens the one above it (MDT, `Presets.lua:254-260`), or the next. */
  remove(): Route
  /**
   * Adds a route from an MDT string under a free name, keeping its `uid`, and opens it. Refuses another
   * dungeon's, as `importRoute` does. During a session it is listed without being opened.
   */
  add(mdtString: string): Route
  /**
   * Writes routes into their dungeons' lists (`routeStore.ts`'s `importRoutes`), and opens the page's
   * dungeon's first imported route when it received one. Does nothing while a session is open: the
   * panel refuses a batch there before it gets here.
   */
  importRoutes(picks: ImportPick[]): ImportResult
  /**
   * Lists the route on screen as a new route, without opening it: a guest's copy of the room's. It keeps
   * the room's `uid`, unless a route of the list has it already: two routes under one would be one route
   * to an import of both, which drops the second (`decodeRoutes`; MDT, `Modules/RouteBatch.lua:254-259`).
   */
  keepCopy(): string
}

export interface RouteActions {
  setName(name: string): void
  /**
   * The key level health is shown at: MDT's `difficulty`, shared with the session and written on
   * export. Outside the undo history, like the name.
   */
  setDifficulty(level: number): void
  /**
   * The `uid` an export writes, given to the route first when it has none: MDT looks for it at an import,
   * and offers to overwrite the route it already has. It is the route's from then on: saved with it, and
   * shared with the session, so that everyone who exports the room's route exports one route. A route
   * that has one, imported or given here, is left as it is. Outside the undo history, like the name.
   *
   * `undefined`, with nothing written, for a guest whose document may not be the room's route yet: the
   * room's may already have left under a `uid`, which one written here could win over once they meet.
   */
  ensureUid(): string | undefined
  /**
   * Adds an empty pull at `at`, at the end by default, in a colour neither neighbour has. A
   * position outside the list is kept inside it. MDT's `AddPull(index)` (`Modules/Pulls.lua:327`).
   */
  addPull(at?: number): void
  removePull(index: number): void
  /** Moves a pull `delta` rows down the list. Does nothing when it, or where it would go, is outside the list. */
  movePull(index: number, delta: number): void
  /**
   * Merges pull `from` into pull `into`: `into` takes `from`'s clones and keeps its own colour, and
   * `from` goes, so the merged pull keeps `into`'s place among the pulls left. That is MDT's merge
   * (`Modules/Pulls.lua:212-270`), which keeps the destination's colour. Does nothing for an index
   * outside the list, or for a pull merged into itself.
   */
  mergePull(from: number, into: number): void
  /**
   * Merges every pull of `from` into pull `into`, as `mergePull` does one, in a single edit: a peer
   * never sees part of the merge. An index outside the list, a repeat and `into` itself are ignored
   * in `from`. Does nothing for an `into` outside the list.
   */
  mergePulls(from: number[], into: number): void
  /**
   * Empties a pull, which keeps its colour and its place. MDT's `ClearPull` wipes the colour too
   * (`Modules/Pulls.lua:334-340`), and with automatic colouring gives one back by position.
   */
  clearPull(index: number): void
  /** Empties every pull of `indices`, as `clearPull` does one, in a single edit. */
  clearPulls(indices: number[]): void
  /**
   * Deletes every pull of `indices` in a single edit, except that the list's last pull stays, mobs
   * and all, when they name every pull: MDT's rule (`Modules/SidebarModel.lua:331-352`). `removePull`
   * differs there: deleting the route's only pull leaves an empty one.
   */
  removePulls(indices: number[]): void
  setPullColor(index: number, color: string): void
  /** Adds the clones to the pull, or removes them if they are all already in it. */
  toggleClones(pullIndex: number, refs: CloneRef[]): void
  importRoute(mdtString: string): Route
  reset(): void
  /**
   * Places an object and returns the id it was given. Adopts the preset's objects into the document
   * first, if that has not happened yet.
   *
   * The id is returned rather than looked up afterwards because every creation gesture needs to
   * know what it just made — placing a note then opening the editor on it — and the last element of
   * `route.objects` is the wrong answer the moment a peer inserts concurrently.
   */
  addObject(object: MdtObject): string
  /** Replaces one object by identity. An id no object of the route carries writes nothing. */
  updateObject(id: string, object: MdtObject): void
  /** Takes one object off the route. An id no object of the route carries writes nothing. */
  removeObject(id: string): void
  /**
   * Moves one object by `by`, in map pixels. It writes a stroke's `points` or a note's `at` and no
   * other field, so a peer's change to another field at the same moment survives it. A move of
   * nothing writes nothing, and neither does an id no object of the route carries.
   */
  moveObject(id: string, by: Point): void
  /**
   * Deletes every object the route shows, everyone's, in one undo step. An entry of the preset that
   * `luaToObjects` cannot read stays in `source`, untouched: we do not delete what we cannot show.
   * A route with no object writes nothing.
   */
  clearObjects(): void
  /**
   * Sets one clone's raid marker, or takes it off with `null`. Adopts the preset's markers into the
   * document first, if that has not happened yet. An edit that changes nothing writes nothing.
   */
  setMarker(ref: CloneRef, marker: RaidMarker | null): void
  /**
   * Takes off every marker the route shows. A value `luaToMarkers` cannot read stays in `source`,
   * untouched: we do not delete what we cannot show.
   */
  clearMarkers(): void
  /**
   * Takes back this session's own last object or marker edit. Does nothing to a peer's or a pull's,
   * nor to the preset's objects and markers that the first edit adopted.
   */
  undo(): void
  /** Reapplies this session's own last undone object or marker edit. */
  redo(): void
}

export interface CollabState {
  /**
   * `paused` is a decision, not a failure: the socket was closed because nobody was there.
   * The room is kept, so `resumeRoom` puts the session back, and `leaveRoom` still opens the
   * reader's own route again.
   */
  status: CollabStatus
  room: string | null
  /** Participants, yourself included. */
  peers: Peer[]
  identity: string | null
  /** Whether the provider has received the room's state at least once, not merely opened a socket. */
  synced: boolean
  /**
   * Whether this session opened the room or joined someone else's; `null` outside a session.
   *
   * A host's document already is the room's, so it never waits on anyone to fill it in — the
   * distinction the "fetching the room's route" notice needs, since a route with no clones
   * yet is otherwise indistinguishable from one that simply hasn't arrived.
   */
  mode: 'host' | 'guest' | null
}

/**
 * To be mounted under a dungeon key (`<DungeonView key={slug}>`): mob indices do not mean
 * the same thing from one dungeon to the next, so changing dungeon must start from a fresh
 * document. The Y.Doc is never destroyed — with no provider attached it is only memory, and
 * destroying it on unmount would backfire against StrictMode's double mount.
 */
export function useRouteDoc(slug: string, mdtIndex: number) {
  /**
   * The dungeon's routes as storage holds them (`routeStore.ts`): read once at mount — migrating the
   * single route a dungeon had before, and the stash a session left it under — then kept in step
   * with storage by every save and every list action. `current` names the route the document
   * holds, except during a guest's session, when the document is the room's.
   */
  const [stored, setStored] = useState<StoredRoutes>(() => loadRoutes(slug))
  const [doc, setDoc] = useState(() => openDoc(readRouteString(slug, stored.current)))

  const [route, setRoute] = useState<Route>(() => ({
    name: DEFAULT_ROUTE_NAME,
    slug,
    mdtIndex,
    pulls: [{ color: nextColor(0), clones: [] }],
    objects: [],
    markers: {},
  }))

  /**
   * `n` in every object id this hook instance mints, `${doc.clientID}:${n}`. A ref rather than a
   * module-level counter: it must survive `doc` being swapped out (a guest joining a room gets a
   * fresh `Y.Doc`, with its own `clientID`), but a plain module variable would be shared by every
   * mounted `useRouteDoc` — including two peers in the same tab, as the collaboration tests set
   * up over `BroadcastChannel` — and nothing requires that. Scoping it here means two sessions
   * mint from independent counters, and uniqueness across them still comes from `clientID`.
   */
  const objectSeqRef = useRef(0)

  /** The open session, with the means to unsubscribe from it before tearing it down. */
  const sessionRef = useRef<{ provider: WebsocketProvider; mode: 'host' | 'guest'; detach: () => void } | null>(null)
  const [collab, setCollab] = useState<CollabState>(() => ({
    status: 'off',
    room: null,
    peers: [],
    identity: storedIdentity(),
    synced: false,
    mode: null,
  }))
  /** A guest's document is the room's route, which is no route of this reader's. */
  const guest = collab.mode === 'guest'
  const locked = collab.status !== 'off'

  /** Throttles cursor writes: at most one every `CURSOR_INTERVAL_MS`, always the latest. */
  const cursorRef = useRef<{ last: number; pending: Point | null; timer: ReturnType<typeof setTimeout> | null }>({
    last: 0,
    pending: null,
    timer: null,
  })

  /** Throttles drawing writes the same way `cursorRef` throttles `setCursor`. */
  const drawingRef = useRef<{ last: number; pending: Point[] | null; timer: ReturnType<typeof setTimeout> | null }>({
    last: 0,
    pending: null,
    timer: null,
  })

  const closeSession = useCallback(() => {
    // A throttled write outlives neither the session it was queued for nor, if none was ever
    // open, the component itself: `setCursor` schedules this timer regardless of `sessionRef`,
    // so its cleanup cannot sit behind a guard on `sessionRef` being set.
    if (cursorRef.current.timer != null) {
      clearTimeout(cursorRef.current.timer)
      cursorRef.current.timer = null
    }
    cursorRef.current.pending = null

    // Same reasoning as `setCursor`'s, above: `setDrawing` schedules this regardless of
    // `sessionRef` too.
    if (drawingRef.current.timer != null) {
      clearTimeout(drawingRef.current.timer)
      drawingRef.current.timer = null
    }
    drawingRef.current.pending = null

    const open = sessionRef.current
    if (!open) return
    // Unsubscribe before destroying. Tearing a provider down emits one last awareness change,
    // and a listener still attached would put the session straight back on screen — with no
    // room and no provider behind it, which is a session you can neither leave nor rejoin.
    open.detach()
    open.provider.destroy()
    // `provider.destroy()` clears its own timers but leaves its `Awareness` running: that
    // object keeps a ~3s heartbeat interval of its own until destroyed separately.
    open.provider.awareness.destroy()
    sessionRef.current = null
  }, [])

  useEffect(() => () => closeSession(), [closeSession])

  /**
   * Read by the provider's own listeners, which would otherwise overwrite `paused` with what the
   * socket says: closing one emits a last awareness change, and `wsconnected` is false.
   */
  const pausedRef = useRef(false)

  const pauseSession = useCallback(() => {
    const open = sessionRef.current
    if (!open || pausedRef.current) return
    pausedRef.current = true
    // Disconnect, not destroy: the document and the room both survive a pause, and
    // `connect()` is what makes the way back one click rather than a rejoin.
    open.provider.disconnect()
    setCollab((c) => ({ ...c, status: 'paused', peers: [], synced: false }))
  }, [])

  const resumeRoom = useCallback(() => {
    const open = sessionRef.current
    if (!open || !pausedRef.current) return
    pausedRef.current = false
    /**
     * When this session paused, the relay — and, transitively, every other peer — marked its
     * presence removed via `removeAwarenessStates`, which only advances a clock for the
     * awareness instance's *own* id, never for a foreign one being removed
     * (`y-protocols/awareness.js`). So everyone still remembers the exact clock this session
     * held before it left, and `y-websocket` resends the local awareness state unchanged the
     * moment a new socket opens — at that same, already-seen clock. Re-announcing at it would be
     * silently discarded everywhere, exactly like a stale duplicate. Setting the local state
     * again here, even to itself, is what advances that clock: the identical renewal
     * `Awareness`'s own ~15s interval performs unprompted. Doing it before `connect()` means the
     * resumed session is seen again at once instead of waiting on that timer.
     */
    const awareness = open.provider.awareness
    if (awareness.getLocalState() !== null) awareness.setLocalState(awareness.getLocalState())
    setCollab((c) => ({ ...c, status: 'connecting', synced: false }))
    open.provider.connect()
  }, [])

  // The clock only runs while a session does, and only until it pauses itself.
  const live = collab.status === 'connecting' || collab.status === 'connected'
  useEffect(() => {
    if (!live) return

    let timer: ReturnType<typeof setTimeout> | null = null
    const arm = () => {
      if (timer != null) clearTimeout(timer)
      timer = setTimeout(
        pauseSession,
        document.visibilityState === 'hidden' ? HIDDEN_PAUSE_MS : IDLE_PAUSE_MS,
      )
    }

    // A hidden tab gets the short clock from the moment it hides, not from the next event it
    // will never receive.
    const signals = ['pointermove', 'pointerdown', 'keydown', 'visibilitychange']
    signals.forEach((name) => document.addEventListener(name, arm))
    arm()

    return () => {
      if (timer != null) clearTimeout(timer)
      signals.forEach((name) => document.removeEventListener(name, arm))
    }
  }, [live, pauseSession])

  // The doc drives React state, never the other way round.
  useEffect(() => {
    const root = doc.getMap('route')
    const sync = () => setRoute(readRoute(root, slug, mdtIndex))
    sync()
    const observer = () => sync()
    root.observeDeep(observer)
    return () => root.unobserveDeep(observer)
  }, [doc, slug, mdtIndex])

  // Local save, as an MDT string: that format already carries everything, including what we cannot
  // edit and hand back on re-export. Saved to the current route's key, never to a guest's: the room's
  // route is saved nowhere, so a reader's own routes are never touched by someone else's session.
  useEffect(() => {
    if (guest) return
    const id = stored.current
    const handler = () => {
      const current = readRoute(doc.getMap('route'), slug, mdtIndex)
      try {
        saveRoute(slug, id, encodeMdtString(routeToLua(current)))
      } catch {
        // Quota exceeded or private browsing: must never interrupt editing.
      }
      // The list names each route as storage does, so the current one follows its name as typed.
      setStored((s) =>
        s.entries.some((e) => e.id === id && e.name !== current.name)
          ? { ...s, entries: s.entries.map((e) => (e.id === id ? { ...e, name: current.name } : e)) }
          : s,
      )
    }
    doc.on('update', handler)
    return () => doc.off('update', handler)
  }, [doc, slug, mdtIndex, guest, stored.current])

  const withPulls = useCallback(
    (fn: (pulls: Y.Array<PullMap>, root: Y.Map<unknown>) => void) => {
      const root = doc.getMap('route')
      doc.transact(() => {
        // Always there: every document starts from `BLANK`, and no write deletes the key.
        const pulls = root.get('pulls') as Y.Array<PullMap>
        if (pulls.length === 0) pulls.push([makePull(nextColor(0))])
        dropShadowedClones(pulls)
        settleIds(pulls)
        fn(pulls, root)
      })
    },
    [doc],
  )

  const mergePulls = useCallback(
    (from: number[], into: number) =>
      withPulls((pulls) => {
        if (into < 0 || into >= pulls.length) return
        const sources = pullsNamed(from, pulls.length).filter((i) => i !== into)
        if (sources.length === 0) return
        const clonesOf = (i: number) => pulls.get(i).get('clones') as Y.Array<string>
        // Poured into the destination's own array rather than rebuilt as `movePull` rebuilds:
        // a pack a peer adds to the destination meanwhile survives, and the destination's
        // colour stays without anything choosing it. A peer merging the destination the other
        // way at the same moment deletes the pull this pours into, and both pulls' clones are
        // lost: the same family as a peer deleting a pull someone else is editing.
        clonesOf(into).push(sources.flatMap((i) => clonesOf(i).toArray()))
        for (const i of sources.reverse()) pulls.delete(i, 1)
      }),
    [withPulls],
  )

  const clearPulls = useCallback(
    (indices: number[]) =>
      withPulls((pulls) => {
        for (const i of pullsNamed(indices, pulls.length)) {
          // Emptied in place: a pack a peer adds to it meanwhile stays.
          const clones = pulls.get(i).get('clones') as Y.Array<string>
          if (clones.length > 0) clones.delete(0, clones.length)
        }
      }),
    [withPulls],
  )

  /**
   * The id of an object made here, `${clientID}:${n}`: deterministic, unique across peers because the
   * client id is, and testable without stubbing a random source. Reads `doc.clientID` fresh on every
   * call, so it always names whichever document this hook currently holds. An imported object's id is
   * its preset's: see `presetObjects`.
   */
  const nextObjectId = useCallback(() => `${doc.clientID}:${objectSeqRef.current++}`, [doc])

  /**
   * Runs `fn` against one adopted key of the route's map, creating it from `source` on the first
   * call since that `source` was set. Sets the key in the document before `adopt` fills it.
   *
   * Adopting and editing are two transactions. The adoption passes no origin, as the pull actions
   * do, so the `UndoManager` never records it: it is a reading of the preset, not an edit of this
   * session's. Only `fn` runs under `spec.origin`, so undoing the first edit takes back that edit
   * alone and leaves the key, with whatever a peer has put inside it since (#97). Peers receive
   * the two as two updates. Between them they hold the adopted key, which reads exactly as
   * `readRoute` derived it from `source`.
   */
  const withAdopted = useCallback(
    <T>(spec: Adopted<T>, fn: (stored: T) => void) => {
      const root = doc.getMap('route')
      if (!adopted(root, spec.key)) {
        doc.transact(() => {
          const stored = spec.create()
          root.set(adoptedKey(root, spec.key), stored)
          const source = decodeSource(root.get('source') as string | undefined)
          if (source) spec.adopt(stored, source)
        })
      }
      doc.transact(() => fn(adopted<T>(root, spec.key)!), spec.origin)
    },
    [doc],
  )

  /**
   * Runs `fn` against the document's object array, creating it on the first call by adopting
   * everything the preset carried. Adoption is deliberately lazy: a session that never edits an
   * object leaves the document exactly as it was before this key existed, and `readRoute` goes
   * on deriving the objects from `source`.
   */
  const withObjects = useCallback(
    (fn: (objects: Y.Array<ObjectMap>) => void, origin: string | null = OBJECT_EDIT) =>
      withAdopted<Y.Array<ObjectMap>>(
        {
          key: DRAWINGS,
          origin,
          create: () => new Y.Array<ObjectMap>(),
          adopt: (stored, source) =>
            stored.push(presetObjects(doc.getMap('route'), source).map((o) => show(storeObject(o, o.id)))),
        },
        fn,
      ),
    [doc, withAdopted],
  )

  /** Runs `fn` against the document's markers, adopting the preset's on the first call. */
  const withMarkers = useCallback(
    (fn: (markers: MarkerMap) => void) =>
      withAdopted<MarkerMap>(
        {
          key: 'markers',
          origin: MARKER_EDIT,
          create: () => new Y.Map<number>(),
          adopt: (stored, source) => {
            for (const [key, marker] of Object.entries(luaToMarkers(source))) stored.set(key, marker)
          },
        },
        fn,
      ),
    [withAdopted],
  )

  /** The markers as the route shows them right now, read from the document rather than from state. */
  const currentMarkers = useCallback(() => {
    const root = doc.getMap('route')
    return readMarkers(root, decodeSource(root.get('source') as string | undefined))
  }, [doc])

  /** The objects as the route shows them right now, read from the document rather than from state. */
  const currentObjects = useCallback(() => {
    const root = doc.getMap('route')
    return readRouteObjects(root, decodeSource(root.get('source') as string | undefined))
  }, [doc])

  /**
   * Runs `fn` against the object `id` names, as one edit. When the route shows no such object, because
   * a peer removed it or an import replaced it, this writes nothing: no undo step, and no adoption of
   * a preset nobody has edited.
   */
  const withObject = useCallback(
    (id: string, fn: (stored: ObjectMap) => void) => {
      if (!currentObjects().some((object) => object.id === id)) return
      withObjects((objects) => fn(findObject(objects, id)!))
    },
    [currentObjects, withObjects],
  )

  /**
   * Undo covers this session's own object and marker edits and nothing else: not a peer's, not a
   * pull's, and not the adoption a first edit makes (`withAdopted`).
   *
   * Scoped to `root`, not to the object array or the marker map: neither exists until its first
   * edit, and an import, a reset or a peer's adoption can each bring another, so there would be
   * nothing stable to scope to here. Watching the root covers whichever container an edit lands
   * in. Isolation therefore comes from the origin, not the scope:
   * `trackedOrigins` names `OBJECT_EDIT` and `MARKER_EDIT` explicitly, because the default,
   * `new Set([null])`, would also capture every pull action, every adoption and every peer's
   * incoming change, none of which pass an origin at all.
   *
   * `captureTimeout: 0` turns off the default merging of same-origin transactions that land
   * within 500ms of each other into a single undo step. That default suits a text editor's
   * keystrokes; it is wrong for a drawing tool, where each add, move or delete is its own
   * deliberate act and toolbar clicks or a drawing gesture can easily land two edits inside that
   * window — merging them would make one undo press take back two.
   *
   * `deleteFilter` keeps a field of an object that an undo could not take back: see `undoMayDelete`.
   */
  const undoManager = useMemo(
    () =>
      new Y.UndoManager(doc.getMap('route'), {
        trackedOrigins: new Set([OBJECT_EDIT, MARKER_EDIT]),
        captureTimeout: 0,
        deleteFilter: undoMayDelete,
      }),
    [doc],
  )

  const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false })
  const sync = useCallback(
    () =>
      setUndoState({
        canUndo: undoManager.undoStack.length > 0,
        canRedo: undoManager.redoStack.length > 0,
      }),
    [undoManager],
  )
  useEffect(() => {
    undoManager.on('stack-item-added', sync)
    undoManager.on('stack-item-popped', sync)
    // `clear()` — which `importRoute` and `reset` call — empties the stacks without popping
    // anything, and announces itself as `stack-cleared` alone. Without this listener the buttons
    // would stay enabled over two stacks that are already empty.
    undoManager.on('stack-cleared', sync)
    sync()
    return () => {
      undoManager.off('stack-item-added', sync)
      undoManager.off('stack-item-popped', sync)
      undoManager.off('stack-cleared', sync)
      // Deliberately *not* destroyed here, for the same reason the Y.Doc above is never
      // destroyed: this effect's cleanup runs while the memo that owns the manager is still
      // alive. StrictMode's development double mount runs setup, cleanup, setup again on one
      // mount, and `useMemo` does not recompute in between — so a `destroy()` here unsubscribes
      // the manager from the document for good, and the second setup re-registers these three
      // listeners on a corpse. Nothing reaches `undoStack` after that: undo goes quiet in
      // `npm run dev` while every non-StrictMode test still passes.
      //
      // Not destroying it leaks nothing that outlives the document. The manager's own listener is
      // on `doc`, this memo is keyed on `doc`, and a superseded doc is abandoned rather than
      // destroyed by the policy above — so the two become garbage together.
    }
  }, [undoManager, sync])

  /**
   * Whether the document is the room's route, as far as a guest can tell: it holds an edit somebody else
   * made, or the guest is synced with a room somebody else is in, whose route may still be blank. Being
   * synced is not enough: the relay stores nothing, and answers as readily for a room it has just opened.
   *
   * Read from the session rather than from React state, so that `actions` stays the same object when the
   * session's status changes.
   */
  const holdsRoomRoute = useCallback(() => {
    const session = sessionRef.current
    if (session?.mode !== 'guest') return true
    const { synced, awareness } = session.provider
    // Client 0 wrote `BLANK`, which every document starts from.
    const authors = [...Y.decodeStateVector(Y.encodeStateVector(doc)).keys()]
    return (
      authors.some((client) => client !== 0 && client !== doc.clientID) ||
      (synced && [...awareness.getStates().keys()].some((client) => client !== doc.clientID))
    )
  }, [doc])

  const actions = useMemo<RouteActions>(
    () => ({
      setName: (name) => doc.transact(() => doc.getMap('route').set('name', name)),

      setDifficulty: (level) => doc.transact(() => doc.getMap('route').set('difficulty', level)),

      ensureUid: () => {
        const root = doc.getMap('route')
        const known = readUid(root, decodeSource(root.get('source') as string | undefined))
        if (known !== undefined || !holdsRoomRoute()) return known
        const uid = newUid()
        doc.transact(() => root.set(adoptedKey(root, UID), uid))
        return uid
      },

      addPull: (at) =>
        withPulls((pulls) => {
          const index = at === undefined ? pulls.length : Math.max(0, Math.min(at, pulls.length))
          const colors = pulls.toArray().map((pull) => pull.get('color') as string)
          pulls.insert(index, [makePull(insertColor(colors, index))])
        }),

      removePull: (index) =>
        withPulls((pulls) => {
          if (index >= 0 && index < pulls.length) pulls.delete(index, 1)
          if (pulls.length === 0) pulls.push([makePull(nextColor(0))])
        }),

      removePulls: (indices) =>
        withPulls((pulls) => {
          const gone = pullsNamed(indices, pulls.length)
          if (gone.length === pulls.length) gone.pop()
          for (const i of gone.reverse()) pulls.delete(i, 1)
        }),

      movePull: (index, delta) =>
        withPulls((pulls) => {
          const target = index + delta
          if (index < 0 || index >= pulls.length || target < 0 || target >= pulls.length) return
          const moved = pulls.get(index)
          const clones = (moved.get('clones') as Y.Array<string>).toArray()
          const color = moved.get('color') as string
          const id = moved.get('id') as string
          // Y.Array has no move operation: remove, then reinsert a copy, under the same id.
          pulls.delete(index, 1)
          pulls.insert(target, [makePull(color, clones, id)])
        }),

      mergePull: (from, into) => mergePulls([from], into),
      mergePulls,

      clearPull: (index) => clearPulls([index]),
      clearPulls,

      setPullColor: (index, color) =>
        withPulls((pulls) => {
          if (index >= 0 && index < pulls.length) pulls.get(index).set('color', color)
        }),

      toggleClones: (pullIndex, refs) =>
        withPulls((pulls) => {
          const keys = refs.map(refKey)
          const keySet = new Set(keys)
          const target = pulls.get(Math.min(pullIndex, pulls.length - 1))
          const targetClones = target.get('clones') as Y.Array<string>
          const alreadyThere = keys.every((k) => targetClones.toArray().includes(k))

          // A clone belongs to exactly one pull: remove it everywhere first.
          pulls.forEach((pull) => {
            const arr = pull.get('clones') as Y.Array<string>
            for (let i = arr.length - 1; i >= 0; i--) {
              if (keySet.has(arr.get(i))) arr.delete(i, 1)
            }
          })

          if (!alreadyThere) targetClones.push(keys)
        }),

      importRoute: (mdtString) => {
        const decoded = decodeMdtString(mdtString)
        const imported = luaToRoute(decoded.table)

        // `luaToRoute` resolves a slug from the string's own `currentDungeonIdx` and rejects
        // only a dungeon this app does not carry at all, so the mismatch has to be caught here.
        //
        // It is caught *before* the transaction below, which is the whole point. The route panel
        // used to compare the two after calling this function and show a message — by which time
        // the document had already been replaced, leaving the reader an error and a route
        // rebuilt out of references to different mobs. A clone reference is a pair of MDT
        // indices rather than an id, so another dungeon's route does not bounce off: measured
        // across the two fixtures, 57 of 114 references land on *some* mob in the wrong dungeon
        // and the other 57 dangle.
        //
        // A route enters the app through this function or, outside a session, through
        // `listActions.add`, which applies the same refusal, so the answer is the same however it
        // arrived.
        if (imported.slug !== slug) {
          // The slug rather than a name: the panel that shows the refusal names it in the
          // reader's language, which this document does not know.
          throw new MdtUserError('wrongDungeon', { slug: imported.slug })
        }

        const root = doc.getMap('route')
        doc.transact(() => {
          root.set('name', imported.name)
          root.set('source', mdtString)
          // The level set for the route this replaces is not this preset's: its own, from
          // `source`, takes over, or none.
          root.delete('difficulty')
          // Nor is its uid.
          forgetAdopted(root, UID)
          const pulls = new Y.Array<PullMap>()
          root.set('pulls', pulls)
          pulls.push(imported.pulls.map((p) => makePull(p.color, p.clones.map(refKey))))
          // An adopted array is only ever a reading of the *previous* `source`. Read against this
          // one, an entry whose `from` happened to collide with one of the new preset's own keys
          // would be claimed and silently synthesised over that preset's own object. The `set` of
          // `source` above already hides the array, whose key names the `source` it was read from:
          // `objects` goes back to being derived, exactly as it would for a document that had never
          // adopted at all. Deleting it here only keeps the document from carrying it further.
          forgetAdopted(root, DRAWINGS)
          // The same holds for adopted markers.
          forgetAdopted(root, 'markers')
        })
        // The stacks outlive the transaction above: this hook's `UndoManager` is memoised on
        // `[doc]`, and importing does not replace the document. A stack item recorded against a
        // route that has since been replaced has nothing left to mean. Its edits sit inside a
        // container the `delete` above discarded, so undoing or redoing it changes nothing on
        // screen, behind a button that offered to. Deleting the key inside the transaction does
        // not empty the stacks on its own, because that transaction carries no origin and the
        // manager therefore never sees it.
        undoManager.clear()
        return imported
      },

      reset: () => {
        doc.transact(() => {
          const root = doc.getMap('route')
          root.set('name', DEFAULT_ROUTE_NAME)
          // An empty `source` rather than none. `decodeSource` reads both as no preset, but only a
          // `set` gives this reset a tag of its own, which hides whatever was adopted before it,
          // the edits of a peer it has not heard of yet included.
          root.set('source', '')
          root.delete('difficulty')
          forgetAdopted(root, UID)
          const pulls = new Y.Array<PullMap>()
          root.set('pulls', pulls)
          pulls.push([makePull(nextColor(0))])
          // As in `importRoute`, the new `source` already hides these: deleting them is cleanup.
          forgetAdopted(root, DRAWINGS)
          forgetAdopted(root, 'markers')
        })
        // And for the same reason as `importRoute`: the stacks are about a route that no longer
        // exists, and nothing left on them can change what the reset route shows.
        undoManager.clear()
      },

      addObject: (object) => {
        const id = nextObjectId()
        // Stored hidden, then shown, and only the second is an edit undo takes back. Undoing an edit
        // that had stored the object would delete it, with whatever a peer has written to it since.
        const stored = storeObject(object, id)
        withObjects((objects) => objects.push([stored]), null)
        withObjects(() => show(stored))
        return id
      },

      updateObject: (id, object) =>
        withObject(id, (stored) => {
          // Set the fields on the map that is already there, rather than deleting the entry and
          // reinserting a copy the way `movePull` has to. Y.Array has no replace, and delete-then-
          // insert does not merge: two peers doing it to the same object at once leaves **two**
          // entries — both deletes are idempotent, both inserts survive — and both carry the same
          // `id`, so selection becomes ambiguous and a created object exports twice. Writing the
          // fields in place merges per field instead, which is what a `Y.Map` is for.
          //
          // `id` is left alone: this map was found by it, and it is bookkeeping the caller has no
          // business changing.
          for (const [key, value] of Object.entries(object)) {
            if (key !== 'id') stored.set(key, value)
          }
          // A key the incoming object does not carry has to go, or a field that should disappear
          // would linger — provenance dropped from an object, or the fields of the other kind after
          // a note became a stroke.
          for (const key of [...stored.keys()]) {
            if (key !== 'id' && key !== SHOWN && !(key in object)) stored.delete(key)
          }
        }),

      removeObject: (id) => withObject(id, (stored) => stored.delete(SHOWN)),

      moveObject: (id, by) => {
        // A press that never travelled is a click: no edit, and no undo step that takes back nothing.
        if (by.x === 0 && by.y === 0) return
        withObject(id, (stored) => {
          // Read from the document, not from React state, which can lag behind a peer's edit.
          const moved = translateObject(readObject(stored), by)
          // One field, not the whole object as `updateObject` writes it: each field of a `Y.Map` is
          // last-writer-wins, so writing the colour back too could undo a peer's colour change
          // landing at the same moment.
          if (moved.kind === 'note') stored.set('at', moved.at)
          else stored.set('points', moved.points)
        })
      },

      clearObjects: () => {
        // Nothing to clear means nothing written: no adoption, and no undo step that takes back
        // nothing, as `clearMarkers` does.
        if (currentObjects().length === 0) return
        withObjects((objects) => shownObjects(objects).forEach((stored) => stored.delete(SHOWN)))
      },

      setMarker: (ref, marker) => {
        // Nothing to change means nothing written: no adoption, and no undo step that takes back
        // nothing. `None` on a clone with no marker is the common case.
        if ((currentMarkers()[refKey(ref)] ?? null) === marker) return
        withMarkers((markers) => {
          if (marker === null) markers.delete(refKey(ref))
          else markers.set(refKey(ref), marker)
        })
      },

      clearMarkers: () => {
        if (Object.keys(currentMarkers()).length === 0) return
        withMarkers((markers) => markers.clear())
      },

      // An undo or a redo that a peer's edit made impossible pops its step and changes nothing, so
      // it fires none of the events `sync` listens to: the stacks are read again after it.
      undo: () => {
        undoManager.undo()
        sync()
      },
      redo: () => {
        undoManager.redo()
        sync()
      },
    }),
    [doc, holdsRoomRoute, withPulls, mergePulls, clearPulls, withObjects, withObject, withMarkers, currentMarkers, currentObjects, nextObjectId, undoManager, sync],
  )

  const joinRoom = useCallback(
    (room: string, mode: 'host' | 'guest') => {
      closeSession()
      pausedRef.current = false

      // A guest adopts the room's document; it does not push its own into it. Two documents
      // that have each set `pulls` leave that one key to be arbitrated on merge, and the
      // loser's entire route is dropped — from the host's side, the route everyone came for.
      // Handing the provider a blank document leaves the merge nothing to arbitrate, even once the
      // guest has added a pull to it before the room's route arrives: see `BLANK`. The host, by
      // contrast, brings its route to the room, which is the point of opening one.
      // A host brings its own route — even straight after being a guest, when the document on
      // screen is the room it is leaving, which is no route of this reader's.
      const target =
        mode === 'guest' ? openDoc(null) : guest ? openDoc(readRouteString(slug, stored.current)) : doc
      setDoc(target)

      const provider = new WebsocketProvider(COLLAB_URL, roomName(slug, room), target)
      if (collab.identity) provider.awareness.setLocalStateField('user', { name: collab.identity })

      const update = () =>
        setCollab((c) => ({
          ...c,
          // The socket, not an intention. The previous reading was true as soon as a room
          // existed, so a session whose relay never answered still called itself connected.
          // A pause outranks both: it is why the socket is closed.
          status: pausedRef.current ? 'paused' : provider.wsconnected ? 'connected' : 'connecting',
          synced: provider.synced,
          peers: readPeers(provider.awareness.getStates(), provider.awareness.clientID),
        }))

      provider.awareness.on('change', update)
      provider.on('status', update)
      provider.on('sync', update)
      sessionRef.current = {
        provider,
        mode,
        detach: () => {
          provider.awareness.off('change', update)
          provider.off('status', update)
          provider.off('sync', update)
        },
      }

      setCollab((c) => ({ ...c, status: 'connecting', room, synced: false, mode }))
      update()
    },
    [doc, slug, collab.identity, guest, stored.current, closeSession],
  )

  const leaveRoom = useCallback(() => {
    closeSession()
    pausedRef.current = false
    // A guest's document was the room's route, and its own routes were never touched: leaving opens
    // again the route it had open. A host's document is its own route, and stays.
    if (guest) setDoc(openDoc(readRouteString(slug, stored.current)))
    setCollab((c) => ({ ...c, status: 'off', room: null, peers: [], synced: false, mode: null }))
  }, [closeSession, slug, guest, stored.current])

  /**
   * The list's actions. Each writes before it shows: a new route's key before the index names it,
   * and the index forgetting a route before its key goes (`routeStore.ts`). While a session holds the
   * screen, nothing here opens another route: that would take the shared document away from the room.
   */
  const listActions = useMemo<RouteListActions>(() => {
    const onScreen = () => readRoute(doc.getMap('route'), slug, mdtIndex)
    const shown = (target: Y.Doc) => readRoute(target.getMap('route'), slug, mdtIndex)
    const names = () => stored.entries.map((e) => e.name)

    /**
     * Writes the route on screen to its key before the list moves on, so every route the index names
     * has one — a fresh dungeon's first route too, though nothing was drawn on it.
     */
    const keepCurrent = () => {
      if (!guest) writeRouteString(slug, stored.current, encodeMdtString(routeToLua(onScreen())))
    }

    /** Writes `next`'s index, makes it the list, and shows `target` if there is one. */
    const commit = (next: StoredRoutes, target: Y.Doc | null) => {
      writeIndex(slug, { current: next.current, order: next.entries.map((e) => e.id) })
      setStored(next)
      if (target) setDoc(target)
    }

    /** Writes a new route, lists it last, and opens it if asked and no session holds the screen. */
    const append = (mdt: string, name: string, open: boolean): Route => {
      keepCurrent()
      const id = newRouteId(stored.entries.map((e) => e.id))
      writeRouteString(slug, id, mdt)
      const target = open && !locked ? openDoc(mdt) : null
      commit({ current: target ? id : stored.current, entries: [...stored.entries, { id, name }] }, target)
      return target ? shown(target) : onScreen()
    }

    return {
      open: (id) => {
        if (locked || id === stored.current || !stored.entries.some((e) => e.id === id)) return onScreen()
        keepCurrent()
        const target = openDoc(readRouteString(slug, id))
        commit({ current: id, entries: stored.entries }, target)
        return shown(target)
      },

      create: () => {
        if (locked) return onScreen()
        const name = uniqueName(DEFAULT_ROUTE_NAME, names())
        return append(encodeMdtString(routeToLua(emptyRoute(slug, mdtIndex, name))), name, true)
      },

      duplicate: () => {
        if (locked) return onScreen()
        const route = onScreen()
        const name = uniqueName(route.name, names())
        const table = routeToLua({ ...route, name })
        // A copy is another route: MDT clears the uid of every route it copies.
        table.delete('uid')
        return append(encodeMdtString(table), name, true)
      },

      remove: () => {
        if (locked || stored.entries.length < 2) return onScreen()
        const at = stored.entries.findIndex((e) => e.id === stored.current)
        const left = stored.entries.filter((e) => e.id !== stored.current)
        const next = left[Math.max(0, at - 1)]
        const target = openDoc(readRouteString(slug, next.id))
        commit({ current: next.id, entries: left }, target)
        deleteRouteString(slug, stored.current)
        return shown(target)
      },

      add: (mdtString) => {
        const decoded = decodeMdtString(mdtString)
        const imported = luaToRoute(decoded.table)
        // The same refusal as `importRoute`'s, before anything is written.
        if (imported.slug !== slug) throw new MdtUserError('wrongDungeon', { slug: imported.slug })
        const name = uniqueName(imported.name, names())
        return append(name === imported.name ? mdtString : retitle(mdtString, name), name, true)
      },

      importRoutes: (picks) => {
        if (locked) return { opened: null, outcomes: [] }
        const mine = picks.some((p) => p.route.slug === slug)
        // The route on screen keeps its key before the list moves on, but only if it has one: the save
        // handler writes the current route's key on every edit, so a current route with no key was
        // never edited and holds nothing to keep. A fresh dungeon then gets the imports as its whole list.
        if (mine && readRouteString(slug, stored.current) !== null) keepCurrent()
        const outcomes = importIntoLists(picks)
        if (!mine) return { opened: null, outcomes }
        const next = loadRoutes(slug)
        const target = openDoc(readRouteString(slug, next.current))
        setStored(next)
        setDoc(target)
        return { opened: shown(target), outcomes }
      },

      keepCopy: () => {
        const route = onScreen()
        const name = uniqueName(route.name, names())
        const table = routeToLua({ ...route, name })
        if (findStoredMatch(slug, route.uid)) table.delete('uid')
        append(encodeMdtString(table), name, false)
        return name
      },
    }
  }, [doc, slug, mdtIndex, stored, guest, locked])

  const setCursor = useCallback((point: Point | null) => {
    const state = cursorRef.current
    const write = (value: Point | null) => {
      // Read the provider at the moment of writing, never through a closure: a throttled write
      // can land after the session it belonged to was torn down.
      sessionRef.current?.provider.awareness.setLocalStateField('cursor', value)
    }

    // Leaving the map is not throttled. A cursor that lingers where its owner no longer is says
    // something false, and says it for as long as nobody moves.
    if (point === null) {
      state.pending = null
      write(null)
      return
    }

    const wait = CURSOR_INTERVAL_MS - (Date.now() - state.last)
    if (wait <= 0) {
      state.last = Date.now()
      write(point)
      return
    }

    state.pending = point
    if (state.timer == null) {
      state.timer = setTimeout(() => {
        state.timer = null
        state.last = Date.now()
        if (state.pending) write(state.pending)
        state.pending = null
      }, wait)
    }
  }, [])

  /**
   * The stroke being drawn, published to the room and never to the document.
   *
   * Awareness for the same reason the cursor uses it: this is state that is true for as long as a
   * hand is moving and meaningless afterwards. It enters the document once, on release, as one
   * operation — a document write per sampled point would put a hundred-odd operations into a
   * shared history for a gesture that is thrown away as often as it is kept.
   *
   * An empty array is not throttled, exactly as leaving the map is not: a stroke that lingers
   * after the hand stopped says something false, and keeps saying it until someone moves. It is
   * published as `null`, not `[]`, mirroring `setCursor`'s own `null` exactly: `[]` is truthy, so
   * a trailing timer already armed by the point before it would happily resurrect it as `pending`
   * and write it right back a moment later. `null` is falsy, so the same bypass that makes the
   * clear immediate is what keeps it from being undone.
   */
  const setDrawing = useCallback((points: Point[]) => {
    const state = drawingRef.current
    const write = (value: Point[] | null) => {
      // Read the provider at the moment of writing, never through a closure: a throttled write
      // can land after the session it belonged to was torn down.
      sessionRef.current?.provider.awareness.setLocalStateField('drawing', value)
    }

    if (points.length === 0) {
      state.pending = null
      write(null)
      return
    }

    const wait = CURSOR_INTERVAL_MS - (Date.now() - state.last)
    if (wait <= 0) {
      state.last = Date.now()
      write(points)
      return
    }

    state.pending = points
    if (state.timer == null) {
      state.timer = setTimeout(() => {
        state.timer = null
        state.last = Date.now()
        if (state.pending) write(state.pending)
        state.pending = null
      }, wait)
    }
  }, [])

  const setIdentity = useCallback((name: string) => {
    const trimmed = name.trim()
    localStorage.setItem(IDENTITY_KEY, trimmed)
    setCollab((c) => ({ ...c, identity: trimmed }))
    sessionRef.current?.provider.awareness.setLocalStateField('user', { name: trimmed })
  }, [])

  const routeList = useMemo<RouteList>(
    () => ({ entries: stored.entries, current: stored.current, locked }),
    [stored, locked],
  )

  return {
    route,
    actions,
    routeList,
    listActions,
    collab,
    joinRoom,
    leaveRoom,
    resumeRoom,
    setIdentity,
    setCursor,
    setDrawing,
    /** Whether there is anything of this session's own to undo, for a button's disabled state. */
    canUndo: undoState.canUndo,
    canRedo: undoState.canRedo,
  }
}

const IDENTITY_KEY = 'midnight-codex:identity'

/**
 * The name you chose, or nothing yet.
 *
 * Not translated, for the same reason as `DEFAULT_ROUTE_NAME`: this name is replicated to
 * Y.js peers, so two teammates on different locales must see the same string for the same
 * person. Returning nothing on a first visit is what makes choosing one mean something —
 * offering an invented name would have everybody accept it without reading.
 */
function storedIdentity(): string | null {
  return localStorage.getItem(IDENTITY_KEY)
}

/**
 * A short room code, easy to read out on Discord.
 *
 * Drawn from the platform's CSPRNG rather than `Math.random`, whose stream is neither
 * unpredictable nor beyond a page's reach. The code is the only thing standing between a room
 * and someone who did not get invited, so it should be worth guessing at.
 *
 * The alphabet holds 32 characters and 32 divides 256, so each byte folds onto exactly eight
 * of them and the modulus introduces no bias — the usual reason to reject-and-redraw does not
 * apply here. Six of them is about 1.07e9 codes.
 */
export function randomRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (byte) => alphabet[byte % alphabet.length],
  ).join('')
}
