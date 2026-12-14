// ABOUTME: Lays a jsdom test out at a chosen window size, through the `matchMedia` jsdom lacks.
// ABOUTME: Answers the two query forms the app asks, `(min-width: Npx)` and `(min-height: Npx)`, and announces a change of size.

let size = { width: 1280, height: 720 }
const listeners = new Set<() => void>()

/** Which side of the window a query asks about, and the least it asks for. */
function minimumOf(query: string): { side: 'width' | 'height'; px: number } {
  const match = /^\(min-(width|height): (\d+)px\)$/.exec(query)
  if (!match) {
    throw new Error(`the test viewport answers (min-width: Npx) and (min-height: Npx) only, not ${query}`)
  }
  return { side: match[1] as 'width' | 'height', px: Number(match[2]) }
}

/**
 * Installs `window.matchMedia`, answering against the size `layOutAt` last set — 1280 × 720 px
 * until then, the size a test that sets none lays out at: wide enough to dock every panel, and
 * tall enough for the map's legend.
 */
export function installMatchMedia() {
  window.matchMedia = (query: string) => {
    const { side, px } = minimumOf(query)
    return {
      media: query,
      get matches() {
        return size[side] >= px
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
 * Sets the window the page lays out at, and tells every query listening. The height defaults to
 * 720 px, the height of Playwright's "Desktop Chrome", so a call that names a width alone lays out
 * as tall as a laptop window. Once a page is mounted, call it inside an awaited `act`.
 */
export function layOutAt(width: number, height = 720) {
  size = { width, height }
  for (const listener of [...listeners]) listener()
}
