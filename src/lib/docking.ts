// ABOUTME: Which of a dungeon page's side panels dock beside the map at the window's width, and
// ABOUTME: which view is in front once the narrow ones have folded into drawers over it.

import { useCallback, useSyncExternalStore } from 'react'

/** The page a dungeon is shown on: its codex, or its route editor. */
export type PageMode = 'codex' | 'route'

/**
 * What a reader can bring to the front below a docking width: the route page's left column
 * (`tools` — the drawing tools, then the mob card or the object editor), the map, or the right
 * panel (`panel` — the codex or the route panel).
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

function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Which panels dock at the window's current width, kept current as the width changes. */
export function useDocked(): Docked {
  return { panel: useMinWidth(DOCK_FROM.panel), tools: useMinWidth(DOCK_FROM.tools) }
}

/**
 * The views the switch offers, in the order they sit on screen: the map, and each panel this page
 * has that is not docked. Empty once every panel docks, since there is nothing to switch between.
 */
export function switchViews(mode: PageMode, docked: Docked): View[] {
  const views: View[] = []
  if (mode === 'route' && !docked.tools) views.push('tools')
  views.push('map')
  if (!docked.panel) views.push('panel')
  return views.length > 1 ? views : []
}

/**
 * What is in front, given what the reader chose. A docked panel sits beside the map rather than
 * over it, and the codex page has no left column, so choosing either leaves the map in front.
 */
export function inFront(chosen: View, mode: PageMode, docked: Docked): View {
  if (chosen === 'map') return 'map'
  if (chosen === 'tools' && mode !== 'route') return 'map'
  return docked[chosen] ? 'map' : chosen
}
