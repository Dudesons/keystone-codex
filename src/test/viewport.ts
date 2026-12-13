// ABOUTME: Lays a jsdom test out at a chosen window width, through the `matchMedia` jsdom lacks.
// ABOUTME: Answers the one query form the app asks, `(min-width: Npx)`, and announces a change of width.

let width = 1280
const listeners = new Set<() => void>()

function minWidthOf(query: string): number {
  const match = /^\(min-width: (\d+)px\)$/.exec(query)
  if (!match) throw new Error(`the test viewport answers (min-width: Npx) only, not ${query}`)
  return Number(match[1])
}

/**
 * Installs `window.matchMedia`, answering against the width `layOutAt` last set — 1280 px until
 * then, wide enough to dock every panel, which is the layout every test written before narrow
 * screens were supported assumes.
 */
export function installMatchMedia() {
  window.matchMedia = (query: string) => {
    const min = minWidthOf(query)
    return {
      media: query,
      get matches() {
        return width >= min
      },
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => {
        listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener)
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList
  }
}

/**
 * Sets the width the page lays out at, and tells every query listening. Once a page is mounted,
 * call it inside an awaited `act`.
 */
export function layOutAt(px: number) {
  width = px
  for (const listener of [...listeners]) listener()
}
