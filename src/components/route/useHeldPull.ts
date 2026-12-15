// ABOUTME: Holds one pull of the route panel's list: the one being dragged, or the one whose briefing is open.
// ABOUTME: Keeps hold of it while the list changes around it, a peer's edits included, and lets go once it is gone.

import { useState } from 'react'
import type { Pull } from '../../lib/mdt/route'
import { followPull } from '../../lib/pullSelection'

/** The position in `pulls` of the pull held, null when none is, and what takes hold of another. */
export function useHeldPull(pulls: Pull[]): [number | null, (index: number | null) => void] {
  /** `index` names a position in this `pulls`, the list on screen when it was last looked up. */
  const [held, setHeld] = useState<{ index: number; pulls: Pull[] } | null>(null)

  let index = held && held.index
  if (held && held.pulls !== pulls) {
    index = followPull(held.index, held.pulls, pulls)
    // Set while rendering, so no commit shows the position in the list before.
    setHeld(index === null ? null : { index, pulls })
  }

  return [index, (next) => setHeld(next === null ? null : { index: next, pulls })]
}
