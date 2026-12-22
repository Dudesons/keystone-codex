// ABOUTME: The key every health and damage is shown for, as page-wide state the dungeon page provides.
// ABOUTME: Read through useKeystone; with no provider it is MDT's default level, +10.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_KEY_LEVEL } from './health'
import type { Keystone, WeeklyAffix } from './keyRules'

const DEFAULT_AFFIX: WeeklyAffix = 'fortified'
const AFFIX_KEY = 'keystone-weekly-affix'

const KeystoneContext = createContext<Keystone>({ level: DEFAULT_KEY_LEVEL, affix: DEFAULT_AFFIX })

/**
 * The key every health and damage below it is computed for. The dungeon page provides its route's level
 * and the affix its reader picked; a component mounted with no provider, in a test or on a page with
 * no route, reads +10, where both affixes are on.
 */
export function KeyLevelProvider({
  level,
  affix = DEFAULT_AFFIX,
  children,
}: {
  level: number
  affix?: WeeklyAffix
  children: ReactNode
}) {
  const key = useMemo(() => ({ level, affix }), [level, affix])
  return <KeystoneContext.Provider value={key}>{children}</KeystoneContext.Provider>
}

export const useKeystone = (): Keystone => useContext(KeystoneContext)

function storedAffix(): WeeklyAffix {
  try {
    return localStorage.getItem(AFFIX_KEY) === 'tyrannical' ? 'tyrannical' : DEFAULT_AFFIX
  } catch {
    // Private browsing and blocked storage: as on a first visit.
    return DEFAULT_AFFIX
  }
}

/**
 * The affix its reader says is active this week, kept by the browser: the overview tab and every other
 * dungeon mount a page of their own, and the week is the same on all of them.
 *
 * It is the reader's, never the route's. MDT stores no affix in a route, so a link, an export and a
 * session carry the level alone.
 */
export function useWeeklyAffix(): [WeeklyAffix, (affix: WeeklyAffix) => void] {
  const [affix, setAffixState] = useState(storedAffix)
  const setAffix = useCallback((next: WeeklyAffix) => {
    setAffixState(next)
    try {
      localStorage.setItem(AFFIX_KEY, next)
    } catch {
      // The pick still holds on this page, it just will not reach the next one.
    }
  }, [])
  return [affix, setAffix]
}
