// ABOUTME: Tests the Y.js route document: pulls, clones, import, reset and persistence.
// ABOUTME: Uses a real Y.Doc, with no network provider attached.

// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { StrictMode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as broadcast from 'lib0/broadcastchannel'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as syncProtocol from 'y-protocols/sync'
import { Awareness } from 'y-protocols/awareness'
import { messageSync, WebsocketProvider } from 'y-websocket'
import * as Y from 'yjs'
import { loadDungeon } from '../codex'
import { cloneKey, dungeonList, getLookup } from '../data'
import type { Peer } from '../collab/presence'
import type { LuaTable, LuaValue } from './cbor'
import { luaToMarkers } from './markers'
import { isTextObject, luaToObjects, type MdtNote, type MdtObject, type MdtStroke } from './objects'
import { toPixels } from '../geometry'
import { MdtUserError } from './errors'
import { decodeMdtString, encodeMdtString } from './string'
import { emptyRoute, luaToRoute, nextColor, routeToLua, type Route } from './route'
import { decodeRoutes, type CoveredRoute } from './routeBatch'
import { legacyKey, legacyStashKey, loadRoutes, readRouteString, routeInfo, writeIndex, writeRouteString } from './routeStore'
import { randomRoomCode, roomName, useRouteDoc, type RouteActions } from './useRouteDoc'

/** A second, local copy of `objects.ts`'s module-private helper — `objects.test.ts` does the same. */
const asTable = (v: LuaValue | undefined): LuaTable | undefined => (v instanceof Map ? v : undefined)

/**
 * A socket that never opens on its own.
 *
 * jsdom would dial the real relay, which no test may depend on. Replacing the socket leaves
 * the whole session lifecycle — join, leave, rejoin — running for real, and that lifecycle is
 * exactly where the bugs were. Every instance is recorded: a test that needs the relay to
 * answer can reach into the socket the provider actually created and drive its
 * `onopen`/`onmessage` by hand, so the response is processed by the library's own message
 * handling rather than by setting `provider.synced` directly.
 *
 * The provider also reaches other tabs of the same origin through `BroadcastChannel`, and does
 * not appear to leave that channel synchronously on `destroy()`. Two `describe` blocks that
 * join the same room code therefore risk a stale peer from one bleeding into the other, even
 * with `unmount()` called — so keep room codes unique across `describe` blocks in this file.
 */
class SilentSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readonly CONNECTING = 0
  readonly OPEN = 1
  readonly CLOSING = 2
  readonly CLOSED = 3
  static instances: SilentSocket[] = []
  readyState = 0
  binaryType = 'blob'
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: { data: Uint8Array }) => void) | null = null
  constructor(readonly url: string) {
    SilentSocket.instances.push(this)
  }
  send() {}
  close() {
    this.readyState = this.CLOSED
    this.onclose?.()
  }
}

/**
 * The frame a relay sends back once it has caught a client up: the outer `messageSync`
 * envelope `y-websocket` reads first, wrapping the `y-protocols/sync` reply that flips
 * `provider.synced` to `true`. Built with the same primitives the provider itself uses, from
 * an unrelated empty document — its content is irrelevant, only its message type is under test.
 */
function relaySyncStep2(): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, messageSync)
  syncProtocol.writeSyncStep2(encoder, new Y.Doc())
  return encoding.toUint8Array(encoder)
}

beforeAll(() => {
  globalThis.WebSocket = SilentSocket as unknown as typeof WebSocket
})

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the lookup below is read while the file is collected.
await loadDungeon(SLUG, 'en')
const lookup = getLookup(SLUG)!
const MDT_INDEX = lookup.dungeon.mdtIndex

const packs = [...lookup.packs.values()]
const packA = packs[0].members
const packB = packs[1].members
const packC = packs[2].members
const packD = packs[3].members

const mount = () => renderHook(() => useRouteDoc(SLUG, MDT_INDEX))

const keysOf = (clones: { enemyIdx: number; cloneIdx: number }[]) =>
  clones.map((c) => cloneKey(c.enemyIdx, c.cloneIdx)).sort()

const firstPullKeys = (route: Route) => keysOf(route.pulls[0].clones)

/** jsdom reports a visibility, but does not let a page change it. */
const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

/**
 * Two peers in one room: a host whose route `setUp` builds before it opens the room, and a guest
 * caught up with it. Room codes must stay unique across the file: see `SilentSocket`.
 */
async function twoPeers(room: string, setUp: (actions: RouteActions) => void) {
  const host = mount()
  act(() => setUp(host.result.current.actions))
  act(() => host.result.current.joinRoom(room, 'host'))
  const guest = mount()
  act(() => guest.result.current.joinRoom(room, 'guest'))
  const expected = host.result.current.route.pulls
  await waitFor(() => expect(guest.result.current.route.pulls).toEqual(expected))
  return { host, guest }
}

/** The Y.js client ids of the two peers of `editAtOnce`. */
interface PeerIds {
  host: number
  guest: number
}

/** Pauses both sessions, runs `edit`, which makes each peer's edit, and resumes both: the edits are concurrent. */
function editApart(host: ReturnType<typeof mount>, guest: ReturnType<typeof mount>, edit: () => void) {
  act(() => setVisibility('hidden'))
  act(() => void vi.advanceTimersByTime(5 * 60_000))
  expect(host.result.current.collab.status).toBe('paused')
  expect(guest.result.current.collab.status).toBe('paused')

  edit()

  act(() => host.result.current.resumeRoom())
  act(() => guest.result.current.resumeRoom())
}

/**
 * Has two peers in one room each make an edit before seeing the other's, then reconnects them and
 * hands both routes to `check`.
 *
 * The peers meet over a channel that delivers within one process synchronously (see the note above
 * 'leaves one object, not two, when two peers edit the same one at once'), so two edits written back
 * to back are sequential, however close. Pausing both sessions takes them off that channel, and
 * resuming has each publish its whole state to the other: that makes the two edits concurrent in
 * Y.js's sense. The host builds its route with `setUp` once both are in the room. Each edit is
 * handed its own peer's route as it stands, for the ids it needs. A test that
 * needs to act on the converged document gives `afterwards`, which runs once both have resumed. An
 * edit that must know which peer Y.js will favour reads the client ids from `ids`.
 */
function editAtOnce(
  room: string,
  setUp: (actions: RouteActions) => void,
  hostEdit: (actions: RouteActions, route: Route, ids: PeerIds) => void,
  guestEdit: (actions: RouteActions, route: Route, ids: PeerIds) => void,
  check: (host: Route, guest: Route) => void,
  afterwards?: (host: RouteActions, guest: RouteActions, converged: { host: Route; guest: Route }) => void,
) {
  vi.useFakeTimers()
  const host = mount()
  const guest = mount()
  try {
    act(() => host.result.current.joinRoom(room, 'host'))
    act(() => guest.result.current.joinRoom(room, 'guest'))
    act(() => setUp(host.result.current.actions))
    expect(guest.result.current.route.pulls).toEqual(host.result.current.route.pulls)

    const idOf = (peer: typeof host) => self(peer.result.current.collab.peers).clientId
    const ids = { host: idOf(host), guest: idOf(guest) }

    editApart(host, guest, () => {
      act(() => hostEdit(host.result.current.actions, host.result.current.route, ids))
      act(() => guestEdit(guest.result.current.actions, guest.result.current.route, ids))
    })
    if (afterwards) {
      act(() =>
        afterwards(host.result.current.actions, guest.result.current.actions, {
          host: host.result.current.route,
          guest: guest.result.current.route,
        }),
      )
    }
    check(host.result.current.route, guest.result.current.route)
  } finally {
    host.unmount()
    guest.unmount()
    setVisibility('visible')
    vi.useRealTimers()
  }
}

/**
 * How many document updates the peers of the room joined last send each other while `edit` runs.
 *
 * Heard on the channel the peers themselves meet over, which `y-websocket` names by the URL its
 * socket dials, less the query.
 */
function updatesDuring(edit: () => void): number {
  const channel = SilentSocket.instances.at(-1)!.url.split('?')[0]
  let updates = 0
  const listener = broadcast.subscribe(channel, (data: ArrayBuffer) => {
    const decoder = decoding.createDecoder(new Uint8Array(data))
    if (decoding.readVarUint(decoder) !== messageSync) return
    if (decoding.readVarUint(decoder) === syncProtocol.messageYjsUpdate) updates++
  })
  try {
    edit()
  } finally {
    broadcast.unsubscribe(channel, listener)
  }
  return updates
}

/**
 * A bare document in the room joined last, connected the way the app's peers are: a real
 * `WebsocketProvider` on the URL the hook dialled, whose socket is silent, so it meets the others
 * over the same in-process channel. No hook sits on top of it, so it shows what a peer's document
 * holds, which the hook's own reading hides. `adoptedKeys` names the containers an adopted key has
 * in it: none until an edit adopts the preset. `close` ends the provider and the `Awareness` timer it
 * leaves running: see 'destroys the awareness instance when a session ends, not just the socket'.
 * A test that needs the document to arrive holding something gives its own.
 */
function bareDocInRoom(doc = new Y.Doc()): { doc: Y.Doc; adoptedKeys: (key: string) => string[]; close: () => void } {
  const url = SilentSocket.instances.at(-1)!.url.split('?')[0]
  const room = url.slice(url.lastIndexOf('/') + 1)
  const provider = new WebsocketProvider(url.slice(0, url.lastIndexOf('/')), room, doc)
  return {
    doc,
    adoptedKeys: (key) => [...doc.getMap('route').keys()].filter((name) => name.startsWith(`${key}@`)),
    close: () => {
      provider.destroy()
      provider.awareness.destroy()
      doc.destroy()
    },
  }
}

/**
 * `readPeers` sorts by client id, which is random, so "self" is never reliably the first
 * entry once a room holds more than one participant — only tests that stay solo can get away
 * with `peers[0]`.
 */
const self = (peers: Peer[]) => peers.find((p) => p.isSelf)!

/** A genuine MDT string, produced by the repo's own codec from a real route. */
function mdtString(pulls: Route['pulls'], name = 'Imported route'): string {
  return encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), pulls }))
}

/**
 * A real MDT export carrying drawn objects — notes, freehand strokes and two arrows — needed to
 * exercise adoption and export against something MDT itself wrote. Skipped rather than failed
 * when absent, so the repository stays testable without it: `objects.test.ts` reads the same
 * fixture under the same guard.
 */
const drawingsFixture = path.join(__dirname, '__fixtures__', 'real-export-strokes.txt')
const drawn = fs.existsSync(drawingsFixture) ? fs.readFileSync(drawingsFixture, 'utf8').trim() : ''
const runDrawn = drawn ? it : it.skip

/**
 * A second, unrelated real export — five notes, no strokes — used to exercise importing a
 * different preset onto a document that has already adopted the first one's objects. Its
 * `objects` table has keys `1..5`, overlapping the first fixture's `1..11`, which is what makes
 * the corruption case constructible: an adopted object whose `from` is, say, `3` would otherwise
 * be compared against and synthesised over this preset's own entry at key `3`.
 */
const plainFixture = path.join(__dirname, '__fixtures__', 'real-export.txt')
const plain = fs.existsSync(plainFixture) ? fs.readFileSync(plainFixture, 'utf8').trim() : ''
const runBothFixtures = drawn && plain ? it : it.skip

/**
 * `drawn`'s objects, carried by a route for **this** document's dungeon.
 *
 * `drawn` is a murder-row export while this file's document is altar-of-fangs, and
 * `importRoute` now refuses that pairing — rightly, since another dungeon's clone references
 * land on different mobs. The tests below are about objects, not about dungeons, so what they
 * need is that same real objects table on a route this document will accept.
 *
 * Nothing here is hand-written, which is the whole point: `plain`'s real table supplies the
 * dungeon and the pulls, `drawn`'s real table supplies the objects, and the repository's own
 * codec re-encodes the result. The property the re-import test rests on survives intact —
 * `drawn`'s object keys are `1..11` and `plain`'s are `1..5`, so importing this and then `plain`
 * still collides them, which is the only reason that test can catch anything.
 */
const drawnHere = (() => {
  if (!drawn || !plain) return ''
  const table = decodeMdtString(plain).table
  const objects = decodeMdtString(drawn).table.get('objects')
  // Loud rather than quiet: without this the `set` would store `undefined`, and every test below
  // would go on passing against a preset carrying no objects at all — proving nothing.
  if (objects === undefined) throw new Error('real-export-strokes.txt carries no objects table')
  table.set('objects', objects)
  return encodeMdtString(table)
})()

/** A line as the Line tool draws one: two points, MDT's stroke defaults. */
const aLine = (): MdtStroke => ({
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
})

const aNote = (text = 'here'): MdtNote => ({ kind: 'note', at: { x: 5, y: 6 }, sublevel: 1, text })

const objectById = (route: Route, id: string) => route.objects.find((o) => o.id === id)

const idsOf = (route: Route) => route.objects.map((o) => o.id)

/**
 * Imports `drawnHere` and adopts its objects, so that two peers' next edits land in one array, with
 * this session's undo stack left empty: the note added to adopt them is undone at once. Two first
 * edits made at once would each adopt, and one would be lost. Where a test's undo must reach
 * one edit and nothing before it, a stack holding the edit that made the object would let an undo
 * that changes nothing pass on to that edit and take the object off (`UndoManager.js:63-111`).
 */
function adoptDrawn(actions: RouteActions) {
  actions.importRoute(drawnHere)
  actions.addObject(aNote('adopt'))
  actions.undo()
}

/**
 * A real MDT export carrying raid target markers: see `__fixtures__/README.md`. It is mounted on
 * its own dungeon, which `luaToRoute` names, rather than grafted onto this file's: a marker's key
 * is a clone of that dungeon.
 */
const markedFixture = path.join(__dirname, '__fixtures__', 'real-export-markers.txt')
const marked = fs.existsSync(markedFixture) ? fs.readFileSync(markedFixture, 'utf8').trim() : ''
const runMarked = marked ? it : it.skip
const markedRoute = marked ? luaToRoute(decodeMdtString(marked).table) : undefined
if (markedRoute) await loadDungeon(markedRoute.slug, 'en')
const mountMarked = () => renderHook(() => useRouteDoc(markedRoute!.slug, markedRoute!.mdtIndex))
/** A clone of the marked dungeon that the export leaves unmarked. */
const unmarkedRef = () => {
  const key = [...getLookup(markedRoute!.slug)!.cloneByKey.keys()].find((k) => !(k in markedRoute!.markers))!
  const [enemyIdx, cloneIdx] = key.split(':').map(Number)
  return { ref: { enemyIdx, cloneIdx }, key }
}

/**
 * A real MDT export carrying text objects: see `__fixtures__/README.md`. Mounted on its own
 * dungeon, which `luaToRoute` names, so `importRoute` accepts it.
 */
const textFixture = path.join(__dirname, '__fixtures__', 'real-export-text.txt')
const texted = fs.existsSync(textFixture) ? fs.readFileSync(textFixture, 'utf8').trim() : ''
const runText = texted ? it : it.skip
const textRoute = texted ? luaToRoute(decodeMdtString(texted).table) : undefined
if (textRoute) await loadDungeon(textRoute.slug, 'en')
const mountText = () => renderHook(() => useRouteDoc(textRoute!.slug, textRoute!.mdtIndex))

/** A real MDT export whose stroke was partly rubbed out: see `__fixtures__/README.md`. On its own dungeon too. */
const erasedFixture = path.join(__dirname, '__fixtures__', 'real-export-icons.txt')
const erased = fs.existsSync(erasedFixture) ? fs.readFileSync(erasedFixture, 'utf8').trim() : ''
const runErased = erased ? it : it.skip
const erasedRoute = erased ? luaToRoute(decodeMdtString(erased).table) : undefined
if (erasedRoute) await loadDungeon(erasedRoute.slug, 'en')
const mountErased = () => renderHook(() => useRouteDoc(erasedRoute!.slug, erasedRoute!.mdtIndex))

beforeEach(() => {
  localStorage.clear()
})

describe('Initial state', () => {
  it('starts on a fresh route with a single empty pull', () => {
    const { result } = mount()
    expect(result.current.route.name).toBe('New route')
    expect(result.current.route.slug).toBe(SLUG)
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toEqual([])
  })

  it('opens no collaborative session until asked', () => {
    const { result } = mount()
    expect(result.current.collab.status).toBe('off')
    expect(result.current.collab.room).toBeNull()
  })
})

describe('Editing pulls', () => {
  it('adds a pull and gives it the next colour in the palette', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    expect(result.current.route.pulls).toHaveLength(2)
    expect(result.current.route.pulls[1].color).toBe(nextColor(1))
  })

  it('inserts an empty pull before another, which moves down a place', () => {
    const { result } = mount()
    act(() => {
      result.current.actions.addPull()
      result.current.actions.toggleClones(0, packA)
      result.current.actions.toggleClones(1, packB)
    })

    act(() => result.current.actions.addPull(1))

    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(3)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packA))
    expect(pulls[1].clones).toEqual([])
    expect(keysOf(pulls[2].clones)).toEqual(keysOf(packB))
  })

  it('gives an inserted pull a colour neither neighbour has', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.addPull(1))
    // `nextColor(1)` belongs to the pull pushed down, `nextColor(0)` to the one before.
    const [before, inserted, after] = result.current.route.pulls
    expect(inserted.color).toBe(nextColor(2))
    expect(inserted.color).not.toBe(before.color)
    expect(inserted.color).not.toBe(after.color)
  })

  it('inserts at the top', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.addPull(0))
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(keysOf(result.current.route.pulls[1].clones)).toEqual(keysOf(packA))
  })

  it('keeps a position outside the list inside it', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.addPull(42))
    act(() => result.current.actions.addPull(-1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(3)
    expect(pulls[0].clones).toEqual([])
    expect(keysOf(pulls[1].clones)).toEqual(keysOf(packA))
    expect(pulls[2].clones).toEqual([])
  })

  it('inserts a pull for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLINSERT', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.addPull(1))

    await waitFor(() => expect(guest.result.current.route.pulls).toHaveLength(3))
    expect(guest.result.current.route.pulls[1].clones).toEqual([])
    expect(keysOf(guest.result.current.route.pulls[2].clones)).toEqual(keysOf(packB))
    host.unmount()
    guest.unmount()
  })

  it('renames the route', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Week 12'))
    expect(result.current.route.name).toBe('Week 12')
  })

  it("changes a pull's colour", () => {
    const { result } = mount()
    act(() => result.current.actions.setPullColor(0, 'abcdef'))
    expect(result.current.route.pulls[0].color).toBe('abcdef')
  })

  it('removes a pull', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.removePull(1))
    expect(result.current.route.pulls).toHaveLength(2)
  })

  it('always keeps at least one pull: a route with none makes no sense', () => {
    const { result } = mount()
    act(() => result.current.actions.removePull(0))
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toEqual([])
  })

  it('ignores a removal at an out-of-bounds index', () => {
    const { result } = mount()
    act(() => result.current.actions.removePull(42))
    expect(result.current.route.pulls).toHaveLength(1)
  })

  it('moves a pull, keeping its clones and its colour', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.setPullColor(0, 'abcdef'))

    act(() => result.current.actions.movePull(0, 1))

    const [first, second] = result.current.route.pulls
    expect(first.clones).toEqual([])
    expect(second.color).toBe('abcdef')
    expect(second.clones).toHaveLength(packA.length)
  })

  it('ignores a move that would fall off the list', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.movePull(0, -1))
    act(() => result.current.actions.movePull(1, 1))
    expect(result.current.route.pulls).toHaveLength(2)
  })

  it('ignores a move of a pull the list does not hold', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    const before = result.current.route.pulls
    act(() => result.current.actions.movePull(2, -1))
    act(() => result.current.actions.movePull(-1, 1))
    expect(result.current.route.pulls).toEqual(before)
  })
})

describe('Assigning clones', () => {
  it('adds a pack to the targeted pull', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    expect(result.current.route.pulls[0].clones).toHaveLength(packA.length)
  })

  it('removes the pack when all its clones are already there — the click is a toggle', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.toggleClones(0, packA))
    expect(result.current.route.pulls[0].clones).toEqual([])
  })

  it('moves a clone from one pull to another: it never belongs to two', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.toggleClones(1, packA))

    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(result.current.route.pulls[1].clones).toHaveLength(packA.length)
  })

  it('leaves the other packs where they are', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.toggleClones(1, packB))
    act(() => result.current.actions.toggleClones(1, packB))

    expect(result.current.route.pulls[0].clones).toHaveLength(packA.length)
    expect(result.current.route.pulls[1].clones).toEqual([])
  })

  it("preserves the clones' MDT indices", () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    const got = result.current.route.pulls[0].clones.map((c) => cloneKey(c.enemyIdx, c.cloneIdx))
    expect(got.sort()).toEqual(packA.map((c) => cloneKey(c.enemyIdx, c.cloneIdx)).sort())
  })
})

describe('Merging pulls', () => {
  /** Three pulls holding packs A, B and C, coloured by position. */
  const threePulls = () => {
    const mounted = mount()
    act(() => {
      const { actions } = mounted.result.current
      actions.addPull()
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
      actions.toggleClones(2, packC)
    })
    return mounted
  }

  it('merges a pull down: the pull below takes its clones and keeps its own colour', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(0, 1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf([...packA, ...packB]))
    expect(pulls[0].color).toBe(nextColor(1))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf(packC))
  })

  it('merges a pull up: the pull above takes its clones and keeps its own colour', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(2, 1))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packA))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf([...packB, ...packC]))
    expect(pulls[1].color).toBe(nextColor(1))
  })

  it('merges any two pulls, not only neighbours', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(0, 2))
    const pulls = result.current.route.pulls
    expect(pulls).toHaveLength(2)
    expect(keysOf(pulls[0].clones)).toEqual(keysOf(packB))
    expect(keysOf(pulls[1].clones)).toEqual(keysOf([...packA, ...packC]))
    expect(pulls[1].color).toBe(nextColor(2))
  })

  it('ignores a pull merged into itself', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(1, 1))
    expect(result.current.route.pulls).toHaveLength(3)
    expect(keysOf(result.current.route.pulls[1].clones)).toEqual(keysOf(packB))
  })

  it('ignores an index outside the list', () => {
    const { result } = threePulls()
    act(() => result.current.actions.mergePull(2, 3))
    act(() => result.current.actions.mergePull(-1, 0))
    expect(result.current.route.pulls).toHaveLength(3)
  })

  it('merges for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLMERGE', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.mergePull(0, 1))

    await waitFor(() => expect(guest.result.current.route.pulls).toHaveLength(1))
    expect(firstPullKeys(guest.result.current.route)).toEqual(keysOf([...packA, ...packB]))
    host.unmount()
    guest.unmount()
  })

  it('keeps a pack a peer adds to the destination while the merge happens', () => {
    editAtOnce(
      'PULLMERGEADD',
      (actions) => {
        actions.addPull()
        actions.toggleClones(0, packA)
        actions.toggleClones(1, packB)
      },
      // Rebuilding the merged pull, rather than pouring into the destination, would lose pack C.
      (actions) => actions.mergePull(0, 1),
      (actions) => actions.toggleClones(1, packC),
      (host, guest) => {
        const merged = keysOf([...packA, ...packB, ...packC])
        expect(host.pulls).toHaveLength(1)
        expect(firstPullKeys(host)).toEqual(merged)
        expect(firstPullKeys(guest)).toEqual(merged)
      },
    )
  })
})

describe('One clone, one pull', () => {
  it('counts every clone once when two peers merge the same pull at once', () => {
    editAtOnce(
      'PULLMERGETWICE',
      (actions) => {
        actions.addPull()
        actions.toggleClones(0, packA)
        actions.toggleClones(1, packB)
      },
      // Each peer merges on its own state, so both push pack A into the destination.
      (actions) => actions.mergePull(0, 1),
      (actions) => actions.mergePull(0, 1),
      (host, guest) => {
        // `keysOf` sorts but keeps duplicates, so a clone pushed twice shows twice here.
        const merged = keysOf([...packA, ...packB])
        expect(host.pulls).toHaveLength(1)
        expect(firstPullKeys(host)).toEqual(merged)
        expect(firstPullKeys(guest)).toEqual(merged)
      },
    )
  })

  it('shows a clone a preset lists twice once, in the first pull that lists it', () => {
    const { result } = mount()
    act(
      () =>
        void result.current.actions.importRoute(
          mdtString([
            { color: nextColor(0), clones: [...packA, packA[0]] },
            { color: nextColor(1), clones: [packA[0], ...packB] },
          ]),
        ),
    )
    const [first, second] = result.current.route.pulls
    expect(keysOf(first.clones)).toEqual(keysOf(packA))
    expect(keysOf(second.clones)).toEqual(keysOf(packB))
  })

  it('takes off every copy of a clone it toggles off', () => {
    // The read above relies on it: a hidden copy would surface once the first one is taken off.
    const { result } = mount()
    act(
      () =>
        void result.current.actions.importRoute(
          mdtString([{ color: nextColor(0), clones: [...packA, packA[0]] }]),
        ),
    )
    act(() => result.current.actions.toggleClones(0, [packA[0]]))
    expect(keysOf(result.current.route.pulls[0].clones)).toEqual(keysOf(packA.slice(1)))
  })
})

describe('A pull write acts on the route as it is read', () => {
  /**
   * Two peers add pack A to different pulls at once: once they converge, A is stored in both pulls
   * and read in the first. `write` then runs on that document, and `check` sees both peers' routes.
   */
  function withPackAStoredTwice(
    room: string,
    write: (actions: RouteActions) => void,
    check: (route: Route) => void,
  ) {
    editAtOnce(
      room,
      (actions) => actions.addPull(),
      (actions) => actions.toggleClones(0, packA),
      (actions) => actions.toggleClones(1, packA),
      (host, guest) => {
        check(host)
        check(guest)
      },
      (host, _guest, converged) => {
        for (const route of [converged.host, converged.guest]) {
          expect(keysOf(route.pulls[0].clones)).toEqual(keysOf(packA))
          expect(route.pulls[1].clones).toEqual([])
        }
        write(host)
      },
    )
  }

  const pullsHolding = (route: Route, members: typeof packA) =>
    route.pulls.flatMap((pull, i) => (keysOf(pull.clones).includes(keysOf(members)[0]) ? [i] : []))

  it('toggles a clone into the pull it is stored in but not read in', () => {
    withPackAStoredTwice(
      'ONECLONETOGGLE',
      (actions) => actions.toggleClones(1, packA),
      (route) => expect(pullsHolding(route, packA)).toEqual([1]),
    )
  })

  it('does not bring a hidden copy back when the pull showing the clone is cleared', () => {
    withPackAStoredTwice(
      'ONECLONECLEAR',
      (actions) => actions.clearPull(0),
      (route) => expect(pullsHolding(route, packA)).toEqual([]),
    )
  })

  it('keeps a clone in the pull that showed it when a later pull moves above it', () => {
    withPackAStoredTwice(
      'ONECLONEMOVE',
      (actions) => actions.movePull(1, -1),
      (route) => expect(pullsHolding(route, packA)).toEqual([1]),
    )
  })

  it('does not bring a hidden copy back when the pull showing the clone is deleted', () => {
    withPackAStoredTwice(
      'ONECLONEDELETE',
      (actions) => actions.removePull(0),
      (route) => expect(pullsHolding(route, packA)).toEqual([]),
    )
  })
})

describe('Clearing a pull', () => {
  it('empties a pull, which keeps its colour and its place', () => {
    const { result } = mount()
    act(() => {
      const { actions } = result.current
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
      actions.setPullColor(0, 'abcdef')
    })

    act(() => result.current.actions.clearPull(0))

    const [first, second] = result.current.route.pulls
    expect(first.clones).toEqual([])
    expect(first.color).toBe('abcdef')
    expect(keysOf(second.clones)).toEqual(keysOf(packB))
  })

  it('ignores an index outside the list', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.clearPull(3))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
  })

  it('clears for every peer in the session', async () => {
    const { host, guest } = await twoPeers('PULLCLEAR', (actions) => {
      actions.addPull()
      actions.toggleClones(0, packA)
      actions.toggleClones(1, packB)
    })

    act(() => host.result.current.actions.clearPull(0))

    await waitFor(() => expect(guest.result.current.route.pulls[0].clones).toEqual([]))
    expect(guest.result.current.route.pulls).toHaveLength(2)
    expect(keysOf(guest.result.current.route.pulls[1].clones)).toEqual(keysOf(packB))
    host.unmount()
    guest.unmount()
  })

  it('keeps a pack a peer adds to the pull while it is cleared', () => {
    editAtOnce(
      'PULLCLEARADD',
      (actions) => {
        actions.addPull()
        actions.toggleClones(0, packA)
      },
      (actions) => actions.clearPull(0),
      (actions) => actions.toggleClones(0, packB),
      (host, guest) => {
        expect(firstPullKeys(host)).toEqual(keysOf(packB))
        expect(firstPullKeys(guest)).toEqual(keysOf(packB))
      },
    )
  })
})

describe('Acting on several pulls at once', () => {
  const packE = packs[4].members

  /** Five pulls holding packs A to E, coloured by position. */
  const fill = (actions: RouteActions) => {
    for (let i = 0; i < 4; i++) actions.addPull()
    ;[packA, packB, packC, packD, packE].forEach((pack, i) => actions.toggleClones(i, pack))
  }
  const fivePulls = () => {
    const mounted = mount()
    act(() => fill(mounted.result.current.actions))
    return mounted
  }
  const contents = (route: Route) => route.pulls.map((pull) => keysOf(pull.clones))
  const colours = (route: Route) => route.pulls.map((pull) => pull.color)

  it('merges pulls from above and below into one, which keeps its colour and its place among those left', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.mergePulls([4, 0], 2))
    expect(contents(result.current.route)).toEqual([
      keysOf(packB),
      keysOf([...packA, ...packC, ...packE]),
      keysOf(packD),
    ])
    expect(colours(result.current.route)).toEqual([nextColor(1), nextColor(2), nextColor(3)])
  })

  it('ignores, among the pulls to merge, the destination, a repeat and an index outside the list', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.mergePulls([1, 0, 0, 7, -1], 1))
    expect(contents(result.current.route)).toEqual([
      keysOf([...packA, ...packB]),
      keysOf(packC),
      keysOf(packD),
      keysOf(packE),
    ])
  })

  it('merges nothing into a destination outside the list', () => {
    const { result } = fivePulls()
    const before = result.current.route.pulls
    act(() => result.current.actions.mergePulls([0, 1], 5))
    act(() => result.current.actions.mergePulls([0, 1], -1))
    expect(result.current.route.pulls).toEqual(before)
  })

  it('clears several pulls, which keep their colours and their places', () => {
    const { result } = fivePulls()
    const before = colours(result.current.route)
    act(() => result.current.actions.clearPulls([3, 0, 9]))
    expect(contents(result.current.route)).toEqual([[], keysOf(packB), keysOf(packC), [], keysOf(packE)])
    expect(colours(result.current.route)).toEqual(before)
  })

  it('removes several pulls, in whatever order they are given', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.removePulls([1, 4, 1, 0, 9]))
    expect(contents(result.current.route)).toEqual([keysOf(packC), keysOf(packD)])
  })

  it('keeps the list’s last pull, mobs and all, when asked to remove every pull', () => {
    const { result } = fivePulls()
    act(() => result.current.actions.removePulls([4, 0, 1, 2, 3]))
    expect(contents(result.current.route)).toEqual([keysOf(packE)])
  })

  it('reaches a peer as one update, however many pulls it touches', async () => {
    const { host, guest } = await twoPeers('SEVERALONE', fill)
    const run = (edit: (actions: RouteActions) => void) =>
      updatesDuring(() => act(() => edit(host.result.current.actions)))

    // The control: one call per pull sends one update per pull, which the count does see.
    expect(run((actions) => [0, 1].forEach((i) => actions.setPullColor(i, 'abcdef')))).toBe(2)

    // Each step acts on pulls that still hold their packs, so a write split in two transactions
    // would send two updates.
    expect(run((actions) => actions.mergePulls([0, 1], 4))).toBe(1)
    expect(run((actions) => actions.clearPulls([0, 1]))).toBe(1)
    expect(run((actions) => actions.removePulls([0, 1]))).toBe(1)

    expect(contents(host.result.current.route)).toEqual([keysOf([...packA, ...packB, ...packE])])
    await waitFor(() => expect(guest.result.current.route.pulls).toEqual(host.result.current.route.pulls))
    host.unmount()
    guest.unmount()
  })

  it('keeps a pack a peer adds to the destination while several pulls merge into it', () => {
    const packF = packs[5].members
    editAtOnce(
      'SEVERALMERGEADD',
      fill,
      (actions) => actions.mergePulls([0, 3], 1),
      (actions) => actions.toggleClones(1, packF),
      (host, guest) => {
        const expected = [keysOf([...packA, ...packB, ...packD, ...packF]), keysOf(packC), keysOf(packE)]
        expect(contents(host)).toEqual(expected)
        expect(contents(guest)).toEqual(expected)
      },
    )
  })
})

describe('The id of a pull', () => {
  const idsOf = (route: Route) => route.pulls.map((pull) => pull.id)
  /** Three pulls holding packs A to C. */
  const fill = (actions: RouteActions) => {
    actions.addPull()
    actions.addPull()
    ;[packA, packB, packC].forEach((pack, i) => actions.toggleClones(i, pack))
  }

  it('is its own, and the same for every peer', async () => {
    const { host, guest } = await twoPeers('PULLIDSAME', fill)
    const ids = idsOf(host.result.current.route)
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(3)
    expect(idsOf(guest.result.current.route)).toEqual(ids)
    host.unmount()
    guest.unmount()
  })

  it('stays with the pull through every edit that keeps it', () => {
    const { result } = mount()
    act(() => fill(result.current.actions))
    const [a, b, c] = idsOf(result.current.route)

    act(() => result.current.actions.movePull(0, 2))
    expect(idsOf(result.current.route)).toEqual([b, c, a])

    act(() => {
      const { actions } = result.current
      actions.setPullColor(2, 'abcdef')
      actions.clearPull(0)
      actions.addPull(0)
      actions.mergePull(2, 3)
    })
    const [added, ...kept] = idsOf(result.current.route)
    expect(kept).toEqual([b, a])
    expect([a, b, c]).not.toContain(added)
  })

  it('is another one once a route is imported over the first, or read back from storage', () => {
    const { result, unmount } = mount()
    act(() => fill(result.current.actions))
    const before = idsOf(result.current.route)
    const shared = (route: Route) => idsOf(route).filter((id) => before.includes(id))

    const string = encodeMdtString(routeToLua(result.current.route))
    unmount()
    const { result: reopened } = mount()
    expect(reopened.current.route.pulls).toHaveLength(3)
    expect(shared(reopened.current.route)).toEqual([])

    act(() => void reopened.current.actions.importRoute(string))
    expect(reopened.current.route.pulls).toHaveLength(3)
    expect(shared(reopened.current.route)).toEqual([])
  })

  it('names the copy that holds the mobs, once two peers have moved the pull at the same moment', () => {
    let moved: string | undefined
    editAtOnce(
      'PULLIDMOVE',
      fill,
      (actions, route) => {
        moved = route.pulls[0].id
        actions.movePull(0, 1)
      },
      (actions) => actions.movePull(0, 2),
      (host, guest) => {
        // Both copies survive, as they always have: the second reads as empty.
        expect(host.pulls).toHaveLength(4)
        expect(new Set(idsOf(host)).size).toBe(4)
        const named = host.pulls.filter((pull) => pull.id === moved)
        expect(named.map((pull) => keysOf(pull.clones))).toEqual([keysOf(packA)])
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })

  it('stays with the pull that holds the mobs when it is then moved past its empty copy', () => {
    let moved: string | undefined
    const holdsPackA = (route: Route) => route.pulls.findIndex((pull) => pull.clones.length > 0 && pull.id === moved)
    editAtOnce(
      'PULLIDPAST',
      fill,
      (actions, route) => {
        moved = route.pulls[0].id
        actions.movePull(0, 1)
      },
      (actions) => actions.movePull(0, 2),
      (host, guest) => {
        expect(keysOf(host.pulls[3].clones)).toEqual(keysOf(packA))
        expect(host.pulls[3].id).toBe(moved)
        expect(new Set(idsOf(host)).size).toBe(4)
        expect(guest.pulls).toEqual(host.pulls)
      },
      (host, _guest, converged) => {
        // B, A, C, then A's empty copy: A goes past it, to the end.
        const from = holdsPackA(converged.host)
        host.movePull(from, converged.host.pulls.length - 1 - from)
      },
    )
  })

  it('stays with a copy when two peers move the original at the same moment again', () => {
    vi.useFakeTimers()
    const host = mount()
    const guest = mount()
    try {
      act(() => host.result.current.joinRoom('PULLIDTWICE', 'host'))
      act(() => guest.result.current.joinRoom('PULLIDTWICE', 'guest'))
      act(() => fill(host.result.current.actions))
      expect(guest.result.current.route.pulls).toEqual(host.result.current.route.pulls)

      const holdsPackA = (route: Route) => route.pulls.findIndex((pull) => keysOf(pull.clones).join() === keysOf(packA).join())
      const firstId = host.result.current.route.pulls[0].id

      editApart(host, guest, () => {
        act(() => host.result.current.actions.movePull(0, 1))
        act(() => guest.result.current.actions.movePull(0, 2))
      })
      expect(host.result.current.route.pulls).toHaveLength(4)
      expect(keysOf(host.result.current.route.pulls[3].clones)).toEqual([])

      // The last pull is A's empty copy: the pack goes there, and it is named from now on.
      act(() => host.result.current.actions.toggleClones(3, packD))
      const copyId = host.result.current.route.pulls[3].id
      expect(guest.result.current.route.pulls[3].id).toBe(copyId)

      // B, A, C, then the copy holding D. One peer moves A to the top, the other past C: each leaves a
      // fresh copy, both above the copy holding D.
      const at = holdsPackA(host.result.current.route)
      expect(at).toBe(1)
      editApart(host, guest, () => {
        act(() => host.result.current.actions.movePull(at, -at))
        act(() => guest.result.current.actions.movePull(at, 1))
      })

      const { pulls } = host.result.current.route
      const named = (pack: typeof packA) => pulls.filter((pull) => keysOf(pull.clones).join() === keysOf(pack).join())
      expect(named(packD).map((pull) => pull.id)).toEqual([copyId])
      expect(named(packA).map((pull) => pull.id)).toEqual([firstId])
      expect(new Set(pulls.map((pull) => pull.id)).size).toBe(pulls.length)
      expect(guest.result.current.route.pulls).toEqual(pulls)
    } finally {
      host.unmount()
      guest.unmount()
      setVisibility('visible')
      vi.useRealTimers()
    }
  })

  it('is the same for every peer, and stays, for a pull stored without one', async () => {
    const { host, guest } = await twoPeers('PULLIDBARE', fill)
    const bare = bareDocInRoom()
    try {
      const stored = () => bare.doc.getMap('route').get('pulls') as Y.Array<Y.Map<unknown>> | undefined
      await waitFor(() => expect(stored()?.length).toBe(3))

      // What a tab of a version that writes no id leaves in the document.
      const bareMap = new Y.Map<unknown>()
      bareMap.set('color', 'abcdef')
      bareMap.set('clones', new Y.Array<string>())
      stored()!.insert(1, [bareMap])
    } finally {
      bare.close()
    }
    await waitFor(() => expect(host.result.current.route.pulls).toHaveLength(4))
    await waitFor(() => expect(guest.result.current.route.pulls).toHaveLength(4))

    const id = host.result.current.route.pulls[1].id
    expect(typeof id === 'string' && id.length > 0).toBe(true)
    expect(guest.result.current.route.pulls[1].id).toBe(id)

    act(() => host.result.current.actions.movePull(1, 2))
    expect(host.result.current.route.pulls[3].id).toBe(id)
    await waitFor(() => expect(guest.result.current.route.pulls[3].id).toBe(id))
    host.unmount()
    guest.unmount()
  })
})

describe('Import and reset', () => {
  it('imports an MDT string and replaces the current route', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())

    const mdt = mdtString([{ color: nextColor(0), clones: packA }], 'Thursday route')
    act(() => {
      result.current.actions.importRoute(mdt)
    })

    expect(result.current.route.name).toBe('Thursday route')
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toHaveLength(packA.length)
  })

  it('keeps the source preset, so nothing is lost on re-export', () => {
    const { result } = mount()
    act(() => {
      result.current.actions.importRoute(mdtString([{ color: nextColor(0), clones: packA }]))
    })
    expect(result.current.route.source).toBeDefined()
  })

  it('rejects a string that is not MDT without breaking the route', () => {
    const { result } = mount()
    expect(() => result.current.actions.importRoute('not an MDT string')).toThrow()
    expect(result.current.route.pulls).toHaveLength(1)
  })

  it('resets the route and forgets the imported preset', () => {
    const { result } = mount()
    act(() => {
      result.current.actions.importRoute(mdtString([{ color: nextColor(0), clones: packA }], 'X'))
    })
    act(() => result.current.actions.reset())

    expect(result.current.route.name).toBe('New route')
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(result.current.route.source).toBeUndefined()
  })
})

describe('Importing a route meant for another dungeon', () => {
  /**
   * `real-export-strokes.txt` is a **murder-row** export and this document is altar-of-fangs, so
   * these are the two halves of a real mistake rather than a constructed one.
   *
   * What made it worth guarding is that it does not fail loudly. Of the fixture's 114 clone
   * references, 57 resolve to *some* mob in altar-of-fangs and 57 dangle — so the import produces
   * a route that looks half-built and points at entirely the wrong mobs.
   */
  runDrawn('refuses it rather than filling pulls with references to different mobs', () => {
    const { result } = mount()
    expect(() => result.current.actions.importRoute(drawn)).toThrow(MdtUserError)
  })

  runDrawn('reports it as something the reader can act on, not as a codec diagnostic', () => {
    const { result } = mount()
    try {
      result.current.actions.importRoute(drawn)
      expect.unreachable('importRoute should have thrown')
    } catch (err) {
      // Assert on the code, not the sentence: the sentence is translated in the UI.
      expect((err as MdtUserError).code).toBe('wrongDungeon')
      // The dungeon goes as its slug, for the panel to name in the reader's language.
      expect((err as MdtUserError).params).toEqual({ slug: 'murder-row' })
    }
  })

  runDrawn('leaves the route already in the document untouched', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    act(() => result.current.actions.addPull())
    const before = result.current.route.pulls.length

    expect(() => result.current.actions.importRoute(drawn)).toThrow()
    expect(result.current.route.pulls).toHaveLength(before)
  })

  runBothFixtures('accepts a route for this dungeon, which is the same code path', () => {
    const { result } = mount()
    expect(() => result.current.actions.importRoute(plain)).not.toThrow()
  })
})

describe('Local persistence', () => {
  it('writes the route as a re-importable MDT string', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))

    const saved = readRouteString(SLUG, result.current.routeList.current)
    expect(saved).toBeTruthy()
    expect(saved!.startsWith('!~MDT2~')).toBe(true)

    const reread = luaToRoute(decodeMdtString(saved!).table)
    expect(reread.slug).toBe(SLUG)
    expect(reread.pulls[0].clones).toHaveLength(packA.length)
  })

  it('restores the saved route on the next mount', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.setName('Route of the week'))
    act(() => result.current.actions.toggleClones(0, packA))
    unmount()

    const { result: resumed } = mount()
    expect(resumed.current.route.name).toBe('Route of the week')
    expect(resumed.current.route.pulls[0].clones).toHaveLength(packA.length)
  })

  it('starts over and purges storage when the save is unreadable', () => {
    localStorage.setItem(legacyKey(SLUG), 'corrupted content')
    const { result } = mount()
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(localStorage.getItem(legacyKey(SLUG))).not.toBe('corrupted content')
  })

  it('opens the route saved before routes had a list, and moves it into the list', () => {
    localStorage.setItem(legacyKey(SLUG), mdtString([{ color: nextColor(0), clones: packA }], 'Saved before'))
    const { result } = mount()
    expect(result.current.route.name).toBe('Saved before')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    expect(result.current.routeList.entries).toEqual([{ id: result.current.routeList.current, name: 'Saved before' }])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('moves the saved route into the list once under StrictMode, which runs the initialiser twice', () => {
    localStorage.setItem(legacyKey(SLUG), mdtString([{ color: nextColor(0), clones: packA }], 'Saved before'))
    const { result } = renderHook(() => useRouteDoc(SLUG, MDT_INDEX), { wrapper: StrictMode })
    expect(result.current.routeList.entries.map((e) => e.name)).toEqual(['Saved before'])
    expect(result.current.route.name).toBe('Saved before')
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    const routeKeys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((key) =>
      key.startsWith(`midnight-codex:routes:${SLUG}:`),
    )
    expect(routeKeys).toHaveLength(1)
  })

  it('opens the list’s current route', () => {
    writeRouteString(SLUG, 'first000', mdtString([], 'First'))
    writeRouteString(SLUG, 'second00', mdtString([], 'Second'))
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    const { result } = mount()
    expect(result.current.route.name).toBe('Second')
    expect(result.current.routeList.entries.map((e) => e.name)).toEqual(['First', 'Second'])
  })

  it('saves an edit to the current route alone', () => {
    const first = mdtString([], 'First')
    writeRouteString(SLUG, 'first000', first)
    writeRouteString(SLUG, 'second00', mdtString([], 'Second'))
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    expect(readRouteString(SLUG, 'first000')).toBe(first)
    const second = luaToRoute(decodeMdtString(readRouteString(SLUG, 'second00')!).table)
    expect(firstPullKeys(second)).toEqual(keysOf(packA))
  })

  it('names the current route in the list as it is typed', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Typed'))
    expect(result.current.routeList.entries[0].name).toBe('Typed')
  })
})

describe('Sessions', () => {
  it('announces the room it opened, before the relay has answered', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ABCDEF', 'host'))

    expect(result.current.collab.room).toBe('ABCDEF')
    // Not 'connected': that word is about the socket. Reading it off the mere existence of a
    // session made every session look live, including one whose relay never answered.
    expect(result.current.collab.status).toBe('connecting')
    unmount()
  })

  it('records whether the session was opened or joined, and forgets it on leaving', () => {
    // Nothing else in `collab` says whether a document already is the room's or is still
    // waiting on one — the distinction the "fetching the room's route" notice depends on.
    const { result, unmount } = mount()
    expect(result.current.collab.mode).toBeNull()

    act(() => result.current.joinRoom('ABCDEF', 'host'))
    expect(result.current.collab.mode).toBe('host')

    act(() => result.current.leaveRoom())
    expect(result.current.collab.mode).toBeNull()

    act(() => result.current.joinRoom('ABCDEF', 'guest'))
    expect(result.current.collab.mode).toBe('guest')
    unmount()
  })

  it('takes its route into the room it opens', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('ABCDEF', 'host'))

    expect(result.current.route.pulls[0].clones).toHaveLength(packA.length)
    unmount()
  })

  it('leaves its own route behind when joining someone else’s session', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('ABCDEF', 'guest'))

    // A guest starts from a blank document and waits for the room's. Bringing its own would
    // leave two documents having each set `pulls`, and a merge arbitrates that single key one
    // way or the other — dropping, half the time, the host's whole route.
    expect(result.current.route.pulls).toHaveLength(1)
    expect(result.current.route.pulls[0].clones).toEqual([])
    unmount()
  })

  /**
   * Two sessions in one context reach each other over `BroadcastChannel`, which the provider
   * uses beside the socket. So the meeting of a host and a guest is testable for real, with
   * no relay: the same path two tabs of one browser take.
   */
  it('does not drop the host route when a guest arrives carrying one of its own', async () => {
    const host = mount()
    act(() => host.result.current.actions.toggleClones(0, packA))
    act(() => host.result.current.joinRoom('ABCDEF', 'host'))

    // The guest mounts on the same storage, so it opens on a route of its own and then adds
    // to it — the ordinary case, and the one that used to cost the host everything.
    const guest = mount()
    act(() => guest.result.current.actions.toggleClones(0, packB))
    act(() => guest.result.current.joinRoom('ABCDEF', 'guest'))

    await waitFor(() => expect(firstPullKeys(guest.result.current.route)).toEqual(keysOf(packA)))
    expect(firstPullKeys(host.result.current.route)).toEqual(keysOf(packA))

    host.unmount()
    guest.unmount()
  })

  it('leaves a session for good', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ABCDEF', 'host'))
    act(() => result.current.leaveRoom())

    expect(result.current.collab.status).toBe('off')
    expect(result.current.collab.room).toBeNull()
    expect(result.current.collab.peers).toEqual([])
    unmount()
  })

  it('destroys the awareness instance when a session ends, not just the socket', () => {
    // `WebsocketProvider.destroy()` clears its own timers but not its `Awareness`'s — that
    // object runs a ~3s heartbeat interval of its own (`y-protocols/awareness.js`) that
    // outlives the provider unless something destroys it too.
    const destroySpy = vi.spyOn(Awareness.prototype, 'destroy')
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ABCDEF', 'host'))
    act(() => result.current.leaveRoom())

    expect(destroySpy).toHaveBeenCalled()
    destroySpy.mockRestore()
    unmount()
  })

  it('rejoins the room it just left', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ABCDEF', 'host'))
    act(() => result.current.leaveRoom())
    act(() => result.current.joinRoom('ABCDEF', 'host'))

    expect(result.current.collab.room).toBe('ABCDEF')
    unmount()
  })

  it('keeps its route when it leaves', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('ABCDEF', 'host'))
    act(() => result.current.leaveRoom())

    expect(result.current.route.pulls[0].clones).toHaveLength(packA.length)
    unmount()
  })
})

describe('A guest’s session and the reader’s own routes', () => {
  /** A saved local route, as the build before the route list saved it. */
  const saveLocalRoute = () => {
    const route = emptyRoute(SLUG, MDT_INDEX)
    route.name = 'My own route'
    localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(route)))
  }

  /**
   * Every route key and value in storage — the list's and the single key before it — to compare
   * before and after. Route keys only: what else a session may keep there is not under test.
   */
  const storageNow = () =>
    Object.fromEntries(
      Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
        .filter((key) => key.startsWith('midnight-codex:route'))
        .map((key) => [key, localStorage.getItem(key)]),
    )

  it('writes nothing of the room’s route over the reader’s own', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    const before = storageNow()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.toggleClones(0, packB))
    act(() => result.current.actions.setName('The room’s route'))
    expect(storageNow()).toEqual(before)
    unmount()
  })

  it('gives it back on leaving', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.setName('The room’s route'))
    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('needs nothing at startup when a tab was closed mid-session', () => {
    saveLocalRoute()
    const first = mount()
    act(() => first.result.current.joinRoom('GGGGGG', 'guest'))
    act(() => first.result.current.actions.setName('The room’s route'))
    first.unmount()

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
  })

  it('honours a stash the previous build left when a tab was closed mid-session', () => {
    saveLocalRoute()
    const stashed = localStorage.getItem(legacyKey(SLUG))!
    localStorage.setItem(legacyStashKey(SLUG), stashed)
    localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX))))

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('leaves the reader’s routes untouched when hopping from one room to another', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    const before = storageNow()
    act(() => result.current.joinRoom('HHHHHH', 'guest'))
    act(() => result.current.actions.setName('Another room’s route'))
    expect(storageNow()).toEqual(before)
    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('saves a host’s session to the host’s own route, whose document is the room', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'host'))
    act(() => result.current.actions.setName('Hosted'))
    const saved = readRouteString(SLUG, result.current.routeList.current)!
    expect(luaToRoute(decodeMdtString(saved).table).name).toBe('Hosted')
    unmount()
  })

  it('brings its own route, not the room’s, to a room it opens straight after being a guest', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    act(() => result.current.actions.setName('The room’s route'))
    act(() => result.current.joinRoom('IIIIII', 'host'))
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('does not let an undecodable stash destroy the route already on file', () => {
    saveLocalRoute()
    localStorage.setItem(legacyStashKey(SLUG), 'corrupted content')

    const { result } = mount()
    expect(result.current.route.name).toBe('My own route')
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('still leaves when the route it would reopen no longer decodes', () => {
    saveLocalRoute()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('GGGGGG', 'guest'))
    writeRouteString(SLUG, result.current.routeList.current, 'corrupted content')

    expect(() => act(() => result.current.leaveRoom())).not.toThrow()
    expect(result.current.collab.status).toBe('off')
    expect(result.current.route.pulls).toHaveLength(1)
    unmount()
  })
})

describe('The route list during a session', () => {
  afterEach(() => {
    setVisibility('visible')
    vi.useRealTimers()
  })

  it('is locked from joining to leaving, paused included', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    expect(result.current.routeList.locked).toBe(false)
    act(() => result.current.joinRoom('LOCK01', 'host'))
    expect(result.current.routeList.locked).toBe(true)
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')
    expect(result.current.routeList.locked).toBe(true)
    act(() => result.current.leaveRoom())
    expect(result.current.routeList.locked).toBe(false)
    unmount()
  })
})

describe('Identity', () => {
  it('starts with no name, so one has to be chosen', () => {
    localStorage.removeItem('midnight-codex:identity')
    const { result } = mount()
    expect(result.current.collab.identity).toBeNull()
  })

  it('remembers a chosen name across mounts', () => {
    const first = mount()
    act(() => first.result.current.setIdentity('Rwl'))
    first.unmount()
    expect(mount().result.current.collab.identity).toBe('Rwl')
  })

  it('keeps a name already stored rather than renaming anyone', () => {
    localStorage.setItem('midnight-codex:identity', 'Player-8429')
    expect(mount().result.current.collab.identity).toBe('Player-8429')
  })

  it('counts yourself among the participants of a room you just opened', () => {
    const { result, unmount } = mount()
    act(() => result.current.setIdentity('Rwl'))
    act(() => result.current.joinRoom('AAAAAA', 'host'))
    expect(result.current.collab.peers.map((p) => p.name)).toEqual(['Rwl'])
    expect(self(result.current.collab.peers).isSelf).toBe(true)
    unmount()
  })

  it('announces a rename to the room without reconnecting', () => {
    const { result, unmount } = mount()
    act(() => result.current.setIdentity('Rwl'))
    act(() => result.current.joinRoom('AAAAAA', 'host'))
    act(() => result.current.setIdentity('RwlRwl'))
    expect(result.current.collab.peers.map((p) => p.name)).toEqual(['RwlRwl'])
    unmount()
  })
})

describe('Sync and cursors', () => {
  it('does not claim to be synced before the room has answered', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ZZZZZZ', 'guest'))
    expect(result.current.collab.synced).toBe(false)
    unmount()
  })

  it('marks the session synced once the relay answers with the room state', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ZZZZZZ', 'guest'))
    expect(result.current.collab.synced).toBe(false)

    // Drive the socket the provider actually created, the way a relay would: open the
    // connection, then answer with a sync step 2 frame. `provider.synced` only flips through
    // this exact message being decoded — see `y-websocket/src/y-websocket.js:44` — so there is
    // no shortcut that does not also exercise that decoding.
    //
    // The open and the answer are driven in separate `act()` calls on purpose: coalesced into
    // one, React would only read `provider.synced` once, at the end of the batch — by which
    // time the answer has already landed — and the assertion would pass whether or not the
    // provider's `sync` event is even wired up. Committing the "open, not yet synced" state
    // first is what forces the later flip to come from that event.
    const socket = SilentSocket.instances.at(-1)!
    act(() => {
      socket.readyState = SilentSocket.OPEN
      socket.onopen?.()
    })
    expect(result.current.collab.status).toBe('connected')
    expect(result.current.collab.synced).toBe(false)

    act(() => socket.onmessage?.({ data: relaySyncStep2() }))
    expect(result.current.collab.synced).toBe(true)
    unmount()
  })

  it('reports no cursor before anyone has moved', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ZZZZZZ', 'host'))
    expect(self(result.current.collab.peers).cursor).toBeUndefined()
    unmount()
  })

  it('shares the first move at once', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ZZZZZZ', 'host'))
    act(() => result.current.setCursor({ x: 100, y: 200 }))
    expect(self(result.current.collab.peers).cursor).toEqual({ x: 100, y: 200 })
    unmount()
  })

  it('holds back a flood of moves, then sends the last one', () => {
    vi.useFakeTimers()
    try {
      const { result, unmount } = mount()
      act(() => result.current.joinRoom('ZZZZZZ', 'host'))
      act(() => result.current.setCursor({ x: 1, y: 1 }))
      for (let i = 2; i <= 40; i++) act(() => result.current.setCursor({ x: i, y: i }))

      expect(self(result.current.collab.peers).cursor).toEqual({ x: 1, y: 1 })
      act(() => void vi.advanceTimersByTime(60))
      expect(self(result.current.collab.peers).cursor).toEqual({ x: 40, y: 40 })
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the cursor at once when the pointer leaves the map', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('ZZZZZZ', 'host'))
    act(() => result.current.setCursor({ x: 100, y: 200 }))
    act(() => result.current.setCursor(null))
    expect(self(result.current.collab.peers).cursor).toBeUndefined()
    unmount()
  })

  it('leaves no timer running when unmounted with no session ever open', () => {
    vi.useFakeTimers()
    try {
      const { result, unmount } = mount()
      // The first call always writes at once (nothing to throttle against yet); the second
      // lands inside the throttle window and is what schedules the trailing timer — with no
      // session open at all, let alone one for `closeSession` to have torn down.
      act(() => result.current.setCursor({ x: 1, y: 1 }))
      act(() => result.current.setCursor({ x: 2, y: 2 }))
      unmount()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('A stroke in progress', () => {
  it('reaches a peer without touching the route', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('DRAW01', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('DRAW01', 'guest'))

    act(() => host.result.current.setDrawing([{ x: 1, y: 1 }, { x: 2, y: 2 }]))

    await waitFor(() =>
      expect(guest.result.current.collab.peers.some((p) => !p.isSelf && p.drawing?.length === 2)).toBe(true),
    )
    // Ephemeral: nothing was written to the route.
    expect(guest.result.current.route.objects).toHaveLength(0)

    host.unmount()
    guest.unmount()
  })

  it('clears when the gesture ends', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('DRAW02', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('DRAW02', 'guest'))

    act(() => host.result.current.setDrawing([{ x: 1, y: 1 }, { x: 2, y: 2 }]))
    await waitFor(() =>
      expect(guest.result.current.collab.peers.some((p) => !p.isSelf && p.drawing)).toBe(true),
    )

    act(() => host.result.current.setDrawing([]))

    await waitFor(() =>
      expect(guest.result.current.collab.peers.every((p) => !p.drawing?.length)).toBe(true),
    )

    host.unmount()
    guest.unmount()
  })

  it('clears at once when the gesture ends, not after the throttle window', () => {
    // The direct mirror of `setCursor`'s "drops the cursor at once when the pointer leaves the
    // map": a single session, read synchronously, with no `waitFor` to paper over a write that
    // only lands after the throttle's trailing timer fires. `setDrawing([])` has to publish
    // `null` rather than `[]` for this to hold — `[]` is truthy, so a timer already armed by the
    // point just before it would write the empty array right back a moment later, and this
    // assertion would still pass, just fifty milliseconds later than it looks like it does.
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('DRAW04', 'host'))
    act(() => result.current.setDrawing([{ x: 1, y: 1 }, { x: 2, y: 2 }]))
    act(() => result.current.setDrawing([]))
    expect(self(result.current.collab.peers).drawing).toBeUndefined()
    unmount()
  })

  it('holds back a flood of points, then sends the last one', () => {
    // Same mechanism `setCursor`'s "holds back a flood of moves" exercises, for the throttle
    // `setDrawing` keeps of its own.
    vi.useFakeTimers()
    try {
      const { result, unmount } = mount()
      act(() => result.current.joinRoom('DRAW03', 'host'))
      act(() => result.current.setDrawing([{ x: 1, y: 1 }]))
      for (let i = 2; i <= 40; i++) act(() => result.current.setDrawing([{ x: i, y: i }]))

      expect(self(result.current.collab.peers).drawing).toEqual([{ x: 1, y: 1 }])
      act(() => void vi.advanceTimersByTime(60))
      expect(self(result.current.collab.peers).drawing).toEqual([{ x: 40, y: 40 }])
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves no timer running when unmounted with no session ever open', () => {
    vi.useFakeTimers()
    try {
      const { result, unmount } = mount()
      // As with `setCursor`: the first call always writes at once, and the second lands inside
      // the throttle window and schedules the trailing timer — with no session open at all.
      act(() => result.current.setDrawing([{ x: 1, y: 1 }]))
      act(() => result.current.setDrawing([{ x: 2, y: 2 }]))
      unmount()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('roomName', () => {
  it('namespaces the code by dungeon, so one code is two rooms in two dungeons', () => {
    expect(roomName('altar-of-fangs', 'ABCDEF')).not.toBe(roomName('kings-rest', 'ABCDEF'))
  })
})

describe('randomRoomCode', () => {
  it('produces six characters', () => {
    expect(randomRoomCode()).toHaveLength(6)
  })

  it('avoids characters that are ambiguous to read out (I, O, 0, 1)', () => {
    for (let i = 0; i < 200; i++) {
      expect(randomRoomCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    }
  })

  it('does not draw from Math.random, whose stream a page can pin', () => {
    // Pinning `Math.random` is what a caller of a predictable generator would see: with it held
    // still, a code built from it never changes. A code drawn from the platform's CSPRNG does.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    try {
      const codes = new Set(Array.from({ length: 50 }, () => randomRoomCode()))
      expect(codes.size).toBeGreaterThan(1)
    } finally {
      random.mockRestore()
    }
  })

  it('can still reach every character of the alphabet', () => {
    // The regex above passes just as happily on a generator that only ever emits A–Z, which is
    // what folding a byte into the wrong modulus would produce. This is what catches that.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) randomRoomCode().split('').forEach((c) => seen.add(c))
    expect([...alphabet].filter((c) => !seen.has(c))).toEqual([])
  })
})

describe('An idle session pauses itself', () => {
  afterEach(() => {
    setVisibility('visible')
    vi.useRealTimers()
  })

  it('pauses five minutes after the tab is hidden', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE1', 'host'))
    expect(result.current.collab.status).not.toBe('paused')

    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')
    unmount()
  })

  it('does not pause a hidden tab before those five minutes are up', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE2', 'host'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(4 * 60_000))
    expect(result.current.collab.status).not.toBe('paused')
    unmount()
  })

  it('pauses a visible tab nobody has touched for fifteen minutes', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE3', 'host'))
    act(() => void vi.advanceTimersByTime(15 * 60_000))
    expect(result.current.collab.status).toBe('paused')
    unmount()
  })

  it('starts the clock over on any sign of life', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE4', 'host'))
    act(() => void vi.advanceTimersByTime(14 * 60_000))
    act(() => void document.dispatchEvent(new Event('pointermove')))
    act(() => void vi.advanceTimersByTime(14 * 60_000))
    expect(result.current.collab.status).not.toBe('paused')
    unmount()
  })

  it('comes back on request, on a new socket', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE5', 'host'))
    const opened = SilentSocket.instances.length
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')

    act(() => result.current.resumeRoom())
    expect(result.current.collab.status).not.toBe('paused')
    expect(result.current.collab.room).toBe('PAUSE5')
    expect(SilentSocket.instances.length).toBeGreaterThan(opened)
    unmount()
  })

  it('keeps the room and the document, because a pause is not a departure', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE6', 'host'))
    act(() => result.current.actions.setName('Week 12'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.room).toBe('PAUSE6')
    expect(result.current.route.name).toBe('Week 12')
    unmount()
  })

  it('leaves a session that was never opened alone', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(30 * 60_000))
    expect(result.current.collab.status).toBe('off')
    unmount()
  })

  it('does not let a stale update overwrite a settled pause', () => {
    // `provider.disconnect()` sets `wsconnected` false and fires `status` synchronously, before
    // `pauseSession`'s own `setCollab` runs — so that trailing write, not the guard alone, is
    // what usually wins. This drives an `update()` well after the pause has settled, with no
    // corrective write behind it, to prove the guard in `update` is what holds the line.
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE7', 'host'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')

    act(() => result.current.setIdentity('Rwl'))
    expect(result.current.collab.status).toBe('paused')
    unmount()
  })

  it('gives the local route back when leaving a paused guest session', () => {
    // A local route on file before a guest joins someone else's room. Decision 5 promises that a
    // pause does not change what leaving gives back — "a pause is not a departure" — but every
    // other pause test here joins as `'host'`, whose own route is the room.
    vi.useFakeTimers()
    const route = emptyRoute(SLUG, MDT_INDEX)
    route.name = 'My own route'
    localStorage.setItem(legacyKey(SLUG), encodeMdtString(routeToLua(route)))

    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE8', 'guest'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')

    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    unmount()
  })

  it('re-arms its own idle timer on resume, so a second idle stretch pauses again', () => {
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE9', 'host'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')

    act(() => result.current.resumeRoom())
    expect(result.current.collab.status).not.toBe('paused')

    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')
    unmount()
  })

  it('re-announces its own presence on resume, so it is seen at once rather than after the renewal timer', () => {
    // `removeAwarenessStates` only advances a clock for the awareness instance's own id, so
    // every peer that saw this session pause still remembers the exact clock it held when it
    // left. Resending that unchanged state on reconnect would be discarded everywhere as a
    // stale duplicate — `resumeRoom` has to call `setLocalState` again to bump it, the same
    // renewal `Awareness`'s own ~15s interval performs unprompted. There is no clock exposed
    // through `collab`, so this pins the mechanism the way the file already does elsewhere
    // (`destroys the awareness instance…`): spying on the `Awareness` method that is the only
    // thing capable of advancing it.
    vi.useFakeTimers()
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('PAUSE10', 'host'))
    act(() => setVisibility('hidden'))
    act(() => void vi.advanceTimersByTime(5 * 60_000))
    expect(result.current.collab.status).toBe('paused')

    const setLocalStateSpy = vi.spyOn(Awareness.prototype, 'setLocalState')
    act(() => result.current.resumeRoom())
    expect(setLocalStateSpy).toHaveBeenCalled()
    setLocalStateSpy.mockRestore()
    unmount()
  })
})

describe('Objects in the document', () => {
  runBothFixtures('does not touch the document until something is edited', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('DRAWLAZY', 'host'))
    const bare = bareDocInRoom()
    try {
      act(() => void result.current.actions.importRoute(drawnHere))

      // Eleven objects are visible, and none of them is stored: they are still derived from
      // `source`. The hook exposes no `doc`, so a bare one in the room says what it holds.
      expect(result.current.route.objects.length).toBeGreaterThan(0)
      expect(bare.doc.getMap('route').get('source')).toBe(drawnHere)
      expect(bare.adoptedKeys('drawings')).toEqual([])
    } finally {
      bare.close()
      unmount()
    }
  })

  runBothFixtures('adopts the preset’s objects on the first edit, then adds', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const before = result.current.route.objects.length

    act(() =>
      result.current.actions.addObject({
        kind: 'note',
        at: { x: 10, y: 20 },
        sublevel: 1,
        text: 'mine',
      }),
    )

    expect(result.current.route.objects.length).toBe(before + 1)
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'mine')).toBe(true)
  })

  runBothFixtures('keeps provenance through adoption, so an untouched object still exports verbatim', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 2 }, sublevel: 1, text: 'x' }),
    )

    const adopted = result.current.route.objects.filter((o) => o.from != null)
    expect(adopted.length).toBeGreaterThan(0)

    const out = routeToLua(result.current.route)
    const original = asTable(result.current.route.source!.get('objects'))!
    const emitted = [...asTable(out.get('objects'))!.values()]
    for (const o of adopted) {
      expect(emitted).toContain(original.get(o.from!))
    }
  })

  runBothFixtures('removes an object, and the export stops carrying it', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const target = result.current.route.objects.find((o): o is MdtNote => o.kind === 'note')!

    act(() => result.current.actions.removeObject(target.id!))

    expect(result.current.route.objects).not.toContain(target)
    const exported = luaToObjects(routeToLua(result.current.route))
    expect(exported.some((o) => o.kind === 'note' && o.text === target.text)).toBe(false)
  })

  runBothFixtures('replicates an object to a peer', async () => {
    const host = mount()
    act(() => void host.result.current.actions.importRoute(drawnHere))
    act(() => host.result.current.joinRoom('DRAWSYNC', 'host'))

    const guest = mount()
    act(() => guest.result.current.joinRoom('DRAWSYNC', 'guest'))

    act(() =>
      host.result.current.actions.addObject({ kind: 'note', at: { x: 5, y: 5 }, sublevel: 1, text: 'shared' }),
    )

    await waitFor(() =>
      expect(
        guest.result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'shared'),
      ).toBe(true),
    )

    host.unmount()
    guest.unmount()
  })

  it('hands back the id it minted, which names the object that appeared', () => {
    // Every creation gesture needs this: place a note, then open the editor on the note you just
    // placed. Taking the last element of `route.objects` instead would name a peer's object the
    // moment one arrives between the insert and the read.
    const { result } = mount()
    let id = ''
    act(() => {
      id = result.current.actions.addObject({
        kind: 'note',
        at: { x: 6, y: 6 },
        sublevel: 1,
        text: 'just made',
      })
    })

    expect(id).not.toBe('')
    const created = result.current.route.objects.find((o) => o.id === id)
    expect(created).toMatchObject({ kind: 'note', text: 'just made' })
  })

  it('rewrites an object where it stands, keeping its identity', () => {
    const { result } = mount()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 2 }, sublevel: 1, text: 'draft' }),
    )
    const before = result.current.route.objects[0] as MdtNote

    act(() => result.current.actions.updateObject(before.id!, { ...before, text: 'final' }))

    expect(result.current.route.objects).toHaveLength(1)
    const after = result.current.route.objects[0] as MdtNote
    expect(after.text).toBe('final')
    expect(after.id).toBe(before.id)
  })

  runBothFixtures('lets a field the edited object no longer carries disappear', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const imported = result.current.route.objects.find((o): o is MdtNote => o.kind === 'note')!
    expect(imported.from).toBeDefined()

    act(() =>
      result.current.actions.updateObject(imported.id!, {
        kind: 'note',
        at: imported.at,
        sublevel: imported.sublevel,
        text: imported.text,
      }),
    )

    // Writing the incoming fields over the stored ones is not enough on its own: a key the object
    // has stopped carrying must go too, or provenance an edit deliberately dropped would linger and
    // the object would still claim a source entry it no longer comes from.
    expect(objectById(result.current.route, imported.id!)!.from).toBeUndefined()
  })

  /**
   * Two peers editing the same object at the same instant, connected over `BroadcastChannel` the
   * way `'replicates an object to a peer'` connects them. The room code is used by no other
   * `describe` block — see the note on `SilentSocket`.
   *
   * Staging a genuinely simultaneous edit in one tab takes a propagation gap, and this is where
   * that costs something: `lib0`'s broadcast channel hands a published message to every subscriber
   * in the same process **synchronously**, on top of the real `BroadcastChannel` it also posts to.
   * So two edits written back to back — even inside one `act` — are sequential, not simultaneous:
   * the second peer has already applied the first's operation before making its own, and deletes
   * the entry the first inserted. Pausing both sessions unsubscribes them from that channel
   * (`provider.disconnect()` does `disconnectBc()`), and resuming publishes each side's full state
   * to the other, which is what makes the pair concurrent in Y.js's sense.
   */
  it('leaves one object, not two, when two peers edit the same one at once', () => {
    vi.useFakeTimers()
    try {
      const host = mount()
      act(() => host.result.current.joinRoom('UPDDUP', 'host'))
      const guest = mount()
      act(() => guest.result.current.joinRoom('UPDDUP', 'guest'))

      act(() =>
        host.result.current.actions.addObject({
          kind: 'note',
          at: { x: 7, y: 7 },
          sublevel: 1,
          text: 'ours',
        }),
      )
      expect(guest.result.current.route.objects).toHaveLength(1)

      act(() => setVisibility('hidden'))
      act(() => void vi.advanceTimersByTime(5 * 60_000))
      expect(host.result.current.collab.status).toBe('paused')
      expect(guest.result.current.collab.status).toBe('paused')

      const target = host.result.current.route.objects[0] as MdtNote
      act(() => host.result.current.actions.updateObject(target.id!, { ...target, text: 'mine' }))
      act(() => guest.result.current.actions.updateObject(target.id!, { ...target, text: 'theirs' }))

      act(() => host.result.current.resumeRoom())
      act(() => guest.result.current.resumeRoom())

      // Replacing an object by deleting it and reinserting a copy leaves two entries here: both
      // deletes are idempotent and both inserts survive. Worse than a lost edit, because the
      // duplicate carries the same `id` — selection by id becomes ambiguous, and a created object
      // exports twice. Setting the fields on the existing map merges per field instead, and the
      // text the two settle on is Y.js's business, not this test's.
      expect(host.result.current.route.objects).toHaveLength(1)
      expect(guest.result.current.route.objects).toHaveLength(1)

      host.unmount()
      guest.unmount()
    } finally {
      setVisibility('visible')
      vi.useRealTimers()
    }
  })

  runBothFixtures(
    'forgets a previously adopted objects array on re-import, so the new preset’s own objects are not silently rewritten',
    () => {
      const { result } = mount()
      act(() => void result.current.actions.importRoute(drawnHere))
      // Adoption is what makes the stale array able to outlive this import: without an edit,
      // `objects` stays derived and there would be nothing left over to survive re-import at all.
      act(() =>
        result.current.actions.addObject({
          kind: 'note',
          at: { x: 3, y: 3 },
          sublevel: 1,
          text: 'belongs only to the first preset',
        }),
      )

      const replaced = idsOf(result.current.route)
      act(() => void result.current.actions.importRoute(plain))

      // The sharpest form of this assertion: the second preset's own `objects` table must come
      // back byte-identical, the same guard `codec.test.ts` already holds a preset to. Both
      // fixtures' `objects` tables share overlapping integer keys (`1..11` and `1..5`), so if the
      // first import's adopted array survived, an object whose `from` collided with one of this
      // preset's own keys would be claimed and synthesised over that preset's own entry — not
      // merely alongside it, but in its place.
      const out = routeToLua(result.current.route)
      expect(out.get('objects')).toEqual(decodeMdtString(plain).table.get('objects'))

      // And the model itself is back to deriving from the new source: nothing here carries an
      // id forward from the adoption the first import triggered.
      expect(idsOf(result.current.route).filter((id) => replaced.includes(id))).toEqual([])
    },
  )

  runBothFixtures('leaves the objects derived from whatever reset leaves as the source — nothing, since reset clears it', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 4, y: 4 }, sublevel: 1, text: 'adopted' }),
    )
    expect(result.current.route.objects.length).toBeGreaterThan(0)

    act(() => result.current.actions.reset())

    // No source, therefore none: a stale adopted array must not outlive the source it came from.
    expect(result.current.route.objects).toEqual([])
  })
})

/**
 * Until the first edit, an imported object is a reading of `source`. It carries the id the document
 * will store it under, so that this first edit can be about the object itself (#106).
 */
describe('An imported object, as the first thing edited', () => {
  const strokeOf = (route: Route) => route.objects.find((o): o is MdtStroke => o.kind === 'stroke')!
  const noteOf = (route: Route) => route.objects.find((o): o is MdtNote => o.kind === 'note')!
  const by = { x: 3, y: -4 }

  runBothFixtures('goes by one id before and after an edit adopts it, which nothing else has', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const before = result.current.route.objects
    expect(before.length).toBeGreaterThan(0)

    let added = ''
    act(() => void (added = result.current.actions.addObject(aNote('mine'))))

    expect(result.current.route.objects).toEqual([...before, { ...aNote('mine'), id: added }])
    const ids = idsOf(result.current.route)
    expect(ids).not.toContain(undefined)
    expect(new Set(ids).size).toBe(ids.length)
  })

  runBothFixtures.each([
    {
      what: 'moves a stroke',
      pick: strokeOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.moveObject(o.id!, by),
      after: (o: MdtObject) => ({ ...o, points: (o as MdtStroke).points.map((p) => ({ x: p.x + by.x, y: p.y + by.y })) }),
    },
    {
      what: 'recolours a stroke',
      pick: strokeOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.updateObject(o.id!, { ...(o as MdtStroke), color: '4ade80' }),
      after: (o: MdtObject) => ({ ...o, color: '4ade80' }),
    },
    {
      what: 'removes a stroke',
      pick: strokeOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.removeObject(o.id!),
      after: () => null,
    },
    {
      what: 'moves a note',
      pick: noteOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.moveObject(o.id!, by),
      after: (o: MdtObject) => ({ ...o, at: { x: (o as MdtNote).at.x + by.x, y: (o as MdtNote).at.y + by.y } }),
    },
    {
      what: 'rewrites a note',
      pick: noteOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.updateObject(o.id!, { ...(o as MdtNote), text: 'rewritten' }),
      after: (o: MdtObject) => ({ ...o, text: 'rewritten' }),
    },
    {
      what: 'removes a note',
      pick: noteOf,
      edit: (actions: RouteActions, o: MdtObject) => actions.removeObject(o.id!),
      after: () => null,
    },
  ])('$what and touches no other, and one undo takes it back', ({ pick, edit, after }) => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const before = result.current.route
    const target = pick(before)

    act(() => edit(result.current.actions, target))

    expect(result.current.route.objects).toEqual(
      before.objects.map((o) => (o === target ? after(o) : o)).filter((o) => o !== null),
    )
    // Every other entry leaves as the very table MDT wrote.
    const entries = asTable(before.source!.get('objects'))!
    const exported = [...asTable(routeToLua(result.current.route).get('objects'))!.values()]
    for (const o of before.objects) if (o !== target) expect(exported).toContain(entries.get(o.from!))
    expect(exported).not.toContain(entries.get(target.from!))

    act(() => result.current.actions.undo())

    expect(result.current.route.objects).toEqual(before.objects)
    expect(encodeMdtString(routeToLua(result.current.route))).toBe(encodeMdtString(routeToLua(before)))
    expect(result.current.canUndo).toBe(false)
  })

  runBothFixtures('is moved in a route found again after a reload', () => {
    const first = mount()
    act(() => void first.result.current.actions.importRoute(drawnHere))
    first.unmount()
    const { result } = mount()
    const note = noteOf(result.current.route)

    act(() => result.current.actions.moveObject(note.id!, by))

    expect(objectById(result.current.route, note.id!)).toEqual({ ...note, at: { x: note.at.x + by.x, y: note.at.y + by.y } })
  })

  runBothFixtures('keeps its id when two peers make the first edit at once', () => {
    // Each adopts the preset, and Y.js keeps one of the two arrays, with one of the two edits. The ids
    // both peers read before it must still name the objects, so that each can act again.
    let stroke!: MdtStroke
    let note!: MdtNote
    let before: MdtObject[] = []
    const recolour = (actions: RouteActions) => actions.updateObject(stroke.id!, { ...stroke, color: '4ade80' })
    editAtOnce(
      'FIRSTBOTH',
      (actions) => void actions.importRoute(drawnHere),
      (actions, route) => {
        before = route.objects
        stroke = strokeOf(route)
        recolour(actions)
      },
      (actions, route) => {
        note = noteOf(route)
        actions.removeObject(note.id!)
      },
      (host, guest) => {
        expect(host.objects).toEqual(
          before.filter((o) => o.id !== note.id).map((o) => (o.id === stroke.id ? { ...o, color: '4ade80' } : o)),
        )
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest, converged) => {
        // One edit of the two is lost, as decision 1 of the object editing design records.
        expect(converged.guest.objects).toEqual(converged.host.objects)
        expect([before.length - 1, before.length]).toContain(converged.host.objects.length)
        recolour(host)
        guest.removeObject(note.id!)
      },
    )
  })

  runBothFixtures.each([
    ['another preset', () => plain],
    ['the same string again', () => drawnHere],
  ])('names nothing once %s is imported, and an action on its id writes nothing', (_, next) => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const replaced = result.current.route
    act(() => void result.current.actions.importRoute(next()))
    const imported = result.current.route.objects
    expect(imported.length).toBeGreaterThan(0)
    expect(idsOf(result.current.route).filter((id) => idsOf(replaced).includes(id))).toEqual([])

    // Every change to the document saves the route, an adoption that shows nothing included.
    const save = vi.spyOn(Storage.prototype, 'setItem')
    try {
      const stale = noteOf(replaced)
      act(() => result.current.actions.moveObject(stale.id!, by))
      act(() => result.current.actions.updateObject(stale.id!, { ...stale, text: 'too late' }))
      act(() => result.current.actions.removeObject(stale.id!))
      expect(save).not.toHaveBeenCalled()
    } finally {
      save.mockRestore()
    }
    expect(result.current.route.objects).toEqual(imported)
    expect(result.current.canUndo).toBe(false)
  })
})

describe('Moving an object', () => {
  it('moves a stroke’s points, and nothing else', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 3, y: -4 }))
    expect(objectById(result.current.route, id)).toEqual({
      ...aLine(),
      id,
      points: [
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ],
    })
  })

  it('moves a note’s position, and nothing else', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aNote())))
    act(() => result.current.actions.moveObject(id, { x: -5, y: 10 }))
    expect(objectById(result.current.route, id)).toEqual({ ...aNote(), id, at: { x: 0, y: 16 } })
  })

  it('takes a move back in one undo, and puts it back in one redo', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 3, y: -4 }))
    act(() => result.current.actions.undo())
    expect((objectById(result.current.route, id) as MdtStroke).points).toEqual(aLine().points)
    act(() => result.current.actions.redo())
    expect((objectById(result.current.route, id) as MdtStroke).points).toEqual([
      { x: 13, y: 16 },
      { x: 33, y: 36 },
    ])
  })

  it('writes nothing for a move that went nowhere', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.moveObject(id, { x: 0, y: 0 }))
    // One undo reaches the add: the move left no step of its own.
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toEqual([])
  })

  it('does nothing for an object that is not there', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(aLine()))
    const before = result.current.route.objects
    act(() => result.current.actions.moveObject('nobody:0', { x: 1, y: 1 }))
    expect(result.current.route.objects).toEqual(before)
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toEqual([])
  })

  runBothFixtures('exports a moved preset stroke where the move put it', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const stroke = result.current.route.objects.find((o): o is MdtStroke => o.kind === 'stroke' && !o.isArrow)!
    // Whole MDT units, so the reread lands on the moved points to six places.
    act(() => result.current.actions.moveObject(stroke.id!, toPixels(10, -5)))

    const out = routeToLua(result.current.route)
    const original = asTable(result.current.route.source!.get('objects'))!
    expect([...asTable(out.get('objects'))!.values()]).not.toContain(original.get(stroke.from!))
    const moved = (objectById(result.current.route, stroke.id!) as MdtStroke).points
    const reread = luaToObjects(out).find(
      (o): o is MdtStroke => o.kind === 'stroke' && Math.abs(o.points[0].x - moved[0].x) < 1e-6,
    )!
    reread.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(moved[i].x, 6)
      expect(p.y).toBeCloseTo(moved[i].y, 6)
    })
  })

  it('moves an object for a peer in the session', async () => {
    let id = ''
    const { host, guest } = await twoPeers('MOVESYNC', (actions) => void (id = actions.addObject(aLine())))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(1))

    act(() => host.result.current.actions.moveObject(id, { x: 3, y: -4 }))

    await waitFor(() =>
      expect((objectById(guest.result.current.route, id) as MdtStroke).points).toEqual([
        { x: 13, y: 16 },
        { x: 33, y: 36 },
      ]),
    )
    host.unmount()
    guest.unmount()
  })

  it('leaves a peer’s later move alone when I undo mine', async () => {
    // The guest draws the line, so the host's stack holds the host's move and nothing else.
    const { host, guest } = await twoPeers('MOVEOVER', () => {})
    let id = ''
    act(() => void (id = guest.result.current.actions.addObject(aLine())))
    await waitFor(() => expect(host.result.current.route.objects).toHaveLength(1))
    const pointsOf = (route: Route) => (objectById(route, id) as MdtStroke).points

    act(() => host.result.current.actions.moveObject(id, { x: 100, y: 0 }))
    await waitFor(() => expect(pointsOf(guest.result.current.route)[0]).toEqual({ x: 110, y: 20 }))
    act(() => guest.result.current.actions.moveObject(id, { x: 0, y: 50 }))
    const theirs = [
      { x: 110, y: 70 },
      { x: 130, y: 90 },
    ]
    await waitFor(() => expect(pointsOf(host.result.current.route)).toEqual(theirs))

    act(() => host.result.current.actions.undo())

    expect(pointsOf(host.result.current.route)).toEqual(theirs)
    // The undo popped my step and changed nothing, so it fired no event: the button must still know.
    expect(host.result.current.canUndo).toBe(false)
    await waitFor(() => expect(pointsOf(guest.result.current.route)).toEqual(theirs))
    host.unmount()
    guest.unmount()
  })
})

describe('Clearing every object', () => {
  /** What the route shows, one word per object, in no particular order. */
  const shown = (route: Route) =>
    route.objects.map((o) => (o.kind === 'note' ? o.text : `stroke ${o.color}`)).sort()
  const theirLine = (): MdtStroke => ({ ...aLine(), color: '4ade80' })

  it('deletes every object, and one undo brings them all back', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(aNote('mine')))
    act(() => void result.current.actions.addObject(aLine()))
    act(() => result.current.actions.clearObjects())
    expect(result.current.route.objects).toEqual([])
    act(() => result.current.actions.undo())
    expect(shown(result.current.route)).toEqual(['mine', 'stroke ff365c'])
  })

  it('writes nothing on a route with no object', () => {
    const { result } = mount()
    // Every change to the document saves the route, so a spy on the save sees a write that undo
    // cannot: an adoption of nothing leaves no undo step behind.
    const save = vi.spyOn(Storage.prototype, 'setItem')
    try {
      act(() => result.current.actions.clearObjects())
      expect(save).not.toHaveBeenCalled()
    } finally {
      save.mockRestore()
    }
    expect(result.current.canUndo).toBe(false)
  })

  runBothFixtures('takes an imported route’s drawings out of its export', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    act(() => result.current.actions.clearObjects())
    expect(result.current.route.objects).toEqual([])
    expect(luaToObjects(routeToLua(result.current.route))).toEqual([])
  })

  runBothFixtures('brings an imported route back as it was, export and all, in one undo', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const exported = encodeMdtString(routeToLua(result.current.route))
    act(() => result.current.actions.clearObjects())
    act(() => result.current.actions.undo())
    expect(encodeMdtString(routeToLua(result.current.route))).toBe(exported)
  })

  runBothFixtures('keeps a preset entry it cannot read', () => {
    // MDT writes `shown: false` for a stroke its author undid; we skip it, so we do not delete it.
    const table = decodeMdtString(drawnHere).table
    const raw = asTable(table.get('objects'))!
    const hiddenKey = [...raw.keys()].find((k): k is number => typeof k === 'number')!
    asTable(asTable(raw.get(hiddenKey))!.get('d'))!.set(4, false)
    const { result } = mount()
    act(() => void result.current.actions.importRoute(encodeMdtString(table)))

    act(() => result.current.actions.clearObjects())

    const objects = asTable(routeToLua(result.current.route).get('objects'))!
    expect(objects.size).toBe(1)
    expect(asTable(asTable(objects.get(1))!.get('d'))!.get(4)).toBe(false)
  })

  it('clears for a peer in the session', async () => {
    const { host, guest } = await twoPeers('CLEARSYNC', (actions) => {
      actions.addObject(aNote('mine'))
      actions.addObject(aLine())
    })
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(2))
    act(() => host.result.current.actions.clearObjects())
    await waitFor(() => expect(guest.result.current.route.objects).toEqual([]))
    host.unmount()
    guest.unmount()
  })

  it('keeps a stroke a peer drew while I cleared, through my undo', () => {
    editAtOnce(
      'CLEARBOTH',
      (actions) => void actions.addObject(aNote('mine')),
      (actions) => actions.clearObjects(),
      (actions) => void actions.addObject(theirLine()),
      (host, guest) => {
        expect(shown(host)).toEqual(['mine', 'stroke 4ade80'])
        expect(shown(guest)).toEqual(['mine', 'stroke 4ade80'])
      },
      (host) => host.undo(),
    )
  })

  it('keeps a stroke a peer drew while I cleared, through my undo and my redo', () => {
    editAtOnce(
      'CLEARREDO',
      (actions) => void actions.addObject(aNote('mine')),
      (actions) => actions.clearObjects(),
      (actions) => void actions.addObject(theirLine()),
      (host, guest) => {
        expect(shown(host)).toEqual(['stroke 4ade80'])
        expect(shown(guest)).toEqual(['stroke 4ade80'])
      },
      (host) => {
        host.undo()
        host.redo()
      },
    )
  })

  it('keeps a stroke a peer drew after I cleared, through my undo and my redo', async () => {
    const { host, guest } = await twoPeers('CLEARAFTER', (actions) => void actions.addObject(aNote('mine')))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(1))
    act(() => host.result.current.actions.clearObjects())
    await waitFor(() => expect(guest.result.current.route.objects).toEqual([]))
    act(() => void guest.result.current.actions.addObject(theirLine()))
    await waitFor(() => expect(host.result.current.route.objects).toHaveLength(1))

    act(() => host.result.current.actions.undo())
    await waitFor(() => expect(shown(guest.result.current.route)).toEqual(['mine', 'stroke 4ade80']))
    act(() => host.result.current.actions.redo())
    await waitFor(() => expect(shown(guest.result.current.route)).toEqual(['stroke 4ade80']))
    expect(shown(host.result.current.route)).toEqual(['stroke 4ade80'])
    host.unmount()
    guest.unmount()
  })
})

describe('Raid markers in the document', () => {
  const ref = packA[0]
  const key = cloneKey(ref.enemyIdx, ref.cloneIdx)
  const other = packB[0]
  const otherKey = cloneKey(other.enemyIdx, other.cloneIdx)

  it('starts with no marker', () => {
    const { result } = mount()
    expect(result.current.route.markers).toEqual({})
  })

  it('sets a marker on one clone', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    expect(result.current.route.markers).toEqual({ [key]: 8 })
  })

  it('changes a marker, and takes it off with null', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(ref, 2))
    expect(result.current.route.markers).toEqual({ [key]: 2 })
    act(() => result.current.actions.setMarker(ref, null))
    expect(result.current.route.markers).toEqual({})
  })

  it('clears every marker', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(other, 1))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.route.markers).toEqual({})
  })

  it('writes nothing for an edit that changes nothing', () => {
    // No adoption, and no undo step that would take back nothing.
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, null))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.canUndo).toBe(false)
  })

  it('leaves one undo step when the same marker is set twice', () => {
    // The second edit changes nothing, so it writes nothing: one undo takes the marker off.
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })

  it('saves a marker with the route, and finds it on the next mount', () => {
    const first = mount()
    act(() => first.result.current.actions.setMarker(ref, 4))
    first.unmount()
    const second = mount()
    expect(second.result.current.route.markers).toEqual({ [key]: 4 })
  })

  it('forgets every marker on reset', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 4))
    act(() => result.current.actions.reset())
    expect(result.current.route.markers).toEqual({})
  })

  it('replicates a marker to a peer', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('MARKSYNC', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('MARKSYNC', 'guest'))

    act(() => host.result.current.actions.setMarker(ref, 3))
    act(() => host.result.current.actions.setMarker(other, 6))

    await waitFor(() => expect(guest.result.current.route.markers).toEqual({ [key]: 3, [otherKey]: 6 }))

    host.unmount()
    guest.unmount()
  })

  runMarked('shows an imported route’s markers before anything is edited', () => {
    // What the hook shows of an untouched import, here and below: it reads its markers from `source`
    // and exports `source`'s own table, the first edit keeps them, and undoing it gives them back.
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    expect(result.current.route.markers).toEqual(luaToMarkers(decodeMdtString(marked).table))
  })

  runMarked('exports the markers of an untouched import as the very table it was handed', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    const source = result.current.route.source!
    const out = asTable(routeToLua(result.current.route).get('value'))!
    expect(out.get('enemyAssignments')).toBe(asTable(source.get('value'))!.get('enemyAssignments'))
  })

  runMarked('keeps the imported markers when the first edit adopts them', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    const { ref: fresh, key: freshKey } = unmarkedRef()
    act(() => result.current.actions.setMarker(fresh, 5))
    expect(result.current.route.markers).toEqual({ ...markedRoute!.markers, [freshKey]: 5 })
  })

  runMarked('forgets adopted markers on re-import, so the preset’s own come back', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    act(() => result.current.actions.setMarker(unmarkedRef().ref, 5))
    act(() => void result.current.actions.importRoute(marked))
    expect(result.current.route.markers).toEqual(markedRoute!.markers)
  })

  runMarked('keeps what Clear all never read, through to the copied string', () => {
    // The real export, plus two entries `luaToMarkers` cannot read: a value outside 1–8 on enemy 11,
    // and a key that is no index. Re-encoded by the repository's own codec.
    const table = decodeMdtString(marked).table
    const assignments = asTable(asTable(table.get('value'))!.get('enemyAssignments'))!
    assignments.set(11, new Map(asTable(assignments.get(11))!).set(99, 9))
    assignments.set('note', 'kept')

    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(encodeMdtString(table)))
    expect(result.current.route.markers).toEqual(markedRoute!.markers)
    act(() => result.current.actions.clearMarkers())
    expect(result.current.route.markers).toEqual({})

    // What *Copy MDT string* hands MDT, read back.
    const copied = decodeMdtString(encodeMdtString(routeToLua(result.current.route))).table
    const out = asTable(asTable(copied.get('value'))!.get('enemyAssignments'))!
    expect(out.get(11)).toEqual(new Map([[99, 9]]))
    // Emptied by MDT's *None* before the export: an empty table we did not make stays.
    expect(out.get(15)).toEqual(new Map())
    expect(out.get('note')).toBe('kept')
    // Every marker they held was read, and taken off: nothing is left to keep them.
    expect(out.has(12)).toBe(false)
    expect(out.has(17)).toBe(false)
  })
})

/**
 * A peer's first object or marker edit adopts its key while another peer imports (#102). The
 * import's delete reaches only what the importer has seen, so it leaves the container that the
 * first edit creates at the same moment.
 */
describe('An import racing a peer’s first edit', () => {
  const [a, b, c] = [packA[0], packB[0], packC[0]]
  const [keyA, keyB, keyC] = [a, b, c].map((ref) => cloneKey(ref.enemyIdx, ref.cloneIdx))

  /** A genuine MDT string for this dungeon carrying `markers`, as `mdtString` carries pulls. */
  const marking = (name: string, markers: Route['markers']) =>
    encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), markers }))
  const before = marking('Before', { [keyA]: 4 })
  const after = marking('After', { [keyB]: 2 })

  /** What `plain` carries, and a route's objects compared with it: the document adds ids to them. */
  const plainObjects = () => luaToObjects(decodeMdtString(plain).table)
  const withoutIds = (objects: readonly MdtObject[]) => objects.map((o) => ({ ...o, id: undefined }))

  runBothFixtures('shows and exports the imported preset’s objects', () => {
    editAtOnce(
      'RACEOBJ',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(withoutIds(route.objects)).toEqual(withoutIds(plainObjects()))
          expect(routeToLua(route).get('objects')).toEqual(decodeMdtString(plain).table.get('objects'))
        }
        expect(idsOf(guest)).toEqual(idsOf(host))
      },
    )
  })

  it('shows and exports the imported preset’s markers', () => {
    const assignments = (table: LuaTable) => asTable(table.get('value'))!.get('enemyAssignments')
    editAtOnce(
      'RACEMARK',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(route.markers).toEqual({ [keyB]: 2 })
          expect(assignments(routeToLua(route))).toEqual(assignments(decodeMdtString(after).table))
        }
      },
    )
  })

  it('drops the racing edit even when the same preset is imported again', () => {
    editAtOnce(
      'RACESAME',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(before),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyA]: 4 })
        expect(guest.markers).toEqual(host.markers)
      },
    )
  })

  it('drops the racing edit when the same peer imported the replaced preset', () => {
    // A tag of the client id alone would be the host's for both of its imports, so the guest's
    // marker, read from the first, would be taken for one read from the second.
    editAtOnce(
      'RACEOWN',
      (actions) => void actions.importRoute(before),
      (actions) => void actions.importRoute(after),
      (actions) => actions.setMarker(c, 7),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyB]: 2 })
        expect(guest.markers).toEqual(host.markers)
      },
    )
  })

  it.each([
    ['an import', 'RACEFORGETIMP', (actions: RouteActions): void => void actions.importRoute(after)],
    ['a reset', 'RACEFORGETRES', (actions: RouteActions): void => actions.reset()],
  ] as const)('leaves no adopted container in the room after %s', (_, room, replace) => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom(room, 'host'))
    const bare = bareDocInRoom()
    try {
      act(() => void result.current.actions.addObject(aNote()))
      act(() => result.current.actions.setMarker(c, 7))
      act(() => void result.current.actions.ensureUid())
      // Asserted first: a document that never heard of the edits would pass the checks below.
      expect(bare.adoptedKeys('drawings')).toHaveLength(1)
      expect(bare.adoptedKeys('markers')).toHaveLength(1)
      expect(bare.adoptedKeys('uid')).toHaveLength(1)

      act(() => replace(result.current.actions))
      expect(bare.adoptedKeys('drawings')).toEqual([])
      expect(bare.adoptedKeys('markers')).toEqual([])
      expect(bare.adoptedKeys('uid')).toEqual([])
    } finally {
      bare.close()
      unmount()
    }
  })

  runDrawn('keeps the preset’s drawings when a tab of a version that hides none stores them', async () => {
    const { result, unmount } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    const before = result.current.route.objects
    expect(before.length).toBeGreaterThan(0)
    act(() => result.current.joinRoom('OLDERTAB', 'host'))
    const bare = bareDocInRoom()
    try {
      const root = bare.doc.getMap<unknown>('route')
      await waitFor(() => expect(root.get('source')).toBeTruthy())

      // What such a tab leaves on its first object edit: every object, and no field that shows it.
      const { client, clock } = root._map.get('source')!.id
      const stored = new Y.Array<Y.Map<unknown>>()
      root.set(`objects@${client}:${clock}`, stored)
      stored.push(before.map((object, i) => new Y.Map(Object.entries({ ...object, id: `older-${i}` }))))
      // Sent after the objects, so reading it here says they have arrived.
      root.set('name', 'From the other tab')
      await waitFor(() => expect(result.current.route.name).toBe('From the other tab'))

      expect(result.current.route.objects).toEqual(before)
    } finally {
      bare.close()
      unmount()
    }
  })

  runBothFixtures('leaves nothing of an imported route when the racing peer resets it', () => {
    editAtOnce(
      'RACERESET',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => {
        actions.addObject(aNote('on the replaced route'))
        actions.setMarker(c, 7)
      },
      (actions) => actions.reset(),
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(route.objects).toEqual([])
          expect(route.markers).toEqual({})
        }
      },
    )
  })

  runBothFixtures('applies the next object edits to the imported preset, on both peers', () => {
    editAtOnce(
      'RACEOBJNEXT',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        const expected = [...plainObjects(), aNote('host'), aNote('guest')]
        expect(withoutIds(host.objects)).toEqual(withoutIds(expected))
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest) => {
        host.addObject(aNote('host'))
        guest.addObject(aNote('guest'))
      },
    )
  })

  it('applies the next marker edits to the imported preset, on both peers', () => {
    editAtOnce(
      'RACEMARKNEXT',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyA]: 1, [keyB]: 2, [keyC]: 3 })
        expect(guest.markers).toEqual(host.markers)
      },
      (host, guest) => {
        host.setMarker(a, 1)
        guest.setMarker(c, 3)
      },
    )
  })

  runBothFixtures('undoes the next object edit alone', () => {
    // The host's edit adopts the new preset, and the guest's lands in what it adopted: an undo that
    // took the adoption back would take the guest's note with it.
    editAtOnce(
      'RACEOBJUNDO',
      (actions) => void actions.importRoute(drawnHere),
      (actions) => void actions.addObject(aNote('on the replaced route')),
      (actions) => void actions.importRoute(plain),
      (host, guest) => {
        expect(withoutIds(host.objects)).toEqual(withoutIds([...plainObjects(), aNote('guest')]))
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest) => {
        host.addObject(aNote('host'))
        guest.addObject(aNote('guest'))
        host.undo()
      },
    )
  })

  it('undoes the next marker edit alone', () => {
    editAtOnce(
      'RACEMARKUNDO',
      (actions) => void actions.importRoute(before),
      (actions) => actions.setMarker(c, 7),
      (actions) => void actions.importRoute(after),
      (host, guest) => {
        expect(host.markers).toEqual({ [keyB]: 2, [keyC]: 3 })
        expect(guest.markers).toEqual(host.markers)
      },
      (host, guest) => {
        host.setMarker(a, 1)
        guest.setMarker(c, 3)
        host.undo()
      },
    )
  })

  it.each([
    ['importer', 'higher'],
    ['importer', 'lower'],
    ['resetter', 'higher'],
    ['resetter', 'lower'],
  ] as const)('keeps what the %s marked since, when the racing peer’s client id is %s', (who, order) => {
    // Y.js settles two concurrent sets of one key by client id, so each order is its own case. The
    // resetter's route was never imported: its `source` is absent until the reset.
    const importing = who === 'importer'
    const edit = (actions: RouteActions) => actions.setMarker(c, 7)
    const replaceThenEdit = (actions: RouteActions) => {
      if (importing) actions.importRoute(after)
      else actions.reset()
      actions.setMarker(a, 1)
    }
    const hostEdits = (ids: PeerIds) => ids.host > ids.guest === (order === 'higher')
    editAtOnce(
      `RACEKEEP${who}${order}`,
      (actions) => {
        if (importing) actions.importRoute(before)
      },
      (actions, _route, ids) => (hostEdits(ids) ? edit : replaceThenEdit)(actions),
      (actions, _route, ids) => (hostEdits(ids) ? replaceThenEdit : edit)(actions),
      (host, guest) => {
        expect(host.markers).toEqual(importing ? { [keyA]: 1, [keyB]: 2 } : { [keyA]: 1 })
        expect(guest.markers).toEqual(host.markers)
      },
    )
  })
})

/**
 * Two peers on a route nobody has written yet. Were either to create the list of pulls, it would
 * compete with the one the other sets, and Y.js settles two concurrent sets of one key by client id:
 * hence a case for each order. Every document starts from the same list instead.
 */
describe('A first pull racing another peer', () => {
  /** Each pull's clones, in order: what a route holds, whatever colours it shows. */
  const clonesOf = (route: Route) => route.pulls.map((pull) => keysOf(pull.clones))
  const imported = mdtString(
    [
      { color: nextColor(0), clones: packA },
      { color: nextColor(1), clones: packB },
    ],
    'Imported',
  )
  const orders = ['higher', 'lower'] as const
  /** Every clone a route holds, whichever pull holds it. */
  const held = (route: Route) => keysOf(route.pulls.flatMap((pull) => pull.clones))

  /**
   * What every document starts from, byte for byte. A page left open across a deploy meets a newer
   * build, and their first pulls merge only if both started from this: do not update it to match the
   * code.
   */
  const start = new Uint8Array([1, 1, 0, 0, 39, 1, 5, 114, 111, 117, 116, 101, 5, 112, 117, 108, 108, 115, 0, 0])

  /**
   * `editAtOnce`, with `racing` made by the peer whose client id is `order` than the other's, and
   * `replacing` by the other.
   */
  const raceInOrder = (
    room: string,
    order: (typeof orders)[number],
    setUp: (actions: RouteActions) => void,
    racing: (actions: RouteActions) => void,
    replacing: (actions: RouteActions) => void,
    check: (host: Route, guest: Route) => void,
  ) => {
    const hostRaces = (ids: PeerIds) => ids.host > ids.guest === (order === 'higher')
    editAtOnce(
      room + order,
      setUp,
      (actions, _route, ids) => (hostRaces(ids) ? racing : replacing)(actions),
      (actions, _route, ids) => (hostRaces(ids) ? replacing : racing)(actions),
      check,
    )
  }

  it.each(orders)('leaves the imported pulls, when the racing peer’s client id is %s', (order) => {
    raceInOrder(
      'RACEPULLIMP',
      order,
      () => {},
      (actions) => actions.toggleClones(0, packC),
      (actions) => void actions.importRoute(imported),
      (host, guest) => {
        expect(clonesOf(host)).toEqual([keysOf(packA), keysOf(packB)])
        expect(host.name).toBe('Imported')
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })

  it.each(orders)('leaves nothing after a reset, when the racing peer’s client id is %s', (order) => {
    raceInOrder(
      'RACEPULLRES',
      order,
      () => {},
      (actions) => actions.toggleClones(0, packC),
      (actions) => actions.reset(),
      (host, guest) => {
        expect(clonesOf(host)).toEqual([[]])
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })

  it.each([
    ['an import', 'higher', 'RACEEDITIMP'],
    ['an import', 'lower', 'RACEEDITIMP'],
    ['a reset', 'higher', 'RACEEDITRES'],
    ['a reset', 'lower', 'RACEEDITRES'],
  ] as const)('lets %s win over an edit of a written route, when the racing peer’s client id is %s', (what, order, room) => {
    raceInOrder(
      room,
      order,
      (actions) => actions.toggleClones(0, packA),
      (actions) => actions.toggleClones(0, packC),
      (actions) => {
        if (what === 'an import') actions.importRoute(imported)
        else actions.reset()
      },
      (host, guest) => {
        expect(clonesOf(host)).toEqual(what === 'an import' ? [keysOf(packA), keysOf(packB)] : [[]])
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })

  it('keeps both of two first pulls made at once', () => {
    editAtOnce(
      'RACEPULLTWO',
      () => {},
      (actions) => actions.toggleClones(0, packA),
      (actions) => actions.toggleClones(0, packB),
      (host, guest) => {
        expect(held(host)).toEqual(keysOf([...packA, ...packB]))
        expect(guest.pulls).toEqual(host.pulls)
      },
    )
  })

  it('starts an unwritten route from the same bytes in every build', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('RACEPULLSTART', 'host'))
    const bare = bareDocInRoom()
    try {
      expect(Y.encodeStateAsUpdate(bare.doc)).toEqual(start)
    } finally {
      bare.close()
      unmount()
    }
  })

  it('writes nothing to the host’s storage when a guest joins an unwritten route', () => {
    const host = mount()
    act(() => host.result.current.joinRoom('RACEPULLIDLE', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('RACEPULLIDLE', 'guest'))
    expect(readRouteString(SLUG, host.result.current.routeList.current)).toBeNull()

    // The two had met, or the check above would have passed for nothing.
    act(() => host.result.current.actions.toggleClones(0, packA))
    expect(held(guest.result.current.route)).toEqual(keysOf(packA))
    expect(readRouteString(SLUG, host.result.current.routeList.current)).not.toBeNull()
    host.unmount()
    guest.unmount()
  })

  it('keeps the first pull of a peer whose page runs another build', () => {
    const doc = new Y.Doc()
    Y.applyUpdate(doc, start)
    const pull = new Y.Map<unknown>()
    pull.set('color', nextColor(0))
    pull.set('clones', Y.Array.from(keysOf(packB)))
    const pulls = () => doc.getMap('route').get('pulls') as Y.Array<Y.Map<unknown>>
    pulls().push([pull])

    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('RACEPULLBUILD', 'host'))
    let other: ReturnType<typeof bareDocInRoom> | undefined
    act(() => {
      other = bareDocInRoom(doc)
    })
    try {
      const both = keysOf([...packA, ...packB])
      expect(held(result.current.route)).toEqual(both)
      const heldByOther = pulls().map((p) => (p.get('clones') as Y.Array<string>).toArray())
      expect(heldByOther.flat().sort()).toEqual(both)
    } finally {
      other?.close()
      unmount()
    }
  })

  it.each([
    ['imported', 'higher'],
    ['imported', 'lower'],
    ['hand-built', 'higher'],
    ['hand-built', 'lower'],
  ] as const)('keeps the room’s %s route from a guest who edits before it arrives, its client id %s', (kind, order) => {
    vi.useFakeTimers()
    const idOf = (peer: ReturnType<typeof mount>) => self(peer.result.current.collab.peers).clientId
    /**
     * A host holding the imported route, and a guest its room has not answered yet: the host is
     * paused, so nothing reaches the guest until it resumes. Each attempt has a room of its own, since
     * a provider outlives its session on the channel: see `SilentSocket`.
     */
    const meet = (attempt: number) => {
      const room = `RACEPULLJOIN${kind}${order}${attempt}`
      // A stored route opens as an imported one does, so each host starts on a dungeon never opened.
      localStorage.clear()
      const host = mount()
      act(() => {
        if (kind === 'imported') host.result.current.actions.importRoute(imported)
        else host.result.current.actions.toggleClones(0, packA)
      })
      act(() => host.result.current.joinRoom(room, 'host'))
      const hostId = idOf(host)
      act(() => setVisibility('hidden'))
      act(() => void vi.advanceTimersByTime(5 * 60_000))
      expect(host.result.current.collab.status).toBe('paused')
      act(() => setVisibility('visible'))
      const guest = mount()
      act(() => guest.result.current.joinRoom(room, 'guest'))
      return { host, guest, inOrder: idOf(guest) > hostId === (order === 'higher') }
    }
    const leave = ({ host, guest }: ReturnType<typeof meet>) => {
      host.unmount()
      guest.unmount()
    }

    // Each document draws its client id at random, so pairs are drawn until one is in order.
    let attempt = 0
    let pair = meet(attempt)
    try {
      while (!pair.inOrder) {
        leave(pair)
        pair = meet(++attempt)
      }
      const { host, guest } = pair
      expect(clonesOf(guest.result.current.route)).toEqual([[]])
      act(() => guest.result.current.actions.toggleClones(0, packC))
      act(() => host.result.current.resumeRoom())

      // A route built by hand keeps the guest's pack, as it would any other: which pull holds it is
      // not at stake here. An imported route replaces the empty one the guest was editing, edit
      // included.
      const expected = keysOf(kind === 'imported' ? [...packA, ...packB] : [...packA, ...packC])
      // The host's browser saves what the room holds over the host's own route.
      const saved = readRouteString(SLUG, host.result.current.routeList.current)!
      expect(held(luaToRoute(decodeMdtString(saved).table))).toEqual(expected)
      expect(held(host.result.current.route)).toEqual(expected)
      expect(guest.result.current.route.pulls).toEqual(host.result.current.route.pulls)
    } finally {
      leave(pair)
      setVisibility('visible')
      vi.useRealTimers()
    }
  })
})

describe('Undoing my own object edits', () => {
  it('takes back the object I just added', () => {
    const { result } = mount()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'oops' }),
    )
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.actions.undo())

    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'oops')).toBe(false)
  })

  runBothFixtures('undoing the very first edit takes back the edit and keeps the adoption', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('UNDOFIRST', 'host'))
    const bare = bareDocInRoom()
    try {
      act(() => void result.current.actions.importRoute(drawnHere))
      const derived = result.current.route.objects
      const exported = encodeMdtString(routeToLua(result.current.route))

      act(() =>
        result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'x' }),
      )
      act(() => result.current.actions.undo())

      // What is drawn, ids included, and what *Copy MDT string* hands MDT are the import's own again.
      expect(result.current.route.objects).toEqual(derived)
      expect(encodeMdtString(routeToLua(result.current.route))).toBe(exported)
      // The adoption stays, so that a peer's object added inside it since would stay too (#97).
      expect(bare.adoptedKeys('drawings')).toHaveLength(1)
    } finally {
      bare.close()
      unmount()
    }
  })

  it('redoes what it undid', () => {
    const { result } = mount()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 2, y: 2 }, sublevel: 1, text: 'back' }),
    )
    act(() => result.current.actions.undo())
    act(() => result.current.actions.redo())
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'back')).toBe(true)
  })

  it('does not undo a pull change, which carries no origin', () => {
    const { result } = mount()
    act(() => result.current.actions.addPull())
    const pulls = result.current.route.pulls.length
    // Nothing of ours has happened, so there is nothing to undo…
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.actions.undo())
    // …and calling it anyway leaves the pulls alone.
    expect(result.current.route.pulls.length).toBe(pulls)
  })

  /**
   * Two peers, connected the way `'replicates an object to a peer'` above connects them: two
   * mounted hooks joining the same room code over `BroadcastChannel`, no relay involved. The
   * room code is not reused by any other `describe` block in this file — see the note on
   * `SilentSocket` about a stale peer bleeding across blocks that share one.
   */
  it('does not undo a peer’s object', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('UNDOSYNC', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('UNDOSYNC', 'guest'))

    act(() =>
      guest.result.current.actions.addObject({ kind: 'note', at: { x: 3, y: 3 }, sublevel: 1, text: 'theirs' }),
    )
    await waitFor(() =>
      expect(host.result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'theirs')).toBe(
        true,
      ),
    )

    // The guarantee here is not computed anywhere in this file: `y-websocket` applies a remote
    // update — over the socket, and over `BroadcastChannel` as it does here — as
    // `Y.applyUpdate(doc, update, provider)`, so its transaction origin is the `WebsocketProvider`
    // instance itself, never `OBJECT_EDIT`. Exclusion is by identity mismatch against our string
    // origin, not by anything this hook decides. This assertion is the one with content: without
    // it, the `undo()` call below would run against an empty stack, and "the peer's object
    // survived" would pass whether or not the manager excludes peers at all. It goes red the
    // moment `trackedOrigins` is widened to also catch the provider — e.g.
    // `new Set([OBJECT_EDIT, WebsocketProvider])`, which `Y.UndoManager` matches against a
    // transaction's origin by constructor as well as by identity — a realistic mistake for
    // someone later trying to make undo cover something new.
    expect(host.result.current.canUndo).toBe(false)

    act(() => host.result.current.actions.undo())

    // Stated for completeness, at no extra cost: undoing on an empty stack is a no-op, so the
    // peer's object is still there either way.
    expect(host.result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'theirs')).toBe(
      true,
    )

    host.unmount()
    guest.unmount()
  })

  /**
   * The host's first object edit adopts the `objects` key, and the guest's object then lands inside
   * the adopted array. Undoing the host's edit takes back that edit alone. Taking the key with it
   * would take the guest's object too, on both peers, and the guest could not redo what was never on
   * their stack (#97). Connected as `'does not undo a peer’s object'` is, under a room code of its
   * own.
   */
  it('leaves a peer’s later object in place when undoing the edit that adopted the key', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('UNDOADOPT', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('UNDOADOPT', 'guest'))
    const texts = (route: Route) => route.objects.map((o) => (o as MdtNote).text)

    act(() =>
      void host.result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'mine' }),
    )
    await waitFor(() => expect(texts(guest.result.current.route)).toEqual(['mine']))
    act(() =>
      void guest.result.current.actions.addObject({ kind: 'note', at: { x: 2, y: 2 }, sublevel: 1, text: 'theirs' }),
    )
    await waitFor(() => expect(texts(host.result.current.route)).toEqual(['mine', 'theirs']))

    act(() => host.result.current.actions.undo())

    expect(texts(host.result.current.route)).toEqual(['theirs'])
    await waitFor(() => expect(texts(guest.result.current.route)).toEqual(['theirs']))

    host.unmount()
    guest.unmount()
  })

  it('treats each object edit as its own undo step, not merged with the next', () => {
    // `Y.UndoManager` merges same-origin transactions that land within `captureTimeout` (500ms by
    // default) into a single undo step — right for a text editor's keystrokes, wrong for a
    // drawing tool where plan 2 wires undo straight to toolbar clicks and drawing gestures: an
    // add immediately followed by a move both land inside that window, and one undo press would
    // then take back both instead of just the last gesture. `captureTimeout: 0` turns that
    // merging off, so two edits made back-to-back still undo one at a time.
    const { result } = mount()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'first' }),
    )
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 2, y: 2 }, sublevel: 1, text: 'second' }),
    )

    act(() => result.current.actions.undo())
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'first')).toBe(true)
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'second')).toBe(false)

    act(() => result.current.actions.undo())
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'first')).toBe(false)
  })

  runBothFixtures(
    'forgets what it could redo when a different route is imported, so redo cannot resurrect the previous preset’s objects',
    () => {
      const { result } = mount()
      act(() => void result.current.actions.importRoute(drawnHere))
      act(() =>
        result.current.actions.addObject({
          kind: 'note',
          at: { x: 3, y: 3 },
          sublevel: 1,
          text: 'belongs only to the first preset',
        }),
      )
      act(() => result.current.actions.undo())

      act(() => void result.current.actions.importRoute(plain))

      // The direct statement of the fix: an edit made against a route that has since been
      // replaced has nothing left to mean, so there is nothing to put back.
      expect(result.current.canRedo).toBe(false)

      act(() => result.current.actions.redo())

      // And the sharp form: redoing must not re-create the `objects` key with the *first*
      // preset's contents under the second preset's `source`. If it does, `objectsToLua` lets
      // those stale `from` values claim this preset's own entries and synthesise over them,
      // while every unclaimed entry is omitted as a deletion — the same byte-identical guard
      // `'forgets a previously adopted objects array on re-import'` holds, now against redo.
      const out = routeToLua(result.current.route)
      expect(out.get('objects')).toEqual(decodeMdtString(plain).table.get('objects'))
    },
  )

  runBothFixtures('forgets what it could redo on reset too, for the same reason', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(drawnHere))
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 3, y: 3 }, sublevel: 1, text: 'gone' }),
    )
    act(() => result.current.actions.undo())

    act(() => result.current.actions.reset())

    expect(result.current.canRedo).toBe(false)
    act(() => result.current.actions.redo())
    // `reset` leaves no source, so there is nothing objects could be derived from — and redo must
    // not put back an array adopted from the preset reset just discarded.
    expect(result.current.route.objects).toEqual([])
  })

  it('removes an object again when its removal is undone and redone, as often as asked', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aNote())))
    act(() => result.current.actions.removeObject(id))
    for (let i = 0; i < 2; i++) {
      act(() => result.current.actions.undo())
      expect(result.current.route.objects).toEqual([{ ...aNote(), id }])
      act(() => result.current.actions.redo())
      expect(result.current.route.objects).toEqual([])
    }
  })

  it('takes back an addition after its removal was undone, and puts both back in order', () => {
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aNote())))
    act(() => result.current.actions.removeObject(id))
    const shown = () => result.current.route.objects.length
    act(() => result.current.actions.undo())
    expect(shown()).toBe(1)
    act(() => result.current.actions.undo())
    expect(shown()).toBe(0)
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.actions.redo())
    expect(result.current.route.objects).toEqual([{ ...aNote(), id }])
    act(() => result.current.actions.redo())
    expect(shown()).toBe(0)
    expect(result.current.canRedo).toBe(false)
  })

  it('writes nothing to an object already removed', () => {
    // An editor open on an object a peer removes can still send a keystroke or a drag for it.
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aNote())))
    act(() => result.current.actions.removeObject(id))
    act(() => result.current.actions.updateObject(id, { ...aNote('too late'), id }))
    act(() => result.current.actions.moveObject(id, { x: 3, y: -4 }))
    act(() => result.current.actions.removeObject(id))
    // One undo, so none of the three left a step of its own.
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toEqual([{ ...aNote(), id }])
  })
})

describe('Undoing an edit a peer made at the same instant', () => {
  /** Every object still drawable: a stroke with its points, a note with its place and its text. */
  const whole = (route: Route) =>
    route.objects.every((o) =>
      o.kind === 'stroke'
        ? Array.isArray(o.points) && o.points.length >= 2
        : o.kind === 'note' && o.at != null && typeof o.text === 'string',
    )
  const firstStroke = (route: Route) => route.objects.find((o): o is MdtStroke => o.kind === 'stroke')!
  const firstNote = (route: Route) => route.objects.find((o): o is MdtNote => o.kind === 'note')!

  runBothFixtures('keeps a stroke drawable when whoever won two moves at once undoes', () => {
    const hostBy = { x: 100, y: 0 }
    const guestBy = { x: 0, y: 100 }
    let original: MdtStroke | undefined
    let kept: MdtStroke['points'] = []
    editAtOnce(
      'MOVEBOTH',
      adoptDrawn,
      (actions, route) => {
        original = firstStroke(route)
        actions.moveObject(original.id!, hostBy)
      },
      (actions, route) => actions.moveObject(firstStroke(route).id!, guestBy),
      (host, guest) => {
        expect(whole(host)).toBe(true)
        expect(whole(guest)).toBe(true)
        expect((objectById(host, original!.id!) as MdtStroke).points).toEqual(kept)
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest, converged) => {
        // Y.js picks the winner by client id, which is random: read it off the merged document.
        const merged = (objectById(converged.host, original!.id!) as MdtStroke).points
        const hostWon = merged[0].x === original!.points[0].x + hostBy.x
        kept = merged
        ;(hostWon ? host : guest).undo()
      },
    )
  })

  runBothFixtures('keeps a note readable when whoever won two edits at once undoes', () => {
    let id = ''
    let kept = ''
    editAtOnce(
      'NOTEBOTH',
      adoptDrawn,
      (actions, route) => {
        const note = firstNote(route)
        id = note.id!
        actions.updateObject(id, { ...note, text: 'mine' })
      },
      (actions, route) => {
        const note = firstNote(route)
        actions.updateObject(note.id!, { ...note, text: 'theirs' })
      },
      (host, guest) => {
        expect(whole(host)).toBe(true)
        expect(whole(guest)).toBe(true)
        expect((objectById(host, id) as MdtNote).text).toBe(kept)
        expect(guest.objects).toEqual(host.objects)
      },
      (host, guest, converged) => {
        kept = (objectById(converged.host, id) as MdtNote).text
        ;(kept === 'mine' ? host : guest).undo()
      },
    )
  })

  runBothFixtures('keeps a peer’s colour change made while I moved the stroke', () => {
    // For two concurrent sets of one key, Y.js puts the item of the higher client id to the right
    // (`yjs/src/structs/Item.js:466-470`), and the rightmost item is the key's value (`:508-511`).
    // The peer with the higher id therefore wins every field both wrote. Making it the mover means a
    // move that wrote the whole object would overwrite the colour every time, where a move that writes
    // `points` alone leaves it be.
    const by = { x: 50, y: 0 }
    let id = ''
    let original: MdtStroke['points'] = []
    const move = (actions: RouteActions, route: Route) => {
      const stroke = firstStroke(route)
      id = stroke.id!
      original = stroke.points
      actions.moveObject(id, by)
    }
    const recolour = (actions: RouteActions, route: Route) => {
      const stroke = firstStroke(route)
      actions.updateObject(stroke.id!, { ...stroke, color: '4ade80' })
    }
    editAtOnce(
      'MOVECOLR',
      adoptDrawn,
      (actions, route, ids) => (ids.host > ids.guest ? move : recolour)(actions, route),
      (actions, route, ids) => (ids.host > ids.guest ? recolour : move)(actions, route),
      (host, guest) => {
        const stroke = objectById(host, id) as MdtStroke
        // The mover won the draw: if Y.js's rule ever changes, this fails rather than pass emptily.
        expect(stroke.points).toEqual(original.map((p) => ({ x: p.x + by.x, y: p.y + by.y })))
        expect(stroke.color).toBe('4ade80')
        expect(guest.objects).toEqual(host.objects)
      },
    )
  })

  it.each([
    {
      what: 'a peer’s move of a note',
      room: 'BACKMOVENOTE',
      object: aNote(),
      edit: (actions: RouteActions, object: MdtObject) => actions.moveObject(object.id!, { x: 3, y: -4 }),
      expected: { ...aNote(), at: { x: 8, y: 2 } },
    },
    {
      what: 'a peer’s move of a stroke',
      room: 'BACKMOVELINE',
      object: aLine(),
      edit: (actions: RouteActions, object: MdtObject) => actions.moveObject(object.id!, { x: 3, y: -4 }),
      expected: {
        ...aLine(),
        points: [
          { x: 13, y: 16 },
          { x: 33, y: 36 },
        ],
      },
    },
    {
      what: 'a peer’s new text',
      room: 'BACKTEXT',
      object: aNote(),
      edit: (actions: RouteActions, object: MdtObject) =>
        actions.updateObject(object.id!, { ...(object as MdtNote), text: 'theirs' }),
      expected: aNote('theirs'),
    },
    {
      what: 'a peer’s new colour',
      room: 'BACKCOLOUR',
      object: aLine(),
      edit: (actions: RouteActions, object: MdtObject) =>
        actions.updateObject(object.id!, { ...(object as MdtStroke), color: '4ade80' }),
      expected: { ...aLine(), color: '4ade80' },
    },
  ])('brings a removed object back whole, with $what', ({ room, object, edit, expected }) => {
    let id = ''
    editAtOnce(
      room,
      (actions) => void (id = actions.addObject(object)),
      (actions) => actions.removeObject(id),
      (actions, route) => edit(actions, route.objects[0]),
      (host, guest) => {
        expect(host.objects).toEqual([{ ...expected, id }])
        expect(guest.objects).toEqual(host.objects)
        expect(luaToObjects(routeToLua(host))).toHaveLength(1)
      },
      (host, _guest, converged) => {
        // The removal stands until it is undone, whatever the peer did to the object.
        expect(converged.host.objects).toEqual([])
        expect(converged.guest.objects).toEqual([])
        host.undo()
      },
    )
  })

  it('brings every cleared object back whole, the one a peer moved meanwhile included', () => {
    let moved = ''
    let left = ''
    editAtOnce(
      'BACKCLEAR',
      (actions) => {
        moved = actions.addObject(aNote())
        left = actions.addObject(aLine())
      },
      (actions) => actions.clearObjects(),
      (actions) => actions.moveObject(moved, { x: 3, y: -4 }),
      (host, guest) => {
        expect(host.objects).toEqual([
          { ...aNote(), at: { x: 8, y: 2 }, id: moved },
          { ...aLine(), id: left },
        ])
        expect(guest.objects).toEqual(host.objects)
      },
      (host) => host.undo(),
    )
  })

  it('brings an object I added back whole on redo, with the move a peer made while I undid it', () => {
    let id = ''
    editAtOnce(
      'BACKREDO',
      (actions) => void (id = actions.addObject(aNote())),
      (actions) => actions.undo(),
      (actions) => actions.moveObject(id, { x: 3, y: -4 }),
      (host, guest) => {
        expect(host.objects).toEqual([{ ...aNote(), at: { x: 8, y: 2 }, id }])
        expect(guest.objects).toEqual(host.objects)
      },
      (host) => host.redo(),
    )
  })

  it('goes on saving the route after bringing back an object a peer moved meanwhile', () => {
    let id = ''
    editAtOnce(
      'BACKSAVE',
      (actions) => void (id = actions.addObject(aNote())),
      (actions) => actions.removeObject(id),
      (actions) => actions.moveObject(id, { x: 3, y: -4 }),
      () => {
        // The host's own route: a guest saves nothing. A save that fails says nothing either, so only
        // what storage holds tells the two apart.
        const saved = luaToRoute(decodeMdtString(readRouteString(SLUG, loadRoutes(SLUG).current)!).table)
        expect(saved.name).toBe('Named after the undo')
        expect(saved.objects.map((o) => (o as MdtNote).text)).toEqual(['here'])
      },
      (host) => {
        host.undo()
        host.setName('Named after the undo')
      },
    )
  })

  runBothFixtures('brings an object back once when two peers remove it at once and both undo', () => {
    let id = ''
    let shown = 0
    editAtOnce(
      'BACKONCE',
      adoptDrawn,
      (actions, route) => {
        shown = route.objects.length
        id = firstStroke(route).id!
        actions.removeObject(id)
      },
      (actions, route) => actions.removeObject(firstStroke(route).id!),
      (host, guest) => {
        expect(host.objects.filter((o) => o.id === id)).toHaveLength(1)
        expect(host.objects).toHaveLength(shown)
        expect(guest.objects).toEqual(host.objects)
        // Two copies of an imported object claim one entry of the preset between them.
        expect(asTable(routeToLua(host).get('objects'))!.size).toBe(shown)
      },
      (host, guest) => {
        host.undo()
        guest.undo()
      },
    )
  })

  it('brings an object back once when two peers each remove it and undo that at once', () => {
    let id = ''
    const removeAndUndo = (actions: RouteActions) => {
      actions.removeObject(id)
      actions.undo()
    }
    editAtOnce(
      'BACKTWICE',
      (actions) => void (id = actions.addObject(aNote())),
      removeAndUndo,
      removeAndUndo,
      (host, guest) => {
        expect(host.objects).toEqual([{ ...aNote(), id }])
        expect(guest.objects).toEqual(host.objects)
      },
    )
  })

  it.each(['host', 'guest'] as const)(
    'brings an object two peers removed at once back when the %s alone undoes, and nothing else changes',
    (who) => {
      let ids: string[] = []
      editAtOnce(
        `BACKONE${who.toUpperCase()}`,
        // The host's: had its undo found nothing to take back, it would go on to its earlier edit and
        // take one of these off.
        (actions) => void (ids = [actions.addObject(aNote('earlier')), actions.addObject(aNote())]),
        (actions) => actions.removeObject(ids[1]),
        (actions) => actions.removeObject(ids[1]),
        (host, guest) => {
          expect(host.objects.map((o) => o.id)).toEqual(ids)
          expect(guest.objects).toEqual(host.objects)
        },
        (host, guest) => ({ host, guest })[who].undo(),
      )
    },
  )

  it('still takes back, in one undo, a key an edit added to an object', () => {
    // The filter's first line lets undo delete a key that overwrote nothing. Undoing the add would
    // hide the whole object, which says nothing of that: this edit has to be the one undone.
    const { result } = mount()
    let id = ''
    act(() => void (id = result.current.actions.addObject(aLine())))
    act(() => result.current.actions.updateObject(id, { ...aLine(), id, from: 7 }))
    expect(objectById(result.current.route, id)).toHaveProperty('from', 7)

    act(() => result.current.actions.undo())

    const object = objectById(result.current.route, id)
    expect(object).not.toHaveProperty('from')
    expect(object).toEqual({ ...aLine(), id })
  })

  it('still takes back, in one undo, a marker set again after None', () => {
    // The filter is scoped to objects: applied to every key, it would keep this marker, whose key
    // had a value before None deleted it.
    const ref = packA[0]
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(ref, null))
    act(() => result.current.actions.setMarker(ref, 3))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
  })
})

describe('Undoing my own marker edits', () => {
  const ref = packA[0]
  const key = cloneKey(ref.enemyIdx, ref.cloneIdx)
  const other = packB[0]
  const otherKey = cloneKey(other.enemyIdx, other.cloneIdx)

  it('takes back a marker I set, and redoes it', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
    act(() => result.current.actions.redo())
    expect(result.current.route.markers).toEqual({ [key]: 8 })
  })

  it('brings back every marker Clear all removed', () => {
    const { result } = mount()
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.setMarker(other, 1))
    act(() => result.current.actions.clearMarkers())
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({ [key]: 8, [otherKey]: 1 })
  })

  it('keeps objects and markers on one stack, in the order they were made', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'first' }))
    act(() => result.current.actions.setMarker(ref, 8))
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual({})
    expect(result.current.route.objects).toHaveLength(1)
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toHaveLength(0)
  })

  runMarked('undoing the first marker edit gives back the imported markers, and their export', () => {
    const { result } = mountMarked()
    act(() => void result.current.actions.importRoute(marked))
    const exported = encodeMdtString(routeToLua(result.current.route))
    act(() => result.current.actions.clearMarkers())
    expect(result.current.route.markers).toEqual({})
    act(() => result.current.actions.undo())
    expect(result.current.route.markers).toEqual(markedRoute!.markers)
    // The undo puts back the adopted markers it cleared rather than the reading of `source` it
    // started from, so *Copy MDT string* is what proves they are the same.
    expect(encodeMdtString(routeToLua(result.current.route))).toBe(exported)
  })

  /** Two peers over `BroadcastChannel`, as `'does not undo a peer’s object'` connects them. */
  it('does not undo a peer’s marker', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('MARKUNDO', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('MARKUNDO', 'guest'))

    act(() => guest.result.current.actions.setMarker(ref, 7))
    await waitFor(() => expect(host.result.current.route.markers).toEqual({ [key]: 7 }))

    // The peer's edit arrives with the provider as its origin, never `MARKER_EDIT`.
    expect(host.result.current.canUndo).toBe(false)

    host.unmount()
    guest.unmount()
  })

  /** `'leaves a peer’s later object in place…'`, for the `markers` key (#97). */
  it('leaves a peer’s later marker in place when undoing the edit that adopted the key', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('MARKADOPT', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('MARKADOPT', 'guest'))

    act(() => host.result.current.actions.setMarker(ref, 8))
    await waitFor(() => expect(guest.result.current.route.markers).toEqual({ [key]: 8 }))
    act(() => guest.result.current.actions.setMarker(other, 3))
    await waitFor(() => expect(host.result.current.route.markers).toEqual({ [key]: 8, [otherKey]: 3 }))

    act(() => host.result.current.actions.undo())

    expect(host.result.current.route.markers).toEqual({ [otherKey]: 3 })
    await waitFor(() => expect(guest.result.current.route.markers).toEqual({ [otherKey]: 3 }))

    host.unmount()
    guest.unmount()
  })
})

describe('Undoing under the StrictMode the app actually mounts in', () => {
  /**
   * `main.tsx` wraps the whole tree in `<StrictMode>`, and in development React runs every
   * effect setup, cleanup, setup again on the first mount to surface exactly this class of bug.
   * The ordinary `mount()` above does not, which is why the suite stayed green while undo was
   * dead in `npm run dev`.
   */
  const mountStrict = () =>
    renderHook(() => useRouteDoc(SLUG, MDT_INDEX), { wrapper: StrictMode })

  it('still records an edit after the double mount has run its cleanup', () => {
    const { result } = mountStrict()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'oops' }),
    )
    expect(result.current.canUndo).toBe(true)
  })

  it('takes the edit back when undo is called', () => {
    const { result } = mountStrict()
    act(() =>
      result.current.actions.addObject({ kind: 'note', at: { x: 2, y: 2 }, sublevel: 1, text: 'gone' }),
    )
    act(() => result.current.actions.undo())
    expect(result.current.route.objects.some((o) => o.kind === 'note' && o.text === 'gone')).toBe(false)
  })
})

describe('Key level', () => {
  /** A real MDT string for this dungeon, carrying `difficulty` when given one. */
  const withDifficulty = (difficulty?: number) =>
    encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, 'Levelled'), difficulty }))
  const exportedDifficulty = (route: Route) => decodeMdtString(encodeMdtString(routeToLua(route))).table.get('difficulty')

  it('reads an imported route’s difficulty', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(result.current.route.difficulty).toBe(17)
  })

  it('leaves a fresh route without one, and exports none', () => {
    const { result } = mount()
    expect(result.current.route.difficulty).toBeUndefined()
    expect(exportedDifficulty(result.current.route)).toBeUndefined()
  })

  it('exports an untouched import’s difficulty unchanged', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(exportedDifficulty(result.current.route)).toBe(17)
  })

  it('exports the level set here', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    act(() => result.current.actions.setDifficulty(12))
    expect(result.current.route.difficulty).toBe(12)
    expect(exportedDifficulty(result.current.route)).toBe(12)
  })

  it('lets a new import replace the level set here', () => {
    const { result } = mount()
    act(() => result.current.actions.setDifficulty(12))
    act(() => void result.current.actions.importRoute(withDifficulty(17)))
    expect(result.current.route.difficulty).toBe(17)
    act(() => result.current.actions.setDifficulty(12))
    act(() => void result.current.actions.importRoute(withDifficulty()))
    expect(result.current.route.difficulty).toBeUndefined()
  })

  it('drops the level on reset', () => {
    const { result } = mount()
    act(() => result.current.actions.setDifficulty(12))
    act(() => result.current.actions.reset())
    expect(result.current.route.difficulty).toBeUndefined()
  })

  it('leaves the level outside undo, like the name', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject({ kind: 'note', at: { x: 1, y: 1 }, sublevel: 1, text: 'kept' }))
    act(() => result.current.actions.setDifficulty(12))
    // Undo takes back the note, the last edit it tracks, and leaves the level picked after it.
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toHaveLength(0)
    expect(result.current.route.difficulty).toBe(12)
  })

  it('keeps the level across a reload', () => {
    const first = mount()
    act(() => first.result.current.actions.setDifficulty(14))
    first.unmount()
    const { result } = mount()
    expect(result.current.route.difficulty).toBe(14)
  })

  it('shares the level with the session', async () => {
    const host = mount()
    act(() => host.result.current.joinRoom('LEVEL1', 'host'))
    const guest = mount()
    act(() => guest.result.current.joinRoom('LEVEL1', 'guest'))
    act(() => host.result.current.actions.setDifficulty(16))
    await waitFor(() => expect(guest.result.current.route.difficulty).toBe(16))

    host.unmount()
    guest.unmount()
  })
})

describe('The uid of an exported route', () => {
  const MDT_UID = /^[a-zA-Z0-9()]{11}$/
  type Hook = ReturnType<typeof mount>['result']
  /** A real MDT string for this dungeon, carrying `uid` when given one. */
  const named = (name: string, uid?: string) =>
    encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), uid }))
  /** Asks for the route's uid, as the route panel does before it writes a string. */
  const ask = (hook: Hook): string | undefined => {
    let uid: string | undefined
    act(() => {
      uid = hook.current.actions.ensureUid()
    })
    return uid
  }
  const exportedUid = (route: Route) => decodeMdtString(encodeMdtString(routeToLua(route))).table.get('uid')
  const storedUid = (hook: Hook) => routeInfo(readRouteString(SLUG, hook.current.routeList.current)!)?.uid

  it('is absent until an export asks for it', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    expect(result.current.route.uid).toBeUndefined()
    expect(storedUid(result)).toBeUndefined()
  })

  it('is drawn as MDT draws one, and leaves in the string', () => {
    const { result } = mount()
    const uid = ask(result)
    expect(uid).toMatch(MDT_UID)
    expect(result.current.route.uid).toBe(uid)
    expect(exportedUid(result.current.route)).toBe(uid)
  })

  it('stays the same at the next export, once the route has changed', () => {
    const { result } = mount()
    const uid = ask(result)
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.actions.setName('Changed'))
    expect(ask(result)).toBe(uid)
    expect(storedUid(result)).toBe(uid)
  })

  it('is found again after a reload', () => {
    const first = mount()
    const uid = ask(first.result)
    first.unmount()
    const { result } = mount()
    expect(result.current.route.uid).toBe(uid)
    expect(ask(result)).toBe(uid)
  })

  it('is the imported one when the route came with one', () => {
    const { result } = mount()
    act(() => void result.current.actions.importRoute(named('From MDT', 'Abc(1)Def2G')))
    expect(result.current.route.uid).toBe('Abc(1)Def2G')
    expect(ask(result)).toBe('Abc(1)Def2G')
  })

  it('writes nothing for a route that has one, imported or given here', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('UIDQUIET', 'host'))
    // Counted first: a listener that heard nothing would pass the checks below.
    expect(updatesDuring(() => ask(result))).toBe(1)
    expect(updatesDuring(() => ask(result))).toBe(0)
    act(() => void result.current.actions.importRoute(named('From MDT', 'U')))
    expect(updatesDuring(() => ask(result))).toBe(0)
    unmount()
  })

  it('is replaced by an import’s own, and dropped by an import without one', () => {
    const { result } = mount()
    ask(result)
    act(() => void result.current.actions.importRoute(named('From MDT', 'U')))
    expect(exportedUid(result.current.route)).toBe('U')
    ask(result)
    act(() => void result.current.actions.importRoute(named('From nowhere')))
    expect(result.current.route.uid).toBeUndefined()
    expect(storedUid(result)).toBeUndefined()
  })

  it('is dropped on reset', () => {
    const { result } = mount()
    const uid = ask(result)
    act(() => result.current.actions.reset())
    expect(result.current.route.uid).toBeUndefined()
    expect(ask(result)).not.toBe(uid)
  })

  it('stays on the original of a duplicate, which has none', () => {
    const { result } = mount()
    const uid = ask(result)
    const original = result.current.routeList.current
    act(() => void result.current.listActions.duplicate())
    expect(result.current.route.uid).toBeUndefined()
    expect(storedUid(result)).toBeUndefined()
    expect(routeInfo(readRouteString(SLUG, original)!)?.uid).toBe(uid)
  })

  it('is outside undo, like the name', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(aNote()))
    const uid = ask(result)
    act(() => result.current.actions.undo())
    expect(result.current.route.objects).toHaveLength(0)
    expect(result.current.route.uid).toBe(uid)
  })

  it('is the room’s: a guest’s export gives it, and the host saves it and exports it', async () => {
    const { host, guest } = await twoPeers('UIDGUEST', (actions) => actions.toggleClones(0, packA))
    const uid = ask(guest.result)
    await waitFor(() => expect(host.result.current.route.uid).toBe(uid))
    expect(storedUid(host.result)).toBe(uid)
    expect(ask(host.result)).toBe(uid)
    host.unmount()
    guest.unmount()
  })

  it('is not given by a guest alone in the room, whatever they drew, synced or not', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('UIDALONE', 'guest'))
    act(() => result.current.actions.toggleClones(0, packB))
    expect(ask(result)).toBeUndefined()

    // A relay stores nothing: it answers for a room nobody else is in, and the guest is then synced.
    const socket = SilentSocket.instances.at(-1)!
    act(() => {
      socket.readyState = SilentSocket.OPEN
      socket.onopen?.()
    })
    act(() => socket.onmessage?.({ data: relaySyncStep2() }))
    expect(result.current.collab.synced).toBe(true)
    expect(ask(result)).toBeUndefined()
    expect(exportedUid(result.current.route)).toBeUndefined()
    unmount()
  })

  it('stays the one the route left under, when a guest exported before hearing of the route', () => {
    vi.useFakeTimers()
    const host = mount()
    const guest = mount()
    try {
      // Built here and never reloaded, the host's route has no `source`: the guest's document, which has
      // none either, would write its uid under the same key.
      act(() => host.result.current.actions.toggleClones(0, packA))
      const uid = ask(host.result)
      act(() => host.result.current.joinRoom('UIDEARLY', 'host'))
      act(() => setVisibility('hidden'))
      act(() => void vi.advanceTimersByTime(5 * 60_000))
      expect(host.result.current.collab.status).toBe('paused')
      act(() => setVisibility('visible'))

      act(() => guest.result.current.joinRoom('UIDEARLY', 'guest'))
      act(() => guest.result.current.actions.toggleClones(0, packB))
      expect(ask(guest.result)).toBeUndefined()

      act(() => host.result.current.resumeRoom())
      expect(firstPullKeys(guest.result.current.route)).toEqual(firstPullKeys(host.result.current.route))
      expect([ask(host.result), ask(guest.result), storedUid(host.result)]).toEqual([uid, uid, uid])
    } finally {
      host.unmount()
      guest.unmount()
      setVisibility('visible')
      vi.useRealTimers()
    }
  })

  it('is given by a guest who holds nothing but a drawing of the room’s', async () => {
    const { host, guest } = await twoPeers('UIDDRAWN', (actions) => void actions.addObject(aNote()))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(1))
    expect(ask(guest.result)).toMatch(MDT_UID)
    host.unmount()
    guest.unmount()
  })

  it('is given by a guest who drew the whole route in a room whose host is there', async () => {
    const host = mount()
    const guest = mount()
    // Named, as the panel asks before joining: peers see a participant from its first change of presence.
    act(() => host.result.current.setIdentity('Planner'))
    act(() => guest.result.current.setIdentity('Guest'))
    act(() => host.result.current.joinRoom('UIDBLANK', 'host'))
    act(() => guest.result.current.joinRoom('UIDBLANK', 'guest'))
    const socket = SilentSocket.instances.at(-1)!
    act(() => {
      socket.readyState = SilentSocket.OPEN
      socket.onopen?.()
    })
    act(() => socket.onmessage?.({ data: relaySyncStep2() }))
    await waitFor(() => expect(guest.result.current.collab.peers).toHaveLength(2))
    act(() => guest.result.current.actions.toggleClones(0, packA))
    const uid = ask(guest.result)
    expect(uid).toMatch(MDT_UID)
    await waitFor(() => expect(host.result.current.route.uid).toBe(uid))
    host.unmount()
    guest.unmount()
  })

  it('settles on one when two peers export the route for the first time at once', () => {
    editAtOnce(
      'UIDTWICE',
      (actions) => actions.toggleClones(0, packA),
      (actions) => void actions.ensureUid(),
      (actions) => void actions.ensureUid(),
      (host, guest) => {
        expect(host.uid).toMatch(MDT_UID)
        expect(guest.uid).toBe(host.uid)
      },
    )
  })

  it.each([
    ['an import with its own', 'UIDRACEOWN', (a: RouteActions): void => void a.importRoute(named('After', 'U')), 'U'],
    ['an import without one', 'UIDRACENONE', (a: RouteActions): void => void a.importRoute(named('After')), undefined],
    ['a reset', 'UIDRACERESET', (a: RouteActions): void => a.reset(), undefined],
  ] as const)('never passes from an exported route to %s made at the same moment', (_, room, replace, uid) => {
    editAtOnce(
      room,
      (actions) => void actions.importRoute(named('Before')),
      (actions) => void actions.ensureUid(),
      replace,
      (host, guest) => {
        for (const route of [host, guest]) {
          expect(route.name).not.toBe('Before')
          expect(exportedUid(route)).toBe(uid)
        }
      },
    )
  })

  it('goes with the first copy a guest keeps of the room’s route, and not with a second', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('UIDKEEP', 'guest'))
    act(() => void result.current.actions.importRoute(named('The room’s', 'U')))
    act(() => void result.current.listActions.keepCopy())
    act(() => void result.current.listActions.keepCopy())
    const [, first, second] = result.current.routeList.entries
    expect(routeInfo(readRouteString(SLUG, first.id)!)).toEqual({ name: 'The room’s', uid: 'U' })
    expect(routeInfo(readRouteString(SLUG, second.id)!)).toEqual({ name: 'The room’s 2' })
    unmount()
  })
})

describe('The route list', () => {
  const namesOf = (hook: ReturnType<typeof useRouteDoc>) => hook.routeList.entries.map((e) => e.name)
  const note: MdtNote = { kind: 'note', at: { x: 10, y: 10 }, sublevel: 1, text: 'here' }

  it('creates an empty route under a free name and opens it', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    let opened: Route | undefined
    act(() => {
      opened = result.current.listActions.create()
    })
    expect(opened!.name).toBe('New route 2')
    expect(result.current.route.name).toBe('New route 2')
    expect(result.current.route.pulls[0].clones).toEqual([])
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(result.current.routeList.current).toBe(result.current.routeList.entries[1].id)
  })

  it('keeps the route it leaves, though nothing was drawn on it', () => {
    const first = mount()
    act(() => void first.result.current.listActions.create())
    first.unmount()

    const { result } = mount()
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(result.current.route.name).toBe('New route 2')
  })

  it('duplicates the route on screen under a free name, and opens the copy', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Week 5'))
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.duplicate())
    expect(result.current.route.name).toBe('Week 5 2')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    expect(namesOf(result.current)).toEqual(['Week 5', 'Week 5 2'])
  })

  it('leaves the uid out of a copy, as MDT does, and keeps it on the original', () => {
    const { result } = mount()
    const fromMdt = encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, 'From MDT'), uid: 'Abc(1)Def2G' }))
    act(() => void result.current.listActions.add(fromMdt))
    act(() => void result.current.listActions.duplicate())
    const [, original, copy] = result.current.routeList.entries
    const uidOf = (id: string) => decodeMdtString(readRouteString(SLUG, id)!).table.get('uid')
    expect(uidOf(original.id)).toBe('Abc(1)Def2G')
    expect(uidOf(copy.id)).toBeUndefined()
  })

  it('switches between routes, each keeping its own pulls', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.create())
    act(() => result.current.actions.toggleClones(0, packB))
    const [first, second] = result.current.routeList.entries
    act(() => void result.current.listActions.open(first.id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    act(() => void result.current.listActions.open(second.id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
  })

  it('gives each route its own undo history', () => {
    const { result } = mount()
    act(() => void result.current.actions.addObject(note))
    expect(result.current.canUndo).toBe(true)
    act(() => void result.current.listActions.create())
    expect(result.current.canUndo).toBe(false)
  })

  it('deletes the current route and opens the one above it, as MDT does', () => {
    const { result } = mount()
    act(() => void result.current.listActions.create())
    act(() => void result.current.listActions.create())
    const [, second, third] = result.current.routeList.entries
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.current).toBe(second.id)
    expect(namesOf(result.current)).toEqual(['New route', 'New route 2'])
    expect(readRouteString(SLUG, third.id)).toBeNull()
  })

  it('opens the next route when the first one is deleted', () => {
    const { result } = mount()
    act(() => void result.current.listActions.create())
    const [first, second] = result.current.routeList.entries
    act(() => void result.current.listActions.open(first.id))
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.current).toBe(second.id)
    expect(result.current.route.name).toBe('New route 2')
  })

  it('never deletes the last route', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Only'))
    act(() => void result.current.listActions.remove())
    expect(namesOf(result.current)).toEqual(['Only'])
    expect(result.current.route.name).toBe('Only')
  })

  it('adds an imported route and opens it, keeping the one before', () => {
    const { result } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => void result.current.listActions.add(mdtString([{ color: nextColor(0), clones: packB }], 'Thursday')))
    expect(result.current.route.name).toBe('Thursday')
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
    expect(namesOf(result.current)).toEqual(['New route', 'Thursday'])
  })

  it('gives an import a free name when its own is taken', () => {
    const { result } = mount()
    act(() => result.current.actions.setName('Thursday'))
    act(() => void result.current.listActions.add(mdtString([], 'Thursday')))
    expect(result.current.route.name).toBe('Thursday 2')
    const added = readRouteString(SLUG, result.current.routeList.current)!
    expect(decodeMdtString(added).table.get('text')).toBe('Thursday 2')
  })

  runDrawn('refuses another dungeon’s route, adding nothing', () => {
    const { result } = mount()
    expect(() => result.current.listActions.add(drawn)).toThrow(MdtUserError)
    expect(result.current.routeList.entries).toHaveLength(1)
  })

  it('finds every change to the list again after a remount', () => {
    const first = mount()
    act(() => first.result.current.actions.setName('First'))
    act(() => void first.result.current.listActions.create())
    act(() => first.result.current.actions.setName('Second'))
    act(() => void first.result.current.listActions.duplicate())
    act(() => void first.result.current.listActions.open(first.result.current.routeList.entries[0].id))
    first.unmount()

    const { result } = mount()
    expect(namesOf(result.current)).toEqual(['First', 'Second', 'Second 2'])
    expect(result.current.route.name).toBe('First')
  })

  it('stays as it is while a session is open', () => {
    const { result, unmount } = mount()
    act(() => result.current.joinRoom('LIST01', 'host'))
    act(() => void result.current.listActions.create())
    act(() => void result.current.listActions.duplicate())
    act(() => void result.current.listActions.remove())
    expect(result.current.routeList.entries).toHaveLength(1)
    unmount()
  })

  it('lists an import during a session without taking the shared route off the screen', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.toggleClones(0, packA))
    act(() => result.current.joinRoom('LIST02', 'host'))
    act(() => void result.current.listActions.add(mdtString([], 'Thursday')))
    expect(namesOf(result.current)).toEqual(['New route', 'Thursday'])
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packA))
    unmount()
  })

  it('keeps a copy of the room’s route for a guest, and opens the reader’s own on leaving', () => {
    const { result, unmount } = mount()
    act(() => result.current.actions.setName('My own route'))
    act(() => result.current.joinRoom('LIST03', 'guest'))
    act(() => result.current.actions.toggleClones(0, packB))
    let kept = ''
    act(() => {
      kept = result.current.listActions.keepCopy()
    })
    expect(kept).toBe('New route')
    // Still the room's route on screen: a copy is kept, not opened.
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))

    act(() => result.current.leaveRoom())
    expect(result.current.route.name).toBe('My own route')
    expect(namesOf(result.current)).toEqual(['My own route', 'New route'])
    act(() => void result.current.listActions.open(result.current.routeList.entries[1].id))
    expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
    unmount()
  })

  describe('importing several routes', () => {
    const OTHER = 'murder-row'
    const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex
    const pick = (mdt: string, overwrite = false) => ({ route: decodeRoutes(mdt).routes[0] as CoveredRoute, overwrite })
    const withUid = (name: string, uid: string, pulls: Route['pulls'] = []) =>
      encodeMdtString(routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), pulls, uid }))

    it('opens the page’s first imported route and keeps the one before', () => {
      const { result } = mount()
      act(() => result.current.actions.toggleClones(0, packA))
      let opened: Route | null = null
      act(() => {
        opened = result.current.listActions.importRoutes([
          pick(mdtString([{ color: nextColor(0), clones: packB }], 'Thursday')),
          pick(mdtString([], 'Friday')),
        ]).opened
      })
      expect(opened!.name).toBe('Thursday')
      expect(result.current.route.name).toBe('Thursday')
      expect(firstPullKeys(result.current.route)).toEqual(keysOf(packB))
      expect(namesOf(result.current)).toEqual(['New route', 'Thursday', 'Friday'])
    })

    it('opens the route on screen afresh when it is replaced', () => {
      const { result } = mount()
      act(() => void result.current.listActions.add(withUid('Mine', 'Abc(1)Def2G')))
      // A marker is an undoable edit; pull edits are not tracked by the undo manager.
      act(() => result.current.actions.setMarker(packA[0], 8))
      expect(result.current.canUndo).toBe(true)
      act(() => void result.current.listActions.importRoutes([
        pick(withUid('Theirs', 'Abc(1)Def2G', [{ color: nextColor(0), clones: packC }]), true),
      ]))
      expect(result.current.route.name).toBe('Theirs')
      expect(firstPullKeys(result.current.route)).toEqual(keysOf(packC))
      expect(result.current.canUndo).toBe(false)
      expect(namesOf(result.current)).toEqual(['New route', 'Theirs'])
    })

    it('leaves the page alone when its dungeon receives nothing', () => {
      const { result } = mount()
      act(() => result.current.actions.setName('Mine'))
      let opened: Route | null | undefined
      act(() => {
        opened = result.current.listActions.importRoutes([
          pick(encodeMdtString(routeToLua(emptyRoute(OTHER, OTHER_INDEX, 'There')))),
        ]).opened
      })
      expect(opened).toBeNull()
      expect(result.current.route.name).toBe('Mine')
      expect(namesOf(result.current)).toEqual(['Mine'])
      expect(loadRoutes(OTHER).entries.map((e) => e.name)).toEqual(['There'])
    })

    it('does nothing while a session is open', () => {
      const { result, unmount } = mount()
      act(() => result.current.joinRoom('LIST04', 'host'))
      let outcomes: unknown[] = []
      act(() => {
        outcomes = result.current.listActions.importRoutes([pick(mdtString([], 'Thursday'))]).outcomes
      })
      expect(outcomes).toEqual([])
      expect(result.current.routeList.entries).toHaveLength(1)
      unmount()
    })

    it('finds the imported routes again after a remount', () => {
      const first = mount()
      act(() => void first.result.current.listActions.importRoutes([pick(mdtString([], 'Thursday'))]))
      first.unmount()
      const { result } = mount()
      expect(namesOf(result.current)).toEqual(['Thursday'])
      expect(result.current.route.name).toBe('Thursday')
    })

    it('gives a fresh dungeon the imported routes as its whole list', () => {
      const { result } = mount()
      act(() => void result.current.listActions.importRoutes([pick(mdtString([], 'Thursday'))]))
      expect(namesOf(result.current)).toEqual(['Thursday'])
      expect(result.current.route.name).toBe('Thursday')
    })
  })
})

describe('MDT text objects', () => {
  runText('exports a moved and a rewritten text object with their flags and style', () => {
    const { result } = mountText()
    act(() => void result.current.actions.importRoute(texted))
    const entries = asTable(result.current.route.source!.get('objects'))!
    const isText = (o: MdtObject): o is MdtNote =>
      o.kind === 'note' && asTable(entries.get(o.from!))?.get('tx') === true
    const [moved, rewritten] = result.current.route.objects.filter(isText)
    expect(rewritten, 'the fixture should carry two text objects').toBeDefined()

    act(() => result.current.actions.moveObject(moved.id!, toPixels(10, -5)))
    act(() => result.current.actions.updateObject(rewritten.id!, { ...rewritten, text: 'rewritten' }))

    // What *Copy MDT string* hands MDT, read back.
    const copied = asTable(decodeMdtString(encodeMdtString(routeToLua(result.current.route))).table.get('objects'))!
    for (const [o, edited] of [
      [moved, 1],
      [rewritten, 5],
    ] as const) {
      const before = asTable(asTable(entries.get(o.from!))!.get('d'))!
      const entry = asTable(copied.get(o.from!))!
      const d = asTable(entry.get('d'))!
      expect(entry.get('tx')).toBe(true)
      for (const key of [6, 7, 8, 9, 10]) expect(d.get(key)).toEqual(before.get(key))
      expect(d.get(edited)).not.toEqual(before.get(edited))
    }
  })

  runText('shows a guest the host’s texts in their style, before and after an edit adopts them', async () => {
    const stylesOf = (objects: MdtObject[]) => objects.map((o) => (o.kind === 'note' ? o.style : undefined))
    const host = mountText()
    act(() => void host.result.current.actions.importRoute(texted))
    const expected = stylesOf(host.result.current.route.objects)
    expect(expected.filter(Boolean)).toHaveLength(2)
    act(() => host.result.current.joinRoom('TEXTSTYLE', 'host'))
    const guest = mountText()
    act(() => guest.result.current.joinRoom('TEXTSTYLE', 'guest'))

    await waitFor(() => expect(stylesOf(guest.result.current.route.objects)).toEqual(expected))
    const text = guest.result.current.route.objects.find(isTextObject)!

    // The host's first edit puts every object into the document, style included.
    act(() => void host.result.current.actions.addObject(aNote('adopt')))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(expected.length + 1))
    expect(stylesOf(guest.result.current.route.objects)).toEqual([...expected, undefined])

    // Read before the host's edit: the text goes by the same id since.
    act(() => guest.result.current.actions.updateObject(text.id!, { ...text, text: 'theirs' }))
    await waitFor(() =>
      expect(objectById(host.result.current.route, text.id!)).toMatchObject({ text: 'theirs', style: text.style }),
    )
    host.unmount()
    guest.unmount()
  })

  runText('deletes an emptied text from what it exports, and brings it back with one undo', () => {
    const { result } = mountText()
    act(() => void result.current.actions.importRoute(texted))
    const text = result.current.route.objects.find(isTextObject)!
    const exported = () => luaToObjects(routeToLua(result.current.route)).map((o) => (o as MdtNote).text)
    const before = exported()
    expect(before).toContain(text.text)

    act(() => result.current.actions.updateObject(text.id!, { ...text, text: '' }))
    expect(exported()).toEqual(before.filter((words) => words !== text.text))

    act(() => result.current.actions.undo())
    expect(exported()).toEqual(before)
    expect(objectById(result.current.route, text.id!)).toEqual(text)
  })
})

describe('A stroke partly erased in MDT', () => {
  const strokeOf = (route: Route) => route.objects.find((o): o is MdtStroke => o.kind === 'stroke')!
  /** The stroke's `l` in what *Copy MDT string* hands MDT, read back. */
  const copiedSegments = (route: Route) => {
    const entries = [...asTable(decodeMdtString(encodeMdtString(routeToLua(route))).table.get('objects'))!.values()]
    return [...asTable(entries.map((e) => asTable(e)!).find((e) => e.has('l'))!.get('l'))!.values()].map(Number)
  }
  const shifted = (segments: number[], x: number, y: number) =>
    segments.map((v, i) => Number((v + (i % 2 ? y : x)).toFixed(1)))

  runErased('keeps its pieces through a move, a colour, their undo and a reload', () => {
    const { result, unmount } = mountErased()
    act(() => void result.current.actions.importRoute(erased))
    const stroke = strokeOf(result.current.route)
    expect(stroke.breaks).toHaveLength(2)
    const segments = copiedSegments(result.current.route)

    act(() => result.current.actions.moveObject(stroke.id!, toPixels(10, -5)))
    const moved = strokeOf(result.current.route)
    act(() => result.current.actions.updateObject(stroke.id!, { ...moved, color: '4ade80' }))
    expect(strokeOf(result.current.route)).toEqual({ ...stroke, points: moved.points, color: '4ade80' })
    expect(copiedSegments(result.current.route)).toEqual(shifted(segments, 10, -5))

    act(() => result.current.actions.undo())
    act(() => result.current.actions.undo())
    expect(strokeOf(result.current.route)).toEqual(stroke)
    expect(copiedSegments(result.current.route)).toEqual(segments)
    act(() => result.current.actions.redo())
    expect(copiedSegments(result.current.route)).toEqual(shifted(segments, 10, -5))

    // The route is stored as the string it exports: what a reload reads is what MDT would.
    unmount()
    const reloaded = mountErased()
    expect(strokeOf(reloaded.result.current.route).breaks).toEqual(stroke.breaks)
    expect(copiedSegments(reloaded.result.current.route)).toEqual(shifted(segments, 10, -5))
    reloaded.unmount()
  })

  runErased('keeps its pieces for a guest, whoever moves it', async () => {
    const host = mountErased()
    act(() => void host.result.current.actions.importRoute(erased))
    const stroke = strokeOf(host.result.current.route)
    const segments = copiedSegments(host.result.current.route)
    act(() => host.result.current.joinRoom('GAPS', 'host'))
    const guest = mountErased()
    act(() => guest.result.current.joinRoom('GAPS', 'guest'))
    await waitFor(() => expect(strokeOf(guest.result.current.route)).toEqual(stroke))

    act(() => guest.result.current.actions.moveObject(stroke.id!, toPixels(10, -5)))
    await waitFor(() => expect(strokeOf(host.result.current.route).points[0]).not.toEqual(stroke.points[0]))
    act(() => host.result.current.actions.moveObject(stroke.id!, toPixels(2, 3)))

    for (const peer of [host, guest]) {
      await waitFor(() => expect(copiedSegments(peer.result.current.route)).toEqual(shifted(segments, 12, -2)))
      expect(strokeOf(peer.result.current.route).breaks).toEqual(stroke.breaks)
    }
    host.unmount()
    guest.unmount()
  })
})
