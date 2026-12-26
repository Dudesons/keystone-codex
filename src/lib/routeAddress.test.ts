// ABOUTME: Tests the address of the route page's two views, the map and the route's briefing.
// ABOUTME: A link between them keeps the room the address carries, and nothing else of its query.

import { describe, expect, it } from 'vitest'
import { routeViewPath } from './routeAddress'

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
