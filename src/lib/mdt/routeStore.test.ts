// ABOUTME: Tests the route list's storage: ids, free names, the index and its repair, and the
// ABOUTME: migration from the single key each dungeon had before. Real localStorage, under jsdom.

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { loadDungeon } from '../codex'
import { getLookup } from '../data'
import { emptyRoute, routeToLua } from './route'
import { decodeMdtString, encodeMdtString } from './string'
import {
  indexKey,
  legacyKey,
  legacyStashKey,
  loadRoutes,
  newRouteId,
  readRouteString,
  retitle,
  routeKey,
  saveRoute,
  uniqueName,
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
