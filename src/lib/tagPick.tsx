// ABOUTME: The spell tags a reader picked to put forward, as app-wide state the browser keeps between visits.
// ABOUTME: Read through useTagPick; with no provider the pick is empty and stays empty.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { formatPick, parsePick, type PickableTag, type TagPick } from './tagFilter'

const PICK_KEY = 'keystone-tags'

interface TagPickState {
  pick: TagPick
  /** Adds a tag to the pick, or takes it out. */
  toggle: (tag: PickableTag) => void
}

const TagPickContext = createContext<TagPickState>({ pick: new Set(), toggle: () => {} })

function storedPick(): TagPick {
  try {
    return parsePick(localStorage.getItem(PICK_KEY))
  } catch {
    // Private browsing and blocked storage: as on a first visit.
    return parsePick(null)
  }
}

/**
 * Holds the reader's pick for every page under it. The Overview and a route's briefing each mount a
 * page of their own, and what a reader plays is the same on all of them: one provider at the root
 * lets a pick made on one show on the next without a reload.
 *
 * It is the reader's, never the route's. Nothing here reaches the address, a route, a session or an
 * MDT string: the pick goes to this state and to the browser's storage, and nowhere else.
 */
export function TagPickProvider({ children }: { children: ReactNode }) {
  const [pick, setPick] = useState(storedPick)
  const toggle = useCallback(
    (tag: PickableTag) => {
      const next = new Set(pick)
      if (!next.delete(tag)) next.add(tag)
      setPick(next)
      try {
        localStorage.setItem(PICK_KEY, formatPick(next))
      } catch {
        // The pick still holds on this page, it just will not reach the next visit.
      }
    },
    [pick],
  )
  const state = useMemo(() => ({ pick, toggle }), [pick, toggle])
  return <TagPickContext.Provider value={state}>{children}</TagPickContext.Provider>
}

export const useTagPick = (): TagPickState => useContext(TagPickContext)
