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
