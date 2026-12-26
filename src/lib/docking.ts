// ABOUTME: Which of a dungeon page's side panels dock beside the map at the window's width, and
// ABOUTME: which view is in front once the narrow ones have folded into drawers over it.

import { useMinWidth } from './media'

/** The page a dungeon is shown on: its codex, or its route editor. */
export type PageMode = 'codex' | 'route'

/** What the route page draws between its panels: the map, or the briefing of the route that is open. */
export type RouteView = 'map' | 'briefing'

/**
 * What a reader can bring to the front below a docking width: the route page's left column
 * (`tools` — the drawing tools, then the mob card or the object editor), the map, or the right
 * panel (`panel` — the codex or the route panel). The route's briefing takes the map's place, and
 * its name here.
 */
export type View = 'tools' | 'map' | 'panel'

/** Which side panels sit beside the map rather than in a drawer over it. */
export interface Docked {
  panel: boolean
  tools: boolean
}

/**
 * The window width, in CSS pixels, from which each panel docks: Tailwind's `lg` and `xl`. At those
 * widths the map keeps 624 px beside the right panel, and 520 px between both.
 */
export const DOCK_FROM = { panel: 1024, tools: 1280 } as const

/** Which panels dock at the window's current width, kept current as the width changes. */
export function useDocked(): Docked {
  return { panel: useMinWidth(DOCK_FROM.panel), tools: useMinWidth(DOCK_FROM.tools) }
}

/**
 * Whether the page has a left column: the route page alone, and only around its map. A briefing
 * is read, and there is nothing on it to draw on.
 */
const hasTools = (mode: PageMode, view: RouteView): boolean => mode === 'route' && view === 'map'

/**
 * The views the switch offers, in the order they sit on screen: the map, and each panel this page
 * has that is not docked. Empty once every panel docks, since there is nothing to switch between.
 */
export function switchViews(mode: PageMode, docked: Docked, view: RouteView = 'map'): View[] {
  const views: View[] = []
  if (hasTools(mode, view) && !docked.tools) views.push('tools')
  views.push('map')
  if (!docked.panel) views.push('panel')
  return views.length > 1 ? views : []
}

/**
 * What is in front, given what the reader chose. A docked panel sits beside the map rather than
 * over it, and neither the codex page nor a route's briefing has a left column, so choosing either
 * leaves the map in front.
 */
export function inFront(chosen: View, mode: PageMode, docked: Docked, view: RouteView = 'map'): View {
  if (chosen === 'map') return 'map'
  if (chosen === 'tools' && !hasTools(mode, view)) return 'map'
  return docked[chosen] ? 'map' : chosen
}
