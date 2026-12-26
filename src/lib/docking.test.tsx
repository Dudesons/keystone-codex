// ABOUTME: Tests which side panels dock at which width, and what is in front once some have folded.
// ABOUTME: Widths go through the test viewport's `matchMedia`; the hook through a real render.

// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia, layOutAt } from '../test/viewport'
import { DOCK_FROM, inFront, switchViews, useDocked } from './docking'

afterEach(cleanup)
beforeAll(installMatchMedia)
beforeEach(() => layOutAt(1280))

const NONE = { panel: false, tools: false }
const PANEL = { panel: true, tools: false }
const BOTH = { panel: true, tools: true }

describe('useDocked', () => {
  it.each([
    [375, NONE],
    [768, NONE],
    [1023, NONE],
    [1024, PANEL],
    [1279, PANEL],
    [1280, BOTH],
  ])('at %i px docks %o', (width, docked) => {
    layOutAt(width)
    expect(renderHook(() => useDocked()).result.current).toEqual(docked)
  })

  it('follows the window as it narrows', () => {
    const { result } = renderHook(() => useDocked())
    expect(result.current).toEqual(BOTH)
    act(() => layOutAt(DOCK_FROM.panel))
    expect(result.current).toEqual(PANEL)
    act(() => layOutAt(375))
    expect(result.current).toEqual(NONE)
  })
})

describe('switchViews', () => {
  it('offers the map and the codex while the codex is not docked', () => {
    expect(switchViews('codex', NONE)).toEqual(['map', 'panel'])
  })

  it('offers nothing on the codex page once its panel docks', () => {
    expect(switchViews('codex', PANEL)).toEqual([])
    expect(switchViews('codex', BOTH)).toEqual([])
  })

  it('offers the left column, the map and the route panel, in the order they sit', () => {
    expect(switchViews('route', NONE)).toEqual(['tools', 'map', 'panel'])
  })

  it('offers only the left column and the map once the route panel docks', () => {
    expect(switchViews('route', PANEL)).toEqual(['tools', 'map'])
  })

  it('offers nothing on the route page once both dock', () => {
    expect(switchViews('route', BOTH)).toEqual([])
  })

  it('offers the briefing and the route panel, and no left column, on a route’s briefing', () => {
    expect(switchViews('route', NONE, 'briefing')).toEqual(['map', 'panel'])
  })

  it('offers nothing on a route’s briefing once the route panel docks', () => {
    expect(switchViews('route', PANEL, 'briefing')).toEqual([])
    expect(switchViews('route', BOTH, 'briefing')).toEqual([])
  })
})

describe('inFront', () => {
  it('shows a chosen panel that is folded', () => {
    expect(inFront('panel', 'codex', NONE)).toBe('panel')
    expect(inFront('tools', 'route', PANEL)).toBe('tools')
  })

  it('shows the map when the chosen panel is docked beside it', () => {
    expect(inFront('panel', 'route', PANEL)).toBe('map')
    expect(inFront('tools', 'route', BOTH)).toBe('map')
  })

  it('shows the map when the codex page is asked for a left column it does not have', () => {
    expect(inFront('tools', 'codex', NONE)).toBe('map')
  })

  it('shows the map when the map is chosen', () => {
    expect(inFront('map', 'route', NONE)).toBe('map')
  })

  it('shows the briefing when a route’s briefing is asked for a left column it does not have', () => {
    expect(inFront('tools', 'route', NONE, 'briefing')).toBe('map')
    expect(inFront('tools', 'route', PANEL, 'briefing')).toBe('map')
  })

  it('still shows the route panel folded over a route’s briefing', () => {
    expect(inFront('panel', 'route', NONE, 'briefing')).toBe('panel')
    expect(inFront('panel', 'route', PANEL, 'briefing')).toBe('map')
  })
})
