// ABOUTME: The address of a view of the route page: its map, or the briefing of the route that is open.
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
