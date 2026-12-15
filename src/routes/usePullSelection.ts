// ABOUTME: Holds the pulls a reader selected, and keeps the selection on them when a peer edits the route.
// ABOUTME: Takes and gives positions in the list; the pulls' ids only carry them from one route state to the next.

import { useCallback, useState } from 'react'
import type { Pull } from '../lib/mdt/route'
import { followPulls, withinRoute } from '../lib/pullSelection'

/**
 * The selection over `pulls`, in click order, and its setter. Local, as the brush is: a peer selects
 * their own.
 *
 * The setter takes positions in the route as it stands once the event calling it is over: an action
 * that edits the route sets the selection it leaves in the same event. The next render ties them to the
 * pulls then on screen, and from then on they follow those pulls.
 */
export function usePullSelection(pulls: Pull[]): [number[], (selection: number[]) => void] {
  /** `pulls` is the list `selection` names positions in, null until the render that ties the two. */
  const [held, setHeld] = useState<{ selection: number[]; pulls: Pull[] | null }>({ selection: [0], pulls })

  let { selection } = held
  if (held.pulls !== pulls) {
    if (held.pulls) selection = followPulls(selection, held.pulls, pulls)
    // Set while rendering, so no commit shows the positions of the route before.
    setHeld({ selection, pulls })
  }

  const select = useCallback((next: number[]) => setHeld({ selection: next, pulls: null }), [])

  // Trimmed at the read and not in the state: a route just opened reaches the screen one render after
  // the selection naming its last pull is set, and the position must survive until then.
  return [withinRoute(selection, pulls.length), select]
}
