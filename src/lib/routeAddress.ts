// ABOUTME: The address of a view of the route page — its map, or the briefing of the route that is open — and whether an address is one.
// ABOUTME: A link between the two keeps the room the address carries, and nothing else of its query.

import type { RouteView } from './docking'

/**
 * Where a link between the map and the briefing leads.
 *
 * A room stays in the address for the whole session, so that a reload offers it again
 * (`DungeonPage`). A link that dropped it would leave a guest who reloads on the other view reading
 * a route of their own, with nothing on the page to say the session is gone. The rest of the query
 * belongs to an arrival — a route to import, a tip to focus — and is not carried.
 */
export function routeViewPath(slug: string, view: RouteView, room: string | null): string {
  const path = view === 'briefing' ? `/d/${slug}/route/briefing` : `/d/${slug}/route`
  return room ? `${path}?room=${encodeURIComponent(room)}` : path
}

/**
 * Whether `pathname` is a route page: a dungeon's route on its map, or that route's briefing.
 * These are the pages where a reader may be in the middle of a route.
 * Like the router, it ignores letter case and a trailing slash.
 */
export const isRoutePage = (pathname: string): boolean => /^\/d\/[^/]+\/route(\/briefing)?\/?$/i.test(pathname)
