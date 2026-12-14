// ABOUTME: Whether the window is at least so wide, or so tall, read through `matchMedia`.
// ABOUTME: Kept current as the window changes, so a component re-renders when a size is crossed.

import { useCallback, useSyncExternalStore } from 'react'

function useMatches(query: string): boolean {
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

/** Whether the window is at least `px` CSS pixels wide. */
export function useMinWidth(px: number): boolean {
  return useMatches(`(min-width: ${px}px)`)
}

/** Whether the window is at least `px` CSS pixels tall. */
export function useMinHeight(px: number): boolean {
  return useMatches(`(min-height: ${px}px)`)
}
