// ABOUTME: Tests the route list's storage: ids, free names, the index and its repair, the migration,
// ABOUTME: imports matched by uid, the routes worth sharing and their uids. Real localStorage, under jsdom.

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDungeon } from '../codex'
import { dungeonList, getLookup } from '../data'
import { emptyRoute, nextColor, routeToLua } from './route'
import { decodeRoutes, type CoveredRoute } from './routeBatch'
import { decodeMdtString, encodeMdtString } from './string'
import {
  dropUid,
  findMatch,
  findStoredMatch,
  importRoutes,
  indexKey,
  legacyKey,
  legacyStashKey,
  loadRoutes,
  newRouteId,
  newUid,
  readRouteString,
  retitle,
  routeInfo,
  routeKey,
  saveRoute,
  shareableRoutes,
  uniqueName,
  withStoredUid,
  writeIndex,
  writeRouteString,
} from './routeStore'

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: MDT_INDEX is read while the file is collected.
await loadDungeon(SLUG, 'en')
const MDT_INDEX = getLookup(SLUG)!.dungeon.mdtIndex

/** A route as the app stores it, an MDT string, under the name given. */
const routeNamed = (name: string) => encodeMdtString(routeToLua(emptyRoute(SLUG, MDT_INDEX, name)))

/** The index as storage holds it, parsed, or null. */
const indexNow = () => JSON.parse(localStorage.getItem(indexKey(SLUG)) ?? 'null')

beforeEach(() => localStorage.clear())

describe('newRouteId', () => {
  it('draws eight lowercase letters and digits', () => {
    for (let i = 0; i < 100; i++) expect(newRouteId([])).toMatch(/^[a-z0-9]{8}$/)
  })

  it('draws again when the id is taken', () => {
    const draws = ['aaaaaaaa', 'bbbbbbbb']
    expect(newRouteId(['aaaaaaaa'], () => draws.shift()!)).toBe('bbbbbbbb')
  })
})

describe('newUid', () => {
  it('draws eleven characters of MDT’s alphabet, another each time', () => {
    const drawn = Array.from({ length: 100 }, newUid)
    for (const uid of drawn) expect(uid).toMatch(/^[a-zA-Z0-9()]{11}$/)
    expect(new Set(drawn).size).toBe(100)
  })
})

describe('uniqueName', () => {
  it('keeps a name no route has', () => {
    expect(uniqueName('Week 5', ['Week 4'])).toBe('Week 5')
  })

  it('adds 2 to a name already taken, as MDT does', () => {
    expect(uniqueName('Week 5', ['Week 5'])).toBe('Week 5 2')
  })

  it('goes on to the first number free', () => {
    expect(uniqueName('Week 5', ['Week 5', 'Week 5 2', 'Week 5 3'])).toBe('Week 5 4')
  })

  it('counts only a name taken exactly', () => {
    expect(uniqueName('Week', ['Week 2'])).toBe('Week')
  })
})

describe('retitle', () => {
  it('renames a stored route and leaves the rest of it as it was', () => {
    const before = decodeMdtString(routeNamed('Before')).table
    const after = decodeMdtString(retitle(routeNamed('Before'), 'After')).table
    expect(after.get('text')).toBe('After')
    expect(after.get('value')).toEqual(before.get('value'))
  })
})

describe('Reading the list', () => {
  it('gives a dungeon with nothing stored one empty route, and writes nothing', () => {
    const list = loadRoutes(SLUG)
    expect(list.entries).toEqual([{ id: list.current, name: 'New route' }])
    expect(localStorage.length).toBe(0)
  })

  it('lists the routes in the index’s order and opens on its current one', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'second00', routeNamed('Second'))
    writeIndex(SLUG, { current: 'second00', order: ['second00', 'first000'] })
    const list = loadRoutes(SLUG)
    expect(list.entries.map((e) => e.name)).toEqual(['Second', 'First'])
    expect(list.current).toBe('second00')
  })

  it('lists a route the index does not name, after those it does, and writes that down', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'orphan00', routeNamed('Orphan'))
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['First', 'Orphan'])
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000', 'orphan00'] })
  })

  it('drops an id whose route is gone', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeIndex(SLUG, { current: 'first000', order: ['gone0000', 'first000'] })
    expect(loadRoutes(SLUG).entries.map((e) => e.id)).toEqual(['first000'])
  })

  it('leaves a route that does not decode out of the list, and in storage', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeRouteString(SLUG, 'broken00', 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.id)).toEqual(['first000'])
    expect(localStorage.getItem(routeKey(SLUG, 'broken00'))).toBe('corrupted content')
  })

  it('opens the first route when the current one is gone', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    writeIndex(SLUG, { current: 'gone0000', order: ['first000'] })
    expect(loadRoutes(SLUG).current).toBe('first000')
  })

  it('rebuilds an index it cannot read from the routes themselves', () => {
    writeRouteString(SLUG, 'first000', routeNamed('First'))
    localStorage.setItem(indexKey(SLUG), 'not json')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['First'])
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000'] })
  })

  it('reads only its own dungeon’s routes', () => {
    writeRouteString('murder-row', 'other000', routeNamed('Elsewhere'))
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
  })
})

describe('Saving a route', () => {
  it('lists a fresh dungeon’s first route on its first save', () => {
    const first = routeNamed('First')
    saveRoute(SLUG, 'first000', first)
    expect(readRouteString(SLUG, 'first000')).toBe(first)
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000'] })
  })

  it('lists a route the index does not name yet, keeping the current one', () => {
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    saveRoute(SLUG, 'second00', routeNamed('Second'))
    expect(indexNow()).toEqual({ current: 'first000', order: ['first000', 'second00'] })
  })

  it('leaves the index alone for a route it already names', () => {
    writeIndex(SLUG, { current: 'second00', order: ['first000', 'second00'] })
    saveRoute(SLUG, 'first000', routeNamed('First'))
    expect(indexNow()).toEqual({ current: 'second00', order: ['first000', 'second00'] })
  })
})

const FILLER = 'filler'

/**
 * Fills what is left of jsdom's real storage quota, which refuses a write past it with
 * `QuotaExceededError` (`jsdom/lib/jsdom/living/webstorage/Storage-impl.js`), so the next write of
 * any size is refused as a full browser refuses it.
 */
function fillStorage() {
  let low = 0
  let high = 10_000_000
  while (high - low > 1) {
    const size = Math.floor((low + high) / 2)
    try {
      localStorage.setItem(FILLER, 'x'.repeat(size))
      low = size
    } catch {
      high = size
    }
  }
  localStorage.setItem(FILLER, 'x'.repeat(low))
}

/** Every key storage holds under the dungeon's route prefix. */
const routeKeysNow = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) =>
    k.startsWith(indexKey(SLUG)),
  )

describe('Migrating the route saved before routes had a list', () => {
  it('makes it the only route and the current one, its string unchanged, and drops the old key', () => {
    const before = routeNamed('Saved before')
    localStorage.setItem(legacyKey(SLUG), before)
    const list = loadRoutes(SLUG)
    expect(list.entries).toEqual([{ id: list.current, name: 'Saved before' }])
    expect(readRouteString(SLUG, list.current)).toBe(before)
    expect(indexNow()).toEqual({ current: list.current, order: [list.current] })
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('takes a stash that decodes over the key beside it, as the mount before it did', () => {
    localStorage.setItem(legacyKey(SLUG), routeNamed('The room’s route'))
    localStorage.setItem(legacyStashKey(SLUG), routeNamed('My own route'))
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['My own route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('takes the key when the stash beside it does not decode', () => {
    localStorage.setItem(legacyKey(SLUG), routeNamed('My own route'))
    localStorage.setItem(legacyStashKey(SLUG), 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['My own route'])
    expect(localStorage.getItem(legacyStashKey(SLUG))).toBeNull()
  })

  it('discards a saved route that does not decode, as the mount before it did', () => {
    localStorage.setItem(legacyKey(SLUG), 'corrupted content')
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('adds a route an older tab saved after the migration, under a free name', () => {
    writeRouteString(SLUG, 'first000', routeNamed('Week 5'))
    writeIndex(SLUG, { current: 'first000', order: ['first000'] })
    localStorage.setItem(legacyKey(SLUG), routeNamed('Week 5'))
    const list = loadRoutes(SLUG)
    expect(list.entries.map((e) => e.name)).toEqual(['Week 5', 'Week 5 2'])
    expect(list.current).toBe('first000')
    const added = list.entries[1].id
    expect(decodeMdtString(readRouteString(SLUG, added)!).table.get('text')).toBe('Week 5 2')
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
  })

  it('leaves the old key where it is when storage refuses the copy, and migrates on the next try', () => {
    const before = routeNamed('Saved before')
    localStorage.setItem(legacyKey(SLUG), before)
    fillStorage()
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['New route'])
    expect(localStorage.getItem(legacyKey(SLUG))).toBe(before)
    expect(routeKeysNow()).toEqual([])

    localStorage.removeItem(FILLER)
    expect(loadRoutes(SLUG).entries.map((e) => e.name)).toEqual(['Saved before'])
  })
})

const OTHER = 'murder-row'
const OTHER_INDEX = dungeonList.find((d) => d.slug === OTHER)!.mdtIndex

/** A route as MDT exports it: a name, and the uid MDT gives every exported route. */
const exported = (slug: string, mdtIndex: number, name: string, uid?: string) =>
  encodeMdtString(routeToLua({ ...emptyRoute(slug, mdtIndex, name), ...(uid && { uid }) }))
/** The route a string carries, read as an import reads it. */
const incoming = (mdt: string) => decodeRoutes(mdt).routes[0] as CoveredRoute
/** A dungeon's list as storage holds it: each route's name, and the uid its string carries. */
const stored = (slug: string) => loadRoutes(slug).entries.map((e) => [e.name, e.uid])

describe('Matching by uid', () => {
  it('reads a stored route’s uid with its name', () => {
    expect(routeInfo(exported(SLUG, MDT_INDEX, 'Mine', 'Abc(1)Def2G'))).toEqual({ name: 'Mine', uid: 'Abc(1)Def2G' })
    expect(routeInfo(routeNamed('Plain'))).toEqual({ name: 'Plain' })
    expect(routeInfo('not a route')).toBeNull()
  })

  it('lists each route with its uid', () => {
    writeRouteString(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Mine', 'Abc(1)Def2G'))
    expect(loadRoutes(SLUG).entries).toEqual([{ id: 'aaaaaaaa', name: 'Mine', uid: 'Abc(1)Def2G' }])
  })

  it('matches the first route of the list with the uid, as MDT’s findByUID does', () => {
    const entries = [
      { id: 'a', name: 'No uid' },
      { id: 'b', name: 'First', uid: 'U' },
      { id: 'c', name: 'Second', uid: 'U' },
    ]
    expect(findMatch(entries, 'U')?.name).toBe('First')
    expect(findMatch(entries, undefined)).toBeNull()
  })

  it('finds a stored match in the list’s order, and writes nothing', () => {
    writeRouteString(SLUG, 'bbbbbbbb', exported(SLUG, MDT_INDEX, 'Later', 'U'))
    writeRouteString(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Earlier', 'U'))
    // The index leaves a route out, which loadRoutes would write back: findStoredMatch must not.
    writeIndex(SLUG, { current: 'bbbbbbbb', order: ['bbbbbbbb'] })
    const before = JSON.stringify({ ...localStorage })
    expect(findStoredMatch(SLUG, 'U')?.name).toBe('Later')
    expect(findStoredMatch(SLUG, undefined)).toBeNull()
    expect(JSON.stringify({ ...localStorage })).toBe(before)
  })

  it('drops a string’s uid and keeps the rest', () => {
    const withUid = exported(SLUG, MDT_INDEX, 'Mine', 'U')
    const without = decodeMdtString(dropUid(withUid)).table
    expect(without.has('uid')).toBe(false)
    expect(without.get('value')).toEqual(decodeMdtString(withUid).table.get('value'))
  })
})

describe('Importing routes', () => {
  it('adds a route after the others, with its uid, and makes it current', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Theirs', 'U')), overwrite: false }])
    expect(outcome).toEqual({ slug: SLUG, id: outcome.id, name: 'Theirs' })
    expect(stored(SLUG)).toEqual([['Mine', undefined], ['Theirs', 'U']])
    expect(indexNow().current).toBe(outcome.id)
  })

  it('gives an added route a free name', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Same'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Same')), overwrite: false }])
    expect(outcome.name).toBe('Same 2')
    expect(routeInfo(readRouteString(SLUG, outcome.id)!)?.name).toBe('Same 2')
  })

  it('replaces the matching route in its place when asked', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Old', 'U'))
    saveRoute(SLUG, 'bbbbbbbb', routeNamed('After'))
    const theirs = exported(SLUG, MDT_INDEX, 'New', 'U')
    const [outcome] = importRoutes([{ route: incoming(theirs), overwrite: true }])
    expect(outcome).toEqual({ slug: SLUG, id: 'aaaaaaaa', name: 'New', replaced: 'Old' })
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBe(theirs)
    expect(stored(SLUG)).toEqual([['New', 'U'], ['After', undefined]])
  })

  it('replaces the first of two routes sharing the uid', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'First', 'U'))
    saveRoute(SLUG, 'bbbbbbbb', exported(SLUG, MDT_INDEX, 'Second', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'New', 'U')), overwrite: true }])
    expect(outcome.replaced).toBe('First')
  })

  it('adds a copy without its uid when the match is not replaced', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Mine', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Mine', 'U')), overwrite: false }])
    expect(outcome).toEqual({ slug: SLUG, id: outcome.id, name: 'Mine 2', copyOf: 'Mine' })
    expect(stored(SLUG)).toEqual([['Mine', 'U'], ['Mine 2', undefined]])
  })

  it('adds a route whose match is gone, though asked to replace it, as MDT does', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Theirs', 'U')), overwrite: true }])
    expect(outcome.replaced).toBeUndefined()
    expect(stored(SLUG)).toEqual([['Mine', undefined], ['Theirs', 'U']])
  })

  it('gives a dungeon with nothing stored the imports as its whole list', () => {
    const [outcome] = importRoutes([{ route: incoming(exported(OTHER, OTHER_INDEX, 'Theirs', 'U')), overwrite: false }])
    // Read raw, and before the list is read: a read drops an id with no key and rewrites the index,
    // which would hide a stray empty route.
    expect(JSON.parse(localStorage.getItem(indexKey(OTHER))!)).toEqual({ current: outcome.id, order: [outcome.id] })
    expect(stored(OTHER)).toEqual([['Theirs', 'U']])
  })

  it('keeps a replaced route’s name when no other route holds it', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Mine', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Mine', 'U')), overwrite: true }])
    expect(outcome).toEqual({ slug: SLUG, id: 'aaaaaaaa', name: 'Mine', replaced: 'Mine' })
  })

  it('gives a replacing route a free name when another route holds its own', () => {
    saveRoute(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Old', 'U'))
    saveRoute(SLUG, 'bbbbbbbb', routeNamed('Taken'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'Taken', 'U')), overwrite: true }])
    expect(outcome).toEqual({ slug: SLUG, id: 'aaaaaaaa', name: 'Taken 2', replaced: 'Old' })
    expect(routeInfo(readRouteString(SLUG, 'aaaaaaaa')!)?.name).toBe('Taken 2')
  })

  it('opens on the route it replaced, though another was current', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Current'))
    saveRoute(SLUG, 'bbbbbbbb', exported(SLUG, MDT_INDEX, 'Old', 'U'))
    importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'New', 'U')), overwrite: true }])
    expect(loadRoutes(SLUG).current).toBe('bbbbbbbb')
  })

  it('writes to every dungeon at once, each opening on its first imported route', () => {
    saveRoute(SLUG, 'aaaaaaaa', routeNamed('Mine'))
    const outcomes = importRoutes([
      { route: incoming(exported(OTHER, OTHER_INDEX, 'There 1')), overwrite: false },
      { route: incoming(exported(SLUG, MDT_INDEX, 'Here')), overwrite: false },
      { route: incoming(exported(OTHER, OTHER_INDEX, 'There 2')), overwrite: false },
    ])
    expect(outcomes.map((o) => [o.slug, o.name])).toEqual([[OTHER, 'There 1'], [OTHER, 'There 2'], [SLUG, 'Here']])
    expect(stored(OTHER).map(([name]) => name)).toEqual(['There 1', 'There 2'])
    expect(loadRoutes(OTHER).current).toBe(outcomes[0].id)
    expect(loadRoutes(SLUG).current).toBe(outcomes[2].id)
  })

  it('writes a route’s key before the index names it', () => {
    const record = vi.spyOn(Storage.prototype, 'setItem')
    importRoutes([{ route: incoming(exported(OTHER, OTHER_INDEX, 'Theirs')), overwrite: false }])
    const keys = record.mock.calls.map(([key]) => key)
    record.mockRestore()
    const routeAt = keys.findIndex((k) => k.startsWith(`${indexKey(OTHER)}:`))
    expect(routeAt).toBeGreaterThan(-1)
    expect(keys.indexOf(indexKey(OTHER))).toBeGreaterThan(routeAt)
  })

  it('migrates a dungeon still on the key before the list, then matches against it', () => {
    localStorage.setItem(legacyKey(SLUG), exported(SLUG, MDT_INDEX, 'Saved before', 'U'))
    const [outcome] = importRoutes([{ route: incoming(exported(SLUG, MDT_INDEX, 'New', 'U')), overwrite: true }])
    expect(outcome.replaced).toBe('Saved before')
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(stored(SLUG)).toEqual([['New', 'U']])
  })
})

describe('shareableRoutes', () => {
  const firstPack = [...getLookup(SLUG)!.packs.values()][0]
  /** A route as the app stores it, with the dungeon's first pack in its one pull. */
  const pulled = (name: string) =>
    encodeMdtString(
      routeToLua({ ...emptyRoute(SLUG, MDT_INDEX, name), pulls: [{ color: nextColor(0), clones: firstPack.members }] }),
    )
  const drawn = (name: string) =>
    encodeMdtString(
      routeToLua({
        ...emptyRoute(SLUG, MDT_INDEX, name),
        objects: [
          {
            kind: 'stroke',
            points: [{ x: 10, y: 10 }, { x: 20, y: 20 }],
            sublevel: 1,
            color: 'ff0000',
            size: 3,
            smooth: false,
            layer: 0,
            isArrow: false,
          },
        ],
      }),
    )

  it('lists the routes worth sharing in list order, each with its stored string', () => {
    writeRouteString(SLUG, 'zzzzzzzz', pulled('First'))
    writeRouteString(SLUG, 'aaaaaaaa', pulled('Second'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['zzzzzzzz', 'aaaaaaaa'] })
    expect(shareableRoutes(SLUG)).toEqual([
      { id: 'zzzzzzzz', name: 'First', pulls: 1, mdt: pulled('First') },
      { id: 'aaaaaaaa', name: 'Second', pulls: 1, mdt: pulled('Second') },
    ])
  })

  it('leaves out a route with nothing pulled and nothing drawn', () => {
    writeRouteString(SLUG, 'aaaaaaaa', routeNamed('Empty'))
    writeRouteString(SLUG, 'bbbbbbbb', pulled('Full'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa', 'bbbbbbbb'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Full'])
  })

  it('keeps a route that only draws', () => {
    writeRouteString(SLUG, 'aaaaaaaa', drawn('Sketch'))
    writeIndex(SLUG, { current: 'aaaaaaaa', order: ['aaaaaaaa'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Sketch'])
  })

  it('lists a route stored before the list existed, migrating it as a visit would', () => {
    localStorage.setItem(legacyKey(SLUG), pulled('Before the list'))
    const [route] = shareableRoutes(SLUG)
    expect(route).toMatchObject({ name: 'Before the list', pulls: 1 })
    expect(localStorage.getItem(legacyKey(SLUG))).toBeNull()
    expect(readRouteString(SLUG, route.id)).toBe(route.mdt)
  })

  it('skips a key that does not decode', () => {
    writeRouteString(SLUG, 'aaaaaaaa', 'not an MDT string')
    writeRouteString(SLUG, 'bbbbbbbb', pulled('Readable'))
    writeIndex(SLUG, { current: 'bbbbbbbb', order: ['aaaaaaaa', 'bbbbbbbb'] })
    expect(shareableRoutes(SLUG).map((r) => r.name)).toEqual(['Readable'])
  })

  it('gives nothing, and writes nothing, for a dungeon with nothing stored', () => {
    expect(shareableRoutes(SLUG)).toEqual([])
    expect(localStorage.length).toBe(0)
  })
})

describe('withStoredUid', () => {
  const uidOf = (mdt: string) => decodeMdtString(mdt).table.get('uid')
  /** A stored route, as the export list hands it over. */
  const listed = (id: string, mdt: string) => {
    writeRouteString(SLUG, id, mdt)
    return { id, mdt }
  }

  it('gives a stored route a uid, under its own key, and returns what it stored', () => {
    const mdt = withStoredUid(SLUG, listed('aaaaaaaa', routeNamed('Mine')))
    expect(uidOf(mdt)).toMatch(/^[a-zA-Z0-9()]{11}$/)
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBe(mdt)
  })

  it('gives the uid it is handed, for the route whose document has one', () => {
    const route = listed('aaaaaaaa', routeNamed('Open'))
    expect(uidOf(withStoredUid(SLUG, route, 'Abc(1)Def2G'))).toBe('Abc(1)Def2G')
    expect(uidOf(withStoredUid(SLUG, route, 'Another(uid'))).toBe('Abc(1)Def2G')
  })

  it('finds the same uid at the next export', () => {
    const route = listed('aaaaaaaa', routeNamed('Mine'))
    const first = withStoredUid(SLUG, route)
    expect(withStoredUid(SLUG, route)).toBe(first)
  })

  it('returns a route that has a uid as it is stored', () => {
    const mdt = exported(SLUG, MDT_INDEX, 'From MDT', 'Abc(1)Def2G')
    expect(withStoredUid(SLUG, listed('aaaaaaaa', mdt))).toBe(mdt)
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBe(mdt)
  })

  it('changes nothing else in the route, its deflate variant included', () => {
    const table = routeToLua(emptyRoute(SLUG, MDT_INDEX, 'Mine'))
    const after = decodeMdtString(withStoredUid(SLUG, listed('aaaaaaaa', encodeMdtString(table, 'zlib'))))
    expect(after.deflate).toBe('zlib')
    after.table.delete('uid')
    expect(after.table).toEqual(table)
  })

  it('takes the route as it is stored now, not as the list read it', () => {
    const route = listed('aaaaaaaa', routeNamed('When the list opened'))
    writeRouteString(SLUG, 'aaaaaaaa', exported(SLUG, MDT_INDEX, 'Edited since', 'U'))
    expect(routeInfo(withStoredUid(SLUG, route))).toEqual({ name: 'Edited since', uid: 'U' })
  })

  it('returns a route deleted since the list opened as listed, without bringing it back', () => {
    const mdt = routeNamed('Deleted in another tab')
    expect(withStoredUid(SLUG, { id: 'aaaaaaaa', mdt })).toBe(mdt)
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBeNull()
  })

  it('still returns a route with a uid when storage refuses to keep it', () => {
    const before = routeNamed('Mine')
    const route = listed('aaaaaaaa', before)
    fillStorage()
    expect(uidOf(withStoredUid(SLUG, route))).toMatch(/^[a-zA-Z0-9()]{11}$/)
    expect(readRouteString(SLUG, 'aaaaaaaa')).toBe(before)
  })
})
