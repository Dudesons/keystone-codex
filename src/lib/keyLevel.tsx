// ABOUTME: The key level every health and damage is shown at, as page-wide state the dungeon page provides.
// ABOUTME: Read through useKeyLevel; with no provider it is MDT's default, +10.

import { createContext, useContext, type ReactNode } from 'react'
import { DEFAULT_KEY_LEVEL } from './health'

const KeyLevelContext = createContext(DEFAULT_KEY_LEVEL)

/**
 * The level every health and damage below it is computed at. The dungeon page provides its route's level;
 * a component mounted with no provider, in a test or on a page with no route, reads +10.
 */
export function KeyLevelProvider({ level, children }: { level: number; children: ReactNode }) {
  return <KeyLevelContext.Provider value={level}>{children}</KeyLevelContext.Provider>
}

export const useKeyLevel = (): number => useContext(KeyLevelContext)
