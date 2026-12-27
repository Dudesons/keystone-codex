// ABOUTME: Tests the address of the route page's two views, the map and the route's briefing.
// ABOUTME: A link between them keeps the room the address carries, and nothing else of its query.

import { describe, expect, it } from 'vitest'
import { isRoutePage, routeViewPath } from './routeAddress'

describe('routeViewPath', () => {
  it('gives the map and the briefing their addresses', () => {
    expect(routeViewPath('altar-of-fangs', 'map', null)).toBe('/d/altar-of-fangs/route')
    expect(routeViewPath('altar-of-fangs', 'briefing', null)).toBe('/d/altar-of-fangs/route/briefing')
  })

  it('keeps the room, so a reload there still offers the session', () => {
    expect(routeViewPath('altar-of-fangs', 'map', 'ABC123')).toBe('/d/altar-of-fangs/route?room=ABC123')
    expect(routeViewPath('altar-of-fangs', 'briefing', 'ABC123')).toBe('/d/altar-of-fangs/route/briefing?room=ABC123')
  })

  it('carries no query for an empty room', () => {
    expect(routeViewPath('altar-of-fangs', 'briefing', '')).toBe('/d/altar-of-fangs/route/briefing')
  })

  it('encodes a room a pasted address made up, so it cannot open a second parameter', () => {
    const path = routeViewPath('altar-of-fangs', 'briefing', 'A&route=x')
    expect(new URLSearchParams(path.split('?')[1]).get('room')).toBe('A&route=x')
    expect(new URLSearchParams(path.split('?')[1]).get('route')).toBeNull()
  })
})

describe('isRoutePage', () => {
  it('holds for a route’s map and for its briefing', () => {
    expect(isRoutePage('/d/altar-of-fangs/route')).toBe(true)
    expect(isRoutePage('/d/altar-of-fangs/route/briefing')).toBe(true)
  })

  it('holds for what the router takes for the same page: a trailing slash, another letter case', () => {
    expect(isRoutePage('/d/altar-of-fangs/route/')).toBe(true)
    expect(isRoutePage('/d/altar-of-fangs/route/briefing/')).toBe(true)
    expect(isRoutePage('/D/altar-of-fangs/Route')).toBe(true)
  })

  it('fails for every other page', () => {
    expect(isRoutePage('/')).toBe(false)
    expect(isRoutePage('/tips')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/codex')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/codex/mob/259445')).toBe(false)
  })

  it('is not fooled by an address that only starts like one', () => {
    expect(isRoutePage('/d/altar-of-fangs/routes')).toBe(false)
    expect(isRoutePage('/d/altar-of-fangs/route/elsewhere')).toBe(false)
    expect(isRoutePage('/d/route')).toBe(false)
    expect(isRoutePage('/d/route/')).toBe(false)
  })
})
